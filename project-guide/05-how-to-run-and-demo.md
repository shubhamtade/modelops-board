# 05 - How to Run and Demo

## Ports

| Service | Port |
|---|---|
| Backend API | 8000 (use 8010 if 8000 is busy) |
| Frontend (Vite dev) | 5173 (next free port if busy) |
| Docker web UI | 8080 |
| MongoDB | 27017 |
| Demo models | 9001 sentiment-api, 9002 flaky-model, 9003 image-classifier |
| Ollama / vLLM (optional) | 11434 / 8001 |

## Logins

| Role | Email | Password |
|---|---|---|
| admin | admin@modelops.local | admin123 |
| editor | editor@modelops.local | editor123 |
| viewer | viewer@modelops.local | viewer123 |

Demo ingest API key: `mo_live_demo_key_change_me`. Change passwords and `JWT_SECRET` outside a demo.

## Option A: without Docker (Windows PowerShell)

Prerequisites: Python 3.11+, Node 18+, MongoDB running on `localhost:27017`.

1. Terminal 1: run `start-backend.ps1` (creates a virtual environment, installs dependencies, copies `.env.example` to `.env`, starts uvicorn, seeds data).
2. Terminal 2: run `start-frontend.ps1` and open the printed URL (normally http://localhost:5173).
3. Terminal 3: run `start-demo.ps1` to start the three demo models and the traffic generator.

If PowerShell blocks scripts, allow them for the current session with `Set-ExecutionPolicy -Scope Process Bypass`.

Port 8000 busy: pass `-Port 8010` to the backend script, and `-ApiPort 8010` to the frontend and demo scripts.

## Option B: Docker Compose

- `docker compose up -d --build` starts MongoDB, the API (port 8000) and the web UI (port 8080).
- Add `--profile demo` to also start the demo models and traffic generator.
- In Docker the seeded health URLs point to `localhost`, so edit each model's health URL to the container hostname (for example `http://sentiment-api:9001/health`) to make health checks pass. SDK events flow regardless.
- Note: the image builds have not been verified yet. Prefer Option A for the presentation.

## Configure the AI Team

- **NVIDIA NIM**: open Settings, AI Model, choose the NVIDIA preset (base URL `https://integrate.api.nvidia.com/v1`), paste your key, pick a model, press Test. Alternatively set `LLM_API_KEY` in `backend/.env` and restart.
- **Ollama**: install Ollama, pull a model (for example `llama3.1`), choose the Ollama preset in Settings (no key needed), press Test.
- **vLLM**: serve a model with vLLM's OpenAI server on port 8001, choose the vLLM preset, set the model name to the served one, press Test.
- Settings are stored in MongoDB, so the switch takes effect immediately without restart.

## 2-minute demo script

| Time | Do | Say |
|---|---|---|
| 0:00 | Open Overview | "This is the fleet: three models, status, RPS, error rate and a p95 sparkline each, updating live. The green dot in the header is the WebSocket." |
| 0:20 | Open sentiment-api detail, switch range to 24h | "p50, p95, p99, throughput and error rate. The vertical markers are deployments; here v1 to v2 six hours ago changed latency. The dashed line is the latency target." |
| 0:45 | Open Compare | "Version comparison puts v1 and v2 side by side over the same range, so a regression is attributable to a release." |
| 1:00 | Run `python demo/flaky_mode.py error` (back to normal: `python demo/flaky_mode.py normal`) and show Overview | "I make this model fail. Within seconds the status engine flips it to Down with a reason, and after the rule duration an incident opens, with the alert rules visible under Alerts." |
| 1:20 | Open Incidents, acknowledge one | "Incidents have a timeline, peak value, acknowledge and resolve, and auto-resolve when the metric recovers." |
| 1:35 | Open AI chat, ask "Which model is unhealthy and why?" | "The Senior Developer sees live data, delegates to the reliability and performance specialists in parallel, then synthesizes one answer." |
| 1:50 | Open AI Team page | "Each agent's memory grows after conversations and is de-duplicated; I can inspect or edit it. The LLM provider is switchable in Settings." |

Backup if there is no LLM key: show the graceful "LLM error" card, then explain the pipeline using the Team page and doc 04.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Backend fails to start with a Mongo error | MongoDB is not running on 27017; start the service |
| Port already in use | Use the `-Port` / `-ApiPort` parameters |
| UI shows network errors | Frontend proxy points at the wrong API port; restart the frontend script with the right `-ApiPort` |
| Charts are empty for live data | Demo traffic is not running; start `start-demo.ps1`. Seeded 24 h data still shows history |
| Model stays "unknown" | No health URL and no recent events |
| Model shows down in Docker | Health URL still points to `localhost`; use the container hostname |
| AI chat shows "LLM error" | Missing or wrong key, wrong base URL or model name; use the Test button in Settings |
| Login fails | Seeded users are only created when missing; confirm email and password above |
| PowerShell blocks scripts | `Set-ExecutionPolicy -Scope Process Bypass` |
