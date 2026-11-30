"""Live context builders: read Mongo directly, bounded queries, safe on empty collections. Return compact text."""
from __future__ import annotations

import logging
from datetime import timedelta
from typing import Any

from app.db import get_db, utcnow

log = logging.getLogger("modelops.ai.context")

EVENT_CAP = 40000  # max events scanned per snapshot


# ---------------------------------------------------------------- pure helpers
def pct(sorted_vals: list[float], p: float) -> float | None:
    if not sorted_vals:
        return None
    k = (len(sorted_vals) - 1) * p / 100.0
    lo = int(k)
    hi = min(lo + 1, len(sorted_vals) - 1)
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (k - lo)


def summarize_events(events: list[dict[str, Any]], window_s: int) -> dict[str, Any]:
    lat = sorted(float(e["latency_ms"]) for e in events if e.get("latency_ms") is not None)
    n = len(events)
    errs = sum(1 for e in events if e.get("is_error"))

    def r(x: float | None) -> float | None:
        return None if x is None else round(x, 1)

    return {
        "requests": n,
        "rps": round(n / window_s, 3) if window_s else None,
        "error_rate": round(100.0 * errs / n, 2) if n else None,
        "p50": r(pct(lat, 50)), "p95": r(pct(lat, 95)), "p99": r(pct(lat, 99)),
    }


def _f(v: Any) -> str:
    return "n/a" if v is None else str(v)


def _iso(dt: Any) -> str:
    try:
        return dt.strftime("%Y-%m-%d %H:%MZ")
    except Exception:  # noqa: BLE001
        return "n/a"


# ---------------------------------------------------------------- data loaders
async def _models() -> list[dict[str, Any]]:
    return [m async for m in get_db().models.find({"archived": {"$ne": True}}).sort("slug", 1).limit(100)]


async def _events_by_model(window_s: int = 3600) -> dict[str, list[dict[str, Any]]]:
    since = utcnow() - timedelta(seconds=window_s)
    cur = get_db().request_events.find(
        {"ts": {"$gte": since}}, {"_id": 0, "model_id": 1, "version": 1, "latency_ms": 1, "is_error": 1}
    ).limit(EVENT_CAP)
    out: dict[str, list[dict[str, Any]]] = {}
    async for e in cur:
        out.setdefault(str(e.get("model_id")), []).append(e)
    return out


def _model_line(m: dict[str, Any], s: dict[str, Any]) -> str:
    return (
        f"- {m['slug']} ({m.get('name', '')}) env={m.get('environment', 'n/a')} status={m.get('status', 'unknown')}"
        f"{' [MAINTENANCE]' if m.get('maintenance') else ''} live={_f(m.get('live_version'))} "
        f"target_p95={m.get('latency_target_ms', 500)}ms | last1h: req={s['requests']} rps={_f(s['rps'])} "
        f"err={_f(s['error_rate'])}% p50={_f(s['p50'])} p95={_f(s['p95'])} p99={_f(s['p99'])}"
        f" | reason: {m.get('status_reason') or 'n/a'}"
    )


async def models_block() -> str:
    models = await _models()
    if not models:
        return "MODELS: none registered yet."
    ev = await _events_by_model()
    counts: dict[str, int] = {}
    for m in models:
        counts[m.get("status", "unknown")] = counts.get(m.get("status", "unknown"), 0) + 1
    lines = [f"MODELS ({len(models)}; " + ", ".join(f"{k}={v}" for k, v in sorted(counts.items())) + "):"]
    for m in models:
        lines.append(_model_line(m, summarize_events(ev.get(str(m["_id"]), []), 3600)))
    return "\n".join(lines)


async def incidents_block(recent_resolved: int = 5) -> str:
    db = get_db()
    active = [i async for i in db.incidents.find({"status": {"$in": ["open", "acked"]}}).sort("opened_at", -1).limit(15)]
    resolved = [i async for i in db.incidents.find({"status": "resolved"}).sort("resolved_at", -1).limit(recent_resolved)]
    if not active and not resolved:
        return "INCIDENTS: none."
    lines = [f"OPEN/ACKED INCIDENTS ({len(active)}):"] if active else ["OPEN/ACKED INCIDENTS: none."]
    for i in active:
        lines.append(
            f"- [{i.get('status')}/{i.get('severity')}] {i.get('model_slug')}: {i.get('rule_name')} "
            f"({i.get('metric')} threshold {i.get('threshold')}, peak {_f(i.get('peak_value'))}) opened {_iso(i.get('opened_at'))}"
        )
    if resolved:
        lines.append("RECENTLY RESOLVED:")
        for i in resolved:
            lines.append(f"- {i.get('model_slug')}: {i.get('rule_name')} ({i.get('severity')}) {_iso(i.get('opened_at'))} -> {_iso(i.get('resolved_at'))}")
    return "\n".join(lines)


