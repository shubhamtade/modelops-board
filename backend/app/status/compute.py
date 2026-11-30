"""Status computation loop (every STATUS_INTERVAL_S)."""
import asyncio
import logging
from datetime import timedelta
from typing import Any

from app.core.config import settings
from app.db import get_db, utcnow
from app.queries import fetch_events, summarize
from app.ws import broadcast

log = logging.getLogger("modelops.status")

# last-run time of each background worker (read by /system/health)
WORKER_HEARTBEATS: dict[str, Any] = {"health": None, "status": None, "alerts": None}


def decide_status(model: dict, s2: dict, s5: dict) -> tuple[str, str]:
    """Pure function: (status, reason) from the model doc and 2-min / 5-min summaries."""
    if model.get("maintenance"):
        return "maintenance", "Maintenance mode"
    cf = model.get("consecutive_failures", 0) or 0
    if cf >= 3:
        return "down", f"{cf} consecutive health check failures"
    if s2["requests"] >= 10 and (s2["error_rate"] or 0) > 5:
        return "down", f"Error rate {s2['error_rate']}% over last 2 min"
    if s5["requests"] >= 10:
        er = s5["error_rate"] or 0
        if 1 <= er <= 5:
            return "degraded", f"Error rate {er}% over last 5 min"
        target = model.get("latency_target_ms") or 500
        if s5["p95"] is not None and s5["p95"] > target:
            return "degraded", f"p95 {s5['p95']}ms above target {target}ms"
    if not model.get("health_url") and s2["requests"] == 0:
        return "unknown", "No health URL and no recent traffic"
    return "healthy", "All checks passing"


async def compute_once() -> None:
    db = get_db()
    now = utcnow()
    async for m in db.models.find({"archived": {"$ne": True}}):
        mid = str(m["_id"])
        ev = await fetch_events(mid, now - timedelta(minutes=5))
        e2 = [e for e in ev if e[0] >= now - timedelta(minutes=2)]
        status, reason = decide_status(m, summarize(e2, 120), summarize(ev, 300))
        prev = m.get("status", "unknown")
        if status != prev:
            await db.models.update_one(
                {"_id": m["_id"]},
                {"$set": {"status": status, "status_changed_at": now, "status_reason": reason}},
            )
            await broadcast("status_change", {"slug": m["slug"], "name": m["name"], "status": status, "previous": prev, "reason": reason})
        elif reason != m.get("status_reason"):
            await db.models.update_one({"_id": m["_id"]}, {"$set": {"status_reason": reason}})


async def status_loop() -> None:
    while True:
        try:
            await compute_once()
            WORKER_HEARTBEATS["status"] = utcnow()
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            log.exception("status loop iteration failed")
        await asyncio.sleep(settings.STATUS_INTERVAL_S)
