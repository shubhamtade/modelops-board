"""Notification channels. Failures are logged, never raised."""
import asyncio
import logging
import os
import smtplib
from email.message import EmailMessage
from typing import Any

import httpx

from app.db import serialize

log = logging.getLogger("modelops.notify")


def format_text(incident: dict, event: str) -> str:
    sev = str(incident.get("severity", "")).upper()
    head = {"opened": "ALERT", "resolved": "RESOLVED", "reminder": "STILL FIRING", "test": "TEST"}.get(event, event.upper())
    return (
        f"[{head}] {incident.get('rule_name')} on {incident.get('model_name')} ({sev}) - "
        f"{incident.get('metric')} threshold {incident.get('threshold')}, last value {incident.get('last_value')}"
    )


def _send_email(cfg: dict, subject: str, body: str) -> None:
    host = os.environ.get("SMTP_HOST")
    if not host:
        log.info("EMAIL (SMTP not configured) to=%s subject=%s", cfg.get("to"), subject)
        return
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = subject, os.environ.get("SMTP_FROM", "modelops@localhost"), cfg.get("to", "")
    msg.set_content(body)
    with smtplib.SMTP(host, int(os.environ.get("SMTP_PORT", "25")), timeout=10) as s:
        if os.environ.get("SMTP_USER"):
            s.starttls()
            s.login(os.environ["SMTP_USER"], os.environ.get("SMTP_PASSWORD", ""))
        s.send_message(msg)


async def send(channel: dict, incident: dict, event: str) -> dict[str, Any]:
    """Send one notification. Returns {ok, error?}."""
    cfg = channel.get("config", {}) or {}
    text = format_text(incident, event)
    try:
        t = channel.get("type")
        if t in ("slack", "webhook", "telegram"):
            async with httpx.AsyncClient(timeout=10) as c:
                if t == "slack":
                    r = await c.post(cfg["url"], json={"text": text})
                elif t == "webhook":
                    r = await c.post(cfg["url"], json={"event": event, "text": text, "incident": serialize(incident)})
                else:
                    r = await c.post(
                        f"https://api.telegram.org/bot{cfg['bot_token']}/sendMessage",
                        json={"chat_id": cfg["chat_id"], "text": text},
                    )
                if r.status_code >= 400:
                    return {"ok": False, "error": f"HTTP {r.status_code}: {r.text[:120]}"}
        elif t == "email":
            await asyncio.to_thread(_send_email, cfg, text[:100], text)
        else:
            return {"ok": False, "error": f"unknown channel type {t}"}
        return {"ok": True}
    except Exception as exc:  # noqa: BLE001
        log.warning("notify via %s failed: %s", channel.get("name"), exc)
        return {"ok": False, "error": str(exc)[:200] or type(exc).__name__}


async def notify_all(channels: list[dict], incident: dict, event: str) -> None:
    for ch in channels:
        if ch.get("enabled", True):
            await send(ch, incident, event)


def mask_config(cfg: dict) -> dict:
    out = {}
    for k, v in (cfg or {}).items():
        if isinstance(v, str) and k in ("url", "bot_token"):
            out[k] = (v[:24] + "…" + v[-4:]) if len(v) > 32 else "…" + v[-4:]
        else:
            out[k] = v
    return out
