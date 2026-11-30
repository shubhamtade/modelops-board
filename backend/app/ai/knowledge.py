"""Condensed ModelOps Board knowledge base for the AI Team (distilled from the spec + CONTRACT.md)."""

PROJECT_KNOWLEDGE = """\
# ModelOps Board: project knowledge base

## What it is
A monitoring dashboard for deployed ML models ("Grafana but model-aware"): model registry, versions,
deploy events as chart markers, health checks, latency/throughput/error metrics, version comparison,
alert rules, incidents, notifications. Read-only by design in v1 (observes, never changes running models).
Why not just Grafana: it understands versions and deployments (deploy markers, v1-vs-v2 compare, drift later).

## Architecture (as built)
- Backend: FastAPI (async), MongoDB via motor. Everything runs in ONE process: `uvicorn app.main:app --port 8000`.
  Background asyncio tasks started in the FastAPI lifespan: health_loop (HTTP GET each model's health_url every 15 s),
  status_loop (recompute status every 15 s), alert_loop (evaluate rules every 30 s). Loops never crash (try/except + sleep).
- No Redis / TimescaleDB (the original spec used them; the build uses MongoDB only). Percentiles (p50/p95/p99)
  are computed in Python / Mongo aggregation from raw request_events (TTL 7 days); health_checks TTL 30 days.
- Frontend: React 18 + Vite + JavaScript (JSX) + Tailwind v3 + Recharts + react-router v6 + axios + lucide-react, dark by default.
  Vite proxies /api and /ws to :8000. Live updates: WebSocket /ws/status (status_change, incident_opened,
  incident_resolved, deployment) + polling every 15-30 s for charts.
- Auth: JWT bearer for the UI (roles admin > editor > viewer); API keys (`mo_live_...`, sha256-hashed in DB) for ingest/CI.
- Ports: backend 8000, frontend 5173, MongoDB 27017, demo models 9001 sentiment-api, 9002 flaky-model, 9003 image-classifier.
- Demo seed: 3 demo models with v1 and v2 (live), 24 h of synthetic traffic, a flaky-model error spike ~3 h ago, a v1->v2
  deploy ~6 h ago, demo API key `mo_live_demo_key_change_me`; users admin/editor/viewer@modelops.local.

## Data flow
1. A model service handles a request; the Python SDK middleware times it and buffers the event in memory.
2. Every ~5 s the SDK POSTs a batch to /api/v1/ingest/requests with its API key (never blocks the model; drops oldest if board is down).
3. API validates, stores request_events, updates models.last_seen_at, records an `sdk` deployment if the version differs from live_version.
4. health_loop pings health URLs -> health_checks, increments consecutive_failures.
5. status_loop computes status; on change updates the model and broadcasts over WebSocket.
6. alert_loop evaluates rules -> incidents -> notifications (Slack / webhook / Telegram / email).
7. Dashboard reads through the REST API.

## Status rules (status/compute.py, every 15 s)
- maintenance flag -> `maintenance` (alerts muted)
- consecutive health failures >= 3 (about 45 s) -> `down`
- error rate over last 2 min > 5% (needs >= 10 requests) -> `down`
- error rate last 5 min 1-5%, or p95 last 5 min > latency_target_ms (>= 10 requests) -> `degraded`
- no health_url and no events in last 2 min -> `unknown`
- otherwise `healthy`

## Alert engine (alerts/evaluator.py, every 30 s)
Rule = metric (p50|p95|p99|error_rate|rps|down) + operator + threshold + duration_s + severity (info|warning|critical) + channels;
model_slug null = all models. State machine per rule x model: ok -> pending (breach starts) -> firing (breached for duration_s)
-> open incident (one open/acked per rule+model) + notify + broadcast. Percentile rules skip windows with < 20 requests.
Re-notify every 30 min while still `open` (not acked). Auto-resolve when back to normal (resolved notification).
New models get 3 default rules: down 60 s critical; error_rate > 5 for 300 s critical; p95 > latency_target_ms for 600 s warning.
Incident status: open -> acked -> resolved, with an events timeline.

## REST API (/api/v1, JSON, IDs strings, ISO-Z timestamps, models addressed by slug)
- Auth: POST /auth/login, GET /auth/me
- GET /overview (counts, open_incidents, per-model stats + 60-min p95 sparkline)
- Models: GET/POST /models, GET/PATCH/DELETE(archive) /models/{slug}, POST /models/{slug}/maintenance,
  GET/POST /models/{slug}/versions, GET /models/{slug}/deployments, POST /deployments (API key or editor JWT, CI),
  GET /models/{slug}/metrics?range=&version=, /summary, /compare?a=&b=, /health-checks, /errors
  range values: 15m 1h 6h 24h 7d 30d (steps 30s 1m 5m 15m 1h 4h)
- Ingest (API key): POST /ingest/requests (max 5000 events, 202), /ingest/heartbeat, /ingest/custom
- Alerts: /alert-rules CRUD, /channels (admin create/delete, test), /incidents (+ack, +resolve)
- Admin: /api-keys, /users, GET /system/health (db, models, events_last_5m, worker heartbeats)
- AI Team: /settings/llm (GET, PUT admin, test, models), /agents, /agents/{key}/memories, /chat/sessions, /chat/sessions/{id}/messages

## MongoDB collections
users, models (slug, status, live_version, latency_target_ms, consecutive_failures, health_url...), versions (model_id, version,
git_sha, training_metrics), deployments (from_version, to_version, source ci|sdk|docker|manual), request_events
(ts, model_id, version, latency_ms, status_code, is_error), health_checks (ts, model_id, ok, response_ms, error),
custom_metrics, alert_rules (with per-model state), incidents, channels, api_keys, settings (_id "llm"),
agents, agent_memories, chat_sessions, chat_messages.

## SDK / integration (three ways to onboard a model)
A) Python SDK (FastAPI middleware):
    mo = ModelOps(board_url="http://localhost:8000", api_key="mo_live_xxx", model="helmet-detector", version="ppe_v3")
    mo.instrument_fastapi(app, include=["/predict"])
   Also `with mo.track(): ...`, `mo.record_custom("queue_len", 12)`. Reports version on startup (deploy event if changed).
B) Prometheus scrape of an existing /metrics (Phase 2/3 in this build).
C) Docker labels (modelops.model / version / health / metrics) via a read-only docker socket proxy (later phase).
CI deploy event: POST /api/v1/deployments with {model, version, git_sha, environment, notes} and an API key.

## Frontend pages
/login; / Overview (status counts, filters, model cards with p95 sparkline, RPS, error %, 24 h uptime, incidents banner);
/models/:slug detail (time range, KPI cards, latency/rps/error charts with deploy markers, tabs Versions / Deployments /
Health checks / Errors / Alert rules, maintenance toggle); /models/:slug/compare; /models/new (shows SDK snippet);
/incidents (open / acked / resolved, ack/resolve); /alerts (rule builder + channels); /settings (users, API keys, AI model);
AI Team chat page (this feature).

## Roadmap
MVP: registry, versions, deploys, health checks, request metrics, overview, detail, compare, alerts, notifications, incidents, auth.
Phase 2: prediction logging, drift detection (PSI/KS, Evidently), SLOs + weekly reports, canary / A-B view, LLM metrics
(tokens/cost/TTFT), public status page, TV mode, high-traffic histogram mode, resource metrics (CPU/mem/GPU).
Phase 3: actions (rollback/restart/scale), Kubernetes discovery, MLflow integration, anomaly detection, JS/Go SDKs.

## Risks and mitigations
SDK overhead (non-blocking buffer, background flush); ingest overload (batching, rate limits, histogram mode);
alert noise (durations, low-traffic guard, re-notify limit, maintenance mode); SSRF via health URLs (role restriction,
host allowlist, no redirects); Docker socket risk (read-only proxy); storage growth (TTL indexes); single worker failure
(worker heartbeats on /system/health); "why not Grafana" (be model-aware).

## AI Team (this feature)
Arjun (Senior Developer / Tech Lead) chats with the user, decides whether to delegate to specialists (perf_analyst,
reliability_engineer, release_manager, integration_engineer, data_architect), then synthesizes one answer. Every agent has
persistent memories in MongoDB (agent_memories), chat history persists (chat_sessions/chat_messages) with rolling summaries.
LLM is any OpenAI-compatible endpoint: NVIDIA NIM (default), Ollama, vLLM; switchable at runtime in Settings -> AI Model.
"""

