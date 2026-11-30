"""Demo model: tiny keyword sentiment classifier (port 9001, version v2)."""
import asyncio
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "sdk", "python"))

from fastapi import FastAPI  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from modelops import ModelOps  # noqa: E402

VERSION = "v2"
POS = {"good", "great", "love", "excellent", "amazing", "happy", "nice", "best", "awesome", "fantastic"}
NEG = {"bad", "terrible", "hate", "awful", "worst", "sad", "poor", "horrible", "boring", "broken"}

app = FastAPI(title="sentiment-api")
mo = ModelOps(
    board_url=os.getenv("MODELOPS_URL", "http://localhost:8000"),
    api_key=os.getenv("MODELOPS_API_KEY", "mo_live_demo_key_change_me"),
    model="sentiment-api",
    version=VERSION,
)
mo.instrument_fastapi(app, include=["/predict"])


class Req(BaseModel):
    text: str = ""


@app.post("/predict")
async def predict(req: Req):
    await asyncio.sleep(random.uniform(0.020, 0.060))
    words = [w.strip(".,!?;:").lower() for w in req.text.split()]
    p = sum(w in POS for w in words)
    n = sum(w in NEG for w in words)
    if p == n:
        return {"label": "neutral", "score": 0.5}
    label = "positive" if p > n else "negative"
    return {"label": label, "score": round(min(0.99, 0.6 + 0.12 * abs(p - n)), 3)}


@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": True, "version": VERSION}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "9001")))
