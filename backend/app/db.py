"""MongoDB access (motor). Import `get_db()` anywhere; collections are accessed as db.<name>.

Collections:
  users, models, versions, deployments, request_events, health_checks, custom_metrics,
  alert_rules, incidents, channels, notifications, api_keys, audit_log,
  settings, agents, agent_memories, chat_sessions, chat_messages
"""
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from app.core.config import settings

_client: AsyncIOMotorClient | None = None


def get_client() -> AsyncIOMotorClient:
    global _client
    if _client is None:
        _client = AsyncIOMotorClient(settings.MONGODB_URL, tz_aware=True)
    return _client


def get_db() -> AsyncIOMotorDatabase:
    return get_client()[settings.MONGODB_DB]


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def oid(value: str) -> ObjectId:
    """Parse a string id; raises 404-friendly ValueError if invalid."""
    try:
        return ObjectId(value)
    except Exception as exc:  # noqa: BLE001
        raise ValueError(f"invalid id: {value}") from exc


def serialize(doc: dict[str, Any] | None) -> dict[str, Any] | None:
    """Convert a Mongo doc to JSON-safe dict: _id -> id (str), ObjectIds -> str, datetimes -> ISO (UTC, 'Z')."""
    if doc is None:
        return None

    def conv(v: Any) -> Any:
        if isinstance(v, ObjectId):
            return str(v)
        if isinstance(v, datetime):
            if v.tzinfo is None:
                v = v.replace(tzinfo=timezone.utc)
            return v.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
        if isinstance(v, dict):
            return {k: conv(x) for k, x in v.items()}
        if isinstance(v, list):
            return [conv(x) for x in v]
        return v

    out = {k: conv(v) for k, v in doc.items() if k != "_id"}
    if "_id" in doc:
        out["id"] = str(doc["_id"])
    out.pop("password_hash", None)
    out.pop("key_hash", None)
    return out


async def ensure_indexes() -> None:
    db = get_db()
    ttl = settings.RAW_RETENTION_DAYS * 86400
    await db.users.create_index("email", unique=True)
    await db.models.create_index("slug", unique=True)
    await db.versions.create_index([("model_id", 1), ("version", 1)], unique=True)
    await db.deployments.create_index([("model_id", 1), ("deployed_at", -1)])
    await db.request_events.create_index([("model_id", 1), ("ts", -1)])
    await db.request_events.create_index("ts", expireAfterSeconds=ttl)
    await db.health_checks.create_index([("model_id", 1), ("ts", -1)])
    await db.health_checks.create_index("ts", expireAfterSeconds=30 * 86400)
    await db.custom_metrics.create_index([("model_id", 1), ("name", 1), ("ts", -1)])
    await db.custom_metrics.create_index("ts", expireAfterSeconds=ttl)
    await db.incidents.create_index([("status", 1), ("opened_at", -1)])
    await db.api_keys.create_index("key_hash", unique=True)
    await db.agent_memories.create_index([("agent_key", 1), ("updated_at", -1)])
    await db.chat_messages.create_index([("session_id", 1), ("created_at", 1)])
    await db.chat_sessions.create_index("updated_at")
