<p align="center"><img src="docs/media/banner.png" alt="ModelOps Board: a self-hosted monitoring dashboard for ML models in production" width="100%"></p>

<p align="center"><b>One model-centric dashboard for every ML model in production: is it up, is it fast, what changed, and who gets paged.</b></p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white" alt="Python 3.11">
  <img src="https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/MongoDB-7-47A248?logo=mongodb&logoColor=white" alt="MongoDB 7">
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" alt="React 18">
  <img src="https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white" alt="Vite">
  <img src="https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 3">
  <img src="https://img.shields.io/badge/WebSocket-live-010101?logo=socketdotio&logoColor=white" alt="WebSocket">
  <img src="https://img.shields.io/badge/Docker_Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose">
</p>

---

## Demo

<p align="center"><img src="docs/media/demo-preview.gif" alt="9-second preview of ModelOps Board" width="100%"></p>

[![Watch the full demo](docs/media/demo-thumbnail.png)](docs/media/demo.mp4)

▶ Full 2-minute walkthrough (1080p MP4)

---

## Overview

ModelOps Board is a self-hosted monitoring dashboard for ML models in production. It shows latency percentiles, error rates, health, versions, deployments, alerts and incidents in one place. It also has an **AI Team**: a Senior Developer agent and a group of specialists with persistent memory that can explain what is happening across your models.

### The problem

ML services fail differently from normal web services:

- Latency creeps up after a new model version, and nobody notices until users complain.
- Errors spike for one model only, and it is hard to tell which deployment caused it.
- "Which version is live right now?" needs a Slack thread to answer.

Teams end up stitching together Grafana, Prometheus, a spreadsheet of versions and a Slack channel.

### The solution

ModelOps Board gives you one model-centric view. Each model reports through a 3-line Python SDK. The board runs health checks, computes a clear status, draws deployment markers on every chart, compares versions side by side, opens incidents when rules break, and sends notifications. When you want to know *why*, you ask the AI Team, which reads live data before it answers.

---

## Key features

**Monitoring**
- **Live fleet overview**: status (healthy / degraded / down / maintenance), RPS, error rate and a p95 sparkline per model, updated over WebSocket.
- **Per-model detail**: p50 / p95 / p99 latency, throughput and error-rate charts with deployment markers.
- **Version comparison**: v1 vs v2 side by side, so a regression can be tied to a release.
- **Status engine** with explicit rules (health-check failures, error rate, latency vs target).
- **TV mode** (`/tv`): a large, wall-screen view of the fleet.

**Alerting and incidents**
- **Alert rules** on p50 / p95 / p99, `error_rate`, `rps` and `down`, with duration and severity.
- **Channels**: Slack, webhook, Telegram and email.
- **Incidents** with acknowledge, resolve and auto-resolve.

**Versions and deployments**
- Versions and deployments are reported by the SDK, by CI (`POST /deployments`) or manually.

**Integration**
- **Python SDK** (3 lines for FastAPI): non-blocking, bounded buffer, retries, and it never raises into your app.
- **API keys** for ingest.

**AI Team**
- A Senior Developer agent that knows the whole project and delegates to specialists: performance, reliability, release, integration and data architecture.
- Agent memory and chat history are stored in MongoDB.
- The LLM is switchable at runtime: NVIDIA NIM, Ollama, vLLM or any OpenAI-compatible endpoint.

**Security and UX**
- **Auth and roles**: admin / editor / viewer with JWT login.
- Light and dark theme, and keyboard shortcuts (`g` then `o`/`i`/`a`/`c`/`t`/`s`/`v` to jump between pages, `/` to focus search).

**Demo-ready**
- Three demo models and a traffic generator, so the charts come alive in minutes.

---

## How it works

```mermaid
flowchart LR
  subgraph Models
    M1[sentiment-api + SDK]
    M2[flaky-model + SDK]
    M3[image-classifier + SDK]
  end
  M1 & M2 & M3 -- "POST /api/v1/ingest/* (X-API-Key)" --> API
  subgraph Board["FastAPI process"]
    API[REST API /api/v1]
    HC[Health checker]
    SE[Status engine]
    AE[Alert engine]
    AI[AI Team: Senior Dev + specialists]
    WS[WebSocket /ws/status]
  end
  HC -- "GET health_url" --> Models
  API <--> DB[(MongoDB)]
  HC --> DB
  SE --> DB
  AE --> DB
  AI <--> DB
  AI -- "OpenAI-compatible /chat/completions" --> LLM[NVIDIA NIM / Ollama / vLLM]
  SE --> WS
  AE --> WS
  AE -- notifications --> N[Slack / Webhook / Telegram / Email]
  WS --> UI[React dashboard]
  API <--> UI
```

