# ModelOps Board - Project Guide

This folder explains the project end to end: what it is, how it was built, how it works, how to run and demo it, and a bank of interview questions with answers.

## Contents

| File | What it gives you |
|---|---|
| `01-project-overview.md` | Problem, goals, users, features (built vs roadmap), tech stack and why, success metrics |
| `02-build-journey.md` | Timeline of what was done on 2026-11-29, decisions, problems, verified vs pending |
| `03-architecture.md` | Components, data flow, data model, status rules, alert state machine, API, security, deviations from spec |
| `04-ai-team-deep-dive.md` | The AI Team: agents, orchestration pipeline, memory, LLM abstraction, failure handling, limits |
| `05-how-to-run-and-demo.md` | Run steps, ports, logins, NVIDIA/Ollama/vLLM setup, 2-minute demo script, troubleshooting |
| `06-future-improvements.md` | Honest roadmap and known gaps |
| `interview/` | 11 topic files of Q&A, each Basic, Intermediate, Advanced |

## Suggested study order (about 3 hours)

1. Read `01` and `02` (30 min) so you can tell the story.
2. Read `03` and `04` (60 min). These are the two things interviewers will probe: the monitoring pipeline and the AI team.
3. Rehearse the demo in `05` once, live (15 min).
4. Skim `interview/01-project-specific.md` out loud (30 min), then the topic files that match the job description.
5. Read `06` so you can answer "what would you change" honestly.

## 30-second pitch

"ModelOps Board is a self-hosted monitoring dashboard for machine learning models in production. A model team adds a three-line Python SDK to their service; it streams latency and error data to my FastAPI backend, which stores it in MongoDB, computes p50/p95/p99, decides if each model is healthy, degraded or down, and raises alerts and incidents. The React dashboard updates live over WebSocket. On top of that I added an AI Team: a Senior Developer agent with specialist sub-agents and persistent memory that can explain what is happening, using NVIDIA NIM or any local model through an OpenAI-compatible API."

## 2-minute pitch

1. **Problem (20 s).** ML services fail in their own ways: a new model version makes latency creep up, one model starts erroring, and nobody can tell which deployment caused it. Teams stitch together Grafana, Prometheus, spreadsheets and Slack. I wanted one model-centric view: is it up, is it fast, what changed, who gets paged.
2. **Solution (30 s).** Models report through a small SDK (non-blocking, buffered, never breaks the host app) or CI posts deployments. The backend ingests events into MongoDB with TTL retention. Three background workers run inside the API process: a health checker (15 s), a status engine (15 s) and an alert evaluator (30 s). The dashboard shows fleet status, per-model charts with deploy markers, version comparison, incidents and alert rules.
3. **AI Team (30 s).** A lead agent "Arjun" knows the whole project and sees a live snapshot of the fleet. For each question he plans, delegates to up to three specialists in parallel (performance, reliability, release, integration, data), then synthesizes one answer. Each agent keeps long-term memory in MongoDB with de-duplication, and chat history and rolling summaries persist. The LLM is just a configurable OpenAI-compatible endpoint, so NVIDIA NIM, Ollama or vLLM work from a Settings page.
4. **Engineering choices (25 s).** I adapted the original spec (Postgres, Timescale, Redis) to MongoDB with TTL indexes and in-process workers so one command runs everything. I wrote an API contract first and let parallel builder agents implement against it. Status and alert logic are pure, testable functions.
5. **Honest close (15 s).** It is an MVP: percentiles are computed in Python from raw events, WebSocket is single-process, and the real NVIDIA call and Docker builds still need verification with a real key and Docker. The roadmap is in the guide.

## Ground rules for answers

- Always distinguish "built and verified", "built but not verified", and "roadmap". Section 02 lists these.
- Never claim a feature that is roadmap only (for example embeddings-based memory, Prometheus scraping, drift detection).