async def deployments_block(limit: int = 10) -> str:
    db = get_db()
    id2slug = {str(m["_id"]): m["slug"] async for m in db.models.find({}, {"slug": 1}).limit(200)}
    deps = [d async for d in db.deployments.find({}).sort("deployed_at", -1).limit(limit)]
    if not deps:
        return "RECENT DEPLOYMENTS: none."
    lines = ["RECENT DEPLOYMENTS (newest first):"]
    for d in deps:
        lines.append(
            f"- {_iso(d.get('deployed_at'))} {id2slug.get(str(d.get('model_id')), '?')}: "
            f"{_f(d.get('from_version'))} -> {d.get('to_version')} via {d.get('source')} by {_f(d.get('deployed_by'))}"
        )
    return "\n".join(lines)


async def versions_block() -> str:
    db = get_db()
    models = await _models()
    if not models:
        return "VERSIONS: no models."
    lines = ["VERSIONS PER MODEL (newest first, up to 6):"]
    for m in models:
        vs = [v async for v in db.versions.find({"model_id": str(m["_id"])}).sort("created_at", -1).limit(6)]
        if not vs:
            lines.append(f"- {m['slug']}: no versions registered")
            continue
        parts = []
        for v in vs:
            tm = v.get("training_metrics") or {}
            tms = ",".join(f"{k}={val}" for k, val in list(tm.items())[:3])
            parts.append(f"{v['version']}{'*' if v['version'] == m.get('live_version') else ''}"
                         f"(sha={(v.get('git_sha') or 'n/a')[:8]}{', ' + tms if tms else ''})")
        lines.append(f"- {m['slug']}: " + "; ".join(parts) + "  (* = live)")
    return "\n".join(lines)


async def per_version_block() -> str:
    models = await _models()
    if not models:
        return ""
    ev = await _events_by_model()
    lines = ["PER-VERSION STATS (last 1h):"]
    any_row = False
    for m in models:
        by_v: dict[str, list[dict[str, Any]]] = {}
        for e in ev.get(str(m["_id"]), []):
            by_v.setdefault(str(e.get("version")), []).append(e)
        for v, evs in sorted(by_v.items()):
            s = summarize_events(evs, 3600)
            any_row = True
            lines.append(f"- {m['slug']} {v}: req={s['requests']} err={_f(s['error_rate'])}% p50={_f(s['p50'])} p95={_f(s['p95'])} p99={_f(s['p99'])}")
    return "\n".join(lines) if any_row else "PER-VERSION STATS (last 1h): no traffic."


async def rules_block() -> str:
    rules = [r async for r in get_db().alert_rules.find({}).limit(60)]
    if not rules:
        return "ALERT RULES: none."
    lines = [f"ALERT RULES ({len(rules)}):"]
    for r in rules:
        states = {k: (v or {}).get("state") for k, v in (r.get("state") or {}).items()}
        lines.append(
            f"- {r.get('name')} [{'on' if r.get('enabled', True) else 'off'}] model={r.get('model_slug') or 'ALL'} "
            f"{r.get('metric')} {r.get('operator')} {r.get('threshold')} for {r.get('duration_s')}s sev={r.get('severity')} "
            f"channels={len(r.get('channel_ids') or [])} states={states or '{}'}"
        )
    return "\n".join(lines)


