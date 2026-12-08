"""Backend tests for graph merge parents, limits, dependencies, chat validation, and extras."""
from __future__ import annotations

import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import chat, classify, config, db, extras, ingestion, llm, main, services


def _ingest_sync(repo_path: Path) -> str:
    res = ingestion.start_ingest(str(repo_path))
    repo_id = res["repo_id"]
    deadline = time.time() + 15
    while time.time() < deadline:
        row = db.get_repo(repo_id)
        if row and row["status"] in ("ready", "error"):
            assert row["status"] == "ready", f"Ingest failed: {row['error']}"
            return repo_id
        time.sleep(0.05)
    raise AssertionError("Timed out waiting for ingestion")


def test_graph_merge_parents(isolated_env, sample_repo: Path):
    repo_id = _ingest_sync(sample_repo)
    g = services.graph(repo_id)

    merge_nodes = [n for n in g["nodes"] if n["is_merge"]]
    assert len(merge_nodes) == 1
    merge_sha = merge_nodes[0]["sha"]

    merge_edges = [e for e in g["edges"] if e["source"] == merge_sha]
    assert len(merge_edges) == 2

    detail = services.commit_detail(repo_id, merge_sha)
    assert len(detail["parents"]) == 2
    assert {e["target"] for e in merge_edges} == set(detail["parents"])


def test_limits_branches_and_commits(isolated_env, sample_repo: Path, monkeypatch: pytest.MonkeyPatch):
    # sample_repo has 2 branches (main, feature/greet)
    monkeypatch.setattr(config, "MAX_BRANCHES", 1)
    with pytest.raises(ingestion.IngestError, match="branches"):
        ingestion.start_ingest(str(sample_repo))

    # Restore MAX_BRANCHES, restrict MAX_COMMITS_PER_BRANCH below main's 4 commits
    monkeypatch.setattr(config, "MAX_BRANCHES", 10)
    monkeypatch.setattr(config, "MAX_COMMITS_PER_BRANCH", 2)
    res = ingestion.start_ingest(str(sample_repo))
    repo_id = res["repo_id"]
    deadline = time.time() + 15
    while time.time() < deadline:
        row = db.get_repo(repo_id)
        if row and row["status"] in ("ready", "error"):
            assert row["status"] == "error"
            assert "commits" in (row["error"] or "").lower()
            return
        time.sleep(0.05)
    raise AssertionError("Timed out waiting for limit error")


def test_dependency_edges_both_directions(isolated_env, sample_repo: Path):
    repo_id = _ingest_sync(sample_repo)

    api_detail = services.module_detail(repo_id, "api")
    core_detail = services.module_detail(repo_id, "core")

    assert any(d["module"] == "core" for d in api_detail["depends_on"])
    assert any(d["module"] == "api" for d in core_detail["depended_by"])


def test_validate_references_drops_nonexistent(isolated_env, sample_repo: Path):
    repo_id = _ingest_sync(sample_repo)
    g = services.graph(repo_id)
    real_sha = g["nodes"][0]["sha"]

    refs = [
        {"type": "commit", "value": real_sha[:7]},
        {"type": "commit", "value": "deadbeef1234567890"},
        {"type": "file", "value": "core/utils.py"},
        {"type": "file", "value": "does/not/exist.py"},
    ]
    validated = chat.validate_references(repo_id, refs)
    assert validated == [
        {"type": "commit", "value": real_sha, "label": real_sha[:7]},
        {"type": "file", "value": "core/utils.py", "label": "core/utils.py"},
    ]


def test_unanswerable_why_question(isolated_env, sample_repo: Path):
    repo_id = _ingest_sync(sample_repo)

    # Fallback mode (no API keys configured)
    res = chat.ask(repo_id, "Why did the team choose PostgreSQL over MySQL for billing?")
    assert res["insufficient"] is True
    assert res["answer"] == chat.INSUFFICIENT_INFO
    assert res["references"] == []


def test_unanswerable_why_question_with_mock_llm_validates_json(
    isolated_env, sample_repo: Path, monkeypatch: pytest.MonkeyPatch
):
    repo_id = _ingest_sync(sample_repo)
    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(
        llm,
        "generate_with_provider",
        lambda prompt, system, json_mode=False: (
            json.dumps({
                "answer": chat.INSUFFICIENT_INFO,
                "references": [{"type": "commit", "value": "0000000"}],
                "insufficient": True,
            }),
            "gemini",
        ),
    )
    res = chat.ask(repo_id, "Why was utils.py rewritten?")
    assert res["insufficient"] is True
    assert res["answer"] == chat.INSUFFICIENT_INFO
    assert res["references"] == []


