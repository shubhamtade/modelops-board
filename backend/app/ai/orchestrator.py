"""Per-message pipeline: plan -> parallel specialists -> synthesis -> memory update -> summary/title."""
from __future__ import annotations

import asyncio
import logging
from typing import Any

from app.ai import context as ctx
from app.ai import memory as mem
from app.ai.agents import LEAD_KEY, ROSTER_TEXT, SPECIALISTS, get_agent
from app.ai.llm import LLMError, chat_completion, extract_json, load_settings
from app.db import get_db, oid, serialize, utcnow

log = logging.getLogger("modelops.ai.orchestrator")

HISTORY_N = 12
SUMMARY_EVERY = 6
MAX_DELEGATIONS = 3
DEFAULT_TITLES = ("", "new chat", "new conversation")
SPECIALIST_KEYS = {s["key"] for s in SPECIALISTS}


# ---------------------------------------------------------------- pure helpers
def parse_plan(reply: str) -> tuple[list[dict[str, str]], str]:
    """Parse the planning reply -> (delegations [{agent, task}], reason). Defensive; falls back to no delegation."""
    data = extract_json(reply, default=None)
    if isinstance(data, list):
        data = {"delegate": data}
    if not isinstance(data, dict):
        return [], ""
    raw = data.get("delegate") or data.get("delegations") or []
    if isinstance(raw, dict):
        raw = [raw]
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for it in raw if isinstance(raw, list) else []:
        if not isinstance(it, dict):
            continue
        key = str(it.get("agent") or it.get("agent_key") or "").strip()
        task = str(it.get("task") or "").strip()
        if key in SPECIALIST_KEYS and task and key not in seen:
            seen.add(key)
            out.append({"agent": key, "task": task[:800]})
        if len(out) >= MAX_DELEGATIONS:
            break
    return out, str(data.get("reason") or "")[:300]


def fallback_title(text: str) -> str:
    t = " ".join(text.split())
    return (t[:57] + "...") if len(t) > 60 else (t or "New chat")


def _transcript(msgs: list[dict[str, Any]], cap: int = 700) -> str:
    return "\n".join(f"{'User' if m['role'] == 'user' else 'Arjun'}: {m['content'][:cap]}" for m in msgs)


# ---------------------------------------------------------------- DB helpers
async def _recent_messages(session_id: str, n: int = HISTORY_N) -> list[dict[str, Any]]:
    cur = get_db().chat_messages.find(
        {"session_id": session_id, "role": {"$in": ["user", "assistant"]}}
    ).sort([("created_at", -1), ("_id", -1)]).limit(n + 6)
    docs = [d async for d in cur]
    docs = [d for d in docs if not d["content"].startswith("⚠️")][:n]
    docs.reverse()
    return docs


