"""AI Team REST endpoints: LLM settings, agents + memories, chat sessions/messages."""
from __future__ import annotations

import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.ai import llm, memory
from app.ai.agents import get_agent, list_agents
from app.ai.orchestrator import handle_message
from app.core.security import require_role
from app.db import get_db, oid, serialize, utcnow

router = APIRouter(tags=["ai"])


# ---------------------------------------------------------------- schemas
class LLMSettingsIn(BaseModel):
    provider: str = Field(min_length=1, max_length=40)
    base_url: str = Field(min_length=1, max_length=500)
    model: str = Field(min_length=1, max_length=200)
    api_key: str | None = None
    temperature: float | None = Field(default=None, ge=0, le=2)
    max_tokens: int | None = Field(default=None, ge=16, le=32000)


class MemoryIn(BaseModel):
    content: str = Field(min_length=3, max_length=1000)
    kind: str = "fact"
    importance: int = Field(default=3, ge=1, le=5)


class SessionIn(BaseModel):
    title: str | None = None


class TitleIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)


class MessageIn(BaseModel):
    content: str = Field(min_length=1, max_length=8000)


def _oid_or_404(value: str, what: str):
    try:
        return oid(value)
    except ValueError:
        raise HTTPException(404, f"{what} not found")


# ---------------------------------------------------------------- LLM settings
@router.get("/settings/llm")
async def get_llm_settings(_: dict = Depends(require_role("viewer"))):
    return llm.public_settings(await llm.load_settings())


@router.put("/settings/llm")
async def put_llm_settings(body: LLMSettingsIn, _: dict = Depends(require_role("admin"))):
    if not body.base_url.strip().lower().startswith(("http://", "https://")):
        raise HTTPException(422, "base_url must start with http:// or https://")
    cfg = await llm.save_settings(body.model_dump())
    return llm.public_settings(cfg)


@router.post("/settings/llm/test")
async def test_llm(_: dict = Depends(require_role("admin"))):
    t0 = time.perf_counter()
    try:
        reply = await llm.chat_completion(
            [{"role": "user", "content": "Reply with the single word: pong"}], temperature=0, max_tokens=64
        )
        return {"ok": True, "reply": reply[:200], "latency_ms": int((time.perf_counter() - t0) * 1000)}
    except llm.LLMError as exc:
        return {"ok": False, "error": str(exc), "latency_ms": int((time.perf_counter() - t0) * 1000)}


@router.get("/settings/llm/models")
async def llm_models(_: dict = Depends(require_role("viewer"))):
    try:
        return {"models": await llm.list_models()}
    except llm.LLMError as exc:
        return {"models": [], "error": str(exc)}


# ---------------------------------------------------------------- agents + memories
def _agent_out(a: dict[str, Any], counts: dict[str, int], with_prompt: bool = False) -> dict[str, Any]:
    out = {k: a.get(k) for k in ("key", "name", "role", "description", "specialty")}
    out["id"] = str(a["_id"])
    out["is_lead"] = bool(a.get("is_lead"))
    out["memory_count"] = counts.get(a["key"], 0)
    if with_prompt:
        out["system_prompt"] = a.get("system_prompt", "")
    return out


@router.get("/agents")
async def get_agents(_: dict = Depends(require_role("viewer"))):
    counts = await memory.memory_counts()
    return [_agent_out(a, counts) for a in await list_agents()]


async def _agent_or_404(key: str) -> dict[str, Any]:
    a = await get_agent(key)
    if not a:
        raise HTTPException(404, "agent not found")
    return a


@router.get("/agents/{key}")
async def get_agent_detail(key: str, _: dict = Depends(require_role("viewer"))):
    a = await _agent_or_404(key)
    return _agent_out(a, await memory.memory_counts(), with_prompt=True)


@router.get("/agents/{key}/memories")
async def get_agent_memories(key: str, _: dict = Depends(require_role("viewer"))):
    await _agent_or_404(key)
    cur = get_db().agent_memories.find({"agent_key": key}).sort([("importance", -1), ("updated_at", -1)]).limit(500)
    return [serialize(d) async for d in cur]


@router.post("/agents/{key}/memories")
async def add_agent_memory(key: str, body: MemoryIn, _: dict = Depends(require_role("viewer"))):
    await _agent_or_404(key)
    doc, _created = await memory.add_memory(key, body.content, body.kind, body.importance, None)
    return serialize(doc)


@router.delete("/agents/{key}/memories/{memory_id}")
async def delete_agent_memory(key: str, memory_id: str, _: dict = Depends(require_role("viewer"))):
    res = await get_db().agent_memories.delete_one({"_id": _oid_or_404(memory_id, "memory"), "agent_key": key})
    if res.deleted_count == 0:
        raise HTTPException(404, "memory not found")
    return {"ok": True}


# ---------------------------------------------------------------- chat sessions
def _session_out(d: dict[str, Any]) -> dict[str, Any]:
    out = serialize(d) or {}
    out.pop("summary_upto", None)
    return out


@router.get("/chat/sessions")
async def list_sessions(_: dict = Depends(require_role("viewer"))):
    cur = get_db().chat_sessions.find({}).sort("updated_at", -1).limit(200)
    return [_session_out(d) async for d in cur]


@router.post("/chat/sessions")
async def create_session(body: SessionIn | None = None, user: dict = Depends(require_role("viewer"))):
    now = utcnow()
    title = ((body.title if body else None) or "").strip() or "New chat"
    doc = {"title": title, "summary": "", "user_id": str(user["_id"]) if user.get("_id") else None,
           "message_count": 0, "created_at": now, "updated_at": now}
    res = await get_db().chat_sessions.insert_one(doc)
    doc["_id"] = res.inserted_id
    return _session_out(doc)


async def _session_or_404(session_id: str) -> dict[str, Any]:
    d = await get_db().chat_sessions.find_one({"_id": _oid_or_404(session_id, "session")})
    if not d:
        raise HTTPException(404, "session not found")
    return d


@router.patch("/chat/sessions/{session_id}")
async def rename_session(session_id: str, body: TitleIn, _: dict = Depends(require_role("viewer"))):
    await _session_or_404(session_id)
    await get_db().chat_sessions.update_one({"_id": oid(session_id)}, {"$set": {"title": body.title.strip()}})
    return _session_out(await _session_or_404(session_id))


@router.delete("/chat/sessions/{session_id}")
async def delete_session(session_id: str, _: dict = Depends(require_role("viewer"))):
    await _session_or_404(session_id)
    db = get_db()
    await db.chat_messages.delete_many({"session_id": session_id})
    await db.chat_sessions.delete_one({"_id": oid(session_id)})
    return {"ok": True}


@router.get("/chat/sessions/{session_id}/messages")
async def get_messages(session_id: str, _: dict = Depends(require_role("viewer"))):
    await _session_or_404(session_id)
    cur = get_db().chat_messages.find({"session_id": session_id}).sort([("created_at", 1), ("_id", 1)]).limit(1000)
    return [serialize(d) async for d in cur]


@router.post("/chat/sessions/{session_id}/messages")
async def post_message(session_id: str, body: MessageIn, user: dict = Depends(require_role("viewer"))):
    await _session_or_404(session_id)
    content = body.content.strip()
    if not content:
        raise HTTPException(422, "content is empty")
    return await handle_message(session_id, content, str(user["_id"]) if user.get("_id") else None)
