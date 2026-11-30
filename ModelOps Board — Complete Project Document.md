# ModelOps Board — Complete Project Document

Nov 29, 2026 · @shubham

## 1. Overview

ModelOps Board is a single dashboard for every ML model a team has in production. For each model it shows whether it is healthy, how fast it responds (p50/p95/p99 latency), how many requests and errors it handles, which version is live, and when that changed. It alerts the team when something breaks. Models send metrics through a small Python SDK or a Prometheus endpoint; a FastAPI backend stores them and a React frontend shows them. Everything runs with Docker Compose.

### Problem

- Teams deploy models as FastAPI/Flask services, Docker containers, or on Triton/TorchServe, each with its own logs. Nobody has one place to see whether all of them are up.
- Latency regressions after a new model version go unnoticed until users complain.
- "Which version is running in production right now?" needs a Slack thread to answer.
- Grafana can do much of this, but it takes setup and doesn't know what a "model version" or "rollout" is. Full MLOps platforms are heavy for small teams.

### Goals

1. See all models on one screen with a clear status (Healthy / Degraded / Down) within 30 s of a change.
2. Show latency percentiles, throughput, error rate and resource use per model and per version.
3. Keep a version history: who deployed what, when, with which metrics before and after.
4. Alert on rule breaches (latency, errors, downtime, drift later) via Slack, email, Telegram or webhook.
5. Integrate a new model in under 10 minutes with 3 lines of code or one Prometheus scrape config.
6. Run anywhere with `docker compose up`, with no cloud lock-in.
7. Serve as a portfolio piece that shows MLOps + full-stack skills, and as the monitoring layer for VisionGuard and DocMind.

### Scope

| In scope (v1) | Out of scope (v1) |
| --- | --- |
| Model registry: name, owner, endpoint, versions, tags | Training pipelines and experiment tracking (use MLflow) |
| Health checks (HTTP ping) every 15 s | Deploying or scaling models from the dashboard (Phase 3) |
| Request metrics: latency percentiles, RPS, errors | Full log search (use Loki/ELK) |
| Resource metrics: CPU, memory, GPU per container | Kubernetes operator (Phase 3) |
| Version history and deploy events | Billing |
| Alert rules + notifications | Feature store |
| Python SDK + Prometheus scraping + Docker discovery |  |
| Data drift and prediction monitoring (basic) | Phase 2 |

### Users

- **ML engineer:** registers models, checks latency after a deploy, compares versions.
- **On-call / DevOps:** watches status, receives alerts, acknowledges incidents.
- **Team lead / manager:** sees uptime and SLA reports per model.
- **Viewer (stakeholder):** read-only status page.

### Success metrics

| Metric | Target |
| --- | --- |
| Time to detect a down model | ≤ 30 s |
| Time from rule breach to alert delivered | ≤ 60 s |
| Dashboard load time (20 models, 24 h range) | ≤ 2 s |
| SDK overhead per request | ≤ 1 ms added latency |
| Ingest capacity on one small VM | ≥ 2,000 requests/s of recorded events (batched) |
| Integration time for a new FastAPI model | ≤ 10 min |
| Data retention | Raw 7 days, 1-min rollups 90 days, 1-h rollups 1 year |

## 2. Features

The MVP covers the model registry, health checks, latency/throughput/error metrics, version history and alerts. Phase 2 adds prediction and drift monitoring, SLO reports and canary comparison. Phase 3 adds actions (rollback, scale) and Kubernetes support.

### Feature list

| # | Feature | Details | Phase |
| --- | --- | --- | --- |
| 1 | Model registry | Name, description, owner, team, framework (PyTorch, sklearn, YOLO, LLM), task, endpoint URL, tags, environment (dev/staging/prod) | MVP |
| 2 | Versions | Version string, artifact URI, git commit, model metrics from training (accuracy, mAP), notes; marked live/retired | MVP |
| 3 | Deploy events | Recorded via API/SDK/CI: version X → Y at time T by user U; shown as markers on charts | MVP |
| 4 | Health checks | HTTP GET to `/health` every 15 s; status, response time, last error; 3 failures → Down | MVP |
| 5 | Request metrics | Per model + version: requests/min, p50/p95/p99 latency, error rate (4xx/5xx/exceptions) | MVP |
| 6 | Resource metrics | CPU %, memory, GPU utilisation + memory per container (Docker stats, NVIDIA DCGM/nvidia-smi) | MVP |
| 7 | Overview grid | Card per model: status dot, live version, p95 latency sparkline, RPS, error rate, uptime 24 h | MVP |
| 8 | Model detail page | Time-range picker, charts, version timeline, recent errors, health check log | MVP |
| 9 | Version comparison | Latency/error before vs after a deploy; v1 vs v2 side by side | MVP |
| 10 | Alert rules | Conditions on any metric with duration ("p95 > 500 ms for 5 min"), severity, channels | MVP |
| 11 | Notifications | Slack webhook, email, Telegram, generic webhook; resolve messages | MVP |
| 12 | Incidents | Open/acknowledged/resolved, timeline, who acked | MVP |
| 13 | Auth + roles | Admin, editor, viewer; API keys for SDK | MVP |
| 14 | Prediction logging | Sample of inputs/outputs (configurable rate, PII-safe), confidence distribution | Phase 2 |
| 15 | Drift detection | Input feature drift (PSI, KS test) and prediction drift vs a reference window (Evidently) | Phase 2 |
| 16 | SLOs + reports | Availability and latency SLOs, error budget, weekly PDF/email report | Phase 2 |
| 17 | Canary / A-B view | Traffic split and metrics for two live versions | Phase 2 |
| 18 | LLM metrics | Tokens in/out, cost, time to first token, per model/provider (fits DocMind) | Phase 2 |
| 19 | Public status page | Read-only page per team | Phase 2 |
| 20 | Actions | Roll back to previous image, restart container, scale replicas (Docker/K8s API) with confirmation | Phase 3 |
| 21 | Kubernetes discovery | Find model deployments by label; read metrics from Prometheus | Phase 3 |
| 22 | MLflow integration | Pull versions and training metrics from MLflow Model Registry | Phase 3 |
| 23 | Anomaly detection | Automatic baselines instead of fixed thresholds | Phase 3 |

