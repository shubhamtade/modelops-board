from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.alerts.evaluator import resolve_incident
from app.alerts.notifiers import mask_config, send
from app.core.security import require_role
from app.db import get_db, oid, serialize, utcnow

router = APIRouter(tags=["alerts"])


def _oid(v: str):
    try:
        return oid(v)
    except ValueError:
        raise HTTPException(404, "Not found")


# ---------------- Rules ----------------
Metric = Literal["p50", "p95", "p99", "error_rate", "rps", "down"]
Op = Literal[">", "<", ">=", "<="]
Sev = Literal["info", "warning", "critical"]


class RuleIn(BaseModel):
    name: str
    model_slug: str | None = None
    metric: Metric
    operator: Op = ">"
    threshold: float
    duration_s: int = 300
    severity: Sev = "warning"
    channel_ids: list[str] = Field(default_factory=list)
    enabled: bool = True


class RulePatch(BaseModel):
    name: str | None = None
    model_slug: str | None = None
    metric: Metric | None = None
    operator: Op | None = None
    threshold: float | None = None
    duration_s: int | None = None
    severity: Sev | None = None
    channel_ids: list[str] | None = None
    enabled: bool | None = None


def _rule_out(r: dict) -> dict:
    return serialize({k: v for k, v in r.items() if k != "state"})


@router.get("/alert-rules")
async def list_rules(model: str | None = None, _: dict = Depends(require_role("viewer"))):
    q: dict = {}
    if model:
        q["$or"] = [{"model_slug": model}, {"model_slug": None}]
    docs = await get_db().alert_rules.find(q).sort("created_at", 1).to_list(1000)
    return [_rule_out(d) for d in docs]


@router.post("/alert-rules", status_code=201)
async def create_rule(body: RuleIn, _: dict = Depends(require_role("editor"))):
    db = get_db()
    if body.model_slug and not await db.models.find_one({"slug": body.model_slug}):
        raise HTTPException(404, "Model not found")
    doc = {**body.model_dump(), "created_at": utcnow(), "state": {}}
    res = await db.alert_rules.insert_one(doc)
    doc["_id"] = res.inserted_id
    return _rule_out(doc)


@router.patch("/alert-rules/{rule_id}")
async def patch_rule(rule_id: str, body: RulePatch, _: dict = Depends(require_role("editor"))):
    db = get_db()
    rid = _oid(rule_id)
    upd = body.model_dump(exclude_unset=True)
    if upd:
        r = await db.alert_rules.update_one({"_id": rid}, {"$set": upd})
        if not r.matched_count:
            raise HTTPException(404, "Rule not found")
    doc = await db.alert_rules.find_one({"_id": rid})
    if not doc:
        raise HTTPException(404, "Rule not found")
    return _rule_out(doc)


@router.delete("/alert-rules/{rule_id}")
async def delete_rule(rule_id: str, _: dict = Depends(require_role("editor"))):
    r = await get_db().alert_rules.delete_one({"_id": _oid(rule_id)})
    if not r.deleted_count:
        raise HTTPException(404, "Rule not found")
    return {"ok": True}


# ---------------- Channels ----------------
class ChannelIn(BaseModel):
    type: Literal["slack", "webhook", "telegram", "email"]
    name: str
    config: dict = Field(default_factory=dict)
    enabled: bool = True


def _channel_out(c: dict) -> dict:
    out = serialize(c)
    out["config"] = mask_config(c.get("config") or {})
    return out


@router.get("/channels")
async def list_channels(_: dict = Depends(require_role("viewer"))):
    return [_channel_out(c) for c in await get_db().channels.find().sort("created_at", 1).to_list(500)]


@router.post("/channels", status_code=201)
async def create_channel(body: ChannelIn, _: dict = Depends(require_role("admin"))):
    doc = {**body.model_dump(), "created_at": utcnow()}
    res = await get_db().channels.insert_one(doc)
    doc["_id"] = res.inserted_id
    return _channel_out(doc)


@router.delete("/channels/{channel_id}")
async def delete_channel(channel_id: str, _: dict = Depends(require_role("admin"))):
    cid = _oid(channel_id)
    r = await get_db().channels.delete_one({"_id": cid})
    if not r.deleted_count:
        raise HTTPException(404, "Channel not found")
    await get_db().alert_rules.update_many({}, {"$pull": {"channel_ids": channel_id}})
    return {"ok": True}


@router.post("/channels/{channel_id}/test")
async def test_channel(channel_id: str, _: dict = Depends(require_role("admin"))):
    ch = await get_db().channels.find_one({"_id": _oid(channel_id)})
    if not ch:
        raise HTTPException(404, "Channel not found")
    fake = {"rule_name": "Test notification", "model_name": "ModelOps Board", "severity": "info", "metric": "test", "threshold": 0, "last_value": 0}
    return await send(ch, fake, "test")


# ---------------- Incidents ----------------
class NoteIn(BaseModel):
    note: str | None = None


@router.get("/incidents")
async def list_incidents(status: str | None = None, model: str | None = None, _: dict = Depends(require_role("viewer"))):
    q: dict = {}
    if status:
        q["status"] = status
    if model:
        q["model_slug"] = model
    docs = await get_db().incidents.find(q).sort("opened_at", -1).to_list(500)
    return [serialize(d) for d in docs]


async def _get_incident(incident_id: str) -> dict:
    inc = await get_db().incidents.find_one({"_id": _oid(incident_id)})
    if not inc:
        raise HTTPException(404, "Incident not found")
    return inc


@router.get("/incidents/{incident_id}")
async def get_incident(incident_id: str, _: dict = Depends(require_role("viewer"))):
    return serialize(await _get_incident(incident_id))


@router.post("/incidents/{incident_id}/ack")
async def ack_incident(incident_id: str, body: NoteIn | None = None, user: dict = Depends(require_role("editor"))):
    inc = await _get_incident(incident_id)
    if inc["status"] != "open":
        raise HTTPException(409, f"Incident is {inc['status']}")
    now = utcnow()
    who = user.get("name") or user.get("email")
    note = body.note if body else None
    ev = {"ts": now, "type": "acked", "message": f"Acknowledged by {who}" + (f": {note}" if note else "")}
    upd = {"status": "acked", "acked_by": who, "acked_at": now}
    if note:
        upd["note"] = note
    await get_db().incidents.update_one({"_id": inc["_id"]}, {"$set": upd, "$push": {"events": ev}})
    return serialize(await _get_incident(incident_id))


@router.post("/incidents/{incident_id}/resolve")
async def resolve(incident_id: str, body: NoteIn | None = None, user: dict = Depends(require_role("editor"))):
    inc = await _get_incident(incident_id)
    if inc["status"] == "resolved":
        raise HTTPException(409, "Incident already resolved")
    who = user.get("name") or user.get("email")
    note = body.note if body else None
    if note:
        await get_db().incidents.update_one({"_id": inc["_id"]}, {"$set": {"note": note}})
    rule = None
    try:
        rule = await get_db().alert_rules.find_one({"_id": oid(inc["rule_id"])})
    except ValueError:
        pass
    if rule:  # reset state so a still-breaching metric must re-qualify before reopening
        await get_db().alert_rules.update_one({"_id": rule["_id"]}, {"$set": {f"state.{inc['model_slug']}": {"state": "ok", "since": utcnow()}}})
    out = await resolve_incident(inc, rule, f"Resolved by {who}" + (f": {note}" if note else ""))
    return serialize(out)
