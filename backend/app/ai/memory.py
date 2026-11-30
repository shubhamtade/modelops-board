"""Persistent agent memory: get / add (with dedupe) / prune / extract via LLM."""
from __future__ import annotations

import logging
import re
from typing import Any

from app.ai.llm import LLMError, chat_completion, extract_json
from app.db import get_db, serialize, utcnow

log = logging.getLogger("modelops.ai.memory")

MAX_MEMORIES = 200
KINDS = ("fact", "insight", "preference", "decision")
_STOP = {"the", "a", "an", "is", "are", "was", "were", "to", "of", "and", "or", "in", "on", "for", "it", "that", "this", "with", "as", "be", "by", "at"}


# ---------------------------------------------------------------- pure helpers
def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]+", " ", (text or "").lower())).strip()


def _words(text: str) -> set[str]:
    return {w for w in normalize(text).split() if w not in _STOP}


def similarity(a: str, b: str) -> float:
    """Max of Jaccard and overlap-coefficient on content words (0..1)."""
    wa, wb = _words(a), _words(b)
    if not wa or not wb:
        return 0.0
    inter = len(wa & wb)
    return max(inter / len(wa | wb), inter / min(len(wa), len(wb)) if min(len(wa), len(wb)) >= 4 else 0.0)


def find_duplicate(content: str, existing: list[dict[str, Any]], threshold: float = 0.75) -> dict[str, Any] | None:
    """Return the existing memory doc that is the same as `content` (exact normalized or high word overlap)."""
    norm = normalize(content)
    best, best_s = None, 0.0
    for m in existing:
        if normalize(m.get("content", "")) == norm:
            return m
        s = similarity(content, m.get("content", ""))
        if s > best_s:
            best, best_s = m, s
    return best if best_s >= threshold else None


def clean_memory_candidates(raw: Any, limit: int = 3) -> list[dict[str, Any]]:
    """Normalize LLM output (list, or {"memories": [...]}) into [{content, kind, importance}]."""
    if isinstance(raw, dict):
        raw = raw.get("memories") or raw.get("items") or []
    if not isinstance(raw, list):
        return []
    out: list[dict[str, Any]] = []
    for it in raw:
        if isinstance(it, str):
            it = {"content": it}
        if not isinstance(it, dict):
            continue
        content = str(it.get("content") or "").strip()
        if len(content) < 8:
            continue
        kind = str(it.get("kind") or "fact").lower()
        try:
            imp = int(it.get("importance", 3))
        except (TypeError, ValueError):
            imp = 3
        out.append({"content": content[:500], "kind": kind if kind in KINDS else "fact", "importance": max(1, min(5, imp))})
        if len(out) >= limit:
            break
    return out


def select_prune(memories: list[dict[str, Any]], cap: int = MAX_MEMORIES) -> list[Any]:
    """IDs to delete so that at most `cap` remain: lowest importance first, then oldest updated_at."""
    if len(memories) <= cap:
        return []
    ordered = sorted(memories, key=lambda m: (m.get("importance", 3), m.get("updated_at") or m.get("created_at") or 0))
    return [m["_id"] for m in ordered[: len(memories) - cap]]


# ---------------------------------------------------------------- DB operations
async def get_memories(agent_key: str, limit: int = 15) -> list[dict[str, Any]]:
    """Top memories by importance then recency (raw docs)."""
    cur = get_db().agent_memories.find({"agent_key": agent_key}).sort([("importance", -1), ("updated_at", -1)]).limit(limit)
    return [d async for d in cur]


def format_memories(mems: list[dict[str, Any]]) -> str:
    if not mems:
        return "(no memories yet)"
    return "\n".join(f"- [{m.get('kind', 'fact')}, importance {m.get('importance', 3)}] {m['content']}" for m in mems)


