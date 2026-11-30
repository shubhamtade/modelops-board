"""Idempotent first-run seeding: users, demo API key, 3 demo models with 24h of synthetic data."""
import logging
import random
from datetime import timedelta

from app.alerts.evaluator import default_rules
from app.api.v1.models import new_model_doc
from app.core.config import settings
from app.core.security import hash_api_key, hash_password
from app.db import get_db, utcnow

log = logging.getLogger("modelops.seed")

DEMO_KEY = "mo_live_demo_key_change_me"
CHUNK = 1000

DEMO_MODELS = [
    {
        "slug": "sentiment-api", "name": "Sentiment API", "description": "Transformer-based sentiment classification for support tickets.",
        "owner": "Priya Nair", "team": "NLP Platform", "framework": "PyTorch", "task": "text-classification", "environment": "prod",
        "endpoint_url": "http://localhost:9001/predict", "health_url": "http://localhost:9001/health", "latency_target_ms": 200,
        "tags": ["nlp", "prod"], "base_ms": (130, 85), "err": 0.003, "port": 9001,
    },
    {
        "slug": "image-classifier", "name": "Image Classifier", "description": "ResNet-50 product image categorizer.",
        "owner": "Rahul Mehta", "team": "Vision", "framework": "TensorFlow", "task": "image-classification", "environment": "prod",
        "endpoint_url": "http://localhost:9003/predict", "health_url": "http://localhost:9003/health", "latency_target_ms": 600,
        "tags": ["vision", "prod"], "base_ms": (340, 270), "err": 0.005, "port": 9003,
    },
    {
        "slug": "flaky-model", "name": "Flaky Model", "description": "Intentionally unreliable demo model used to trigger alerts.",
        "owner": "Demo Team", "team": "Sandbox", "framework": "scikit-learn", "task": "regression", "environment": "staging",
        "endpoint_url": "http://localhost:9002/predict", "health_url": "http://localhost:9002/health", "latency_target_ms": 300,
        "tags": ["demo", "unreliable"], "base_ms": (160, 150), "err": 0.01, "port": 9002, "spike": True,
    },
]


async def _seed_users() -> None:
    db = get_db()
    users = [
        ("Admin", settings.FIRST_ADMIN_EMAIL, settings.FIRST_ADMIN_PASSWORD, "admin"),
        ("Edith Editor", "editor@modelops.local", "editor123", "editor"),
        ("Victor Viewer", "viewer@modelops.local", "viewer123", "viewer"),
    ]
    for name, email, pw, role in users:
        if not await db.users.find_one({"email": email}):
            await db.users.insert_one({"name": name, "email": email, "password_hash": hash_password(pw), "role": role,
                                       "is_active": True, "created_at": utcnow()})


async def _seed_key() -> None:
    db = get_db()
    h = hash_api_key(DEMO_KEY)
    if not await db.api_keys.find_one({"key_hash": h}):
        await db.api_keys.insert_one({"name": "demo", "prefix": DEMO_KEY[:12], "key_hash": h, "scope": "all", "created_by": "seed",
                                      "created_at": utcnow(), "last_used_at": None, "revoked": False})


async def _insert_chunked(coll, docs: list[dict]) -> None:
    for i in range(0, len(docs), CHUNK):
        await coll.insert_many(docs[i:i + CHUNK], ordered=False)


def _gen_events(mid: str, spec: dict, now, rng: random.Random) -> list[dict]:
    start = now - timedelta(hours=24)
    deploy_at = now - timedelta(hours=6)
    spike_start, spike_end = now - timedelta(hours=3, minutes=10), now - timedelta(hours=2, minutes=50)
    events = []
    t = start
    while t < now:
        t += timedelta(seconds=rng.uniform(10, 30))
        if t >= now:
            break
        new = t >= deploy_at
        base = spec["base_ms"][1 if new else 0]
        # mild daily load pattern in latency
        lat = base * rng.lognormvariate(0, 0.25)
        if rng.random() < 0.02:
            lat *= rng.uniform(2, 4)
        err_p = spec["err"]
        in_spike = spec.get("spike") and spike_start <= t <= spike_end
        if in_spike:
            err_p, lat = 0.45, lat * 2.5
        is_err = rng.random() < err_p
        code = rng.choice([500, 500, 502, 503]) if is_err else 200
        events.append({"ts": t, "model_id": mid, "version": "v2" if new else "v1", "latency_ms": round(lat, 1),
                       "status_code": code, "is_error": is_err, "endpoint": "/predict"})
    return events


def _gen_health(mid: str, spec: dict, now, rng: random.Random) -> list[dict]:
    spike_start, spike_end = now - timedelta(hours=3, minutes=10), now - timedelta(hours=2, minutes=50)
    docs = []
    t = now - timedelta(hours=24)
    while t < now:
        t += timedelta(seconds=60)
        if t >= now:
            break
        down = (spec.get("spike") and spike_start <= t <= spike_end and rng.random() < 0.6) or rng.random() < 0.002
        docs.append({"ts": t, "model_id": mid, "ok": not down, "response_ms": round(rng.uniform(4, 25), 1),
                     "status_code": 503 if down else 200, "error": "HTTP 503" if down else None})
    return docs


async def _seed_models() -> None:
    db = get_db()
    if await db.models.count_documents({}) > 0:
        return
    rng = random.Random(42)
    now = utcnow()
    for spec in DEMO_MODELS:
        fields = {k: spec[k] for k in ("description", "owner", "team", "framework", "task", "environment", "endpoint_url",
                                       "health_url", "latency_target_ms", "tags")}
        doc = new_model_doc(spec["name"], spec["slug"], **fields)
        doc.update({"live_version": "v2", "last_seen_at": now, "created_at": now - timedelta(days=14)})
        res = await db.models.insert_one(doc)
        doc["_id"] = res.inserted_id
        mid = str(res.inserted_id)
        await db.versions.insert_many([
            {"model_id": mid, "version": "v1", "artifact_uri": f"s3://models/{spec['slug']}/v1", "git_sha": "a1b2c3d",
             "training_metrics": {"accuracy": 0.91, "f1": 0.89}, "notes": "Initial release", "created_by": spec["owner"],
             "created_at": now - timedelta(days=14)},
            {"model_id": mid, "version": "v2", "artifact_uri": f"s3://models/{spec['slug']}/v2", "git_sha": "e4f5a6b",
             "training_metrics": {"accuracy": 0.94, "f1": 0.92}, "notes": "Distilled model, faster inference", "created_by": spec["owner"],
             "created_at": now - timedelta(hours=7)},
        ])
        await db.deployments.insert_many([
            {"model_id": mid, "from_version": None, "to_version": "v1", "environment": spec["environment"], "source": "manual",
             "notes": "Initial deployment", "deployed_by": spec["owner"], "deployed_at": now - timedelta(days=14)},
            {"model_id": mid, "from_version": "v1", "to_version": "v2", "environment": spec["environment"], "source": "ci",
             "notes": "Release v2", "deployed_by": "ci-bot", "deployed_at": now - timedelta(hours=6)},
        ])
        await db.alert_rules.insert_many(default_rules(doc))
        await _insert_chunked(db.request_events, _gen_events(mid, spec, now, rng))
        await _insert_chunked(db.health_checks, _gen_health(mid, spec, now, rng))
    log.info("Seeded %d demo models with 24h of synthetic data", len(DEMO_MODELS))


async def seed_initial() -> None:
    await _seed_users()
    await _seed_key()
    await _seed_models()