### Status rules

| Status | Rule (defaults, configurable) |
| --- | --- |
| Healthy | Health check passing, error rate < 1%, p95 under the model's latency target |
| Degraded | Health passing but error rate 1–5% or p95 above target for 5 min, or GPU memory > 90% |
| Down | 3 consecutive health check failures (45 s) or error rate > 5% for 2 min |
| Unknown | No data received for 2 min and no health URL set |
| Maintenance | Manually set; alerts muted |

## 3. Architecture

Model services push request events to the FastAPI API; Redis buffers them; a worker process writes them to TimescaleDB in batches, runs health checks and scrapes, computes status and fires alerts. The React dashboard reads everything through the API and gets live status over WebSocket.

&#91;embedded content: ModelOps Board architecture · 7 components\]

The API stays light (validate, queue, serve queries); all heavy and scheduled work happens in the worker, so a burst of traffic never slows the dashboard.

### Data flow

1. A request hits a model; the SDK times it and buffers the event.
2. Every 5 s the SDK posts a batch to `/ingest/requests` with its API key.
3. The API validates and pushes the batch to a Redis stream, then returns `202` at once.
4. The worker reads the stream and bulk-inserts into TimescaleDB every 1–2 s; continuous aggregates update the 1-minute rollups.
5. Every 15 s the worker pings health URLs, scrapes `/metrics`, reads Docker/GPU stats, and recomputes each model's status.
6. Every 30 s the alert engine checks rules; breaches open incidents and send notifications.
7. Status changes go through Redis pub/sub to the API's WebSocket, and the dashboard updates live.

### Design decisions

- **TimescaleDB:** SQL for everything, time-series speed for metrics, one database to back up.
- **Push + pull:** SDK push for models you control, Prometheus pull for existing ones, Docker discovery for zero-code onboarding.
- **Redis buffer:** protects the database from spikes; the SDK gets an instant response.
- **Read-only by design (v1):** the board observes but can't change running models, which keeps it safe to install.

## 4. Tech stack, hardware and costs

Use FastAPI for the API and collectors, PostgreSQL with the TimescaleDB extension for both regular data and time-series metrics, Redis as an ingest buffer and job queue, React + Vite + Recharts/ECharts for the UI, and Docker Compose for everything. Versions are suggestions; pin what's current when you start.

### Software

| Layer | Choice | Why / alternatives |
| --- | --- | --- |
| Language | Python 3.11 (backend, SDK), TypeScript (frontend) |  |
| API | FastAPI + Uvicorn | Async, OpenAPI docs, WebSockets |
| Validation | Pydantic v2 | Shared schemas with SDK |
| Database | PostgreSQL 16 + TimescaleDB | One DB for registry and metrics; hypertables, continuous aggregates, retention policies. Alternative: Prometheus/VictoriaMetrics for metrics + Postgres for registry |
| ORM | SQLAlchemy 2.0 (async) + Alembic | Raw SQL for heavy time-series queries |
| Buffer / queue | Redis 7 (streams) | Absorbs metric bursts; batch insert every 1–2 s |
| Scheduler | APScheduler or Arq workers | Health checks, alert evaluation, rollups, cleanup |
| HTTP client | httpx (async) | Health checks, Prometheus scraping, webhooks |
| Prometheus parsing | `prometheus-client` parser | Scrape `/metrics` from models that already expose it |
| Docker integration | Docker SDK for Python (read-only socket) | Container discovery and stats |
| GPU metrics | NVIDIA DCGM exporter or `pynvml` | GPU util, memory, temperature |
| Drift (Phase 2) | Evidently, SciPy | PSI, KS, Wasserstein |
| Auth | JWT (python-jose) + passlib; API keys (hashed) |  |
| Notifications | httpx to Slack/Telegram/webhooks; aiosmtplib |  |
| Frontend | React 18 + Vite + TypeScript |  |
| UI | Tailwind CSS + shadcn/ui, lucide-react |  |
| Charts | Recharts (simple) or Apache ECharts (fast with many points, zoom, markers) | ECharts recommended for time series |
| Data fetching | TanStack Query (polling every 15–30 s) + WebSocket for status changes |  |
| Routing / state | React Router, Zustand |  |
| Containers | Docker, Docker Compose |  |
| Load testing | Locust or k6 | For demo traffic and ingest tests |
| Testing | pytest, pytest-asyncio, Vitest, Playwright |  |
| CI | GitHub Actions | Lint, test, build images |

