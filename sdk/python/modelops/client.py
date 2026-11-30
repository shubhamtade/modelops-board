"""ModelOps Board client. Never blocks or raises into the host application."""
from __future__ import annotations

import atexit
import functools
import logging
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Callable, Iterable, Optional

import httpx

from .buffer import EventBuffer

log = logging.getLogger("modelops")


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class ModelOps:
    def __init__(
        self,
        board_url: str,
        api_key: str,
        model: str,
        version: Optional[str] = None,
        flush_interval: float = 5.0,
        max_batch: int = 500,
        max_queue: int = 50_000,
        timeout: float = 5.0,
        max_retries: int = 3,
        heartbeat: bool = True,
    ):
        self.board_url = board_url.rstrip("/")
        self.api_key = api_key
        self.model = model
        self.version = version
        self.flush_interval = flush_interval
        self.max_batch = max_batch
        self.max_retries = max_retries
        self._timeout = timeout
        self._buf = EventBuffer(max_queue)
        self._custom = EventBuffer(max_queue)
        self._wake = threading.Event()
        self._stop = threading.Event()
        self._flush_lock = threading.Lock()
        self._headers = {"X-API-Key": api_key, "Content-Type": "application/json"}
        self._client: Optional[httpx.Client] = None
        self._closed = False
        self._thread = threading.Thread(target=self._run, name="modelops-flusher", daemon=True)
        self._thread.start()
        atexit.register(self.close)
        if heartbeat:
            threading.Thread(target=self._heartbeat, daemon=True).start()

    # ---------------------------------------------------------------- http
    def _http(self) -> httpx.Client:
        if self._client is None:
            self._client = httpx.Client(timeout=self._timeout, headers=self._headers)
        return self._client

    def _post(self, path: str, payload: dict, retries: Optional[int] = None) -> bool:
        """True when delivered or permanently rejected (4xx); False when worth retrying later."""
        retries = self.max_retries if retries is None else retries
        delay = 0.5
        for attempt in range(retries + 1):
            try:
                r = self._http().post(self.board_url + path, json=payload)
                if r.status_code < 300:
                    return True
                if 400 <= r.status_code < 500 and r.status_code != 429:
                    log.debug("modelops: board rejected %s: %s", path, r.status_code)
                    return True
            except Exception as e:  # noqa: BLE001
                log.debug("modelops: post failed: %s", e)
            if attempt < retries and not self._stop.is_set():
                time.sleep(delay)
                delay *= 2
        return False

    def _heartbeat(self) -> None:
        try:
            self._post("/api/v1/ingest/heartbeat", {"model": self.model, "version": self.version}, retries=1)
        except Exception:  # noqa: BLE001
            pass

    # ------------------------------------------------------------ recording
    def record(self, latency_ms: float, status_code: int = 200, endpoint: Optional[str] = None,
               is_error: Optional[bool] = None) -> None:
        try:
            if is_error is None:
                is_error = status_code >= 500
            self._buf.append({
                "ts": _iso_now(),
                "latency_ms": round(float(latency_ms), 3),
                "status_code": int(status_code),
                "is_error": bool(is_error),
                "endpoint": endpoint,
            })
            if len(self._buf) >= self.max_batch:
                self._wake.set()
        except Exception:  # noqa: BLE001
            pass

    def record_custom(self, name: str, value: float) -> None:
        try:
            self._custom.append({"ts": _iso_now(), "name": name, "value": float(value)})
        except Exception:  # noqa: BLE001
            pass

    @contextmanager
    def track(self, endpoint: Optional[str] = None):
        start = time.perf_counter()
        status = 200
        try:
            yield
        except BaseException:
            status = 500
            raise
        finally:
            self.record((time.perf_counter() - start) * 1000, status, endpoint)

    def track_fn(self, fn: Optional[Callable] = None, *, endpoint: Optional[str] = None):
        def deco(f):
            name = endpoint or f.__name__

            @functools.wraps(f)
            def wrapper(*a, **kw):
                with self.track(name):
                    return f(*a, **kw)

            return wrapper

        return deco(fn) if fn is not None else deco

    def instrument_fastapi(self, app: Any, include: Optional[Iterable[str]] = None) -> None:
        inc = list(include) if include else None
        mo = self

        @app.middleware("http")
        async def _modelops_mw(request, call_next):
            path = request.url.path
            if inc is not None and not any(path.startswith(p) for p in inc):
                return await call_next(request)
            start = time.perf_counter()
            status = 500
            try:
                response = await call_next(request)
                status = response.status_code
                return response
            finally:
                mo.record((time.perf_counter() - start) * 1000, status, path)

    def report_deployment(self, version: str, notes: Optional[str] = None) -> bool:
        try:
            ok = self._post("/api/v1/deployments", {
                "model": self.model, "version": version, "notes": notes, "source": "sdk",
            }, retries=1)
            if ok:
                self.version = version
            return ok
        except Exception:  # noqa: BLE001
            return False

    # -------------------------------------------------------------- flushing
    def _run(self) -> None:
        while not self._stop.is_set():
            self._wake.wait(self.flush_interval)
            self._wake.clear()
            if self._stop.is_set():
                break
            self.flush()

    def flush(self) -> None:
        """Send everything currently buffered (in batches). Never raises."""
        try:
            with self._flush_lock:
                while True:
                    batch = self._buf.drain(self.max_batch)
                    if not batch:
                        break
                    ok = self._post("/api/v1/ingest/requests", {
                        "model": self.model, "version": self.version, "events": batch,
                    })
                    if not ok:
                        self._buf.requeue_front(batch)
                        break
                while True:
                    pts = self._custom.drain(self.max_batch)
                    if not pts:
                        break
                    if not self._post("/api/v1/ingest/custom", {"model": self.model, "points": pts}):
                        self._custom.requeue_front(pts)
                        break
        except Exception:  # noqa: BLE001
            pass

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        saved, self.max_retries = self.max_retries, 0  # one quick attempt at shutdown
        try:
            self.flush()
        finally:
            self.max_retries = saved
        self._stop.set()
        self._wake.set()
        try:
            if self._client:
                self._client.close()
        except Exception:  # noqa: BLE001
            pass