async def add_memory(
    agent_key: str, content: str, kind: str = "fact", importance: int = 3, session_id: str | None = None
) -> tuple[dict[str, Any], bool]:
    """Insert, or bump an existing near-duplicate. Returns (doc, created)."""
    db = get_db()
    now = utcnow()
    existing = [d async for d in db.agent_memories.find({"agent_key": agent_key}).limit(1000)]
    dup = find_duplicate(content, existing)
    if dup:
        upd: dict[str, Any] = {"$inc": {"hits": 1}, "$set": {"updated_at": now}}
        if importance > dup.get("importance", 3):
            upd["$set"]["importance"] = min(5, importance)
        await db.agent_memories.update_one({"_id": dup["_id"]}, upd)
        return (await db.agent_memories.find_one({"_id": dup["_id"]})) or dup, False
    doc = {
        "agent_key": agent_key,
        "content": content.strip(),
        "kind": kind if kind in KINDS else "fact",
        "importance": max(1, min(5, int(importance))),
        "source_session_id": session_id,
        "hits": 1,
        "created_at": now,
        "updated_at": now,
    }
    res = await db.agent_memories.insert_one(doc)
    doc["_id"] = res.inserted_id
    await prune_memories(agent_key)
    return doc, True


async def prune_memories(agent_key: str, cap: int = MAX_MEMORIES) -> int:
    db = get_db()
    mems = [d async for d in db.agent_memories.find({"agent_key": agent_key}, {"importance": 1, "updated_at": 1, "created_at": 1})]
    ids = select_prune(mems, cap)
    if ids:
        await db.agent_memories.delete_many({"_id": {"$in": ids}})
    return len(ids)


EXTRACT_PROMPT = """You maintain the long-term memory of {name} ({role}) on the ModelOps Board AI team.
Below is the latest exchange. Extract 0 to 3 DURABLE memories worth remembering for future conversations: stable facts about the
user, their models/setup, decisions made, preferences, or non-obvious insights. Skip small talk, anything already obvious from the
project docs, and anything ephemeral (like a metric value that will change in minutes).

Already remembered (do not repeat):
{existing}

USER SAID:
{user}

{name} ANSWERED:
{answer}

Reply with ONLY a JSON array (possibly empty []) of objects:
[{{"content": "<one self-contained sentence>", "kind": "fact|insight|preference|decision", "importance": 1-5}}]"""


async def extract_memories(agent: dict[str, Any], user_text: str, answer: str, existing: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One LLM call -> candidate memories (not yet saved). Raises LLMError."""
    prompt = EXTRACT_PROMPT.format(
        name=agent["name"], role=agent["role"], existing=format_memories(existing[:25]), user=user_text[:1500], answer=answer[:2500]
    )
    reply = await chat_completion(
        [{"role": "system", "content": "You extract concise long-term memories. Output JSON only."}, {"role": "user", "content": prompt}],
        temperature=0.1, max_tokens=500, json_mode=True,
    )
    return clean_memory_candidates(extract_json(reply, default=[]))


async def update_agent_memory(agent: dict[str, Any], user_text: str, answer: str, session_id: str) -> list[dict[str, Any]]:
    """Extract + dedupe-save memories for one agent. Never raises (memory is best-effort). Returns [{agent_key, content}] added."""
    try:
        existing = await get_memories(agent["key"], 25)
        cands = await extract_memories(agent, user_text, answer, existing)
    except LLMError as exc:
        log.warning("memory extraction failed for %s: %s", agent["key"], exc)
        return []
    except Exception:  # noqa: BLE001
        log.exception("memory extraction crashed for %s", agent["key"])
        return []
    added = []
    for c in cands:
        try:
            _, created = await add_memory(agent["key"], c["content"], c["kind"], c["importance"], session_id)
            if created:
                added.append({"agent_key": agent["key"], "content": c["content"]})
        except Exception:  # noqa: BLE001
            log.exception("saving memory failed")
    return added


async def memory_counts() -> dict[str, int]:
    out: dict[str, int] = {}
    async for row in get_db().agent_memories.aggregate([{"$group": {"_id": "$agent_key", "n": {"$sum": 1}}}]):
        out[row["_id"]] = row["n"]
    return out


def memory_out(doc: dict[str, Any]) -> dict[str, Any]:
    return serialize(doc)  # type: ignore[return-value]