### Why not just Grafana?

Grafana + Prometheus is excellent and some clients will already use it. ModelOps Board adds what they lack out of the box: a model registry, version history with deploy markers, model-specific status rules, version comparison, and later drift and prediction monitoring. It can also read from an existing Prometheus, so it complements Grafana rather than replacing it. Say this clearly in the README.

### Hardware

| Setup | Spec | Capacity (estimate) |
| --- | --- | --- |
| Dev laptop | 8 GB RAM, Docker | Board + 3 demo models |
| Small production | 2 vCPU, 4 GB RAM, 50 GB SSD | \~20 models, \~500 req/s recorded |
| Medium | 4 vCPU, 8–16 GB RAM, 200 GB SSD | \~100 models, \~2,000+ req/s recorded |

These are planning estimates; measure with the load test (section 10).

### Costs

- Self-hosted: just the VM (roughly ₹500–2,000/month on Hetzner, DigitalOcean or similar for a small instance).
- No paid APIs required. Slack/Telegram notifications are free; email via your SMTP provider.
- Storage grows with raw events: keep raw data 7 days and rollups longer (section 5).

## 5. Metrics: what, how and where

The board collects four kinds of data: request events (one row per prediction call), health checks, resource samples, and deploy events. Raw rows go into TimescaleDB hypertables; continuous aggregates roll them up into 1-minute and 1-hour buckets that power the charts. Percentiles are computed from the raw rows, so they're exact for MVP-scale traffic.

### Metric definitions

| Metric | Definition | Source |
| --- | --- | --- |
| Latency p50 / p95 / p99 | Percentile of server-side request duration (ms) in the bucket | SDK / middleware / Prometheus histogram |
| Throughput | Requests per second (or per minute) | SDK count |
| Error rate | (HTTP 5xx + unhandled exceptions) / total requests; 4xx tracked separately | SDK |
| Availability | Successful health checks / total health checks in the window | Health checker |
| Health response time | Time for `/health` to answer | Health checker |
| CPU % / memory MB | Container usage | Docker stats |
| GPU util % / GPU memory | Per GPU, mapped to container | DCGM / pynvml |
| Model-specific (optional) | Custom values: batch size, queue length, tokens, confidence | SDK `record_custom()` |
| Prediction distribution (Phase 2) | Histogram of outputs/classes/confidence | SDK sampled logging |
| Drift score (Phase 2) | PSI/KS per feature vs reference window | Drift job |

### Collection paths

1. **Push (SDK/middleware):** model service batches events in memory and POSTs them to `/ingest/requests` every 5 s or 500 events (whichever first). Non-blocking; drops oldest events if the board is unreachable for long (bounded queue), so the model is never slowed.
2. **Pull (Prometheus scrape):** for models already exposing `/metrics`, the collector scrapes every 15 s and converts histogram buckets into percentile estimates.
3. **Health checker:** async loop pings every registered health URL every 15 s (timeout 5 s).
4. **Docker collector:** every 15 s reads stats for containers with label `modelops.model=<slug>`.
5. **Deploy events:** CI pipeline or SDK calls `/deployments` on every release (or the SDK reports a version change automatically on startup).

### Storage (TimescaleDB)

```sql
CREATE TABLE request_events (
  ts          TIMESTAMPTZ NOT NULL,
  model_id    INT NOT NULL,
  version_id  INT,
  latency_ms  REAL NOT NULL,
  status_code SMALLINT,
  is_error    BOOLEAN NOT NULL DEFAULT false,
  endpoint    TEXT
);
SELECT create_hypertable('request_events', 'ts', chunk_time_interval => INTERVAL '1 day');
CREATE INDEX ON request_events (model_id, ts DESC);

CREATE MATERIALIZED VIEW request_1m
WITH (timescaledb.continuous) AS
SELECT time_bucket('1 minute', ts) AS bucket, model_id, version_id,
       count(*)                                   AS requests,
       count(*) FILTER (WHERE is_error)           AS errors,
       percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms) AS p50,
       percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95,
       percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms) AS p99,
       avg(latency_ms) AS avg_ms, max(latency_ms) AS max_ms
FROM request_events
GROUP BY bucket, model_id, version_id;

SELECT add_continuous_aggregate_policy('request_1m',
  start_offset => INTERVAL '1 hour', end_offset => INTERVAL '1 minute',
  schedule_interval => INTERVAL '1 minute');
SELECT add_retention_policy('request_events', INTERVAL '7 days');
```

Check which aggregate functions your TimescaleDB version allows inside continuous aggregates. If `percentile_cont` isn't supported there, use the TimescaleDB Toolkit's `percentile_agg` / `approx_percentile`, or compute 1-minute rollups in a scheduled job.

Similar hypertables: `health_checks(ts, model_id, ok, response_ms, status_code, error)`, `resource_samples(ts, model_id, container_id, cpu_pct, mem_mb, gpu_util, gpu_mem_mb)`, `custom_metrics(ts, model_id, name, value)`.

### Retention and rollups

