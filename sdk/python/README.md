# modelops-sdk

Tiny Python SDK for [ModelOps Board](../../README.md). Only dependency: `httpx`.

```bash
pip install -e sdk/python        # from the repo root
```

```python
from fastapi import FastAPI
from modelops import ModelOps

app = FastAPI()
mo = ModelOps(board_url="http://localhost:8000", api_key="mo_live_demo_key_change_me",
              model="my-model", version="v1")
mo.instrument_fastapi(app, include=["/predict"])
```

## API

- `ModelOps(board_url, api_key, model, version=None, flush_interval=5.0, max_batch=500, max_queue=50_000)` - sends a heartbeat (with version) on start.
- `record(latency_ms, status_code=200, endpoint=None, is_error=None)`
- `record_custom(name, value)`
- `with mo.track(): ...` / `@mo.track_fn` - time any code or function (exceptions count as 500).
- `instrument_fastapi(app, include=None)` - middleware timing requests; exceptions are recorded as 500.
- `report_deployment(version, notes=None)` - `POST /api/v1/deployments`.
- `flush()`, `close()` (also registered with `atexit`).

## Behaviour

Events go to a bounded, thread-safe in-memory deque (oldest dropped when full). A daemon thread
flushes every `flush_interval` seconds or when `max_batch` events are queued, via
`POST /api/v1/ingest/requests` with `X-API-Key`. Failed sends retry with exponential backoff
(max 3) and are re-queued. The SDK never raises into, or blocks, the host app.

## Tests

```bash
pip install pytest && pytest sdk/python/tests
```
