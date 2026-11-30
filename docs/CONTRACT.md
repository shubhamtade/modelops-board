# ModelOps Board — Implementation Contract (source of truth for all builders)

Original product spec: `../ModelOps Board — Complete Project Document.md`. This file overrides it where they differ:

- **DB = MongoDB** (motor, async) — no TimescaleDB, no Redis. Percentiles are computed in Python/Mongo aggregation from raw `request_events`.
- **Workers run in-process** (asyncio tasks in FastAPI lifespan) — one `uvicorn` command runs everything.
- **Frontend = React 18 + Vite + JavaScript (JSX, not TS) + Tailwind CSS v3 + Recharts + react-router-dom v6 + axios + lucide-react.** Dark mode default.
- **New feature: AI Team** — LLM-powered "Senior Developer" agent that knows the whole project, delegates to specialist sub-agents, all with persistent memory + persistent chat history. LLM provider switchable (NVIDIA NIM / Ollama / vLLM / any OpenAI-compatible).

Ports: backend `8000`, frontend `5173` (Vite proxies `/api` and `/ws` to `http://localhost:8000`), MongoDB `27017`, demo models `9001` (sentiment-api), `9002` (flaky-model), `9003` (image-classifier).

## Already written (do NOT rewrite; import and use)

| File | Provides |
|---|---|
| `backend/app/core/config.py` | `settings` (MONGODB_URL, JWT_*, HEALTH_INTERVAL_S, STATUS_INTERVAL_S, ALERT_EVAL_INTERVAL_S, LLM_* defaults, FIRST_ADMIN_*) |
| `backend/app/db.py` | `get_db()`, `utcnow()`, `oid(str)->ObjectId` (raises ValueError), `serialize(doc)` (→ JSON dict, `_id`→`id`, datetimes→ISO `Z`, strips password_hash/key_hash), `ensure_indexes()` |
| `backend/app/core/security.py` | `hash_password`, `verify_password`, `create_access_token(user_id, role)`, `get_current_user` (dep → raw user doc), `require_role("viewer"|"editor"|"admin")` (dep), `generate_api_key()->(key, prefix, hash)`, `require_api_key` (dep → api_key doc), `require_api_key_or_user` (dep → `{"kind":"key"|"user","doc":...}`) |
| `backend/app/ws.py` | `await broadcast(event_type, data)`; event types: `status_change`, `incident_opened`, `incident_resolved`, `deployment` |
| `backend/app/main.py` | imports modules listed below; mounts every router at `/api/v1`; WS at `/ws/status` |

### Modules main.py imports (must exist with these exact names)

| Module | Must export | Owner |
|---|---|---|
| `app/api/v1/auth.py` | `router` | backend-core |
| `app/api/v1/overview.py` | `router` | backend-core |
| `app/api/v1/models.py` | `router` | backend-core |
| `app/api/v1/ingest.py` | `router` | backend-core |
| `app/api/v1/alerts.py` | `router` (alert-rules, channels, incidents) | backend-core |
| `app/api/v1/admin.py` | `router` (api-keys, users, system/health) | backend-core |
| `app/collectors/health.py` | `async def health_loop()` (infinite loop) | backend-core |
| `app/status/compute.py` | `async def status_loop()` | backend-core |
| `app/alerts/evaluator.py` | `async def alert_loop()` | backend-core |
| `app/seed.py` | `async def seed_initial()` (idempotent) | backend-core |
| `app/api/v1/ai.py` | `router` (settings/llm, agents, chat) | backend-ai |
| `app/ai/agents.py` | `async def ensure_agents()` (idempotent) | backend-ai |

Every `__init__.py` package file must exist (`app/`, `app/api/`, `app/api/v1/`, `app/core/`, `app/collectors/`, `app/alerts/`, `app/status/`, `app/ai/`).

Background loops must never crash: wrap each iteration in try/except + log, then `await asyncio.sleep(interval)`.

## Conventions

