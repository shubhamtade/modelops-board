import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from app.alerts.evaluator import default_rules
from app.core.security import require_api_key_or_user, require_role
from app.db import get_db, serialize, utcnow
from app.queries import bucket_series, fetch_events, iso, parse_range, summarize, uptime_pct
from app.ws import broadcast

router = APIRouter(tags=["models"])

MODEL_DEFAULTS: dict[str, Any] = {
    "description": "", "owner": "", "team": "", "framework": "", "task": "", "environment": "prod",
    "endpoint_url": None, "health_url": None, "metrics_url": None, "latency_target_ms": 500, "tags": [],
    "status": "unknown", "status_changed_at": None, "status_reason": None, "maintenance": False,
    "live_version": None, "consecutive_failures": 0, "archived": False, "last_seen_at": None,
}


def model_out(doc: dict) -> dict:
    d = {**MODEL_DEFAULTS, **{k: v for k, v in doc.items() if v is not None or k in MODEL_DEFAULTS}}
    for k, dv in MODEL_DEFAULTS.items():
        if d.get(k) is None and dv is not None:
            d[k] = dv
    return serialize(d)


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or "model"


async def get_model_or_404(slug: str, include_archived: bool = False) -> dict:
    q: dict = {"slug": slug}
    if not include_archived:
        q["archived"] = {"$ne": True}
    m = await get_db().models.find_one(q)
    if not m:
        raise HTTPException(404, "Model not found")
    return m


def new_model_doc(name: str, slug: str | None = None, **fields: Any) -> dict:
    doc = {**MODEL_DEFAULTS, **{k: v for k, v in fields.items() if v is not None}}
    doc.update({"name": name, "slug": slug or slugify(name), "created_at": utcnow()})
    return doc


async def create_model_with_rules(doc: dict) -> dict:
    db = get_db()
    res = await db.models.insert_one(doc)
    doc["_id"] = res.inserted_id
    rules = default_rules(doc)
    await db.alert_rules.insert_many(rules)
    return doc


async def record_deployment(model: dict, version: str, *, source: str, deployed_by: str | None, notes: str = "",
                            git_sha: str | None = None, environment: str | None = None, make_live: bool = True) -> dict:
    """Ensure version exists, create a deployment doc, set live_version, broadcast."""
    db = get_db()
    mid = str(model["_id"])
    now = utcnow()
    await db.versions.update_one(
        {"model_id": mid, "version": version},
        {"$setOnInsert": {"model_id": mid, "version": version, "artifact_uri": None, "git_sha": git_sha, "training_metrics": {},
                          "notes": notes, "created_by": deployed_by, "created_at": now}},
        upsert=True,
    )
    frm = model.get("live_version")
    dep = {"model_id": mid, "from_version": frm, "to_version": version, "environment": environment or model.get("environment", "prod"),
           "source": source, "notes": notes, "deployed_by": deployed_by, "deployed_at": now}
    res = await db.deployments.insert_one(dep)
    dep["_id"] = res.inserted_id
    if make_live:
        await db.models.update_one({"_id": model["_id"]}, {"$set": {"live_version": version}})
    await broadcast("deployment", {"slug": model["slug"], "name": model["name"], "from_version": frm, "to_version": version})
    return dep


def _actor(user: dict) -> str:
    return user.get("name") or user.get("email") or "user"


# ---------------- CRUD ----------------
class ModelIn(BaseModel):
    name: str
    slug: str | None = None
    description: str | None = None
    owner: str | None = None
    team: str | None = None
    framework: str | None = None
    task: str | None = None
    environment: str | None = None
    endpoint_url: str | None = None
    health_url: str | None = None
    metrics_url: str | None = None
    latency_target_ms: int | None = None
    tags: list[str] | None = None


class ModelPatch(BaseModel):
    name: str | None = None
    description: str | None = None
    owner: str | None = None
    team: str | None = None
    framework: str | None = None
    task: str | None = None
    environment: str | None = None
    endpoint_url: str | None = None
    health_url: str | None = None
    metrics_url: str | None = None
    latency_target_ms: int | None = None
    tags: list[str] | None = None