1. **Ingest.** Each model uses the SDK to send request events, heartbeats and custom metrics to `/api/v1/ingest/*` with an API key.
2. **Store.** Raw request events go into MongoDB with a 7-day TTL. Percentiles are computed from them with aggregation queries.
3. **Check.** The health checker calls each model's `health_url` on a schedule (every 15 s by default).
4. **Decide.** The status engine turns health checks, error rate and latency into a status for each model.
5. **Alert.** The alert engine evaluates rules (every 30 s by default), opens and resolves incidents, and sends notifications.
6. **Show.** The React UI reads the REST API and receives live events over `/ws/status`.
7. **Explain.** The AI Team builds context from live data and its memory, then calls an OpenAI-compatible LLM.

The health checker, status engine and alert engine run as asyncio tasks inside the API process, so a single `uvicorn` command runs everything.

---

## Tech stack

| Layer | Technology |
|---|---|
| Backend | Python 3.11, FastAPI, motor (async MongoDB), Pydantic, JWT auth (python-jose, bcrypt), httpx |
| Database | MongoDB 7 (TTL indexes for raw events) |
| Frontend | React 18, Vite, JavaScript (JSX), Tailwind CSS 3, Recharts, react-router 6, axios, Framer Motion |
| Realtime | WebSocket (`/ws/status`) |
| SDK | Python, httpx only |
| AI | OpenAI-compatible chat API: NVIDIA NIM, Ollama, vLLM |
| Packaging | Docker Compose, PowerShell start scripts |

---

## Who it's for

- **ML engineers**: register models, check latency after a deploy and compare versions.
- **On-call / DevOps**: watch status, receive alerts and acknowledge incidents.
- **Team leads**: see the health of every model on one screen, or on a wall in TV mode.
- **Stakeholders (viewer role)**: read-only access to status.
- **Small teams** who need model monitoring but find a full MLOps platform too heavy.

### Why not Grafana?

Grafana is a superb generic charting tool, but it does not know what a *model* is. ModelOps Board ships model-centric concepts out of the box: versions and deployment markers on every chart, version-vs-version comparison, status rules per model, incidents with ack/resolve, a 3-line SDK, and an AI assistant with live context. It is an opinionated product for ML teams, not a dashboard builder. You can still export to Grafana later.

---

## Getting started

### Prerequisites

- Python 3.11+
- Node 18+
- MongoDB running on `localhost:27017` (for example MongoDB Community Server as a Windows service)
- Or, instead of all three: Docker with Docker Compose

### Ports

| Service | Port |
|---|---|
| Backend API | 8000 (use 8010 if 8000 is busy) |
| Frontend (Vite dev) | 5173 (next free port if busy) |
| Docker web UI | 8080 |
| MongoDB | 27017 |
| Demo models | 9001 sentiment-api, 9002 flaky-model, 9003 image-classifier |
| Ollama / vLLM (optional) | 11434 / 8001 |

### Option A: Windows PowerShell, no Docker

Clone the repo and open three terminals in the repo root:

```powershell
git clone https://github.com/shubhamtade/modelops-board.git
cd modelops-board

# Terminal 1 - API (creates .venv, installs deps, copies .env.example to .env, seeds data)
.\start-backend.ps1

# Terminal 2 - UI at http://localhost:5173
.\start-frontend.ps1

# Terminal 3 - demo models on 9001/9002/9003 + traffic generator
.\start-demo.ps1
```

If PowerShell blocks scripts, run `Set-ExecutionPolicy -Scope Process Bypass`.

**Port 8000 already in use?** Pick another port and pass it to all three scripts:

```powershell
.\start-backend.ps1 -Port 8010
.\start-frontend.ps1 -ApiPort 8010
.\start-demo.ps1 -ApiPort 8010
```

If 5173 is busy, Vite picks the next free port automatically (check the terminal output).

### Option B: Docker Compose

```bash
docker compose up -d --build                    # board: UI http://localhost:8080, API http://localhost:8000
docker compose --profile demo up -d --build     # + demo models and traffic
```