- All REST under `/api/v1`. JSON. IDs are strings. Timestamps ISO 8601 UTC with `Z`.
- UI auth: `Authorization: Bearer <JWT>`. Ingest auth: `X-API-Key: mo_live_...` (or `Authorization: Bearer mo_live_...`).
- Errors: FastAPI default `{"detail": "..."}`.
- Models are addressed by **slug** in URLs.
- `range` query param values: `15m, 1h, 6h, 24h, 7d, 30d`. Bucket size (step): 15m→30s, 1h→60s, 6h→300s, 24h→900s, 7d→3600s, 30d→14400s.
- Percentages (error_rate, uptime) are numbers 0–100. Latencies in ms. Numbers may be `null` when no data.

## Data model (Mongo collections)

- `users`: `{_id, name, email, password_hash, role: admin|editor|viewer, is_active, created_at}`
- `models`: `{_id, slug, name, description, owner, team, framework, task, environment: dev|staging|prod, endpoint_url, health_url, metrics_url, latency_target_ms (default 500), tags: [], status: healthy|degraded|down|unknown|maintenance, status_changed_at, status_reason, maintenance: bool, live_version: str|null, consecutive_failures: int, archived: bool, created_at, last_seen_at}`
- `versions`: `{_id, model_id(str), version, artifact_uri, git_sha, training_metrics: {}, notes, created_by, created_at}`
- `deployments`: `{_id, model_id(str), from_version, to_version, environment, source: ci|sdk|docker|manual, notes, deployed_by, deployed_at}`
- `request_events`: `{ts, model_id(str), version, latency_ms, status_code, is_error, endpoint}` (TTL 7d)
- `health_checks`: `{ts, model_id(str), ok, response_ms, status_code, error}` (TTL 30d)
- `custom_metrics`: `{ts, model_id, name, value}`
- `alert_rules`: `{_id, name, model_slug|null (null = all models), metric: p50|p95|p99|error_rate|rps|down, operator: >|<|>=|<=, threshold, duration_s, severity: info|warning|critical, channel_ids: [], enabled, created_at, state: {<model_slug>: {state: ok|pending|firing, since}}}`
- `incidents`: `{_id, rule_id, rule_name, model_slug, model_name, metric, threshold, severity, status: open|acked|resolved, opened_at, acked_by, acked_at, resolved_at, peak_value, last_value, note, events: [{ts, type, message}], last_notified_at}`
- `channels`: `{_id, type: slack|webhook|telegram|email, name, config: {url|bot_token,chat_id|to}, enabled, created_at}`
- `api_keys`: `{_id, name, prefix, key_hash, scope: "all", created_by, created_at, last_used_at, revoked}`
- `settings`: `{_id: "llm", provider, base_url, model, api_key, temperature, max_tokens}`
- `agents`: `{_id, key, name, role, description, specialty, is_lead, system_prompt, created_at}`
- `agent_memories`: `{_id, agent_key, content, kind: fact|insight|preference|decision, importance: 1-5, source_session_id, hits, created_at, updated_at}`
- `chat_sessions`: `{_id, title, summary, user_id, message_count, created_at, updated_at}`
- `chat_messages`: `{_id, session_id, role: user|assistant|specialist, agent_key, agent_name, content, delegations, created_at}`

## REST API

### Auth (`auth.py`)
- `POST /auth/login` `{email, password}` → `{access_token, token_type:"bearer", user:{id,name,email,role}}` (401 on bad creds)
- `GET /auth/me` → user

### Overview (`overview.py`)
- `GET /overview` → 
```json
{"counts":{"healthy":0,"degraded":0,"down":0,"unknown":0,"maintenance":0,"total":0},
 "open_incidents": 0,
 "models":[ <Model> + {"stats":{"rps":0.0,"error_rate":0.0,"p95_ms":null,"uptime_24h":null,"requests_1h":0},
                       "sparkline":[{"t":"ISO","p95":123.4}]} ]}
```
sparkline = last 60 min, 60 one-minute buckets (p95 null where no data). stats over last 1 h except uptime_24h (health checks over 24 h; null if no checks).