@router.get("/models")
async def list_models(environment: str | None = None, status: str | None = None, q: str | None = None,
                      _: dict = Depends(require_role("viewer"))):
    query: dict = {"archived": {"$ne": True}}
    if environment:
        query["environment"] = environment
    if status:
        query["status"] = status
    if q:
        rx = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [{"name": rx}, {"slug": rx}, {"description": rx}, {"owner": rx}, {"team": rx}, {"tags": rx}]
    docs = await get_db().models.find(query).sort("name", 1).to_list(1000)
    return [model_out(d) for d in docs]


@router.post("/models", status_code=201)
async def create_model(body: ModelIn, _: dict = Depends(require_role("editor"))):
    data = body.model_dump()
    name = data.pop("name")
    slug = slugify(data.pop("slug") or name)
    doc = new_model_doc(name, slug, **data)
    try:
        await create_model_with_rules(doc)
    except DuplicateKeyError:
        raise HTTPException(409, f"Model with slug '{slug}' already exists")
    return model_out(doc)


@router.get("/models/{slug}")
async def get_model(slug: str, _: dict = Depends(require_role("viewer"))):
    return model_out(await get_model_or_404(slug))


@router.patch("/models/{slug}")
async def patch_model(slug: str, body: ModelPatch, _: dict = Depends(require_role("editor"))):
    m = await get_model_or_404(slug)
    upd = body.model_dump(exclude_unset=True)
    if upd:
        await get_db().models.update_one({"_id": m["_id"]}, {"$set": upd})
    return model_out(await get_model_or_404(slug))


@router.delete("/models/{slug}")
async def archive_model(slug: str, _: dict = Depends(require_role("admin"))):
    m = await get_model_or_404(slug)
    await get_db().models.update_one({"_id": m["_id"]}, {"$set": {"archived": True}})
    return {"ok": True}


class MaintenanceIn(BaseModel):
    maintenance: bool


@router.post("/models/{slug}/maintenance")
async def set_maintenance(slug: str, body: MaintenanceIn, _: dict = Depends(require_role("editor"))):
    m = await get_model_or_404(slug)
    upd: dict = {"maintenance": body.maintenance}
    if body.maintenance and m.get("status") != "maintenance":
        upd.update({"status": "maintenance", "status_changed_at": utcnow(), "status_reason": "Maintenance mode"})
        await broadcast("status_change", {"slug": slug, "name": m["name"], "status": "maintenance", "previous": m.get("status"), "reason": "Maintenance mode"})
    await get_db().models.update_one({"_id": m["_id"]}, {"$set": upd})
    return model_out(await get_model_or_404(slug))


# ---------------- Versions & deployments ----------------
class VersionIn(BaseModel):
    version: str
    artifact_uri: str | None = None
    git_sha: str | None = None
    training_metrics: dict = Field(default_factory=dict)
    notes: str | None = None
    make_live: bool = False


def _version_out(v: dict, live: str | None) -> dict:
    out = serialize(v)
    out["is_live"] = v["version"] == live
    return out


@router.get("/models/{slug}/versions")
async def list_versions(slug: str, _: dict = Depends(require_role("viewer"))):
    m = await get_model_or_404(slug)
    docs = await get_db().versions.find({"model_id": str(m["_id"])}).sort("created_at", -1).to_list(500)
    return [_version_out(v, m.get("live_version")) for v in docs]


@router.post("/models/{slug}/versions", status_code=201)
async def create_version(slug: str, body: VersionIn, user: dict = Depends(require_role("editor"))):
    m = await get_model_or_404(slug)
    db = get_db()
    mid = str(m["_id"])
    doc = {"model_id": mid, "version": body.version, "artifact_uri": body.artifact_uri, "git_sha": body.git_sha,
           "training_metrics": body.training_metrics, "notes": body.notes or "", "created_by": _actor(user), "created_at": utcnow()}
    try:
        res = await db.versions.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, f"Version '{body.version}' already exists")
    doc["_id"] = res.inserted_id
    if body.make_live:
        await record_deployment(m, body.version, source="manual", deployed_by=_actor(user), notes=body.notes or "")
    m = await get_model_or_404(slug)
    return _version_out(doc, m.get("live_version"))


@router.get("/models/{slug}/deployments")
async def list_deployments(slug: str, _: dict = Depends(require_role("viewer"))):
    m = await get_model_or_404(slug)
    docs = await get_db().deployments.find({"model_id": str(m["_id"])}).sort("deployed_at", -1).to_list(500)
    return [serialize(d) for d in docs]


class DeploymentIn(BaseModel):
    model: str
    version: str
    git_sha: str | None = None
    environment: str | None = None
    notes: str | None = None
    source: str = "ci"


