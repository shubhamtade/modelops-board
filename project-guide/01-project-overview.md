# 01 - Project Overview

## The problem

Machine learning models in production behave differently from ordinary web services:

- Latency creeps up after a new model version is deployed, and nobody notices until users complain.
- Errors spike for one model while the rest of the platform looks healthy.
- Averages hide the slow tail; teams need p95 and p99.
- Version history, deployments and alerts live in different tools (Grafana, Prometheus, a spreadsheet, Slack), so "what changed?" takes a long time to answer.

## The idea

One **model-centric** dashboard that answers four questions at a glance: is it up, is it fast, what changed, and who gets paged. It is self-hosted, simple to run, and instrumented with a tiny SDK.

## Users

| User | What they do in the product |
|---|---|
| ML engineer (editor) | Registers models, reports versions and deployments, tunes alert rules, acknowledges incidents |
| On-call / SRE | Watches status, receives alerts, acknowledges and resolves incidents |
| Team lead / viewer | Reads the overview and charts, asks the AI Team questions |
| Admin | Manages users, API keys, notification channels and the LLM provider |

## Goals

1. Make model health visible in minutes (SDK in three lines, demo models, seeded 24 h of data).
2. Make regressions attributable (deployment markers on charts, version comparison).
3. Reduce alert noise (duration windows, low-traffic guard, auto-resolve, re-notify).
4. Make the system explainable by an in-app AI assistant that knows the project and the live fleet.
5. Run everything with one backend command and no heavy infrastructure.

## Features: built vs roadmap

| Area | Built (MVP) | Roadmap only |
|---|---|---|
| Fleet overview | Status counts, per-model cards with RPS, error rate, p95 sparkline, live WebSocket updates | Saved views, SLO tiles |
| Model detail | p50/p95/p99, throughput, error-rate charts, deployment markers, latency target line, errors list, health-check history | Drift charts, custom metric dashboards |
| Versions and deployments | Versions, deployment history, manual / CI (`POST /deployments`) / SDK-reported, version comparison | Automatic rollback, canary and A/B analysis |
| Status engine | Rules for down, degraded, unknown, maintenance | Per-model custom status rules |
| Alerts and incidents | Rules (p50/p95/p99, error_rate, rps, down), state machine, incidents with ack/resolve/auto-resolve, Slack/webhook/Telegram/email channels | Escalation policies, on-call schedules, silences |
| SDK | Python SDK: buffered, retrying, never raises; FastAPI middleware; decorator; custom metrics | Other languages, OpenTelemetry bridge |
| Collectors | Health URL polling, SDK push | Prometheus scraping, Docker labels, GPU metrics |
| AI Team | Senior Developer plus 5 specialists, live context, delegation, persistent memory and chat, provider switch | Embeddings/RAG memory, streaming, tool calling |
| Auth | JWT login, three roles, API keys for ingest | SSO, rate limiting, audit log |
| Packaging | PowerShell scripts, Docker Compose, demo models and traffic generator | CI pipeline, Helm chart |

## Tech stack and why

| Layer | Choice | Why |
|---|---|---|
| Backend | Python 3.11, FastAPI | Async, automatic validation and docs, same language as the ML world and the SDK |
| DB driver | motor (async MongoDB) | Non-blocking I/O to match FastAPI |
| Database | MongoDB 7 | User requirement; flexible documents (incidents carry event lists); TTL indexes give free retention |
| Realtime | WebSocket (`/ws/status`) | Push status changes and incidents without waiting for polling |
| Frontend | React 18, Vite, JavaScript, Tailwind 3, Recharts, react-router 6, axios | Fast dev loop; Tailwind for consistent UI; Recharts is simple and React-native |
| Auth | bcrypt, JWT (HS256), SHA-256 hashed API keys | Standard and easy to explain |
| AI | OpenAI-compatible `/chat/completions` over httpx | One client works for NVIDIA NIM, Ollama, vLLM |
| Packaging | Docker Compose, PowerShell scripts | Two ways to run: with and without Docker |

## Success metrics (how you would judge it)

- Time to first chart after install: minutes, not hours.
- Detection speed: a broken model flips to Down within roughly 15 to 45 seconds and an incident opens after the rule duration (observed in testing with the flaky demo model).
- Noise: no incidents for low-traffic blips (minimum request counts), and auto-resolve when metrics recover.
- Ingest overhead on the host app: the SDK adds no blocking network calls to request handling.
- AI usefulness: answers grounded in live data, with memory that does not duplicate itself.

## What it is not

It is not a replacement for Prometheus and Grafana at large scale, and it does not do model-quality monitoring such as drift or accuracy yet. It is a focused MVP for latency, errors, health, versions and alerts.
