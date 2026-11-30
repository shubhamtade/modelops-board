from datetime import timedelta

from fastapi import APIRouter, Depends

from app.api.v1.models import model_out
from app.core.security import require_role
from app.db import get_db, utcnow
from app.queries import bucket_series, fetch_events, summarize, uptime_pct

router = APIRouter(tags=["overview"])


@router.get("/overview")
async def overview(_: dict = Depends(require_role("viewer"))):
    db = get_db()
    now = utcnow()
    start = now - timedelta(hours=1)
    docs = await db.models.find({"archived": {"$ne": True}}).sort("name", 1).to_list(1000)
    counts = {"healthy": 0, "degraded": 0, "down": 0, "unknown": 0, "maintenance": 0, "total": len(docs)}
    out = []
    for m in docs:
        mid = str(m["_id"])
        st = m.get("status", "unknown")
        counts[st] = counts.get(st, 0) + 1
        ev = await fetch_events(mid, start)
        s = summarize(ev, 3600)
        series = bucket_series(ev, start, now - timedelta(seconds=1), 60)
        item = model_out(m)
        item["stats"] = {
            "rps": s["rps"],
            "error_rate": s["error_rate"] if s["error_rate"] is not None else 0.0,
            "p95_ms": s["p95"],
            "uptime_24h": await uptime_pct(mid, now - timedelta(hours=24)),
            "requests_1h": s["requests"],
        }
        item["sparkline"] = [{"t": p["t"], "p95": p["p95"]} for p in series]
        out.append(item)
    open_inc = await db.incidents.count_documents({"status": {"$in": ["open", "acked"]}})
    return {"counts": counts, "open_incidents": open_inc, "models": out}
