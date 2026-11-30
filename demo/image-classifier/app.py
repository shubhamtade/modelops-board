"""Demo model: fake image classifier with CPU-ish latency (port 9003, version resnet50-v1)."""
import asyncio
import os
import random
import sys
from typing import Optional

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "sdk", "python"))

from fastapi import FastAPI  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from modelops import ModelOps  # noqa: E402

VERSION = "resnet50-v1"
CLASSES = ["cat", "dog", "car", "tree", "person", "building", "bird", "boat"]

app = FastAPI(title="image-classifier")
mo = ModelOps(
    board_url=os.getenv("MODELOPS_URL", "http://localhost:8000"),
    api_key=os.getenv("MODELOPS_API_KEY", "mo_live_demo_key_change_me"),
    model="image-classifier",
    version=VERSION,
)
mo.instrument_fastapi(app, include=["/predict"])


class Req(BaseModel):
    image_url: Optional[str] = None


@app.post("/predict")
async def predict(req: Optional[Req] = None):
    await asyncio.sleep(random.uniform(0.120, 0.300))
    top = random.sample(CLASSES, 3)
    scores = sorted((random.random() for _ in range(3)), reverse=True)
    total = sum(scores)
    return {"predictions": [{"label": c, "score": round(s / total, 3)} for c, s in zip(top, scores)]}


@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": True, "version": VERSION}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "9003")))