| Data | Raw kept | 1-minute rollup | 1-hour rollup |
| --- | --- | --- | --- |
| Request events | 7 days | 90 days | 1 year |
| Health checks | 30 days | 90 days | 1 year |
| Resource samples | 7 days | 90 days | 1 year |
| Deploy events, incidents | Forever | — | — |

Charts pick the source automatically: under 6 h → raw or 1-min, up to 7 days → 1-min, longer → 1-hour.

### High-traffic mode (Phase 2)

Above \~2,000 req/s per board, sending every event gets expensive. Switch the SDK to send pre-aggregated 10-second summaries (count, errors, sum, fixed latency histogram buckets) and compute percentiles from merged histograms.

## 6. Integration: SDK, Prometheus and Docker

A model joins the board in one of three ways: add the `modelops` Python SDK (3 lines for FastAPI), point the board at an existing Prometheus `/metrics` endpoint, or add a Docker label so the board finds the container. Three demo models ship with the repo so the dashboard has live data from the first run.

### Option A: Python SDK (FastAPI middleware)

```python
from fastapi import FastAPI
from modelops import ModelOps

app = FastAPI()
mo = ModelOps(
    board_url="http://modelops:8000",
    api_key="mo_live_xxx",
    model="helmet-detector",          # slug in the registry (auto-created if allowed)
    version="ppe_v3",                 # reported on startup -> deploy event if changed
)
mo.instrument_fastapi(app, include=["/predict"])   # times each request, records status

@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": True}
```

SDK internals:

- Middleware measures `time.perf_counter()` around the handler; records status code and whether an exception was raised.
- Events go to an in-memory `deque(maxlen=50_000)`; a background thread flushes batches with `httpx` every 5 s or 500 events, with gzip and retries (exponential backoff). If the board is down, oldest events drop; the model never blocks.
- `mo.record_custom("queue_len", 12)` for custom values; `mo.log_prediction(inputs, output, sample_rate=0.01)` in Phase 2.
- Also works without a web framework: `with mo.track(): result = model(x)`.
- Flask, Django and plain-function decorators (`@mo.track_fn`) in Phase 2.
- Packaged as `modelops-sdk` on PyPI (or installed from the repo); no heavy dependencies.

### Option B: Prometheus scraping

- Register the model with `metrics_url: http://model:8000/metrics` and metric names (defaults: `http_request_duration_seconds` histogram, `http_requests_total` counter with `status` label).
- Works with Triton, TorchServe, BentoML, vLLM and anything using `prometheus-fastapi-instrumentator`.
- Collector scrapes every 15 s, computes rate and histogram percentiles over the interval, and stores them as 15-second points in the same tables.

### Option C: Docker discovery

```yaml
services:
  helmet-detector:
    image: visionguard/detector:ppe_v3
    labels:
      modelops.model: "helmet-detector"
      modelops.version: "ppe_v3"
      modelops.health: "http://helmet-detector:8000/health"
      modelops.metrics: "http://helmet-detector:8000/metrics"
```

The Docker collector reads labels through a **read-only** Docker socket proxy (e.g. `tecnativa/docker-socket-proxy` with only `CONTAINERS=1`), auto-registers the model, records a deploy event when the image tag changes, and collects CPU/memory stats. GPU stats come from the DCGM exporter or `pynvml`.

### Deploy events from CI

```bash
curl -X POST https://modelops.example.com/api/v1/deployments \
  -H "Authorization: Bearer $MODELOPS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"helmet-detector","version":"ppe_v4","git_sha":"'$GITHUB_SHA'","environment":"prod","notes":"retrained with night images"}'
```

### Demo models (in the repo)

| Demo model | What it is | Purpose |
| --- | --- | --- |
| `sentiment-api` | Small scikit-learn or DistilBERT text classifier on FastAPI | Normal, steady service |
| `image-classifier` | ONNX ResNet on FastAPI | Higher latency, CPU heavy |
| `flaky-model` | Dummy model with a switch for slowdowns and random 500 errors | Triggers Degraded/Down and alerts on demand |
| `traffic-gen` | Locust script sending realistic traffic with peaks | Makes charts look alive |

Later, plug in the real VisionGuard detector and DocMind query service: great cross-project story for the portfolio.

## 7. Backend (FastAPI)

The backend runs as two processes from one codebase: the **API** (REST, WebSocket, ingest endpoints) and the **worker** (health checker, scrapers, Docker collector, ingest flusher, alert evaluator, retention jobs). They share PostgreSQL/TimescaleDB and Redis.

### Modules

| Module | Responsibility |
| --- | --- |
| `api/` | Routers: auth, models, versions, deployments, metrics, health, alerts, incidents, channels, api-keys, ingest, admin |
| `ingest/` | Validate batches, push to Redis stream; flusher bulk-inserts with `COPY` every 1–2 s |
| `collectors/health.py` | Async loop over all models; concurrency limit 50; writes `health_checks` |
| `collectors/prometheus.py` | Scrape + parse + convert counters/histograms to points |
| `collectors/docker.py` | Container discovery via labels, stats, image tag change → deploy event |
| `collectors/gpu.py` | pynvml or DCGM exporter scrape |
| `status/` | Computes each model's status every 15 s from latest data; publishes changes to WebSocket |
| `alerts/` | Rule evaluator (every 30 s), incident state machine, notifier with retries |
| `queries/` | Time-series SQL: picks raw / 1-min / 1-h source by range, fills gaps |
| `core/` | Config, security, logging, rate limiting |
| `db/` | Models, sessions, Alembic migrations (including Timescale setup) |