### Models (`models.py`)
- `GET /models` → `[Model]` (non-archived; `?environment=&status=&q=` optional filters)
- `POST /models` (editor) `{name, slug?, description?, owner?, team?, framework?, task?, environment?, endpoint_url?, health_url?, metrics_url?, latency_target_ms?, tags?}` → Model (slug auto from name if missing; 409 if duplicate). New model gets status `unknown` and 3 default alert rules (down 60s critical; error_rate > 5 for 300s critical; p95 > latency_target_ms for 600s warning).
- `GET /models/{slug}` → Model · `PATCH /models/{slug}` (editor) partial · `DELETE /models/{slug}` (admin) → archives
- `POST /models/{slug}/maintenance` (editor) `{maintenance: bool}` → Model
- `GET /models/{slug}/versions` → `[{id, model_id, version, artifact_uri, git_sha, training_metrics, notes, created_by, created_at, is_live}]` (newest first)
- `POST /models/{slug}/versions` (editor) `{version, artifact_uri?, git_sha?, training_metrics?, notes?, make_live?: bool}` → version (if make_live, records a `manual` deployment)
- `GET /models/{slug}/deployments` → `[{id, model_id, from_version, to_version, environment, source, notes, deployed_by, deployed_at}]` newest first
- `POST /deployments` (API key or editor JWT) `{model: slug, version, git_sha?, environment?, notes?, source?: "ci"}` → deployment. Creates version if missing, sets `models.live_version`, broadcasts `deployment`.
- `GET /models/{slug}/metrics?range=1h&version=` →
```json
{"range":"1h","step_s":60,"latency_target_ms":500,
 "points":[{"t":"ISO","requests":0,"rps":0.0,"errors":0,"error_rate":null,"p50":null,"p95":null,"p99":null}],
 "deployments":[{"t":"ISO","version":"v2","from_version":"v1"}]}
```
(every bucket present, empty ones with requests 0 and null latencies)
- `GET /models/{slug}/summary?range=24h&version=` → `{range, requests, errors, error_rate, rps, p50, p95, p99, avg_ms, uptime}`
- `GET /models/{slug}/compare?a=v1&b=v2&range=7d` → `{"a":{version, ...summary}, "b":{version, ...summary}, "series":[{"t","a_p95","b_p95"}]}` — if a/b omitted, a = previous version, b = live version.
- `GET /models/{slug}/health-checks?limit=50` → `[{ts, ok, response_ms, status_code, error}]`
- `GET /models/{slug}/errors?limit=50` → `[{ts, status_code, endpoint, latency_ms, version}]`

### Ingest (`ingest.py`, API key)
- `POST /ingest/requests` `{model: slug, version?, events:[{ts?, latency_ms, status_code?, is_error?, endpoint?}]}` → 202 `{accepted:n}`. Unknown model slug → auto-register (name=slug). is_error default = status_code >= 500. Reject ts > 5 min future / > 1 day past (drop silently). Max 5000 events. Updates `models.last_seen_at`. If version differs from live_version → record `sdk` deployment.
- `POST /ingest/heartbeat` `{model, version?}` → `{ok:true}`
- `POST /ingest/custom` `{model, points:[{ts?, name, value}]}` → 202

### Alerts (`alerts.py`)
- `GET /alert-rules?model=slug` · `POST /alert-rules` (editor) · `PATCH /alert-rules/{id}` (editor) · `DELETE /alert-rules/{id}` (editor). Rule JSON per data model (omit `state`).
- `GET /channels` (config secrets masked, e.g. url → `https://hooks.slack.com/…abcd`) · `POST /channels` (admin) `{type, name, config, enabled?}` · `DELETE /channels/{id}` (admin) · `POST /channels/{id}/test` (admin) → `{ok, error?}`
- `GET /incidents?status=open|acked|resolved&model=` → `[Incident]` newest first
- `GET /incidents/{id}` → Incident
- `POST /incidents/{id}/ack` (editor) `{note?}` · `POST /incidents/{id}/resolve` (editor) `{note?}` → Incident

