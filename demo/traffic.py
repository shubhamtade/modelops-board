"""Async traffic generator for the three demo models.

    python demo/traffic.py --rps 8 --duration 300
"""
import argparse
import asyncio
import math
import os
import random
import time
from collections import Counter

import httpx

HOST = os.getenv("DEMO_HOST", "localhost")
TARGETS = {
    # name: (url, share of traffic, payload factory)
    "sentiment-api": (f"http://{os.getenv('SENTIMENT_HOST', HOST)}:9001/predict", 0.5,
                      lambda: {"text": random.choice([
                          "I love this product, it is great", "This is terrible and boring",
                          "It works fine", "Awesome service, best ever", "worst experience, so bad"])}),
    "flaky-model": (f"http://{os.getenv('FLAKY_HOST', HOST)}:9002/predict", 0.3, lambda: {"x": random.random()}),
    "image-classifier": (f"http://{os.getenv('IMAGE_HOST', HOST)}:9003/predict", 0.2,
                         lambda: {"image_url": f"https://example.com/img/{random.randint(1, 999)}.jpg"}),
}


def current_rps(base: float, t: float) -> float:
    """Gentle sine wave plus a 3x peak for 20 s out of every 90 s."""
    wave = 1 + 0.3 * math.sin(t / 25)
    peak = 3.0 if (t % 90) > 70 else 1.0
    return max(0.5, base * wave * peak)


async def fire(client: httpx.AsyncClient, name: str, counts: Counter) -> None:
    url, _, payload = TARGETS[name]
    try:
        r = await client.post(url, json=payload())
        counts[(name, r.status_code)] += 1
    except Exception:
        counts[(name, "conn_err")] += 1


async def main(rps: float, duration: float) -> None:
    counts: Counter = Counter()
    names = list(TARGETS)
    weights = [TARGETS[n][1] for n in names]
    start = time.time()
    tasks: set = set()
    last_print = start
    async with httpx.AsyncClient(timeout=10) as client:
        while duration <= 0 or time.time() - start < duration:
            t = time.time() - start
            name = random.choices(names, weights)[0]
            task = asyncio.create_task(fire(client, name, counts))
            tasks.add(task)
            task.add_done_callback(tasks.discard)
            await asyncio.sleep(random.expovariate(current_rps(rps, t)))
            if time.time() - last_print >= 10:
                last_print = time.time()
                print(f"[traffic] t={int(t)}s sent={sum(counts.values())} rps~{current_rps(rps, t):.1f}", flush=True)
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
    print("\n[traffic] done. Counts:")
    for (name, code), n in sorted(counts.items(), key=lambda x: str(x[0])):
        print(f"  {name:18s} {code}: {n}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--rps", type=float, default=6.0, help="base requests/sec across all models")
    ap.add_argument("--duration", type=float, default=0, help="seconds (0 = run until Ctrl+C)")
    a = ap.parse_args()
    try:
        asyncio.run(main(a.rps, a.duration))
    except KeyboardInterrupt:
        print("\n[traffic] stopped")