async def _save_message(session_id: str, role: str, content: str, agent_key: str | None = None, agent_name: str | None = None,
                        delegations: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    doc = {
        "session_id": session_id, "role": role, "agent_key": agent_key, "agent_name": agent_name,
        "content": content, "delegations": delegations or [], "created_at": utcnow(),
    }
    res = await get_db().chat_messages.insert_one(doc)
    doc["_id"] = res.inserted_id
    return doc


def _agent_system(agent: dict[str, Any], memories: list[dict[str, Any]], live: str, summary: str = "") -> str:
    parts = [agent["system_prompt"], "=== YOUR MEMORIES (things you learned in earlier conversations) ===\n" + mem.format_memories(memories)]
    if summary:
        parts.append("=== CONVERSATION SUMMARY SO FAR ===\n" + summary)
    parts.append(live)
    return "\n\n".join(parts)


PLAN_PROMPT = """Decide whether to delegate part of this request to your specialists before answering.

Specialists:
{roster}

Delegate ONLY when a specialist's focused analysis of live data or domain expertise would clearly improve the answer
(0 to {maxd} delegations; greetings, small talk and simple questions you can answer yourself need none).
Each task must be a self-contained instruction for that specialist.

{history}User's new message:
{message}

Reply with ONLY a JSON object, no other text:
{{"delegate": [{{"agent": "<one of the specialist keys>", "task": "<what to analyse / answer>"}}], "reason": "<short reason>"}}
Use {{"delegate": [], "reason": "..."}} if no delegation is needed."""


async def _plan(lead: dict[str, Any], lead_mems: list[dict[str, Any]], live: str, summary: str, history: list[dict[str, Any]], message: str, cfg: dict[str, Any]):
    hist = f"Recent conversation:\n{_transcript(history[-6:])}\n\n" if history else ""
    prompt = PLAN_PROMPT.format(roster=ROSTER_TEXT, maxd=MAX_DELEGATIONS, history=hist, message=message)
    reply = await chat_completion(
        [{"role": "system", "content": _agent_system(lead, lead_mems, live, summary)}, {"role": "user", "content": prompt}],
        temperature=0.1, max_tokens=400, json_mode=True, cfg=cfg,
    )
    return parse_plan(reply)


async def _run_specialist(key: str, task: str, message: str, session_id: str, cfg: dict[str, Any]) -> dict[str, Any]:
    agent = await get_agent(key)
    if not agent:
        return {"agent_key": key, "agent_name": key, "task": task, "response": "(specialist not available)", "ok": False}
    mems = await mem.get_memories(key, 12)
    live = await ctx.specialist_context(key)
    user = f"Task from Arjun: {task}\n\n(The user's original message was: {message[:1000]})"
    try:
        text = await chat_completion(
            [{"role": "system", "content": _agent_system(agent, mems, live)}, {"role": "user", "content": user}],
            max_tokens=900, cfg=cfg,
        )
        return {"agent_key": key, "agent_name": agent["name"], "task": task, "response": text, "ok": True}
    except LLMError as exc:
        return {"agent_key": key, "agent_name": agent["name"], "task": task, "response": f"(could not answer: {exc})", "ok": False}


async def _synthesize(lead, lead_mems, live, summary, history, message, delegations, cfg) -> str:
    msgs: list[dict[str, str]] = [{"role": "system", "content": _agent_system(lead, lead_mems, live, summary)}]
    for m in history:
        msgs.append({"role": m["role"], "content": m["content"][:3000]})
    user = message
    if delegations:
        reports = "\n\n".join(f"### {d['agent_name']} ({d['agent_key']}) was asked: {d['task']}\n{d['response']}" for d in delegations)
        user += (
            "\n\n---\nYour specialists reported back (internal; the user can see these as separate messages):\n"
            f"{reports}\n---\nNow write your final answer to the user as Arjun: combine the findings, resolve any disagreement, "
            "and finish with a clear recommendation or next step. Do not just paste the reports."
        )
    msgs.append({"role": "user", "content": user})
    return await chat_completion(msgs, max_tokens=1400, cfg=cfg)


async def _update_summary(session: dict[str, Any], session_id: str, cfg: dict[str, Any]) -> None:
    db = get_db()
    count = session.get("message_count", 0)
    if count - session.get("summary_upto", 0) < SUMMARY_EVERY:
        return
    msgs = await _recent_messages(session_id, SUMMARY_EVERY + 2)
    prompt = (
        "Update the running summary of this conversation between a user and Arjun (tech lead of ModelOps Board). "
        "Keep key facts, decisions, open questions and which models were discussed. Max 150 words, plain text.\n\n"
        f"Previous summary:\n{session.get('summary') or '(none)'}\n\nNew messages:\n{_transcript(msgs, 600)}\n\nUpdated summary:"
    )
    text = await chat_completion([{"role": "user", "content": prompt}], temperature=0.2, max_tokens=300, cfg=cfg)
    await db.chat_sessions.update_one({"_id": oid(session_id)}, {"$set": {"summary": text.strip(), "summary_upto": count}})


async def _make_title(session_id: str, message: str, cfg: dict[str, Any]) -> None:
    text = await chat_completion(
        [{"role": "user", "content": f"Write a title of at most 6 words for a chat that starts with this message. Reply with the title only, no quotes.\n\n{message[:500]}"}],
        temperature=0.2, max_tokens=24, cfg=cfg,
    )
    title = text.strip().strip("\"'`*# ").splitlines()[0][:80] if text.strip() else ""
    if title:
        await get_db().chat_sessions.update_one({"_id": oid(session_id)}, {"$set": {"title": title}})


# ---------------------------------------------------------------- entry point
async def handle_message(session_id: str, content: str, user_id: str | None = None) -> dict[str, Any]:
    """Run the full pipeline. Returns the POST /chat/sessions/{id}/messages response. Never raises LLMError."""
    db = get_db()
    session = await db.chat_sessions.find_one({"_id": oid(session_id)})
    if session is None:
        raise LookupError("session not found")
    first_message = session.get("message_count", 0) == 0 and (session.get("title") or "").strip().lower() in DEFAULT_TITLES
    history = await _recent_messages(session_id)

    user_doc = await _save_message(session_id, "user", content)
    stored: list[dict[str, Any]] = []   # specialist docs
    delegations: list[dict[str, Any]] = []
    memories_added: list[dict[str, Any]] = []
    lead = await get_agent(LEAD_KEY)
    cfg = await load_settings()
    lead_name = (lead or {}).get("name", "Arjun")

    try:
        if lead is None:
            raise LLMError("AI team is not initialised (agents missing) — restart the backend")
        lead_mems = await mem.get_memories(LEAD_KEY, 15)
        live = await ctx.lead_context()
        summary = session.get("summary") or ""

        # (2) planning; parsing is defensive, a malformed plan means "no delegation"
        plan, reason = await _plan(lead, lead_mems, live, summary, history, content, cfg)

        # (3) specialists in parallel
        if plan:
            results = await asyncio.gather(*[_run_specialist(p["agent"], p["task"], content, session_id, cfg) for p in plan])
            for r in results:
                delegations.append({k: r[k] for k in ("agent_key", "agent_name", "task", "response")})
                stored.append(await _save_message(session_id, "specialist", r["response"], r["agent_key"], r["agent_name"]))
            if all(not r["ok"] for r in results):
                log.warning("all specialists failed; lead will answer alone")

        # (4) synthesis
        good = [d for d, r in zip(delegations, results if plan else []) if r["ok"]]
        answer = await _synthesize(lead, lead_mems, live, summary, history, content, good, cfg)
        assistant_doc = await _save_message(session_id, "assistant", answer, LEAD_KEY, lead_name, delegations)
    except LLMError as exc:
        err = (
            f"⚠️ LLM error: {exc}\n\nCheck Settings → AI Model (provider, base URL, model name and API key) "
            "and use the Test button, then try again."
        )
        assistant_doc = await _save_message(session_id, "assistant", err, LEAD_KEY, lead_name, delegations)
        answer = None

    # bookkeeping
    count_inc = 2
    await db.chat_sessions.update_one(
        {"_id": oid(session_id)},
        {"$inc": {"message_count": count_inc}, "$set": {"updated_at": utcnow(), **({"user_id": user_id} if user_id and not session.get("user_id") else {})}},
    )

    if answer is not None:
        # (5) memory update (lead + delegated agents), (6) summary/title -- all best-effort, in parallel
        involved = [(lead, answer)] + [(a, d["response"]) for d in delegations if (a := await get_agent(d["agent_key"])) and not d["response"].startswith("(could not answer")]
        tasks = [mem.update_agent_memory(a, content, ans, session_id) for a, ans in involved]
        fresh = await db.chat_sessions.find_one({"_id": oid(session_id)}) or session

        async def _safe(coro):
            try:
                return await coro
            except LLMError as exc:
                log.warning("post-processing step failed: %s", exc)
            except Exception:  # noqa: BLE001
                log.exception("post-processing step crashed")

        extra = [_safe(_update_summary(fresh, session_id, cfg))]
        if first_message:
            extra.append(_safe(_make_title(session_id, content, cfg)))
        results = await asyncio.gather(*tasks, *extra)
        for r in results[: len(tasks)]:
            memories_added.extend(r or [])

    if first_message:  # guarantee a title even if the LLM titling failed
        await db.chat_sessions.update_one(
            {"_id": oid(session_id), "title": {"$in": list(DEFAULT_TITLES) + ["New chat", "New Chat"]}},
            {"$set": {"title": fallback_title(content)}},
        )

    return {
        "user_message": serialize(user_doc),
        "assistant_message": serialize(assistant_doc),
        "delegations": delegations,
        "memories_added": memories_added,
    }
