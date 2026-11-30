"""Demo model with a failure switch (port 9002, version v2).

POST /admin/mode {"mode": "normal|slow|error|down"}, GET /admin/mode
"""
import asyncio
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "sdk", "python"))

from fastapi import FastAPI, HTTPException  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from modelops import ModelOps  # noqa: E402

VERSION = "v2"
MODES = ("normal", "slow", "error", "down")
state = {"mode": "normal"}

app = FastAPI(title="flaky-model")
mo = ModelOps(
    board_url=os.getenv("MODELOPS_URL", "http://localhost:8000"),
    api_key=os.getenv("MODELOPS_API_KEY", "mo_live_demo_key_change_me"),
    model="flaky-model",
    version=VERSION,
)
mo.instrument_fastapi(app, include=["/predict"])


class ModeReq(BaseModel):
    mode: str


@app.post("/predict")
async def predict(payload: dict = None):
    mode = state["mode"]
    if mode == "down":
        raise HTTPException(503, "model is down")
    if mode == "slow":
        await asyncio.sleep(random.uniform(0.8, 1.5))
    else:
        await asyncio.sleep(random.uniform(0.03, 0.09))
    if mode == "error" and random.random() < 0.30:
        raise HTTPException(500, "simulated model error")
    return {"label": random.choice(["a", "b", "c"]), "score": round(random.random(), 3), "mode": mode}


@app.get("/health")
def health():
    if state["mode"] == "down":
        raise HTTPException(503, "down")
    return {"status": "ok", "mode": state["mode"], "version": VERSION}


@app.get("/admin/mode")
def get_mode():
    return {"mode": state["mode"], "modes": list(MODES)}


@app.post("/admin/mode")
def set_mode(req: ModeReq):
    if req.mode not in MODES:
        raise HTTPException(400, f"mode must be one of {MODES}")
    state["mode"] = req.mode
    return {"mode": req.mode}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "9002")))