- Demo containers report to `http://api:8000` (set through `MODELOPS_URL`).
- All demo apps share `demo/Dockerfile`. The compose service picks the app with `APP_DIR` and `PORT`.
- The seeded models' health URLs point at `localhost:900x`. In Docker, edit each model's health URL to `http://sentiment-api:9001/health`, `http://flaky-model:9002/health` and `http://image-classifier:9003/health`. Events from the SDK flow either way.
- The API container reads `backend/.env` if it exists.

> Note: the Docker image builds have not been fully verified yet. Option A is the tested path.

### Default logins

| Role | Email | Password |
|---|---|---|
| admin | admin@modelops.local | admin123 |
| editor | editor@modelops.local | editor123 |
| viewer | viewer@modelops.local | viewer123 |

Demo ingest API key: `mo_live_demo_key_change_me`. Create real keys under **Settings / API keys**. Change the default passwords and `JWT_SECRET` before using the board outside a demo.

### Environment variables

Copy `backend/.env.example` to `backend/.env` (the backend start script does this for you) and edit as needed.

| Variable | Default | Purpose |
|---|---|---|
| `MONGODB_URL` | `mongodb://localhost:27017` | MongoDB connection string |
| `MONGODB_DB` | `modelops` | Database name |
| `JWT_SECRET` | `change-me-to-64-random-characters` | Secret used to sign login tokens. **Change it.** |
| `JWT_EXPIRE_MINUTES` | `1440` | Login token lifetime |
| `FIRST_ADMIN_EMAIL` | `admin@modelops.local` | Seeded admin user |
| `FIRST_ADMIN_PASSWORD` | `admin123` | Seeded admin password |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed UI origins |
| `HEALTH_INTERVAL_S` | `15` | Seconds between health checks |
| `HEALTH_TIMEOUT_S` | `5` | Health-check timeout |
| `STATUS_INTERVAL_S` | `15` | Seconds between status computations |
| `ALERT_EVAL_INTERVAL_S` | `30` | Seconds between alert evaluations |
| `RAW_RETENTION_DAYS` | `7` | Retention for raw request events |
| `LLM_PROVIDER` | `nvidia` | Default LLM provider (can be changed in Settings) |
| `LLM_BASE_URL` | `https://integrate.api.nvidia.com/v1` | OpenAI-compatible base URL |
| `LLM_MODEL` | `meta/llama-3.1-70b-instruct` | Model name |
| `LLM_API_KEY` | *(empty)* | Your LLM API key. Never commit it. |

### Configure the AI Team

- **NVIDIA NIM**: in the UI go to *Settings -> AI Model*, pick the NVIDIA preset and paste your key. Or set `LLM_API_KEY` (and optionally `LLM_BASE_URL`, `LLM_MODEL`) in `backend/.env` and restart.
- **Ollama (local, no key)**: `ollama pull llama3.1`, then choose the Ollama preset with base URL `http://localhost:11434/v1` and model `llama3.1`.
- **vLLM**: `vllm serve <model> --port 8001`, then choose the vLLM preset (`http://localhost:8001/v1`) with that model name.

Press **Test** on the settings page to verify the connection. Settings are stored in MongoDB, so a switch takes effect without a restart.

### Try the demo

1. Start everything and open the dashboard. All three demo models go healthy within about a minute.
2. Flip the flaky model to errors:
   `python demo/flaky_mode.py error`
   (or `curl -X POST localhost:9002/admin/mode -H "Content-Type: application/json" -d "{\"mode\":\"error\"}"`).
3. Watch `flaky-model` go **Degraded**, then **Down** as the error rate climbs. The default alert rule opens an **incident**, and a live toast appears over WebSocket.
4. Try `slow` (800-1500 ms latency, p95 breach) or `down` (health returns 503).
5. Set it back with `python demo/flaky_mode.py normal` and watch the incident auto-resolve.
6. Ask the AI Team: "Why did flaky-model degrade in the last 10 minutes?"

### Run the tests

```powershell
# Backend tests (AI parsing, memory helpers, query math)
cd backend
.\.venv\Scripts\python.exe -m pytest

# SDK tests
cd ..\sdk\python
python -m pytest
```

---

## Integrate your own model

### SDK in 3 lines

```python
from modelops import ModelOps
mo = ModelOps("http://localhost:8000", "mo_live_demo_key_change_me", model="my-model", version="v1")
mo.instrument_fastapi(app, include=["/predict"])
```

