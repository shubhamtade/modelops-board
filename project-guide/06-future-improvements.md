# 06 - Future Improvements (honest list)

None of these are built. Use this list when asked "what would you change" or "what are the limitations".

## Data and scale

| Improvement | Why |
|---|---|
| TimescaleDB (or ClickHouse) and rollup tables | Percentiles are recomputed from raw events on every request; rollups (1 min, 1 h) make long ranges cheap |
| Redis or Kafka ingest buffer | Decouple ingest from storage, absorb bursts, allow batching and backpressure |
| Bulk, pre-aggregated SDK payloads (for example histograms) | Less data on the wire, mergeable percentiles |
| Leader election or a separate worker deployment | Today two API replicas would each run all workers and send duplicate alerts |
| Redis pub/sub for WebSocket fan-out | The in-process broadcaster only reaches clients connected to the same instance |
| Caching of overview and summaries | Reduce repeated computation |

## Collectors and signals

- Prometheus scraping, Docker label discovery and GPU metrics collectors.
- Data and prediction drift detection, model quality metrics, custom metric dashboards and alerts.
- Canary and A/B traffic analysis, automatic rollback suggestions.
- Distributed tracing correlation (OpenTelemetry).

## Reliability product features

- SLOs, SLIs and error budgets with burn-rate alerts.
- Silences, maintenance windows with schedules, escalation policies, on-call rotations.
- Alert flapping control (hysteresis) and grouping.
- Verified real notification delivery (Slack, Telegram, SMTP) and tested re-notify path.

## AI Team

- RAG memory with embeddings and vector search for relevance-based retrieval.
- Streaming responses, tool calling so agents query metrics on demand, and guarded actions (for example acknowledging an incident with confirmation).
- Evaluation harness with golden questions, and cost and latency tracking per call.
- Smaller models for planning and memory extraction; caching of live snapshots.

## Security

- Rate limiting on login and ingest; account lockout.
- Authenticated WebSocket (token on connect) and origin checks.
- Encrypt stored secrets (LLM key, channel tokens), secret manager support.
- SSRF protection for health URLs (block private ranges, allowlist).
- Fine-grained RBAC and API key scopes (scope field exists but only "all" is used), audit log, SSO.

## Quality and operations

- CI pipeline (lint, tests, build, image scan), broader test coverage (API integration tests with a test MongoDB, frontend tests).
- Load testing for ingest and dashboard queries.
- Docker image build verification and healthchecks; Kubernetes manifests.
- TypeScript migration for the frontend; accessibility review.
- Observability of the board itself (metrics endpoint, structured logs).
