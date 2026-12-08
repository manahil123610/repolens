"""Shared pytest fixtures for backend tests."""
from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

from app import config, db, deps, gitutil, ingestion, llm


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    data_dir = tmp_path / "data"
    repos_dir = data_dir / "repos"
    db_path = data_dir / "app.db"

    monkeypatch.setattr(config, "DATA_DIR", data_dir)
    monkeypatch.setattr(config, "REPOS_DIR", repos_dir)
    monkeypatch.setattr(config, "DB_PATH", db_path)
    monkeypatch.setattr(config, "ALLOW_LOCAL_REPOS", True)
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")
    # Reset LLM rate-limit and request-limiter state between tests
    llm._reset_gemini_state()
    llm._reset_limiter_state()

    config.ensure_dirs()
    db.init_db()
    deps._analysis_cache.clear()
    ingestion._progress.clear()
    return tmp_path


def _git(repo: Path, *args: str, env: dict[str, str] | None = None) -> str:
    merged_env = os.environ.copy()
    merged_env.update({
        "GIT_AUTHOR_NAME": "Test Dev",
        "GIT_AUTHOR_EMAIL": "dev@example.com",
        "GIT_COMMITTER_NAME": "Test Dev",
        "GIT_COMMITTER_EMAIL": "dev@example.com",
    })
    if env:
        merged_env.update(env)
    proc = subprocess.run(
        [gitutil.GIT_BIN, *args],
        cwd=str(repo),
        env=merged_env,
        capture_output=True,
        text=True,
        check=True,
    )
    return proc.stdout.strip()


@pytest.fixture()
def sample_repo(tmp_path: Path) -> Path:
    """Create a local git repo with branches, a merge commit, and cross-module imports."""
    repo = tmp_path / "sample_repo"
    repo.mkdir()
    _git(repo, "init", "-b", "main")

    (repo / "core").mkdir()
    (repo / "api").mkdir()

    (repo / "core" / "__init__.py").write_text("", encoding="utf-8")
    (repo / "core" / "utils.py").write_text("def greet():\n    return 'hi'\n", encoding="utf-8")
    (repo / "api" / "__init__.py").write_text("", encoding="utf-8")
    (repo / "api" / "handler.py").write_text(
        "from core.utils import greet\n\ndef handle():\n    return greet()\n",
        encoding="utf-8",
    )
    _git(repo, "add", ".")
    _git(
        repo,
        "commit",
        "-m",
        "Initial core and api modules",
        env={"GIT_AUTHOR_DATE": "2026-01-01T10:00:00Z", "GIT_COMMITTER_DATE": "2026-01-01T10:00:00Z"},
    )

    # Feature branch with a commit
    _git(repo, "checkout", "-b", "feature/greet")
    (repo / "core" / "utils.py").write_text("def greet():\n    return 'hello'\n", encoding="utf-8")
    (repo / "api" / "handler.py").write_text(
        "from core.utils import greet\n\ndef handle():\n    return greet().upper()\n",
        encoding="utf-8",
    )
    _git(repo, "add", ".")
    _git(
        repo,
        "commit",
        "-m",
        "Update greeting output",
        env={"GIT_AUTHOR_DATE": "2026-01-02T10:00:00Z", "GIT_COMMITTER_DATE": "2026-01-02T10:00:00Z"},
    )

    # Back to main, make a diverging commit, then merge --no-ff
    _git(repo, "checkout", "main")
    (repo / "README.md").write_text("# Sample Repo\n", encoding="utf-8")
    _git(repo, "add", ".")
    _git(
        repo,
        "commit",
        "-m",
        "Add README",
        env={"GIT_AUTHOR_DATE": "2026-01-03T10:00:00Z", "GIT_COMMITTER_DATE": "2026-01-03T10:00:00Z"},
    )

    _git(
        repo,
        "merge",
        "--no-ff",
        "feature/greet",
        "-m",
        "Merge feature/greet into main",
        env={"GIT_AUTHOR_DATE": "2026-01-04T10:00:00Z", "GIT_COMMITTER_DATE": "2026-01-04T10:00:00Z"},
    )
    return repo