async def health_block() -> str:
    db = get_db()
    models = await _models()
    if not models:
        return "HEALTH CHECKS: no models."
    since = utcnow() - timedelta(hours=1)
    lines = ["HEALTH CHECKS (last 1h):"]
    for m in models:
        mid = str(m["_id"])
        checks = [c async for c in db.health_checks.find({"model_id": mid, "ts": {"$gte": since}}, {"_id": 0, "ok": 1, "response_ms": 1, "error": 1, "ts": 1}).sort("ts", -1).limit(300)]
        if not checks:
            lines.append(f"- {m['slug']}: no checks (health_url={m.get('health_url') or 'not set'}); consecutive_failures={m.get('consecutive_failures', 0)}")
            continue
        ok = sum(1 for c in checks if c.get("ok"))
        rts = sorted(c["response_ms"] for c in checks if c.get("response_ms") is not None)
        last_err = next((c.get("error") for c in checks if not c.get("ok")), None)
        lines.append(
            f"- {m['slug']}: {ok}/{len(checks)} ok ({round(100 * ok / len(checks), 1)}%), median {_f(round(pct(rts, 50), 1) if rts else None)}ms, "
            f"consecutive_failures={m.get('consecutive_failures', 0)}, last_error={last_err or 'none'}"
        )
    return "\n".join(lines)


SDK_SNIPPET = """\
from modelops import ModelOps
mo = ModelOps(board_url="http://localhost:8000", api_key="mo_live_xxx", model="<slug>", version="v1")
mo.instrument_fastapi(app, include=["/predict"])
# CI deploy event:
# curl -X POST $BOARD/api/v1/deployments -H "X-API-Key: $KEY" -H "Content-Type: application/json" \\
#   -d '{"model":"<slug>","version":"v2","git_sha":"...","environment":"prod"}'"""


async def integration_block() -> str:
    db = get_db()
    keys = await db.api_keys.count_documents({"revoked": {"$ne": True}})
    models = await _models()
    now = utcnow()
    lines = [f"API KEYS: {keys} active (secrets are never shown).", "ONBOARDED MODELS:"]
    for m in models:
        seen = m.get("last_seen_at")
        age = f"{int((now - seen).total_seconds())}s ago" if seen else "never"
        lines.append(f"- {m['slug']}: health_url={m.get('health_url') or 'not set'} metrics_url={m.get('metrics_url') or 'not set'} last_seen={age}")
    if not models:
        lines.append("- none")
    lines.append("SDK SNIPPET:\n" + SDK_SNIPPET)
    return "\n".join(lines)


async def collections_block() -> str:
    db = get_db()
    names = ["models", "versions", "deployments", "request_events", "health_checks", "custom_metrics", "alert_rules",
             "incidents", "channels", "api_keys", "users", "agent_memories", "chat_sessions", "chat_messages"]
    lines = ["COLLECTION DOCUMENT COUNTS:"]
    for n in names:
        try:
            lines.append(f"- {n}: {await db[n].estimated_document_count()}")
        except Exception:  # noqa: BLE001
            lines.append(f"- {n}: n/a")
    since = utcnow() - timedelta(minutes=5)
    lines.append(f"- request_events in last 5 min: {await db.request_events.count_documents({'ts': {'$gte': since}})}")
    return "\n".join(lines)


# ---------------------------------------------------------------- public builders
async def _safe(coro, label: str) -> str:
    try:
        return await coro
    except Exception:  # noqa: BLE001
        log.exception("context block failed: %s", label)
        return f"{label}: unavailable (data read error)"


async def lead_context() -> str:
    parts = [
        await _safe(models_block(), "MODELS"),
        await _safe(incidents_block(3), "INCIDENTS"),
        await _safe(deployments_block(5), "DEPLOYMENTS"),
    ]
    return f"=== LIVE SNAPSHOT ({_iso(utcnow())}) ===\n" + "\n\n".join(parts)


async def specialist_context(agent_key: str) -> str:
    blocks: list[Any]
    if agent_key == "perf_analyst":
        blocks = [("MODELS", models_block()), ("PER-VERSION", per_version_block()), ("DEPLOYMENTS", deployments_block(10))]
    elif agent_key == "reliability_engineer":
        blocks = [("MODELS", models_block()), ("INCIDENTS", incidents_block(8)), ("RULES", rules_block()), ("HEALTH", health_block())]
    elif agent_key == "release_manager":
        blocks = [("MODELS", models_block()), ("VERSIONS", versions_block()), ("DEPLOYMENTS", deployments_block(15)), ("INCIDENTS", incidents_block(5))]
    elif agent_key == "integration_engineer":
        blocks = [("INTEGRATION", integration_block())]
    elif agent_key == "data_architect":
        blocks = [("COLLECTIONS", collections_block()), ("MODELS", models_block())]
    else:
        blocks = [("MODELS", models_block())]
    parts = [await _safe(c, label) for label, c in blocks]
    return f"=== LIVE DATA ({_iso(utcnow())}) ===\n" + "\n\n".join(parts)
