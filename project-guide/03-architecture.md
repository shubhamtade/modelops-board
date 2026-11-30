# 03 - Architecture

## Components

```
 Model services (+ SDK)                      Browser (React dashboard)
   |  POST /api/v1/ingest/*  (X-API-Key)       ^  REST (JWT)      ^  WebSocket /ws/status
   v                                           |                  |
 +---------------------- FastAPI process ---------------------------------+
 |  REST API  /api/v1     WebSocket manager (in-process broadcaster)       |
 |  Background workers (asyncio tasks started in the lifespan):            |
 |     health checker (15 s)  status engine (15 s)  alert evaluator (30 s) |
 |  AI Team: orchestrator, agents, memory, live context, LLM client        |
 +--------+-----------------------------------------+----------------------+
          |                                         |
      MongoDB                       OpenAI-compatible LLM (NVIDIA NIM / Ollama / vLLM)
                                    Notifications: Slack / webhook / Telegram / email
```

| Component | Responsibility |
|---|---|
| REST API (`app/api/v1`) | Auth, overview, models, versions, deployments, metrics, ingest, alerts, incidents, channels, API keys, users, AI endpoints |
| `queries.py` | Pure and async helpers: fetch events, percentile (linear interpolation), summary, time-bucket series, uptime |
| Health checker (`collectors/health.py`) | GETs each model's `health_url` concurrently (semaphore of 50), stores `health_checks`, updates `consecutive_failures` |
| Status engine (`status/compute.py`) | Reads last 2 and 5 minutes of events, applies rules, writes status, broadcasts changes |
| Alert evaluator (`alerts/evaluator.py`) | Evaluates every enabled rule against every matching model, runs the state machine, opens and resolves incidents, notifies |
| Notifiers (`alerts/notifiers.py`) | Slack, webhook, Telegram, email (log only unless SMTP is set); failures are logged, never raised |
| WebSocket manager (`ws.py`) | Keeps a set of connections and broadcasts JSON events |
| Seed (`seed.py`) | Idempotent: users, three demo models, versions, deployments, 24 h of synthetic data, demo API key |
| AI package (`app/ai`) | LLM client, project knowledge, agent roster, memory, live context, orchestrator |
| SDK (`sdk/python/modelops`) | Buffered, non-blocking reporter with retry |
| Frontend (`frontend/src`) | 10 pages, polling hook that also refreshes on WebSocket events |

## Data flow

1. **Ingest path.** SDK buffers request events in memory, a daemon thread flushes every 5 s (or when 500 are queued) to `POST /ingest/requests` with the API key. The API validates the key, drops events with absurd timestamps, stores them in `request_events` and updates `last_seen_at`. A version change reported by the SDK is recorded as an `sdk` deployment.
2. **Read path.** The UI asks for `/overview` or `/models/{slug}/metrics?range=`. The backend loads raw events for the window, computes percentiles per time bucket in Python and returns every bucket (empty ones included) so charts have no gaps.
3. **Worker path.** Health checks write `health_checks`. The status engine derives a status per model. The alert evaluator derives metrics per rule window. Status changes and incidents are broadcast over WebSocket.
4. **Live UI.** The WebSocket pushes `status_change`, `incident_opened`, `incident_resolved` and `deployment`. The frontend shows toasts and triggers a debounced refetch of polled data.
5. **AI path.** A chat message goes to the orchestrator, which builds a live snapshot from the same MongoDB data and calls the LLM (see doc 04).

## Data model (MongoDB collections)

| Collection | Purpose | Notable indexes |
|---|---|---|
| `users` | Accounts with bcrypt hash and role (admin, editor, viewer) | unique email |
| `models` | Registered models: slug, endpoints, latency target, status, live version, maintenance flag, consecutive failures | unique slug |
| `versions` | Model versions with artifact URI, git SHA, training metrics | unique (model_id, version) |
| `deployments` | History of version changes with source (ci, sdk, docker, manual) | (model_id, deployed_at desc) |
| `request_events` | Raw request data: ts, latency, status code, is_error, version | (model_id, ts desc); TTL on ts (7 days default) |
| `health_checks` | Health poll results | (model_id, ts desc); TTL 30 days |
| `custom_metrics` | Arbitrary named values pushed by the SDK | (model_id, name, ts desc); TTL |
| `alert_rules` | Rule definition plus per-model state (`state.<slug>`) | none beyond _id |
| `incidents` | Opened by rules; carry an embedded event log, peak and last value | (status, opened_at desc) |
| `channels` | Notification targets (config secrets masked when read) | none |
| `api_keys` | Prefix plus SHA-256 hash, revoked flag, last used | unique key_hash |
| `settings` | Single doc `_id: "llm"` with provider, URL, model, key, temperature | _id |
| `agents` | AI agent definitions and system prompts | upserted by key |
| `agent_memories` | Long-term memory per agent | (agent_key, updated_at desc) |
| `chat_sessions`, `chat_messages` | Persistent chat with rolling summary | (session_id, created_at); updated_at |