### REST API (`/api/v1`)

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| POST | `/auth/login` · `/auth/refresh` | Tokens | public |
| GET / POST | `/models` | List with current status + key stats / register model | viewer / editor |
| GET / PATCH / DELETE | `/models/{id}` | Detail, edit (endpoint, health URL, latency target, tags), archive | viewer / editor / admin |
| POST | `/models/{id}/maintenance` | Toggle maintenance (mutes alerts) | editor |
| GET / POST | `/models/{id}/versions` | List / add version (artifact URI, git SHA, training metrics, notes) | viewer / editor |
| GET | `/models/{id}/deployments` | Deploy history | viewer |
| POST | `/deployments` | Record deploy (from CI/SDK) | API key |
| GET | `/models/{id}/metrics?metric=p95&from=&to=&step=&version=` | Time series | viewer |
| GET | `/models/{id}/summary?range=24h` | KPIs: requests, error %, p50/p95/p99, uptime | viewer |
| GET | `/models/{id}/compare?a=v3&b=v4&range=24h` | Side-by-side version stats | viewer |
| GET | `/models/{id}/health-checks` | Recent check log | viewer |
| GET | `/models/{id}/errors` | Recent error events (status, endpoint, time) | viewer |
| GET | `/overview` | All models with status, sparkline data, counts by status | viewer |
| POST | `/ingest/requests` | Batch of request events (gzip JSON) | API key |
| POST | `/ingest/custom` | Custom metric points | API key |
| POST | `/ingest/heartbeat` | SDK heartbeat + version | API key |
| GET / POST / PATCH / DELETE | `/alert-rules` | Manage rules | editor |
| GET / POST / DELETE | `/channels` | Slack/email/Telegram/webhook targets; `/channels/{id}/test` | admin |
| GET | `/incidents?status=` | Open/acked/resolved list | viewer |
| POST | `/incidents/{id}/ack` · `/resolve` | Acknowledge / resolve with note | editor |
| GET / POST / DELETE | `/api-keys` | Ingest keys (scoped to models or all) | admin |
| GET / POST / PATCH | `/users` | User management | admin |
| GET | `/system/health` | Board's own health: DB, Redis, worker lag, ingest queue depth | public (minimal) |
| WS | `/ws/status` | Live status changes, new incidents, deploy events | viewer |

### Database (regular tables)

| Table | Key columns |
| --- | --- |
| `users` | id, name, email, password\_hash, role, is\_active |
| `models` | id, slug (unique), name, description, owner, team, framework, task, environment, endpoint\_url, health\_url, metrics\_url, latency\_target\_ms, tags (array), status, status\_changed\_at, maintenance, archived, created\_at |
| `model_versions` | id, model\_id, version, artifact\_uri, git\_sha, training\_metrics (JSON), notes, created\_by, created\_at |
| `deployments` | id, model\_id, from\_version\_id, to\_version\_id, environment, source (`ci`/`sdk`/`docker`/`manual`), notes, deployed\_by, deployed\_at |
| `alert_rules` | id, model\_id (null = all models / by tag), metric, operator, threshold, duration\_s, severity (`info`/`warning`/`critical`), channels (int\[\]), enabled |
| `incidents` | id, rule\_id, model\_id, status (`open`/`acked`/`resolved`), opened\_at, acked\_by, acked\_at, resolved\_at, peak\_value, note |
| `incident_events` | id, incident\_id, ts, type, message |
| `channels` | id, type, name, config (JSON, secrets encrypted), enabled |
| `notifications` | id, incident\_id, channel\_id, status, error, sent\_at |
| `api_keys` | id, name, prefix, key\_hash, scope (JSON), last\_used\_at, created\_by |
| `audit_log` | id, user\_id, action, entity, entity\_id, diff, ts |

### Alert engine

1. Every 30 s, for each enabled rule, query the metric over the last `duration_s` (e.g. p95 over 5 min).
2. Compare with the threshold; keep a per-rule state: `ok` → `pending` (breach started) → `firing` (breached for the full duration).
3. On `firing`: open an incident (one open incident per rule + model), send notifications to the rule's channels.
4. Re-notify every 30 min while open and not acknowledged (configurable); stop after ack.
5. When the metric is back to normal for 2 evaluations: resolve the incident and send a "resolved" message with duration.
6. Skip models in maintenance; don't fire `p95` rules when there are fewer than 20 requests in the window (avoids noise at low traffic).

Built-in default rules for every new model: Down for 1 min (critical), error rate > 5% for 5 min (critical), p95 > latency target for 10 min (warning).

## 8. Frontend (React)

The frontend has 8 pages. Overview (all models at a glance) and Model detail (charts with deploy markers) are the heart of the product and the demo. Everything refreshes on its own: polling every 15–30 s for charts, WebSocket for status changes and new incidents.

### Pages

