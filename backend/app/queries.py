"""Shared metric helpers. Percentiles are computed in Python over latencies fetched from Mongo."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Iterable

from fastapi import HTTPException

from app.db import get_db, utcnow

# range -> (window seconds, bucket step seconds)
RANGES: dict[str, tuple[int, int]] = {
    "15m": (900, 30),
    "1h": (3600, 60),
    "6h": (21600, 300),
    "24h": (86400, 900),
    "7d": (604800, 3600),
    "30d": (2592000, 14400),
}


def parse_range(rng: str) -> tuple[datetime, int, int]:
    """Returns (start, step_s, window_s). Raises 400 on unknown range."""
    if rng not in RANGES:
        raise HTTPException(400, f"invalid range '{rng}', expected one of {', '.join(RANGES)}")
    window, step = RANGES[rng]
    return utcnow() - timedelta(seconds=window), step, window


def iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def percentile(values: list[float], p: float) -> float | None:
    """Linear-interpolation percentile (p in 0..100). Accepts unsorted input; None if empty."""
    if not values:
        return None
    s = sorted(values)
    if len(s) == 1:
        return float(s[0])
    k = (len(s) - 1) * p / 100.0
    lo = int(k)
    hi = min(lo + 1, len(s) - 1)
    return float(s[lo] + (s[hi] - s[lo]) * (k - lo))


def _r(v: float | None, nd: int = 1) -> float | None:
    return None if v is None else round(v, nd)


def summarize(events: Iterable[tuple[datetime, float, bool]], window_s: float) -> dict[str, Any]:
    """events: (ts, latency_ms, is_error). Returns requests/errors/error_rate/rps/p50/p95/p99/avg_ms."""
    lat: list[float] = []
    errors = 0
    n = 0
    for _ts, l, e in events:
        n += 1
        if e:
            errors += 1
        if l is not None:
            lat.append(float(l))
    return {
        "requests": n,
        "errors": errors,
        "error_rate": _r(errors * 100.0 / n, 2) if n else None,
        "rps": round(n / window_s, 3) if window_s > 0 else 0.0,
        "p50": _r(percentile(lat, 50)),
        "p95": _r(percentile(lat, 95)),
        "p99": _r(percentile(lat, 99)),
        "avg_ms": _r(sum(lat) / len(lat)) if lat else None,
    }


def bucket_series(events: Iterable[tuple[datetime, float, bool]], start: datetime, end: datetime, step_s: int) -> list[dict[str, Any]]:
    """Every bucket from start to end is present; empty ones have requests 0 and null latencies."""
    start_ts = start.timestamp()
    nb = max(1, int((end.timestamp() - start_ts) // step_s) + 1)
    lats: list[list[float]] = [[] for _ in range(nb)]
    errs = [0] * nb
    cnt = [0] * nb
    for ts, l, e in events:
        i = int((ts.timestamp() - start_ts) // step_s)
        if i < 0 or i >= nb:
            continue
        cnt[i] += 1
        if e:
            errs[i] += 1
        if l is not None:
            lats[i].append(float(l))
    out = []
    for i in range(nb):
        t = datetime.fromtimestamp(start_ts + i * step_s, tz=timezone.utc)
        out.append({
            "t": iso(t),
            "requests": cnt[i],
            "rps": round(cnt[i] / step_s, 3),
            "errors": errs[i],
            "error_rate": _r(errs[i] * 100.0 / cnt[i], 2) if cnt[i] else None,
            "p50": _r(percentile(lats[i], 50)),
            "p95": _r(percentile(lats[i], 95)),
            "p99": _r(percentile(lats[i], 99)),
        })
    return out


async def fetch_events(model_id: str, start: datetime, end: datetime | None = None, version: str | None = None) -> list[tuple[datetime, float, bool]]:
    q: dict[str, Any] = {"model_id": model_id, "ts": {"$gte": start}}
    if end is not None:
        q["ts"]["$lt"] = end
    if version:
        q["version"] = version
    cur = get_db().request_events.find(q, {"ts": 1, "latency_ms": 1, "is_error": 1, "_id": 0})
    out = []
    async for d in cur:
        ts = d["ts"]
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        out.append((ts, d.get("latency_ms"), bool(d.get("is_error"))))
    return out


async def uptime_pct(model_id: str, start: datetime) -> float | None:
    db = get_db()
    total = await db.health_checks.count_documents({"model_id": model_id, "ts": {"$gte": start}})
    if not total:
        return None
    ok = await db.health_checks.count_documents({"model_id": model_id, "ts": {"$gte": start}, "ok": True})
    return round(ok * 100.0 / total, 2)


async def window_summary(model_id: str, window_s: int, version: str | None = None) -> dict[str, Any]:
    start = utcnow() - timedelta(seconds=window_s)
    ev = await fetch_events(model_id, start, None, version)
    return summarize(ev, window_s)
