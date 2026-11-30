"""ModelOps Board API entry point.

Run:  uvicorn app.main:app --reload --port 8000   (from the backend/ folder)

Background workers (health checks, status computation, alert evaluation) run inside this
process via asyncio tasks started in the lifespan handler, so one command runs everything.
"""
import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.ai.agents import ensure_agents
from app.alerts.evaluator import alert_loop
from app.api.v1 import admin, ai, alerts, auth, ingest, models, overview
from app.collectors.health import health_loop
from app.core.config import settings
from app.db import ensure_indexes
from app.seed import seed_initial
from app.status.compute import status_loop
from app.ws import manager

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("modelops")


@asynccontextmanager
async def lifespan(app: FastAPI):
    await ensure_indexes()
    await seed_initial()
    await ensure_agents()
    tasks = [
        asyncio.create_task(health_loop(), name="health_loop"),
        asyncio.create_task(status_loop(), name="status_loop"),
        asyncio.create_task(alert_loop(), name="alert_loop"),
    ]
    log.info("ModelOps Board started; background workers running")
    yield
    for t in tasks:
        t.cancel()


app = FastAPI(title="ModelOps Board API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

API = "/api/v1"
for r in (auth.router, overview.router, models.router, ingest.router, alerts.router, admin.router, ai.router):
    app.include_router(r, prefix=API)


@app.websocket("/ws/status")
async def ws_status(ws: WebSocket):
    await manager.connect(ws)
    try:
        while True:
            await ws.receive_text()  # keepalive pings from client
    except WebSocketDisconnect:
        await manager.disconnect(ws)
    except Exception:  # noqa: BLE001
        await manager.disconnect(ws)


@app.get("/")
async def root():
    return {"name": "ModelOps Board API", "docs": "/docs"}
