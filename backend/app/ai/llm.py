"""OpenAI-compatible LLM client (NVIDIA NIM / Ollama / vLLM / any) + settings helpers + defensive parsing."""
from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any

import httpx

from app.core.config import settings as env
from app.db import get_db

log = logging.getLogger("modelops.ai.llm")

PRESETS: dict[str, dict[str, Any]] = {
    "nvidia": {"base_url": "https://integrate.api.nvidia.com/v1", "model": "meta/llama-3.1-70b-instruct", "needs_key": True},
    "ollama": {"base_url": "http://localhost:11434/v1", "model": "llama3.1", "needs_key": False},
    "vllm": {"base_url": "http://localhost:8001/v1", "model": "meta-llama/Llama-3.1-8B-Instruct", "needs_key": False},
    "openai_compatible": {"base_url": "", "model": "", "needs_key": True},
}


class LLMError(Exception):
    """Readable LLM failure (shown to the user)."""


# ---------------------------------------------------------------- settings
def _env_defaults() -> dict[str, Any]:
    return {
        "provider": env.LLM_PROVIDER,
        "base_url": env.LLM_BASE_URL,
        "model": env.LLM_MODEL,
        "api_key": env.LLM_API_KEY,
        "temperature": 0.4,
        "max_tokens": 1500,
    }


async def load_settings() -> dict[str, Any]:
    """Mongo settings doc `_id:'llm'` merged over env defaults. Includes the raw api_key."""
    cfg = _env_defaults()
    doc = await get_db().settings.find_one({"_id": "llm"})
    if doc:
        for k in ("provider", "base_url", "model", "temperature", "max_tokens"):
            if doc.get(k) not in (None, ""):
                cfg[k] = doc[k]
        # A saved doc owns the key: an explicit clear must not fall back to the env key.
        cfg["api_key"] = doc.get("api_key", "")
    cfg["base_url"] = (cfg.get("base_url") or "").rstrip("/")
    return cfg


async def save_settings(data: dict[str, Any]) -> dict[str, Any]:
    """Upsert settings. api_key: None/'' keep existing, '__clear__' remove."""
    db = get_db()
    existing = await db.settings.find_one({"_id": "llm"})
    api_key = data.get("api_key")
    if api_key == "__clear__":
        key = ""
    elif api_key:
        key = api_key.strip()
    elif existing is not None:
        key = existing.get("api_key", "")
    else:
        key = env.LLM_API_KEY  # first save: keep using the env key if there is one
    existing = existing or {}
    doc = {
        "provider": data["provider"],
        "base_url": data["base_url"].strip().rstrip("/"),
        "model": data["model"].strip(),
        "api_key": key,
        "temperature": float(data["temperature"]) if data.get("temperature") is not None else existing.get("temperature", 0.4),
        "max_tokens": int(data["max_tokens"]) if data.get("max_tokens") is not None else existing.get("max_tokens", 1500),
    }
    await db.settings.update_one({"_id": "llm"}, {"$set": doc}, upsert=True)
    return await load_settings()