@router.post("/deployments", status_code=201)
async def create_deployment(body: DeploymentIn, auth: dict = Depends(require_api_key_or_user)):
    m = await get_model_or_404(body.model)
    actor = _actor(auth["doc"]) if auth["kind"] == "user" else f"api-key:{auth['doc'].get('name')}"
    src = body.source if body.source in ("ci", "sdk", "docker", "manual") else "ci"
    dep = await record_deployment(m, body.version, source=src, deployed_by=actor, notes=body.notes or "",
                                  git_sha=body.git_sha, environment=body.environment)
    return serialize(dep)


# ---------------- Metrics ----------------
@router.get("/models/{slug}/metrics")
async def metrics(slug: str, range: str = "1h", version: str | None = None, _: dict = Depends(require_role("viewer"))):
    m = await get_model_or_404(slug)
    start, step, window = parse_range(range)
    now = utcnow()
    mid = str(m["_id"])
    ev = await fetch_events(mid, start, None, version)
    points = bucket_series(ev, start, now, step)
    deps = await get_db().deployments.find({"model_id": mid, "deployed_at": {"$gte": start}}).sort("deployed_at", 1).to_list(200)
    return {
        "range": range, "step_s": step, "latency_target_ms": m.get("latency_target_ms") or 500, "points": points,
        "deployments": [{"t": iso(d["deployed_at"]), "version": d["to_version"], "from_version": d.get("from_version")} for d in deps],
    }


async def _summary(mid: str, range_: str, version: str | None) -> dict:
    start, _step, window = parse_range(range_)
    s = summarize(await fetch_events(mid, start, None, version), window)
    s["uptime"] = await uptime_pct(mid, start)
    return s


@router.get("/models/{slug}/summary")
async def summary(slug: str, range: str = "24h", version: str | None = None, _: dict = Depends(require_role("viewer"))):
    m = await get_model_or_404(slug)
    return {"range": range, **(await _summary(str(m["_id"]), range, version))}


@router.get("/models/{slug}/compare")
async def compare(slug: str, a: str | None = None, b: str | None = None, range: str = "7d",
                  _: dict = Depends(require_role("viewer"))):
    m = await get_model_or_404(slug)
    mid = str(m["_id"])
    if not a or not b:
        vers = [v["version"] for v in await get_db().versions.find({"model_id": mid}).sort("created_at", -1).to_list(500)]
        live = m.get("live_version") or (vers[0] if vers else None)
        b = b or live
        if not a:
            older = [v for v in vers if v != b]
            if live in vers and b == live:
                idx = vers.index(live)
                older = vers[idx + 1:] or older
            a = older[0] if older else None
    start, step, window = parse_range(range)
    now = utcnow()
    ev_a = await fetch_events(mid, start, None, a) if a else []
    ev_b = await fetch_events(mid, start, None, b) if b else []
    sa, sb = summarize(ev_a, window), summarize(ev_b, window)
    up = await uptime_pct(mid, start)
    sa["uptime"] = sb["uptime"] = up
    pa, pb = bucket_series(ev_a, start, now, step), bucket_series(ev_b, start, now, step)
    series = [{"t": x["t"], "a_p95": x["p95"], "b_p95": y["p95"]} for x, y in zip(pa, pb)]
    return {"a": {"version": a, **sa}, "b": {"version": b, **sb}, "series": series}


@router.get("/models/{slug}/health-checks")
async def health_checks(slug: str, limit: int = Query(50, ge=1, le=1000), _: dict = Depends(require_role("viewer"))):
    m = await get_model_or_404(slug)
    docs = await get_db().health_checks.find({"model_id": str(m["_id"])}).sort("ts", -1).limit(limit).to_list(limit)
    return [{k: serialize(d).get(k) for k in ("ts", "ok", "response_ms", "status_code", "error")} for d in docs]


@router.get("/models/{slug}/errors")
async def errors(slug: str, limit: int = Query(50, ge=1, le=1000), _: dict = Depends(require_role("viewer"))):
    m = await get_model_or_404(slug)
    docs = await get_db().request_events.find({"model_id": str(m["_id"]), "is_error": True}).sort("ts", -1).limit(limit).to_list(limit)
    return [{k: serialize(d).get(k) for k in ("ts", "status_code", "endpoint", "latency_ms", "version")} for d in docs]