### Admin (`admin.py`)
- `GET /api-keys` (admin) → `[{id,name,prefix,created_at,last_used_at,revoked}]` · `POST /api-keys` (admin) `{name}` → `{id,name,prefix,key,created_at}` (key shown once) · `DELETE /api-keys/{id}` (admin) → revoke
- `GET /users` (admin) · `POST /users` (admin) `{name,email,password,role}` · `PATCH /users/{id}` (admin) `{name?,role?,is_active?,password?}`
- `GET /system/health` (public) → `{status:"ok"|"degraded", db:bool, models:int, events_last_5m:int, workers:{health:ISO|null, status:ISO|null, alerts:ISO|null}}` (worker heartbeats: each loop writes its last-run time into a module-level dict `app.status.compute.WORKER_HEARTBEATS`, keys `health`, `status`, `alerts`)

### AI Team (`ai.py`, any logged-in user unless noted)
- `GET /settings/llm` → `{provider, base_url, model, temperature, max_tokens, api_key_set: bool, api_key_masked: "nvapi-…abcd", presets: {nvidia:{base_url,model,needs_key:true}, ollama:{base_url:"http://localhost:11434/v1",model:"llama3.1",needs_key:false}, vllm:{base_url:"http://localhost:8001/v1",model:"meta-llama/Llama-3.1-8B-Instruct",needs_key:false}, openai_compatible:{base_url:"",model:"",needs_key:true}}}`
- `PUT /settings/llm` (admin) `{provider, base_url, model, api_key?, temperature?, max_tokens?}` → same as GET. `api_key` omitted or empty string = keep existing; `"__clear__"` = remove.
- `POST /settings/llm/test` (admin) `{}` → `{ok, reply?, error?, latency_ms}`
- `GET /settings/llm/models` → `{models:[str], error?}` (OpenAI-compatible `GET {base_url}/models`)
- `GET /agents` → `[{id,key,name,role,description,specialty,is_lead,memory_count}]` (lead first)
- `GET /agents/{key}` → agent + `system_prompt`
- `GET /agents/{key}/memories` → `[{id,agent_key,content,kind,importance,hits,source_session_id,created_at,updated_at}]`
- `POST /agents/{key}/memories` `{content, kind?, importance?}` → memory · `DELETE /agents/{key}/memories/{id}`
- `GET /chat/sessions` → `[{id,title,summary,message_count,created_at,updated_at}]` newest first
- `POST /chat/sessions` `{title?}` → session · `DELETE /chat/sessions/{id}` · `PATCH /chat/sessions/{id}` `{title}`
- `GET /chat/sessions/{id}/messages` → `[{id,session_id,role,agent_key,agent_name,content,delegations,created_at}]` oldest first
- `POST /chat/sessions/{id}/messages` `{content}` → `{user_message: Message, assistant_message: Message, delegations:[{agent_key, agent_name, task, response}], memories_added:[{agent_key, content}]}`. On LLM error → 200 with assistant_message content explaining the error (prefix "⚠️ LLM error:") so the UI still renders.

### WebSocket `/ws/status`
Server → client JSON `{type, data}`:
- `status_change`: `{slug, name, status, previous, reason}`
- `incident_opened`: Incident · `incident_resolved`: Incident
- `deployment`: `{slug, name, from_version, to_version}`
Client may send `"ping"` text periodically.

## Status rules (status/compute.py, every 15 s)
- maintenance → `maintenance`
- `consecutive_failures >= 3` (set by health checker) → `down`
- error_rate over last 2 min > 5% (with ≥ 10 requests) → `down`
- error_rate last 5 min 1–5% or p95 last 5 min > latency_target_ms (≥ 10 requests) → `degraded`
- no health_url and no events in last 2 min → `unknown`
- else `healthy`
On change: update `status`, `status_changed_at`, `status_reason`, broadcast `status_change`.