The SDK also offers `with mo.track(): ...`, `@mo.track_fn`, `mo.record(...)`, `mo.record_custom("queue_len", 12)` and `mo.report_deployment("v2")`. See [sdk/python/README.md](sdk/python/README.md).

### Report deployments from CI

```bash
curl -X POST http://localhost:8000/api/v1/deployments -H "X-API-Key: $MODELOPS_API_KEY" \
  -H "Content-Type: application/json" -d '{"model":"my-model","version":"v3","git_sha":"abc123"}'
```

---

## API overview (`/api/v1`)

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `GET /auth/me` |
| Overview | `GET /overview` |
| Models | `GET/POST /models`, `GET/PATCH/DELETE /models/{slug}`, `POST /models/{slug}/maintenance` |
| Metrics | `GET /models/{slug}/metrics`, `/summary`, `/compare`, `/health-checks`, `/errors` |
| Versions / deploys | `GET/POST /models/{slug}/versions`, `GET /models/{slug}/deployments`, `POST /deployments` |
| Ingest (API key) | `POST /ingest/requests`, `/ingest/heartbeat`, `/ingest/custom` |
| Alerts | `/alert-rules`, `/channels` (+ `/test`), `/incidents` (+ `/ack`, `/resolve`) |
| Admin | `/api-keys`, `/users`, `GET /system/health` |
| AI Team | `/settings/llm` (+ `/test`, `/models`), `/agents` (+ memories), `/chat/sessions` (+ messages) |
| WebSocket | `/ws/status`: `status_change`, `incident_opened`, `incident_resolved`, `deployment` |

Interactive API docs: `http://localhost:8000/docs`. Full contract: [docs/CONTRACT.md](docs/CONTRACT.md).

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Backend fails to start with a Mongo error | MongoDB is not running on 27017. Start the service. |
| Port already in use | Use the `-Port` / `-ApiPort` parameters. |
| UI shows network errors | The frontend proxy points at the wrong API port. Restart the frontend script with the right `-ApiPort`. |
| Charts are empty for live data | Demo traffic is not running. Start `start-demo.ps1`. Seeded 24 h data still shows history. |
| Model stays "unknown" | It has no health URL and no recent events. |
| Model shows down in Docker | The health URL still points to `localhost`. Use the container hostname. |
| AI chat shows "LLM error" | Missing or wrong key, base URL or model name. Use the **Test** button in Settings. |
| Login fails | Seeded users are only created when missing. Check the email and password above. |
| PowerShell blocks scripts | `Set-ExecutionPolicy -Scope Process Bypass` |

---

## Project structure

```
modelops-board/
├── backend/            FastAPI app (app/api, collectors, status, alerts, ai), tests, Dockerfile
├── frontend/           React + Vite + Tailwind UI (pages, components, hooks), Dockerfile
├── sdk/python/         modelops SDK (client.py, buffer.py), tests
├── demo/               sentiment-api, flaky-model, image-classifier, traffic.py, run_all.py, flaky_mode.py
├── docs/               CONTRACT.md (API / data model contract), media/
├── docker-compose.yml
└── start-backend.ps1 / start-frontend.ps1 / start-demo.ps1
```

---

## Design decisions

- **MongoDB** instead of TimescaleDB + Redis. Percentiles are computed from raw `request_events` (7-day TTL) through aggregation. It is far simpler to run.
- **In-process workers**. The health checker, status engine and alert engine are asyncio tasks in the API process. There is no separate worker or Redis stream.
- **Plain JavaScript (JSX)** on the frontend rather than TypeScript.
- Prometheus scraping and Docker discovery are deferred to Phase 2.
- The **AI Team** was added on top of the original spec.

---

## Roadmap

- **Phase 2**: Prometheus scraping (`/metrics` histograms), Docker label discovery (`modelops.model`, `modelops.version`, `modelops.health`) through a read-only socket proxy, `log_prediction` sampling, Flask/Django adapters, GPU stats.
- **Phase 3**: drift and data-quality monitoring, SLOs and error budgets, multi-tenant orgs and SSO, long-term rollups, a TimescaleDB option for high traffic.

---

## Author

**Shubham Tade**

- Portfolio: [https://www.shubhamtade.in](https://www.shubhamtade.in)
- LinkedIn: [https://www.linkedin.com/in/shubham-tade/](https://www.linkedin.com/in/shubham-tade/)
