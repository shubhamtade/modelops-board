"""Alert engine: evaluates rules every ALERT_EVAL_INTERVAL_S."""
import asyncio
import logging
import operator as op
from datetime import datetime, timedelta, timezone

from bson import ObjectId

from app.alerts.notifiers import notify_all
from app.core.config import settings
from app.db import get_db, serialize, utcnow
from app.queries import fetch_events, summarize
from app.status.compute import WORKER_HEARTBEATS
from app.ws import broadcast

log = logging.getLogger("modelops.alerts")

OPS = {">": op.gt, "<": op.lt, ">=": op.ge, "<=": op.le}
RENOTIFY_S = 30 * 60


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def default_rules(model: dict) -> list[dict]:
    """Three default alert rules for a model doc."""
    now = utcnow()
    base = {"model_slug": model["slug"], "channel_ids": [], "enabled": True, "created_at": now, "state": {}}
    return [
        {**base, "name": f"{model['name']} is down", "metric": "down", "operator": ">=", "threshold": 1, "duration_s": 60, "severity": "critical"},
        {**base, "name": f"{model['name']} high error rate", "metric": "error_rate", "operator": ">", "threshold": 5, "duration_s": 300, "severity": "critical"},
        {**base, "name": f"{model['name']} high p95 latency", "metric": "p95", "operator": ">", "threshold": model.get("latency_target_ms") or 500, "duration_s": 600, "severity": "warning"},
    ]


def metric_value(rule: dict, model: dict, summary: dict) -> float | None:
    m = rule["metric"]
    if m == "down":
        return 1.0 if model.get("status") == "down" else 0.0
    if m == "rps":
        return summary["rps"]
    if m == "error_rate":
        return summary["error_rate"]
    if summary["requests"] < 20:  # percentile rules need enough data
        return None
    return summary.get(m)


async def _channels(rule: dict) -> list[dict]:
    ids = []
    for i in rule.get("channel_ids") or []:
        try:
            ids.append(ObjectId(i))
        except Exception:  # noqa: BLE001
            pass
    if not ids:
        return []
    return await get_db().channels.find({"_id": {"$in": ids}}).to_list(100)


async def _open_incident(rule: dict, model: dict, value: float | None) -> None:
    db = get_db()
    now = utcnow()
    inc = {
        "rule_id": str(rule["_id"]), "rule_name": rule["name"], "model_slug": model["slug"], "model_name": model["name"],
        "metric": rule["metric"], "threshold": rule["threshold"], "severity": rule["severity"], "status": "open",
        "opened_at": now, "acked_by": None, "acked_at": None, "resolved_at": None, "peak_value": value, "last_value": value,
        "note": None, "last_notified_at": now,
        "events": [{"ts": now, "type": "opened", "message": f"{rule['metric']} {rule['operator']} {rule['threshold']} (value {value})"}],
    }
    res = await db.incidents.insert_one(inc)
    inc["_id"] = res.inserted_id
    await notify_all(await _channels(rule), inc, "opened")
    await broadcast("incident_opened", serialize(inc))


async def resolve_incident(inc: dict, rule: dict | None, message: str) -> dict:
    db = get_db()
    now = utcnow()
    await db.incidents.update_one(
        {"_id": inc["_id"]},
        {"$set": {"status": "resolved", "resolved_at": now}, "$push": {"events": {"ts": now, "type": "resolved", "message": message}}},
    )
    inc = await db.incidents.find_one({"_id": inc["_id"]})
    if rule:
        await notify_all(await _channels(rule), inc, "resolved")
    await broadcast("incident_resolved", serialize(inc))
    return inc


async def _eval_pair(rule: dict, m: dict, now: datetime, cache: dict) -> None:
    db = get_db()
    slug = m["slug"]
    if m.get("maintenance"):
        return
    st = {"state": "ok", "since": now, **((rule.get("state") or {}).get(slug) or {})}
    inc = await db.incidents.find_one({"rule_id": str(rule["_id"]), "model_slug": slug, "status": {"$in": ["open", "acked"]}})

    dur = int(rule.get("duration_s") or 60)
    if rule["metric"] == "down":
        value = metric_value(rule, m, {})
    else:
        key = (str(m["_id"]), dur)
        if key not in cache:
            cache[key] = summarize(await fetch_events(str(m["_id"]), now - timedelta(seconds=dur)), dur)
        value = metric_value(rule, m, cache[key])
    breached = value is not None and OPS[rule["operator"]](value, rule["threshold"])
    path = f"state.{slug}"
    since = _aware(st.get("since") or now)

    if breached:
        # the metric window already spans duration_s; full persistence is required only for 'down'
        need = dur if rule["metric"] == "down" else min(dur, 60)
        state = st["state"]
        if state == "ok":
            await db.alert_rules.update_one({"_id": rule["_id"]}, {"$set": {path: {"state": "pending", "since": now}}})
            return
        if state == "pending":
            if (now - since).total_seconds() < need:
                return
            await db.alert_rules.update_one({"_id": rule["_id"]}, {"$set": {path: {"state": "firing", "since": now}}})
        if not inc:
            await _open_incident(rule, m, value)
            return
        upd: dict = {"last_value": value}
        if value is not None and (inc.get("peak_value") is None or value > inc["peak_value"]):
            upd["peak_value"] = value
        last = _aware(inc.get("last_notified_at") or inc["opened_at"])
        if inc["status"] == "open" and (now - last).total_seconds() >= RENOTIFY_S:
            upd["last_notified_at"] = now
            await db.incidents.update_one({"_id": inc["_id"]}, {"$set": upd})
            inc.update(upd)
            await notify_all(await _channels(rule), inc, "reminder")
        else:
            await db.incidents.update_one({"_id": inc["_id"]}, {"$set": upd})
    else:
        if st["state"] != "ok":
            await db.alert_rules.update_one({"_id": rule["_id"]}, {"$set": {path: {"state": "ok", "since": now}}})
        if inc and value is not None:
            await resolve_incident(inc, rule, "Metric back to normal (auto-resolved)")


async def evaluate_once() -> None:
    db = get_db()
    now = utcnow()
    rules = await db.alert_rules.find({"enabled": True}).to_list(1000)
    models = await db.models.find({"archived": {"$ne": True}}).to_list(1000)
    cache: dict = {}
    for rule in rules:
        for m in models:
            if rule.get("model_slug") not in (None, m["slug"]):
                continue
            try:
                await _eval_pair(rule, m, now, cache)
            except Exception:  # noqa: BLE001
                log.exception("rule %s model %s failed", rule.get("name"), m.get("slug"))


async def alert_loop() -> None:
    while True:
        try:
            await evaluate_once()
            WORKER_HEARTBEATS["alerts"] = utcnow()
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            log.exception("alert loop iteration failed")
        await asyncio.sleep(settings.ALERT_EVAL_INTERVAL_S)