| Route | Page | What's on it |
| --- | --- | --- |
| `/login` | Login | Email, password |
| `/` | Overview | Top bar counts (Healthy / Degraded / Down / Unknown), filters (environment, team, tag, status), search; grid of model cards: status dot, name, live version chip, p95 sparkline (1 h), RPS, error %, 24 h uptime; open incidents banner |
| `/models/:slug` | Model detail | Header (status, version, owner, endpoint, maintenance toggle); time range (15 m / 1 h / 6 h / 24 h / 7 d / 30 d / custom); KPI cards; charts: latency p50/p95/p99, requests/s, error rate, CPU/memory, GPU; deploy markers (vertical lines with version labels) on every chart; tabs: Versions, Deployments, Health checks, Errors, Alert rules |
| `/models/:slug/compare` | Version compare | Pick two versions or before/after a deploy; side-by-side KPIs with change % (green/red), overlaid latency chart |
| `/models/new` | Register model | Form: name, slug, framework, task, environment, endpoints, latency target, tags; shows SDK snippet and Docker labels with the new API key |
| `/incidents` | Incidents | Tabs: Open / Acknowledged / Resolved; table with model, rule, severity, started, duration, peak value; ack/resolve buttons; incident timeline drawer |
| `/alerts` | Alert rules + channels | Rule builder (metric → operator → threshold → for duration → severity → channels) with a live preview of how often it would have fired in the last 7 days; channel setup with Test button |
| `/settings` | Settings | Users and roles, API keys (create shows key once), retention, branding (logo/name for status page) |

### Charts

- Apache ECharts via `echarts-for-react`: time axis, zoom/brush to select a range (updates the page range), tooltips showing all series at a time.
- Deploy markers via `markLine`; click a marker → opens compare view for that deploy.
- Threshold line (latency target) shown as a dashed line.
- Gaps shown as gaps (no straight lines over missing data); "No data" states.
- Sparklines on Overview cards: small line, no axes, coloured by status.
- Units in axis titles: ms, req/s, %, MB.

### Key components

- `ModelCard`, `StatusDot` (colour + icon + text for accessibility), `VersionChip`, `KpiCard` (value + change vs previous period), `TimeRangePicker`, `MetricChart`, `DeployTimeline`, `HealthCheckTable`, `IncidentDrawer`, `RuleBuilder`, `CodeSnippet` (copy button), `ConfirmDialog`.
- `useStatusSocket()`: WebSocket with reconnect; updates TanStack Query cache and shows toasts ("helmet-detector is Down").
- Optional browser notifications and sound for critical incidents.

### UX details

- Dark mode default (ops dashboards are often on a wall screen); "TV mode" (`/tv`) with large Overview cards, auto-cycling detail pages, no navigation.
- All times in local timezone (IST) with UTC on hover.
- URL holds filters and time range, so links can be shared.
- Empty state on first run: "Start the demo models" button that shows the `docker compose --profile demo up` command.

## 9. Repo structure, config and Docker deployment

One repo holds the backend, frontend, Python SDK and demo models. `docker compose up` runs the board (6 services); `--profile demo` adds three demo models and a traffic generator, so anyone sees live charts in about two minutes.

### Folder layout

```text
modelops-board/
├── backend/
│   ├── app/
│   │   ├── main.py               # API entry
│   │   ├── worker.py             # collectors, flusher, alerts, jobs entry
│   │   ├── api/v1/               # models, versions, deployments, metrics, alerts, incidents, ingest, ...
│   │   ├── collectors/           # health.py, prometheus.py, docker.py, gpu.py
│   │   ├── ingest/               # schemas.py, flusher.py
│   │   ├── alerts/               # evaluator.py, state.py, notifiers/ (slack, email, telegram, webhook)
│   │   ├── status/               # compute.py, broadcaster.py
│   │   ├── queries/              # timeseries.py (source selection, gap fill)
│   │   ├── core/  db/  schemas/
│   ├── alembic/                  # incl. Timescale hypertables, aggregates, retention
│   ├── tests/
│   └── Dockerfile
├── frontend/
│   ├── src/pages/  src/components/  src/hooks/  src/api/  src/store/
│   └── Dockerfile
├── sdk/python/modelops/          # client.py, fastapi.py, track.py, buffer.py; pyproject.toml
├── demo/
│   ├── sentiment-api/  image-classifier/  flaky-model/
│   └── traffic/locustfile.py
├── deploy/
│   ├── docker-compose.yml
│   ├── nginx.conf
│   └── docker-socket-proxy.env
├── docs/                         # architecture.png, screenshots, sdk.md, api.md
├── .env.example
├── Makefile                      # make up, make demo, make test, make seed
└── README.md
```

### Environment variables

| Variable | Example | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql+asyncpg://mo:pass@db:5432/modelops` | TimescaleDB |
| `REDIS_URL` | `redis://redis:6379/0` | Ingest stream, cache, WS pub/sub |
| `JWT_SECRET` | 64 random chars | Auth |
| `CHANNEL_SECRET_KEY` | Fernet key | Encrypt webhook URLs/tokens at rest |
| `HEALTH_INTERVAL_S` / `HEALTH_TIMEOUT_S` | `15` / `5` | Health checker |
| `SCRAPE_INTERVAL_S` | `15` | Prometheus + Docker collectors |
| `ALERT_EVAL_INTERVAL_S` | `30` | Alert engine |
| `INGEST_FLUSH_MS` / `INGEST_MAX_BATCH` | `1000` / `5000` | Flusher |
| `RAW_RETENTION_DAYS` | `7` | Timescale retention |
| `DOCKER_HOST` | `tcp://socket-proxy:2375` | Read-only Docker access |
| `ENABLE_GPU` | `true` / `false` | GPU collector |
| `SMTP_*`, `TELEGRAM_BOT_TOKEN` | — | Notifications (Slack uses per-channel webhook URLs) |
| `PUBLIC_BASE_URL` | `https://modelops.example.com` | Links in alerts |
| `FIRST_ADMIN_EMAIL` / `FIRST_ADMIN_PASSWORD` | — | Seed admin |
| `VITE_API_URL` / `VITE_WS_URL` | `/api/v1` / `/ws` | Frontend |

