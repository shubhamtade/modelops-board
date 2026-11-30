from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from app.api.v1.models import create_model_with_rules, new_model_doc, record_deployment
from app.core.security import require_api_key
from app.db import get_db, utcnow

router = APIRouter(prefix="/ingest", tags=["ingest"])

MAX_EVENTS = 5000


def parse_ts(v: Any) -> datetime | None:
    """Accepts ISO strings or epoch seconds/ms. Returns aware UTC datetime or None if unparsable."""
    if v is None:
        return utcnow()
    try:
        if isinstance(v, (int, float)):
            return datetime.fromtimestamp(v / 1000 if v > 1e11 else v, tz=timezone.utc)
        dt = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except Exception:  # noqa: BLE001
        return None


async def ensure_model(slug: str) -> dict:
    db = get_db()
    m = await db.models.find_one({"slug": slug})
    if m:
        if m.get("archived"):
            await db.models.update_one({"_id": m["_id"]}, {"$set": {"archived": False}})
            m["archived"] = False
        return m
    doc = new_model_doc(slug, slug)
    try:
        await create_model_with_rules(doc)
    except DuplicateKeyError:
        return await db.models.find_one({"slug": slug})
    return doc


class EventIn(BaseModel):
    ts: Any = None
    latency_ms: float
    status_code: int | None = None
    is_error: bool | None = None
    endpoint: str | None = None


class RequestsIn(BaseModel):
    model: str
    version: str | None = None
    events: list[EventIn] = Field(default_factory=list)


@router.post("/requests", status_code=202)
async def ingest_requests(body: RequestsIn, key: dict = Depends(require_api_key)):
    if len(body.events) > MAX_EVENTS:
        raise HTTPException(413, f"Max {MAX_EVENTS} events per request")
    m = await ensure_model(body.model)
    mid = str(m["_id"])
    now = utcnow()
    version = body.version or m.get("live_version")
    docs = []
    for e in body.events:
        ts = parse_ts(e.ts)
        if ts is None or ts > now + timedelta(minutes=5) or ts < now - timedelta(days=1):
            continue
        code = e.status_code if e.status_code is not None else 200
        docs.append({
            "ts": ts, "model_id": mid, "version": version, "latency_ms": float(e.latency_ms), "status_code": code,
            "is_error": e.is_error if e.is_error is not None else code >= 500, "endpoint": e.endpoint or "/predict",
        })
    if docs:
        await get_db().request_events.insert_many(docs, ordered=False)
    await get_db().models.update_one({"_id": m["_id"]}, {"$set": {"last_seen_at": now}})
    if body.version and body.version != m.get("live_version"):
        await record_deployment(m, body.version, source="sdk", deployed_by=f"api-key:{key.get('name')}")
    return {"accepted": len(docs)}


class HeartbeatIn(BaseModel):
    model: str
    version: str | None = None


@router.post("/heartbeat")
async def heartbeat(body: HeartbeatIn, key: dict = Depends(require_api_key)):
    m = await ensure_model(body.model)
    await get_db().models.update_one({"_id": m["_id"]}, {"$set": {"last_seen_at": utcnow()}})
    if body.version and body.version != m.get("live_version"):
        await record_deployment(m, body.version, source="sdk", deployed_by=f"api-key:{key.get('name')}")
    return {"ok": True}


class PointIn(BaseModel):
    ts: Any = None
    name: str
    value: float


class CustomIn(BaseModel):
    model: str
    points: list[PointIn] = Field(default_factory=list)


@router.post("/custom", status_code=202)
async def ingest_custom(body: CustomIn, _: dict = Depends(require_api_key)):
    if len(body.points) > MAX_EVENTS:
        raise HTTPException(413, f"Max {MAX_EVENTS} points per request")
    m = await ensure_model(body.model)
    mid = str(m["_id"])
    docs = []
    for p in body.points:
        ts = parse_ts(p.ts)
        if ts is not None:
            docs.append({"ts": ts, "model_id": mid, "name": p.name, "value": p.value})
    if docs:
        await get_db().custom_metrics.insert_many(docs, ordered=False)
    return {"accepted": len(docs)}