def test_extras_and_api_routes(isolated_env, sample_repo: Path):
    repo_id = _ingest_sync(sample_repo)

    hs = extras.hotspots(repo_id)
    assert any(h["path"] == "core/utils.py" for h in hs["hotspots"])

    cc = extras.co_change(repo_id, min_count=2)
    assert any(
        {p["file_a"], p["file_b"]} == {"api/handler.py", "core/utils.py"}
        for p in cc["pairs"]
    )

    own = extras.ownership(repo_id)
    assert own["contributors"][0]["author"] == "Test Dev"

    lp = extras.learning_path(repo_id)
    mod_order = [s["module"] for s in lp["steps"]]
    assert mod_order.index("core") < mod_order.index("api")

    client = TestClient(main.app)
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/health/llm").status_code == 200
    assert client.get(f"/api/repos/{repo_id}/graph").status_code == 200
    assert client.get(f"/api/repos/{repo_id}/modules").status_code == 200
    assert client.get(f"/api/repos/{repo_id}/hotspots").status_code == 200
    assert client.get(f"/api/repos/{repo_id}/learning-path").status_code == 200


def test_gemini_404_fallback_model_success(isolated_env, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(config, "GEMINI_MODEL", "retired-model")
    monkeypatch.setattr(config, "GEMINI_MODEL_FALLBACKS", ["gemini-2.5-flash", "gemini-1.5-flash"])
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")

    calls: list[str] = []

    def fake_gemini(system: str, prompt: str, json_mode: bool, model: str | None = None) -> str:
        calls.append(model or "")
        if model == "retired-model":
            raise llm.LLMUnavailable("Model not found", error_code="model_not_found")
        return "Fallback model succeeded"

    monkeypatch.setattr(llm, "_gemini", fake_gemini)
    out = llm.generate("hello", "sys")
    assert out == "Fallback model succeeded"
    assert calls == ["retired-model", "gemini-2.5-flash"]


def test_both_providers_fail_returns_deterministic_fallback(
    isolated_env, sample_repo: Path, monkeypatch: pytest.MonkeyPatch
):
    repo_id = _ingest_sync(sample_repo)
    monkeypatch.setattr(config, "GEMINI_API_KEY", "bad-key")
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "bad-or-key")

    def fail_gemini(*_args, **_kwargs):
        raise llm.LLMUnavailable("Model not found", error_code="model_not_found")

    def fail_openrouter(*_args, **_kwargs):
        raise llm.LLMUnavailable("Rate limited, retry in 10 s", error_code="rate_limited")

    monkeypatch.setattr(llm, "_gemini", fail_gemini)
    monkeypatch.setattr(llm, "_openrouter", fail_openrouter)

    res = chat.ask(repo_id, "What changed in core/utils.py?")
    assert res["source"] == "fallback"
    assert res["label"] == services.AI_FALLBACK
    assert res["llm_error"]["error_code"] == "rate_limited"
    assert any(r["value"] == "core/utils.py" for r in res["references"])


def test_commit_classification_rules():
    c1 = classify.classify_commit("FEATURE: Add Book Modal")
    assert c1["kind"] == "feature"

    c2 = classify.classify_commit("Fix crash on empty input")
    assert c2["kind"] == "error"

    c3 = classify.classify_commit("update README.md")
    assert c3["kind"] == "change"

    c4 = classify.classify_commit("Merge pull request #5 from JosephDoUrden/card")
    assert c4["kind"] == "change"
    assert c4["feature_name"] == "card"

    # Error wins over feature if both match
    c5 = classify.classify_commit("Add fix for login crash", files=[("auth.py", "added")])
    assert c5["kind"] == "error"

    # Adding new source file triggers feature
    c6 = classify.classify_commit("Initial scaffold", files=[("src/app.py", "added")])
    assert c6["kind"] == "feature"


def test_overview_and_contribute_endpoints(isolated_env, sample_repo: Path):
    repo_id = _ingest_sync(sample_repo)
    client = TestClient(main.app)

    ov_resp = client.get(f"/api/repos/{repo_id}/overview")
    assert ov_resp.status_code == 200
    ov = ov_resp.json()
    assert ov["commit_count"] == 4
    assert ov["branch_count"] == 2
    assert ov["license"]["found"] is False
    assert "all rights reserved" in ov["license"]["obligations"].lower()
    assert ov["layers"]
    assert "api" in ov["blast_radius"]["core"]

    contrib_resp = client.get(f"/api/repos/{repo_id}/contribute")
    assert contrib_resp.status_code == 200
    contrib = contrib_resp.json()
    assert "git clone" in contrib["clone_command"]
    assert contrib["license_notice"]["disclaimer"] == "This is guidance from repository data, not legal advice."
    assert contrib["contribution_checklist"]