### Docker Compose services

| Service | Image | Notes |
| --- | --- | --- |
| `nginx` | `nginx:alpine` | Serves frontend, proxies `/api` and `/ws` (WebSocket upgrade headers) |
| `api` | backend image | `uvicorn app.main:app --workers 2` |
| `worker` | backend image | `python -m app.worker` (single instance, or leader election if scaled) |
| `db` | `timescale/timescaledb:latest-pg16` | Volume `pgdata` |
| `redis` | `redis:7-alpine` |  |
| `socket-proxy` | `tecnativa/docker-socket-proxy` | Only container read permissions |
| `sentiment-api`, `image-classifier`, `flaky-model`, `traffic` | demo images | `profiles: [demo]` |

### Deploy steps

1. VM with Docker; clone repo; `cp .env.example .env` and fill secrets.
2. `docker compose up -d --build` (add `--profile demo` for demo models).
3. Migrations run automatically on API start (or `docker compose exec api alembic upgrade head`).
4. Log in as the seeded admin; create an API key; add channels and test them.
5. HTTPS with Caddy or Certbot; restrict `/ingest` to your network or require API keys (always).
6. Backups: nightly `pg_dump` (Timescale-aware) to S3 or another disk.
7. Monitor the monitor: an external uptime check (e.g. Uptime Kuma or a free pinger) on `/system/health`.

## 10. Security, testing and performance

The board sees internal endpoints and receives data from production services, so ingest uses scoped API keys, the Docker socket is read-only through a proxy, health checks can't be pointed at arbitrary internal URLs by viewers, and secrets for channels are encrypted. Tests cover the SDK, ingest, time-series queries, status rules and the alert state machine.

### Security

- JWT auth for the UI; roles: admin (users, keys, channels), editor (models, rules, incidents), viewer (read-only).
- Ingest API keys: random 32-byte tokens shown once, stored as SHA-256 hashes with a visible prefix (`mo_live_ab12…`); scoped to specific models or all; revocable; `last_used_at` tracked.
- Rate limiting on ingest per key (e.g. 100 batches/s) and on login.
- Request size limit on ingest (e.g. 5 MB gzip); strict Pydantic validation; reject timestamps far in the future/past.
- SSRF protection: only editors/admins can set health/metrics URLs; optional allowlist of hosts/networks; never follow redirects to other hosts; no response bodies shown beyond the first 500 characters.
- Docker access only through `docker-socket-proxy` with read-only container permissions; never mount `/var/run/docker.sock` directly into the API.
- Channel secrets (Slack webhook URLs, bot tokens, SMTP passwords) encrypted with Fernet; masked in UI.
- Audit log for changes to rules, channels, keys, users and maintenance mode.
- HTTPS, CORS locked to the board origin, secure cookies if used.
- Prediction logging (Phase 2) off by default; sample rate and field masks to avoid storing PII.

### Testing

| Area | Tests | Tool |
| --- | --- | --- |
| SDK | Timing accuracy, error capture, batching, backoff, bounded queue drop, no blocking when board is down, overhead benchmark | pytest, pytest-benchmark |
| Ingest | Valid/invalid batches, auth, rate limits, flusher writes all rows | pytest + httpx, Timescale test container |
| Time-series queries | Percentiles vs NumPy on known data, source switching by range, gap filling | pytest |
| Status rules | Each transition: Healthy → Degraded → Down → Healthy, Unknown, Maintenance | pytest with fake clock |
| Alert engine | ok → pending → firing → resolved; re-notify; ack stops re-notify; low-traffic guard; no duplicate incidents | pytest with fake clock |
| Collectors | Prometheus parser with sample outputs; Docker labels; health timeouts | pytest, respx mocks |
| Frontend | Charts render with gaps and markers; WebSocket status toast; rule builder | Vitest + RTL; Playwright E2E with demo profile |
| Load | 2,000 events/s for 30 min; dashboard queries under load | Locust / k6 |
| End-to-end demo | Flip `flaky-model` to error mode → incident opens → Slack message → resolve | Scripted Playwright + mock webhook |

### Performance targets

| Metric | Target |
| --- | --- |
| SDK overhead | ≤ 1 ms per request (p99) |
| Ingest throughput (2 vCPU) | ≥ 2,000 events/s sustained |
| Overview API (50 models) | ≤ 300 ms |
| Model detail chart query (24 h, 1-min) | ≤ 200 ms |
| Status change → UI update | ≤ 20 s |
| Breach → notification | ≤ 60 s after duration elapses |

