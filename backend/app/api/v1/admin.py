from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.security import generate_api_key, hash_password, require_role
from app.db import get_db, oid, serialize, utcnow
from app.queries import iso
from app.status.compute import WORKER_HEARTBEATS
from datetime import timedelta

router = APIRouter(tags=["admin"])


def _oid(v: str):
    try:
        return oid(v)
    except ValueError:
        raise HTTPException(404, "Not found")


# ---------- API keys ----------
class KeyIn(BaseModel):
    name: str


@router.get("/api-keys")
async def list_keys(_: dict = Depends(require_role("admin"))):
    docs = await get_db().api_keys.find().sort("created_at", -1).to_list(500)
    out = []
    for d in docs:
        x = serialize(d)
        out.append({"id": x["id"], "name": x.get("name"), "prefix": x.get("prefix"), "created_at": x.get("created_at"),
                    "last_used_at": x.get("last_used_at"), "revoked": bool(d.get("revoked"))})
    return out


@router.post("/api-keys")
async def create_key(body: KeyIn, user: dict = Depends(require_role("admin"))):
    key, prefix, h = generate_api_key()
    doc = {"name": body.name, "prefix": prefix, "key_hash": h, "scope": "all", "created_by": str(user["_id"]), "created_at": utcnow(), "last_used_at": None, "revoked": False}
    res = await get_db().api_keys.insert_one(doc)
    return {"id": str(res.inserted_id), "name": body.name, "prefix": prefix, "key": key, "created_at": serialize(doc)["created_at"]}


@router.delete("/api-keys/{key_id}")
async def revoke_key(key_id: str, _: dict = Depends(require_role("admin"))):
    r = await get_db().api_keys.update_one({"_id": _oid(key_id)}, {"$set": {"revoked": True}})
    if not r.matched_count:
        raise HTTPException(404, "API key not found")
    return {"ok": True}


# ---------- Users ----------
class UserIn(BaseModel):
    name: str
    email: str
    password: str
    role: Literal["admin", "editor", "viewer"] = "viewer"


class UserPatch(BaseModel):
    name: str | None = None
    role: Literal["admin", "editor", "viewer"] | None = None
    is_active: bool | None = None
    password: str | None = None


@router.get("/users")
async def list_users(_: dict = Depends(require_role("admin"))):
    return [serialize(u) for u in await get_db().users.find().sort("created_at", 1).to_list(1000)]


@router.post("/users")
async def create_user(body: UserIn, _: dict = Depends(require_role("admin"))):
    db = get_db()
    email = body.email.strip().lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "Email already exists")
    doc = {"name": body.name, "email": email, "password_hash": hash_password(body.password), "role": body.role, "is_active": True, "created_at": utcnow()}
    res = await db.users.insert_one(doc)
    doc["_id"] = res.inserted_id
    return serialize(doc)


@router.patch("/users/{user_id}")
async def patch_user(user_id: str, body: UserPatch, me: dict = Depends(require_role("admin"))):
    db = get_db()
    uid = _oid(user_id)
    upd = body.model_dump(exclude_none=True)
    if "password" in upd:
        upd["password_hash"] = hash_password(upd.pop("password"))
    if uid == me["_id"] and (upd.get("is_active") is False or (upd.get("role") and upd["role"] != "admin")):
        raise HTTPException(400, "You cannot demote or deactivate yourself")
    if upd:
        r = await db.users.update_one({"_id": uid}, {"$set": upd})
        if not r.matched_count:
            raise HTTPException(404, "User not found")
    user = await db.users.find_one({"_id": uid})
    if not user:
        raise HTTPException(404, "User not found")
    return serialize(user)


# ---------- System health (public) ----------
@router.get("/system/health")
async def system_health():
    db = get_db()
    try:
        await db.command("ping")
        db_ok = True
        n_models = await db.models.count_documents({"archived": {"$ne": True}})
        ev = await db.request_events.count_documents({"ts": {"$gte": utcnow() - timedelta(minutes=5)}})
    except Exception:  # noqa: BLE001
        db_ok, n_models, ev = False, 0, 0
    workers = {k: (iso(v) if v else None) for k, v in WORKER_HEARTBEATS.items()}
    now = utcnow()
    ok = db_ok and not any(v is not None and (now - v).total_seconds() > 120 for v in WORKER_HEARTBEATS.values())
    return {"status": "ok" if ok else "degraded", "db": db_ok, "models": n_models, "events_last_5m": ev, "workers": workers}
