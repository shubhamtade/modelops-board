# 02 - Build Journey (2026-11-29)

## Timeline

| Step | What happened |
|---|---|
| 1. Requirements | Started from a single spec document designed for PostgreSQL + TimescaleDB + Redis with React, TypeScript and ECharts. The user changed the stack: Python FastAPI backend, React + Tailwind frontend, MongoDB database. The LLM must be NVIDIA NIM (`https://integrate.api.nvidia.com/v1`, OpenAI-compatible) with a Settings page to switch to Ollama or vLLM. They also asked for an in-app "Senior Developer" AI agent that understands the whole project, with specialist sub-agents, memory that grows and updates every time, and persistent chat memory. |
| 2. Design decisions | Mapped the spec onto the new stack (table below). |
| 3. Contract first | The lead (Claude) wrote the shared backend skeleton: config, db helpers, security (JWT, API-key dependencies), WebSocket manager and `main.py`. It then wrote `docs/CONTRACT.md`, defining every endpoint, JSON shape, collection and module name, and which module each builder owns. |
| 4. Parallel build | Four specialist builder agents worked at the same time against the contract: backend-core, backend-AI, frontend, SDK + demo + DevOps. |
| 5. Integration testing | Ran the whole system, fixed port conflicts, verified in a real browser, verified the alert pipeline and the AI team. |
| 6. UI polish | A separate "UI polish and animation pass" was started afterwards by another agent (visual improvements to the dashboard). |

## Design decisions and trade-offs

| Decision | Instead of | Reason | Trade-off |
|---|---|---|---|
| MongoDB with TTL indexes | TimescaleDB with retention policies | User requirement; TTL deletes old raw events automatically | No continuous aggregates; all percentiles come from raw events |
| Percentiles computed in Python from raw `request_events` | SQL percentile aggregates / rollups | Simple and exact at MVP scale | CPU and memory grow with traffic; fine for a handful of models |
| No Redis; workers as asyncio tasks in the FastAPI lifespan | Redis queue plus separate worker processes | One command runs everything; fewer moving parts | Single process only; two API replicas would duplicate worker work |
| In-process WebSocket broadcaster | Redis pub/sub | Same reason | Does not fan out across multiple API instances |
| JavaScript | TypeScript | Faster to build for the deadline | Less compile-time safety |
| Recharts | ECharts | Simpler React integration | Fewer chart types |
| OpenAI-compatible client over httpx | A vendor SDK | One code path for NIM, Ollama, vLLM | Limited to the common API subset |
| Contract-first parallel build | Sequential build | Speed; builders do not block each other | Needs an exact contract; mismatches surface at integration |

## The four builders

- **backend-core**: auth, models, versions, deployments, metrics, ingest, alerts, incidents, channels, API keys, users, the health / status / alert loops, and the seed with 24 hours of synthetic data (flaky-model error spike, and a v1 to v2 deployment with a visible latency change).
- **backend-AI**: LLM client, project knowledge base, agents, memory, live context snapshot, orchestrator and the AI endpoints.
- **frontend**: 10 pages (Login, Overview, ModelDetail, Compare, NewModel, Incidents, Alerts, AiChat, AiTeam, Settings) with shared components and a polling hook that also reacts to WebSocket events.
- **SDK + demo + DevOps**: Python SDK, three demo models, a traffic generator, `docker-compose.yml`, PowerShell start scripts, README.

## Problems hit and how they were solved

| Problem | Solution |
|---|---|
| Port 8000 was occupied by the user's other project (DocMind) | Tested on 8010. Start scripts gained `-Port` / `-ApiPort` parameters, and the Vite proxy reads an `API_PORT` variable |
| No real LLM key available for testing | Used a fake OpenAI-compatible server to exercise the whole AI pipeline |
| LLM output is unreliable JSON (code fences, reasoning tags, extra text) | Defensive parsing helpers (strip think blocks, extract the first balanced JSON); fallbacks to "no delegation" or "no memories" |
| LLM failure must not break chat | The endpoint returns 200 with a readable "LLM error" assistant message |
| Background loops must never die | Each iteration is wrapped in try/except with logging, then sleeps |
| Low traffic could cause false alerts | Percentile alert rules need at least 20 requests; status needs at least 10 |

## Verification performed

- **Browser**: login, overview with live data, model detail charts with deploy markers and latency target line, WebSocket live indicator.
- **Alert pipeline, end to end**: flaky-model switched to error mode. The status engine marked it Down (error rate roughly 9.6 to 16 percent over two minutes), and "is down" and "high error rate" critical incidents opened.
- **AI team with a fake OpenAI-compatible server**: the planner delegated to reliability_engineer and perf_analyst, specialist replies were stored, the lead synthesized an answer, memories were extracted for each agent and de-duplicated on a repeated question. Without a key, chat returns a graceful "LLM error" card.
- **Tests**: 13 backend pytest tests (AI parsing and memory helpers, query math) and 5 SDK tests pass. The frontend production build succeeds.
- Test data was cleaned up afterwards.

## Not yet verified (be upfront about this)

- A real call to NVIDIA NIM (needs the user's API key).
- `docker compose up` image builds.
- Real Slack, Telegram and email delivery (email is log-only unless SMTP is configured).
- The 30-minute re-notify path.

## UI polish and animation pass

A separate agent was doing a visual polish pass while this guide was written. The frontend already has shared components such as toasts, status dots, agent avatars, drawers and modals, and a theme hook (dark by default). Do not claim specific animations in an interview unless you have seen them in the running app.