Design notes: embedding the event log in the incident document keeps one read per incident; raw events are separate because they are high volume and expire by TTL; IDs are stored as strings in cross references (`model_id`).

## Status rules (evaluated every 15 s, first match wins)

| Order | Condition | Status |
|---|---|---|
| 1 | Maintenance flag set | maintenance |
| 2 | 3 or more consecutive health-check failures | down |
| 3 | Error rate over last 2 min above 5 percent with at least 10 requests | down |
| 4 | Error rate 1 to 5 percent over last 5 min, or p95 above latency target (at least 10 requests) | degraded |
| 5 | No health URL and no events in last 2 min | unknown |
| 6 | Otherwise | healthy |

`decide_status` is a pure function, which is why it is easy to unit test.

## Alert state machine

Each rule keeps a state per model: ok, pending, firing.

```mermaid
stateDiagram-v2
    [*] --> ok
    ok --> pending: condition breached
    pending --> ok: condition clears
    pending --> firing: breached long enough
    firing --> firing: still breached (update peak, re-notify every 30 min if not acked)
    firing --> ok: condition clears (auto-resolve incident, notify resolved)
```

Details:

- Metric window equals the rule's `duration_s` (for example p95 over the last 600 s). The `down` metric is the model's current status, so it needs real persistence in time (the rule duration, default 60 s).
- Windowed metrics move from pending to firing after about 60 s of continuous breach, because the window itself already covers the duration.
- Percentile rules return no value (so no breach and no auto-resolve) when the window has fewer than 20 requests. This is the low-traffic guard.
- Exactly one open or acked incident exists per rule and model. Maintenance models are skipped.
- Open incidents re-notify every 30 minutes until acknowledged. Acked incidents stay quiet but auto-resolve when the metric recovers.
- Default rules for every new model: down for 60 s (critical), error rate above 5 percent for 300 s (critical), p95 above latency target for 600 s (warning).

## API overview (all under `/api/v1`)

| Group | Main endpoints | Auth |
|---|---|---|
| Auth | `POST /auth/login`, `GET /auth/me` | public / JWT |
| Overview | `GET /overview` | JWT |
| Models | CRUD by slug, maintenance toggle, versions, deployments, metrics, summary, compare, health-checks, errors | JWT (editor for writes, admin for delete) |
| Deployments | `POST /deployments` | API key or editor JWT |
| Ingest | `/ingest/requests`, `/ingest/heartbeat`, `/ingest/custom` | API key |
| Alerts | rules, channels (with test), incidents (ack, resolve) | JWT roles |
| Admin | API keys, users, `GET /system/health` (public, shows worker heartbeats) | admin |
| AI | LLM settings and test, agents, memories, chat sessions and messages | JWT; admin for settings writes |
| WebSocket | `/ws/status` (no auth in the current build) | none |

Range parameter values: 15m, 1h, 6h, 24h, 7d, 30d, with bucket sizes from 30 s up to 4 h.

## Security model

- Passwords hashed with bcrypt. Login returns a JWT (HS256, 24 h) containing user id and role; the user is reloaded from the DB on each request so deactivation takes effect immediately.
- Role hierarchy viewer < editor < admin, enforced by a dependency factory.
- Ingest API keys: random `mo_live_...` token, shown once; only a SHA-256 hash and a 12-character prefix are stored. Keys can be revoked and track last use.
- Channel secrets are masked on read. The LLM API key is masked in responses.
- Health checks do not follow redirects and have a 5 s timeout.
- CORS origins come from configuration.
- Known gaps: no rate limiting, WebSocket endpoint is unauthenticated, the LLM key is stored in plain text in MongoDB, health URLs are not restricted against internal addresses (SSRF), default passwords and JWT secret must be changed outside a demo.

## Deviations from the original spec and why

| Spec | Built | Why |
|---|---|---|
| PostgreSQL + TimescaleDB | MongoDB with TTL indexes | User requirement; simpler retention |
| Continuous aggregates / rollups | Percentiles from raw events | MVP scale, fewer moving parts |
| Redis (buffer, pub/sub) | None; asyncio tasks and in-process broadcaster | One-command run |
| Separate worker processes | Workers in the API lifespan | Same reason |
| React + TypeScript + ECharts | React + JavaScript + Recharts | Speed and simplicity |
| (not in spec) | AI Team with memory | New user requirement |
| Prometheus, Docker, GPU collectors | Health URL polling and SDK push only | Deferred to roadmap |