## Alert engine (alerts/evaluator.py, every 30 s)
Per enabled rule × matching non-maintenance model: compute metric over last `duration_s` (`down` metric value = 1 if model.status == down else 0, condition `>= 1`... treat operator/threshold normally). p50/p95/p99 rules skip if < 20 requests in window. State machine ok → pending (breach starts) → firing (breached for duration_s) → open incident (one open/acked incident per rule+model), notify channels, broadcast `incident_opened`. Re-notify every 30 min while `open` (not acked). Back to normal → resolve automatically, add event, notify "resolved", broadcast `incident_resolved`. Notifiers: slack (POST `{text}` to url), webhook (POST incident JSON), telegram (`https://api.telegram.org/bot{token}/sendMessage`), email (log only unless SMTP env configured). Failures logged, never raised.

## Seed (seed.py)
Idempotent: admin user from `FIRST_ADMIN_*` (role admin); also `editor@modelops.local / editor123` and `viewer@modelops.local / viewer123`. If `models` empty: create 3 demo models (`sentiment-api` health `http://localhost:9001/health`, `image-classifier` `http://localhost:9003/health`, `flaky-model` `http://localhost:9002/health`) with versions (v1, v2 live), deployments, default rules, and **24 h of synthetic request_events + health_checks** (roughly 1 event every ~20 s per model is fine; flaky-model has an error spike ~3 h ago; a deployment v1→v2 ~6 h ago with a visible latency change) so charts look alive on first run. Also create one API key named "demo" with a fixed known value `mo_live_demo_key_change_me` (store hash) so the demo models/SDK work out of the box.

## AI Team design (backend-ai)
- `app/ai/llm.py`: `async def chat_completion(messages, *, temperature=None, max_tokens=None, json_mode=False) -> str` using httpx POST `{base_url}/chat/completions` (OpenAI format) with settings from Mongo `settings` doc `_id:"llm"` falling back to env `LLM_*`. Timeout 120 s. Works for NVIDIA NIM, Ollama (`/v1`), vLLM.
- Agents (seeded by `ensure_agents`, upsert by key):
  - `senior_dev` — "Arjun (Senior Developer / Tech Lead)", is_lead. Knows the entire ModelOps Board project (architecture, API, data model, status rules, alert engine, SDK, frontend, roadmap) — embed a condensed project knowledge base (from the spec doc + this contract) in his system prompt.
  - `perf_analyst` — Performance & Latency Analyst (p50/p95/p99, throughput, regressions, version comparison)
  - `reliability_engineer` — Reliability & Alerts Engineer (health checks, status, alert rules, incidents, on-call)
  - `release_manager` — Release & Deployment Specialist (versions, deploy history, rollbacks, CI)
  - `integration_engineer` — Integration Specialist (Python SDK, Prometheus, Docker labels, onboarding new models)
  - `data_architect` — Backend & Data Architect (FastAPI, MongoDB schema, queries, scaling, security)
- Orchestration per user message: (1) load lead memories (top 15 by importance/recency) + session summary + last 12 messages + **live context snapshot** (overview counts, each model's status/live version/p95/error rate last 1 h, open incidents); (2) planning call → JSON `{"delegate":[{"agent":"perf_analyst","task":"..."}], "reason":"..."}` (0–3 delegations; parse defensively, fallback none); (3) run specialist calls in parallel (asyncio.gather), each with its own system prompt + its memories + domain-specific live data (e.g., perf_analyst gets per-model summaries & recent deploys; reliability_engineer gets incidents, rules, health; release_manager gets versions/deployments; integration_engineer gets SDK snippet & API keys count; data_architect gets collection counts); store each specialist reply as a `specialist` chat message; (4) lead synthesis call → final answer (markdown); (5) **memory update**: one LLM call per involved agent (lead + delegated) extracting 0–3 durable memories as JSON `[{"content","kind","importance"}]`; dedupe against existing (normalized text / high word-overlap → bump `hits` & `updated_at` instead of insert); cap 200 memories per agent (drop lowest importance+oldest); (6) update session `summary` (LLM rolling summary every 6 messages) and auto-title the session from the first user message.
- Memory and chat history persist in Mongo, so they survive restarts and grow over time.
