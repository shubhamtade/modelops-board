"""Auth helpers: password hashing, JWT, role dependencies, ingest API keys."""
import hashlib
import secrets
from datetime import timedelta
from typing import Any

import bcrypt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt

from app.core.config import settings
from app.db import get_db, oid, utcnow

ROLE_LEVEL = {"viewer": 1, "editor": 2, "admin": 3}
bearer = HTTPBearer(auto_error=False)


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:  # noqa: BLE001
        return False


def create_access_token(user_id: str, role: str) -> str:
    exp = utcnow() + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    return jwt.encode({"sub": user_id, "role": role, "exp": exp}, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str) -> dict[str, Any]:
    return jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])


async def get_current_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict[str, Any]:
    """Returns the raw Mongo user doc (with _id). 401 if missing/invalid."""
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    try:
        payload = decode_token(creds.credentials)
        user = await get_db().users.find_one({"_id": oid(payload["sub"])})
    except (JWTError, ValueError, KeyError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")
    if not user or not user.get("is_active", True):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User inactive or not found")
    return user


def require_role(min_role: str):
    """Usage: user = Depends(require_role("editor"))"""

    async def dep(user: dict = Depends(get_current_user)) -> dict:
        if ROLE_LEVEL.get(user.get("role", "viewer"), 0) < ROLE_LEVEL[min_role]:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Requires role {min_role}")
        return user

    return dep


# ---------- Ingest API keys ----------
def generate_api_key() -> tuple[str, str, str]:
    """Returns (full_key, prefix, sha256_hash). Full key is shown once."""
    raw = "mo_live_" + secrets.token_urlsafe(32)
    return raw, raw[:12], hashlib.sha256(raw.encode()).hexdigest()


def hash_api_key(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


async def require_api_key(
    x_api_key: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    """Accepts `X-API-Key: mo_live_...` or `Authorization: Bearer mo_live_...`. Returns api_key doc."""
    key = x_api_key
    if not key and authorization and authorization.lower().startswith("bearer "):
        key = authorization[7:].strip()
    if not key or not key.startswith("mo_"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing API key")
    db = get_db()
    doc = await db.api_keys.find_one({"key_hash": hash_api_key(key), "revoked": {"$ne": True}})
    if not doc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid API key")
    await db.api_keys.update_one({"_id": doc["_id"]}, {"$set": {"last_used_at": utcnow()}})
    return doc


async def require_api_key_or_user(
    x_api_key: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    """For endpoints usable from CI (API key) or the UI (JWT, editor+). Returns {'kind': 'key'|'user', 'doc': ...}."""
    if x_api_key or (authorization and authorization.lower().startswith("bearer mo_")):
        return {"kind": "key", "doc": await require_api_key(x_api_key, authorization)}
    if authorization and authorization.lower().startswith("bearer "):
        user = await get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=authorization[7:].strip()))
        if ROLE_LEVEL.get(user.get("role"), 0) < ROLE_LEVEL["editor"]:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Requires role editor")
        return {"kind": "user", "doc": user}
    raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