Targets, not measured results; publish your load-test numbers in the README.

### Performance tips

- Batch inserts with `COPY` (asyncpg `copy_records_to_table`), not row-by-row.
- Always query continuous aggregates for ranges over a few hours.
- Cache Overview response in Redis for 10 s.
- Downsample chart points server-side to \~500 per series (LTTB) before sending.
- Compression policy on hypertable chunks older than 1 day.

## 11. Roadmap, risks and launch plan

A working MVP takes about 4 weeks part-time, with the demo profile, README and video in week 5. Build the data path first (SDK → ingest → TimescaleDB → chart), because everything else depends on it.

### Build plan (one step after another)

1. **Week 1: Data path.** TimescaleDB schema + aggregates, ingest endpoint + Redis flusher, Python SDK with FastAPI middleware, `sentiment-api` demo model + Locust traffic. *Gate: p95 for the demo model matches a NumPy check on the same data.*
2. **Week 2: Registry + collectors.** Models/versions/deployments API, health checker, Prometheus scraper, Docker collector via socket proxy, status computation, WebSocket. *Gate: stopping a demo container turns it Down within 45 s.*
3. **Week 3: Frontend.** Overview grid with sparklines, Model detail with ECharts and deploy markers, register-model page with SDK snippet, version compare. *Gate: a deploy event shows as a marker and compare shows before/after.*
4. **Week 4: Alerts.** Rule builder, evaluator state machine, incidents, Slack/Telegram/email/webhook, default rules, maintenance mode, auth + roles + API keys. *Gate: `flaky-model` error mode opens an incident and sends Slack within 1 min of the rule duration.*
5. **Week 5: Ship.** Demo profile, load test numbers, README with architecture + GIF, 2-minute video, deploy a public read-only demo. *Gate: `docker compose --profile demo up` works on a fresh machine.*
6. **Phase 2 (weeks 6–10):** prediction logging, drift detection (Evidently), SLOs + weekly reports, LLM metrics (tokens, cost, TTFT), canary view, public status page, TV mode polish, high-traffic histogram mode.
7. **Phase 3 (later):** rollback/restart/scale actions, Kubernetes discovery, MLflow integration, anomaly detection, JS/Go SDKs.

### Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| SDK slows down production models | Nobody adopts it | Non-blocking buffer, background flush, overhead benchmark in CI |
| Ingest overload during traffic spikes | Lost data, slow board | Redis buffer, COPY batches, histogram mode, rate limits |
| Alert noise | Alerts ignored | Durations, low-traffic guard, re-notify limits, maintenance mode, rule preview |
| Docker socket access risk | Host compromise | Read-only socket proxy, no write endpoints in v1 |
| SSRF via health URLs | Internal network probing | Role restriction, host allowlist, no redirects |
| Competing with Grafana | "Why not Grafana?" | Position as model-aware (versions, deploy markers, drift); read existing Prometheus |
| Storage growth | Disk full | Retention + compression policies, disk usage on system page |
| Single worker failure | No checks or alerts | Health of worker on `/system/health`, Docker restart policy, external uptime ping |

### Demo and portfolio plan

- **Demo video (2 min):** Overview with 3 live models → open model detail with live charts → deploy a new version (marker appears) → compare v1 vs v2 → flip `flaky-model` to slow mode → Degraded, then Down → Slack/Telegram alert on phone → acknowledge → recovery and "resolved" message.
- **README:** problem, GIF, architecture diagram, 3-line SDK example, "Why not Grafana" section, load-test numbers, quick start, roadmap.
- **Live demo:** read-only public instance with the demo profile running.
- **Cross-project story:** connect VisionGuard (detector FPS, inference time) and DocMind (latency, tokens, cost) to the board and show all three in one screenshot.
- **Portfolio:** move ModelOps Board from "next up" to "in progress", then "live" with links.
- **Offer to clients:** "Monitoring for your deployed ML models in 3–5 days: dashboard, alerts, version tracking."

### Master checklist

- [ ] TimescaleDB schema, hypertables, continuous aggregates, retention
- [ ] Ingest endpoint + Redis buffer + COPY flusher
- [ ] Python SDK (FastAPI middleware, track(), custom metrics, buffer, backoff)
- [ ] SDK overhead benchmark
- [ ] Models, versions, deployments API
- [ ] Health checker
- [ ] Prometheus scraper
- [ ] Docker collector via socket proxy
- [ ] GPU metrics (optional)
- [ ] Status computation + WebSocket
- [ ] Overview page with sparklines
- [ ] Model detail with ECharts + deploy markers
- [ ] Version compare
- [ ] Alert rules, evaluator, incidents
- [ ] Slack, Telegram, email, webhook notifications
- [ ] Auth, roles, API keys, audit log
- [ ] Demo models + traffic generator + demo profile
- [ ] Tests (SDK, queries, status, alerts) in CI
- [ ] Load test numbers in README
- [ ] Architecture diagram, GIF, 2-minute video, live demo

### Open questions

- Store metrics in TimescaleDB only, or support reading an existing Prometheus as the main source for clients who already have it?
- Which demo models do you want: generic ones, or the real VisionGuard detector and DocMind service from day one?
- Should Phase 3 "actions" (rollback, restart) be in scope at all, given the security risk of write access to Docker?