def mask_key(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 10:
        return "…" + key[-2:]
    return f"{key[:6]}…{key[-4:]}"


def public_settings(cfg: dict[str, Any]) -> dict[str, Any]:
    key = cfg.get("api_key") or ""
    return {
        "provider": cfg["provider"],
        "base_url": cfg["base_url"],
        "model": cfg["model"],
        "temperature": cfg["temperature"],
        "max_tokens": cfg["max_tokens"],
        "api_key_set": bool(key),
        "api_key_masked": mask_key(key),
        "presets": PRESETS,
    }


# ---------------------------------------------------------------- parsing helpers (pure)
_THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_FENCE_RE = re.compile(r"```(?:json|JSON)?\s*(.*?)```", re.DOTALL)


def strip_think(text: str) -> str:
    """Remove <think>...</think> blocks, an orphan closing tag prefix, and a dangling unclosed <think>."""
    if not text:
        return ""
    out = _THINK_RE.sub("", text)
    low = out.lower()
    if "</think>" in low:  # reasoning without an opening tag
        out = out[low.rfind("</think>") + len("</think>"):]
    elif "<think>" in low:  # truncated reasoning, never closed
        out = out[: low.find("<think>")]
    return out.strip()


def _scan_block(text: str, open_ch: str, close_ch: str) -> tuple[int, str] | None:
    """First balanced open..close block (string-aware) that parses as JSON -> (position, text)."""
    start = text.find(open_ch)
    while start != -1:
        depth, in_str, esc = 0, False, False
        for i in range(start, len(text)):
            c = text[i]
            if in_str:
                if esc:
                    esc = False
                elif c == "\\":
                    esc = True
                elif c == '"':
                    in_str = False
                continue
            if c == '"':
                in_str = True
            elif c == open_ch:
                depth += 1
            elif c == close_ch:
                depth -= 1
                if depth == 0:
                    cand = text[start : i + 1]
                    try:
                        json.loads(cand)
                        return start, cand
                    except ValueError:
                        break
        start = text.find(open_ch, start + 1)
    return None


def extract_json(text: str, default: Any = None) -> Any:
    """Defensively pull the first JSON object/array out of an LLM reply (fences, prose, <think> tolerated)."""
    if not text:
        return default
    text = strip_think(text)
    candidates = [m.strip() for m in _FENCE_RE.findall(text)] + [text]
    for cand in candidates:
        try:
            return json.loads(cand.strip())
        except ValueError:
            pass
        found = [b for b in (_scan_block(cand, "{", "}"), _scan_block(cand, "[", "]")) if b]
        if found:
            return json.loads(min(found)[1])
    return default


# ---------------------------------------------------------------- HTTP
def _headers(cfg: dict[str, Any]) -> dict[str, str]:
    h = {"Content-Type": "application/json"}
    if cfg.get("api_key"):
        h["Authorization"] = f"Bearer {cfg['api_key']}"
    return h


def _snippet(resp: httpx.Response) -> str:
    try:
        j = resp.json()
        if isinstance(j, dict):
            err = j.get("error")
            msg = err.get("message") if isinstance(err, dict) else (err or j.get("detail") or j.get("message"))
            if msg:
                return str(msg)[:300]
    except Exception:  # noqa: BLE001
        pass
    return (resp.text or "")[:300]


def _http_error(resp: httpx.Response, cfg: dict[str, Any]) -> LLMError:
    code = resp.status_code
    detail = _snippet(resp)
    if code in (401, 403):
        return LLMError(f"invalid API key or access denied (HTTP {code}) at {cfg['base_url']}. {detail}".strip())
    if code == 404:
        return LLMError(f"endpoint or model not found (HTTP 404) — check base URL and model name '{cfg['model']}'. {detail}".strip())
    if code == 429:
        return LLMError(f"rate limited by the LLM provider (HTTP 429). {detail}".strip())
    if code in (400, 422):
        return LLMError(f"the provider rejected the request (HTTP {code}): {detail}")
    return LLMError(f"LLM provider returned HTTP {code}: {detail}")


def _conn_error(exc: Exception, cfg: dict[str, Any]) -> LLMError:
    base = cfg["base_url"]
    if isinstance(exc, httpx.ConnectError):
        if cfg.get("provider") in ("ollama", "vllm") or "localhost" in base or "127.0.0.1" in base:
            return LLMError(f"cannot reach {base} — is Ollama/vLLM running?")
        return LLMError(f"cannot reach {base} — check your internet connection and base URL")
    if isinstance(exc, httpx.TimeoutException):
        return LLMError(f"request to {base} timed out — the model may be loading or overloaded")
    return LLMError(f"network error talking to {base}: {exc.__class__.__name__}: {exc}")


async def chat_completion(
    messages: list[dict[str, str]],
    *,
    temperature: float | None = None,
    max_tokens: int | None = None,
    json_mode: bool = False,
    cfg: dict[str, Any] | None = None,
) -> str:
    """POST {base_url}/chat/completions. Returns assistant text with <think> stripped. Raises LLMError.

    json_mode only appends a JSON reminder to the last message (response_format is NOT sent because
    NIM/Ollama/vLLM support varies) — callers must parse with extract_json().
    """
    cfg = cfg or await load_settings()
    if not cfg.get("base_url"):
        raise LLMError("no LLM base URL configured")
    if not cfg.get("model"):
        raise LLMError("no LLM model configured")
    if cfg.get("provider") == "nvidia" and not cfg.get("api_key"):
        raise LLMError("no NVIDIA API key configured (set LLM_API_KEY or save one in settings)")
    msgs = [dict(m) for m in messages]
    if json_mode and msgs:
        msgs[-1]["content"] += "\n\nRespond with valid JSON only. No prose, no markdown fences."
    body = {
        "model": cfg["model"],
        "messages": msgs,
        "temperature": temperature if temperature is not None else cfg.get("temperature", 0.4),
        "max_tokens": max_tokens if max_tokens is not None else cfg.get("max_tokens", 1500),
        "stream": False,
    }
    url = f"{cfg['base_url']}/chat/completions"
    resp: httpx.Response | None = None
    async with httpx.AsyncClient(timeout=120.0) as client:
        for attempt in range(2):
            try:
                resp = await client.post(url, json=body, headers=_headers(cfg))
            except httpx.HTTPError as exc:
                raise _conn_error(exc, cfg) from exc
            if resp.status_code in (429, 502, 503) and attempt == 0:
                await asyncio.sleep(1.5)
                continue
            break
    assert resp is not None
    if resp.status_code >= 400:
        raise _http_error(resp, cfg)
    try:
        content = resp.json()["choices"][0]["message"].get("content") or ""
    except (ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
        raise LLMError(f"unexpected response format from {cfg['base_url']} (is it OpenAI-compatible?)") from exc
    content = strip_think(content)
    if not content:
        raise LLMError("the model returned an empty reply")
    return content


async def list_models(cfg: dict[str, Any] | None = None) -> list[str]:
    """GET {base_url}/models -> list of model ids. Raises LLMError."""
    cfg = cfg or await load_settings()
    if not cfg.get("base_url"):
        raise LLMError("no LLM base URL configured")
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(f"{cfg['base_url']}/models", headers=_headers(cfg))
    except httpx.HTTPError as exc:
        raise _conn_error(exc, cfg) from exc
    if resp.status_code >= 400:
        raise _http_error(resp, cfg)
    try:
        data = resp.json()
        items = data.get("data", data.get("models", [])) if isinstance(data, dict) else data
        return sorted({(i.get("id") or i.get("name")) for i in items if isinstance(i, dict) and (i.get("id") or i.get("name"))})
    except (ValueError, AttributeError, TypeError) as exc:
        raise LLMError("unexpected /models response format") from exc
