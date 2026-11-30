import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from modelops import ModelOps  # noqa: E402
from modelops.buffer import EventBuffer  # noqa: E402

DEAD = "http://127.0.0.1:1"


def test_bounded_drops_oldest():
    b = EventBuffer(maxlen=3)
    for i in range(5):
        b.append(i)
    assert len(b) == 3
    assert b.drain(10) == [2, 3, 4]
    assert b.dropped == 2


def test_batching():
    b = EventBuffer(maxlen=100)
    for i in range(25):
        b.append(i)
    assert b.drain(10) == list(range(10))
    assert len(b) == 15
    b.requeue_front([98, 99])
    assert b.drain(2) == [98, 99]


def test_no_exception_when_board_unreachable():
    mo = ModelOps(DEAD, "k", "m", "v1", flush_interval=0.2, max_retries=1)
    for _ in range(10):
        mo.record(12.5, 200, "/predict")
    mo.record_custom("q", 3)
    t = time.perf_counter()
    mo.flush()
    assert time.perf_counter() - t < 10
    assert mo.report_deployment("v2") is False
    mo.close()


def test_track_and_decorator_record_errors():
    mo = ModelOps(DEAD, "k", "m", heartbeat=False, flush_interval=60)

    @mo.track_fn
    def f():
        raise ValueError("x")

    try:
        f()
    except ValueError:
        pass
    ev = mo._buf.drain(10)
    assert ev and ev[0]["status_code"] == 500 and ev[0]["is_error"] is True
    mo.close()


def test_record_overhead_under_1ms():
    mo = ModelOps(DEAD, "k", "m", flush_interval=60, max_batch=10**9, heartbeat=False)
    n = 5000
    t = time.perf_counter()
    for _ in range(n):
        mo.record(10.0, 200, "/predict")
    avg_ms = (time.perf_counter() - t) * 1000 / n
    assert avg_ms < 1.0, avg_ms
    mo.close()
