from datetime import datetime, timedelta, timezone

from app.queries import RANGES, bucket_series, percentile, summarize


def test_percentile_basic():
    assert percentile([], 50) is None
    assert percentile([5], 99) == 5
    assert percentile([1, 2, 3, 4, 5], 50) == 3
    assert percentile([10, 20], 50) == 15
    assert percentile(list(range(1, 101)), 95) == 95.05


def test_summarize():
    t = datetime.now(timezone.utc)
    s = summarize([(t, 100, False), (t, 200, True), (t, 300, False), (t, 400, False)], 60)
    assert s["requests"] == 4 and s["errors"] == 1
    assert s["error_rate"] == 25.0
    assert s["avg_ms"] == 250.0
    assert s["p50"] == 250.0
    empty = summarize([], 60)
    assert empty["requests"] == 0 and empty["p95"] is None and empty["error_rate"] is None


def test_bucket_series_fills_empty():
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    end = start + timedelta(seconds=180)
    ev = [(start + timedelta(seconds=5), 100, False), (start + timedelta(seconds=65), 200, True)]
    pts = bucket_series(ev, start, end, 60)
    assert len(pts) == 4
    assert pts[0]["requests"] == 1 and pts[0]["p95"] == 100
    assert pts[1]["errors"] == 1 and pts[1]["error_rate"] == 100.0
    assert pts[2]["requests"] == 0 and pts[2]["p95"] is None
    assert pts[0]["t"].endswith("Z")


def test_ranges():
    assert RANGES["15m"][1] == 30 and RANGES["30d"][1] == 14400