SPECIALIST_NOTES = {
    "perf_analyst": """\
Domain notes (performance):
- Latency percentiles p50/p95/p99 are computed from raw request_events; each model has latency_target_ms (default 500).
- Degraded = p95 above target over 5 min (>= 10 requests) or error rate 1-5%. Alert rule `p95 > latency_target_ms for 600 s` warns.
- Regressions: compare versions (GET /models/{slug}/compare) and look at deploy markers; a p95 jump right after a deployment
  is a version regression. Check throughput (rps), error rate and request counts before trusting a percentile (low traffic = noisy).
- Typical causes: cold start / model loading, batch size, CPU-bound preprocessing, GC, noisy neighbour, larger payloads, slow dependency.
- Recommend concrete next steps: compare versions, profile, tune batch size / workers, ONNX / quantization, caching, autoscaling.""",
    "reliability_engineer": """\
Domain notes (reliability):
- Health checker: GET health_url every 15 s; 3 consecutive failures (about 45 s) -> down. Status loop every 15 s, alert loop every 30 s.
- Status: down if error rate > 5% for 2 min (>= 10 requests); degraded if error rate 1-5% or p95 > target for 5 min; unknown if no
  health_url and no events for 2 min; maintenance mutes alerts.
- Alert rule states ok -> pending -> firing -> incident; one open/acked incident per rule+model; re-notify every 30 min while open;
  auto-resolve. Channels: slack, webhook, telegram, email. Severities info/warning/critical.
- Advice style: triage steps (is it down, is it errors, is it latency), ack the incident, put model in maintenance during planned work,
  tune thresholds/durations to reduce noise, ensure a channel is attached to critical rules.""",
    "release_manager": """\
Domain notes (releases):
- versions: version string, artifact_uri, git_sha, training_metrics, notes; one version is models.live_version.
- deployments: from_version -> to_version, source ci|sdk|docker|manual, deployed_by, deployed_at; shown as markers on charts.
- POST /api/v1/deployments (API key or editor) from CI creates the version if missing, sets live_version and broadcasts `deployment`.
  The SDK also records an `sdk` deployment when it reports a new version. Manual: POST /models/{slug}/versions with make_live.
- Rollback in v1 is manual (re-deploy previous version via CI/registry); automatic rollback actions are Phase 3.
- Advice style: compare new vs previous version (latency, error rate) over the same window before promoting; recommend canary
  (Phase 2) and a rollback criterion; note any deployment close in time to an incident.""",
    "integration_engineer": """\
Domain notes (integration):
- Python SDK for FastAPI: ModelOps(board_url, api_key, model, version) + instrument_fastapi(app, include=[...]); events are buffered
  in memory and flushed in batches (about every 5 s or 500 events) to POST /api/v1/ingest/requests with X-API-Key.
- Unknown model slugs auto-register on first ingest. Events with ts > 5 min future or > 1 day old are dropped. Max 5000 events/request.
- /ingest/heartbeat for liveness, /ingest/custom for custom metrics, `mo.record_custom(name, value)`.
- Health: expose GET /health returning 200; set health_url when registering a model so status works even with no traffic.
- Other options: Prometheus /metrics scrape (histogram http_request_duration_seconds), Docker labels modelops.model/version/health/metrics.
- Demo models: sentiment-api :9001, flaky-model :9002 (switch for slowdowns/500s), image-classifier :9003.
- Advice style: give copy-pasteable snippets, mention API key creation in Settings, common mistakes (wrong slug, key revoked, CORS not needed).""",
    "data_architect": """\
Domain notes (backend / data):
- FastAPI async + motor/MongoDB. Indexes: request_events (model_id, ts desc) + TTL 7 d; health_checks TTL 30 d; versions unique (model_id, version);
  models unique slug; incidents (status, opened_at); chat_messages (session_id, created_at).
- Percentiles computed in Python/aggregation from raw events; at high volume prefer pre-aggregated 1-minute rollups or histogram
  buckets (the spec's TimescaleDB continuous aggregates idea) and Mongo time-series collections.
- Security: JWT + roles, hashed API keys (sha256), bcrypt passwords, SSRF risk on health URLs (allowlist/no redirects), CORS list.
- Scaling: single process runs workers; for scale split workers into a separate process, add a queue (Redis) to buffer ingest,
  batch inserts (insert_many), keep queries bounded with projections/limits.
- Advice style: concrete schema/index/query suggestions, trade-offs, migration risk.""",
}
