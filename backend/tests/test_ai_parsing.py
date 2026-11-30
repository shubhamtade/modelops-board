"""Pure-function tests for the AI Team helpers (no network, no MongoDB)."""
from datetime import datetime, timedelta, timezone

from app.ai.context import pct, summarize_events
from app.ai.llm import extract_json, mask_key, strip_think
from app.ai.memory import clean_memory_candidates, find_duplicate, normalize, select_prune, similarity
from app.ai.orchestrator import fallback_title, parse_plan


def test_strip_think():
    assert strip_think("<think>hmm\nlet me think</think>\nHello") == "Hello"
    assert strip_think("a <THINK>x</THINK> b") == "a  b"
    assert strip_think("reasoning without open</think>Answer") == "Answer"
    assert strip_think("Answer <think>never closed") == "Answer"
    assert strip_think("") == ""


def test_extract_json_variants():
    assert extract_json('{"a": 1}') == {"a": 1}
    assert extract_json('```json\n{"a": [1, 2]}\n```') == {"a": [1, 2]}
    assert extract_json('Sure! Here you go: {"delegate": [], "reason": "x"} hope it helps') == {"delegate": [], "reason": "x"}
    assert extract_json('<think>{"no": 1}</think>[{"content": "c"}]') == [{"content": "c"}]
    assert extract_json('text {"s": "brace } inside"} tail') == {"s": "brace } inside"}
    assert extract_json("no json here", default="d") == "d"
    assert extract_json("", default=[]) == []
    assert extract_json("{broken", default=None) is None


def test_parse_plan():
    plan, reason = parse_plan('```json\n{"delegate":[{"agent":"perf_analyst","task":"check p95"},'
                              '{"agent":"bogus","task":"x"},{"agent":"perf_analyst","task":"dup"}],"reason":"latency"}\n```')
    assert plan == [{"agent": "perf_analyst", "task": "check p95"}]
    assert reason == "latency"
    assert parse_plan("I think no delegation")[0] == []
    many = '{"delegate":[' + ",".join(f'{{"agent":"{k}","task":"t"}}' for k in
                                      ["perf_analyst", "reliability_engineer", "release_manager", "data_architect"]) + "]}"
    assert len(parse_plan(many)[0]) == 3


def test_memory_normalize_and_similarity():
    assert normalize("  The  API-key, is: X! ") == "the api key is x"
    assert similarity("flaky-model has errors every night", "flaky model has errors every night") == 1.0
    assert similarity("totally different sentence here", "nothing in common whatsoever now") == 0.0


def test_find_duplicate():
    existing = [
        {"_id": 1, "content": "The user's main model is sentiment-api running on port 9001"},
        {"_id": 2, "content": "User prefers short answers"},
    ]
    assert find_duplicate("the users main model is sentiment-api running on port 9001.", existing)["_id"] == 1
    assert find_duplicate("sentiment-api main model runs on port 9001 for the user", existing)["_id"] == 1
    assert find_duplicate("User wants a Slack alert channel for critical incidents", existing) is None


def test_clean_memory_candidates():
    raw = [{"content": "Team uses Slack for alerts", "kind": "weird", "importance": 9},
           {"content": "x"}, "Plain string memory item", 5,
           {"content": "Another fact about models", "kind": "decision", "importance": "2"},
           {"content": "Fourth memory that is dropped"}]
    out = clean_memory_candidates(raw)
    assert [o["content"] for o in out] == ["Team uses Slack for alerts", "Plain string memory item", "Another fact about models"]
    assert out[0]["kind"] == "fact" and out[0]["importance"] == 5
    assert out[2]["kind"] == "decision" and out[2]["importance"] == 2
    assert clean_memory_candidates({"memories": [{"content": "wrapped in an object"}]})[0]["content"] == "wrapped in an object"
    assert clean_memory_candidates("garbage") == []


def test_select_prune():
    base = datetime(2026, 1, 1, tzinfo=timezone.utc)
    mems = [{"_id": i, "importance": 1 if i < 3 else 5, "updated_at": base + timedelta(days=i)} for i in range(6)]
    assert select_prune(mems, cap=10) == []
    assert select_prune(mems, cap=4) == [0, 1]  # lowest importance, oldest first


def test_percentiles_and_summary():
    assert pct([], 50) is None
    assert pct([10.0], 95) == 10.0
    assert pct([0.0, 100.0], 50) == 50.0
    evs = [{"latency_ms": float(i), "is_error": i > 90} for i in range(1, 101)]
    s = summarize_events(evs, 3600)
    assert s["requests"] == 100 and s["error_rate"] == 10.0 and s["p50"] == 50.5
    assert summarize_events([], 3600)["p95"] is None


def test_misc():
    assert mask_key("nvapi-abcdefghijklmnop") == "nvapi-…mnop"
    assert mask_key("") == ""
    assert fallback_title("   ") == "New chat"
    assert len(fallback_title("x" * 200)) <= 60
