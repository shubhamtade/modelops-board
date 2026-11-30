"""Health checker loop: polls each model's health_url and records health_checks."""
import asyncio
import logging
import time

import httpx

from app.core.config import settings
from app.db import get_db, utcnow
from app.status.compute import WORKER_HEARTBEATS

log = logging.getLogger("modelops.health")


async def _check(client: httpx.AsyncClient, sem: asyncio.Semaphore, m: dict) -> None:
    db = get_db()
    mid = str(m["_id"])
    ok, code, err = False, None, None
    t0 = time.perf_counter()
    async with sem:
        try:
            r = await client.get(m["health_url"])
            code = r.status_code
            ok = 200 <= code < 300
            if not ok:
                err = f"HTTP {code}"
        except Exception as exc:  # noqa: BLE001
            err = (type(exc).__name__ + ": " + str(exc))[:200]
    ms = round((time.perf_counter() - t0) * 1000, 1)
    await db.health_checks.insert_one({"ts": utcnow(), "model_id": mid, "ok": ok, "response_ms": ms, "status_code": code, "error": err})
    if ok:
        await db.models.update_one({"_id": m["_id"]}, {"$set": {"consecutive_failures": 0}})
    else:
        await db.models.update_one({"_id": m["_id"]}, {"$inc": {"consecutive_failures": 1}})


async def check_all(client: httpx.AsyncClient) -> None:
    sem = asyncio.Semaphore(50)
    models = await get_db().models.find({"archived": {"$ne": True}, "health_url": {"$nin": [None, ""]}}).to_list(1000)
    results = await asyncio.gather(*[_check(client, sem, m) for m in models], return_exceptions=True)
    for r in results:
        if isinstance(r, Exception):
            log.warning("health check error: %s", r)


async def health_loop() -> None:
    async with httpx.AsyncClient(timeout=settings.HEALTH_TIMEOUT_S, follow_redirects=False) as client:
        while True:
            try:
                await check_all(client)
                WORKER_HEARTBEATS["health"] = utcnow()
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001
                log.exception("health loop iteration failed")
            await asyncio.sleep(settings.HEALTH_INTERVAL_S)
