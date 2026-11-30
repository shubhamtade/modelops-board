from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.security import create_access_token, get_current_user, verify_password
from app.db import get_db, serialize

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginIn(BaseModel):
    email: str
    password: str


def _user_out(u: dict) -> dict:
    return {"id": str(u["_id"]), "name": u.get("name"), "email": u["email"], "role": u.get("role", "viewer")}


@router.post("/login")
async def login(body: LoginIn):
    user = await get_db().users.find_one({"email": body.email.strip().lower()})
    if not user or not user.get("is_active", True) or not verify_password(body.password, user.get("password_hash", "")):
        raise HTTPException(401, "Invalid email or password")
    return {"access_token": create_access_token(str(user["_id"]), user["role"]), "token_type": "bearer", "user": _user_out(user)}


@router.get("/me")
async def me(user: dict = Depends(get_current_user)):
    return _user_out(user)
