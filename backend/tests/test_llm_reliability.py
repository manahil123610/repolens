from __future__ import annotations

import threading

import httpx
import pytest

from app import chat, config, db, extras, llm, services
from test_backend import _ingest_sync


def _gemini_response(text: str = "generated") -> httpx.Response:
    return httpx.Response(
        200,
        json={"candidates": [{"content": {"parts": [{"text": text}]}}]},
        request=httpx.Request("POST", "https://example.test"),
    )


def _http_error(status: int, payload: dict, headers: dict | None = None) -> httpx.Response:
    return httpx.Response(
        status,
        headers=headers,
        json=payload,
        request=httpx.Request("POST", "https://example.test"),
    )


def _openrouter_response(text: str = "OpenRouter answer") -> httpx.Response:
    return httpx.Response(
        200,
        json={"choices": [{"message": {"content": text}}]},
        request=httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions"),
    )


def _daily_quota_error() -> dict:
    return {
        "error": {
            "code": 429,
            "status": "RESOURCE_EXHAUSTED",
            "message": "Quota exceeded",
            "details": [
                {
                    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                    "violations": [
                        {
                            "quotaMetric": "generate_content_free_tier_requests",
                            "quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier",
                        }
                    ],
                }
            ],
        }
    }


def _configure_gemini(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(config, "GEMINI_MODEL", "primary")
    monkeypatch.setattr(config, "GEMINI_MODEL_FALLBACKS", ["fallback"])
    monkeypatch.setattr(config, "LLM_MIN_REQUEST_INTERVAL_SECONDS", 0)


def test_openrouter_request_has_token_budget_and_existing_options(isolated_env, monkeypatch):
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "mock-openrouter-key")
    monkeypatch.setattr(config, "OPENROUTER_MODEL", "configured-model")
    monkeypatch.setattr(config, "LLM_MIN_REQUEST_INTERVAL_SECONDS", 0)
    calls = []

    def fake_post(url, **kwargs):
        calls.append((url, kwargs))
        return _openrouter_response()

    monkeypatch.setattr(llm.httpx, "post", fake_post)

    assert llm._openrouter("system text", "user text", json_mode=True) == "OpenRouter answer"

    url, options = calls[0]
    assert url == "https://openrouter.ai/api/v1/chat/completions"
    assert options["headers"]["Authorization"] == "Bearer mock-openrouter-key"
    assert options["json"] == {
        "model": "configured-model",
        "messages": [
            {"role": "system", "content": "system text"},
            {"role": "user", "content": "user text"},
        ],
        "temperature": 0.2,
        "max_tokens": 2048,
        "response_format": {"type": "json_object"},
    }


def test_openrouter_402_is_classified_as_insufficient_credits(isolated_env):
    response = _http_error(
        402,
        {"error": {"message": "insufficient credits for this request"}},
    )

    error = llm._classify_http_error(response, "openrouter", "configured-model")

    assert error.error_code == "insufficient_credits"
    assert error.provider == "openrouter"


def test_openrouter_402_is_not_retried(isolated_env, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "mock-openrouter-key")
    monkeypatch.setattr(config, "LLM_MIN_REQUEST_INTERVAL_SECONDS", 0)
    calls = []
    monkeypatch.setattr(
        llm.httpx,
        "post",
        lambda url, **kwargs: (
            calls.append(url)
            or _http_error(402, {"error": {"message": "insufficient credits"}})
        ),
    )

    with pytest.raises(llm.LLMUnavailable) as caught:
        llm.generate_with_provider("prompt", "system")

    assert caught.value.error_code == "insufficient_credits"
    assert len(calls) == 1


def test_gemini_503_falls_back_to_openrouter(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "mock-openrouter-key")
    calls = []

    def fake_post(url, **kwargs):
        calls.append(url)
        if "generativelanguage.googleapis.com" in url:
            return _http_error(503, {"error": {"message": "temporarily unavailable"}})
        return _openrouter_response()

    monkeypatch.setattr(llm.httpx, "post", fake_post)

    text, provider = llm.generate_with_provider("prompt", "system")

    assert (text, provider) == ("OpenRouter answer", "openrouter")
    assert len(calls) == 2
    assert "generativelanguage.googleapis.com" in calls[0]
    assert "openrouter.ai" in calls[1]


def test_gemini_timeout_falls_back_to_openrouter(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "mock-openrouter-key")
    calls = []

    def fake_post(url, **kwargs):
        calls.append(url)
        if "generativelanguage.googleapis.com" in url:
            raise httpx.TimeoutException("mock timeout")
        return _openrouter_response()

    monkeypatch.setattr(llm.httpx, "post", fake_post)

    text, provider = llm.generate_with_provider("prompt", "system")

    assert (text, provider) == ("OpenRouter answer", "openrouter")
    assert len(calls) == 2


def test_final_error_identifies_both_failed_providers(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "mock-openrouter-key")

    def fake_post(url, **kwargs):
        if "generativelanguage.googleapis.com" in url:
            return _http_error(503, {"error": {"message": "temporarily unavailable"}})
        return _http_error(402, {"error": {"message": "insufficient credits"}})

    monkeypatch.setattr(llm.httpx, "post", fake_post)

    with pytest.raises(llm.LLMUnavailable) as caught:
        llm.generate_with_provider("prompt", "system")

    assert caught.value.error_code == "insufficient_credits"
    assert caught.value.provider == "openrouter"
    assert caught.value.gemini_error.error_code == "provider_error"
    assert caught.value.message == (
        "Gemini failed (gemini HTTP 503); "
        "OpenRouter failed (openrouter has insufficient credits or request budget)"
    )


def test_temporary_gemini_429_retries_after_header(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")
    responses = [
        _http_error(429, {"error": {"message": "temporarily busy"}}, {"Retry-After": "7"}),
        _gemini_response(),
    ]
    sleeps = []
    monkeypatch.setattr(llm.httpx, "post", lambda *args, **kwargs: responses.pop(0))
    monkeypatch.setattr(llm.time, "sleep", sleeps.append)

    text, provider = llm.generate_with_provider("prompt", "system")

    assert (text, provider) == ("generated", "gemini")
    assert sleeps == [7.0]


def test_temporary_gemini_429_retries_after_structured_delay(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")
    responses = [
        _http_error(
            429,
            {
                "error": {
                    "message": "temporarily busy",
                    "details": [
                        {
                            "@type": "type.googleapis.com/google.rpc.RetryInfo",
                            "retryDelay": "3.5s",
                        }
                    ],
                }
            },
        ),
        _gemini_response(),
    ]
    sleeps = []
    monkeypatch.setattr(llm.httpx, "post", lambda *args, **kwargs: responses.pop(0))
    monkeypatch.setattr(llm.time, "sleep", sleeps.append)

    text, provider = llm.generate_with_provider("prompt", "system")

    assert (text, provider) == ("generated", "gemini")
    assert sleeps == [3.5]


def test_daily_quota_is_not_retried_and_falls_back_to_openrouter(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "test-openrouter-key")
    calls = []

    def fake_post(url, **kwargs):
        calls.append(url)
        if "generativelanguage.googleapis.com" in url:
            return _http_error(429, _daily_quota_error())
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "OpenRouter answer"}}]},
            request=httpx.Request("POST", url),
        )

    sleeps = []
    monkeypatch.setattr(llm.httpx, "post", fake_post)
    monkeypatch.setattr(llm.time, "sleep", sleeps.append)

    text, provider = llm.generate_with_provider("first prompt", "system")
    assert (text, provider) == ("OpenRouter answer", "openrouter")
    assert len(calls) == 2
    assert sleeps == []
    assert llm.health_check()["quota_exhausted"] is True
    assert llm.health_check()["retry_after"] == config.GEMINI_QUOTA_COOLDOWN_SECONDS

    llm.generate_with_provider("second prompt", "system")
    assert len(calls) == 3
    assert "generativelanguage.googleapis.com" not in calls[-1]


def test_daily_quota_without_backup_is_raised_without_model_fallback(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")
    calls = []
    monkeypatch.setattr(
        llm.httpx,
        "post",
        lambda url, **kwargs: (
            calls.append(url) or _http_error(429, _daily_quota_error())
        ),
    )

    with pytest.raises(llm.LLMUnavailable) as caught:
        llm.generate_with_provider("prompt", "system")

    assert caught.value.error_code == "daily_quota_exhausted"
    assert caught.value.quota_exhausted is True
    assert len(calls) == 1


def test_ambiguous_resource_exhausted_429_is_temporary(isolated_env):
    response = _http_error(
        429,
        {"error": {"status": "RESOURCE_EXHAUSTED", "message": "Quota exceeded"}},
    )

    error = llm._classify_http_error(response, "gemini", "primary")

    assert error.error_code == "rate_limited"
    assert error.quota_exhausted is False
    assert error.retry_after == 1.0


def test_temporary_rate_limit_is_capped_and_retried_only_once(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "test-openrouter-key")
    responses = [
        _http_error(429, {"error": {"message": "temporarily busy"}}, {"Retry-After": "90"}),
        _http_error(429, {"error": {"message": "still busy"}}, {"Retry-After": "90"}),
        httpx.Response(
            200,
            json={"choices": [{"message": {"content": "OpenRouter answer"}}]},
            request=httpx.Request("POST", "https://openrouter.ai"),
        ),
    ]
    calls = []
    sleeps = []

    def fake_post(url, **kwargs):
        calls.append(url)
        return responses.pop(0)

    monkeypatch.setattr(llm.httpx, "post", fake_post)
    monkeypatch.setattr(llm.time, "sleep", sleeps.append)

    text, provider = llm.generate_with_provider("prompt", "system")

    assert (text, provider) == ("OpenRouter answer", "openrouter")
    assert len(calls) == 3
    assert "generativelanguage.googleapis.com" in calls[0]
    assert calls[0] == calls[1]
    assert sleeps == [config.LLM_MAX_RETRY_WAIT_SECONDS]
    status = llm.health_check()
    assert status["gemini"] == "rate_limited"
    assert status["retry_after"] == config.LLM_MAX_RETRY_WAIT_SECONDS


def test_health_check_does_not_send_http_requests(isolated_env, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "test-openrouter-key")

    def unexpected_http(*args, **kwargs):
        raise AssertionError("health check attempted an HTTP call")

    monkeypatch.setattr(llm.httpx, "post", unexpected_http)
    result = llm.health_check()

    assert result["gemini"] == "configured"
    assert result["openrouter"] == "configured"
    assert result["quota_exhausted"] is False
    assert result["retry_after"] is None


def test_gemini_model_fallback_only_for_model_not_found(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")
    called_models = []

    def fake_gemini(system, prompt, json_mode, model=None):
        called_models.append(model)
        if model == "primary":
            raise llm.LLMUnavailable(
                "model not found", error_code="model_not_found", provider="gemini"
            )
        return "fallback model response"

    monkeypatch.setattr(llm, "_gemini", fake_gemini)
    assert llm.generate("prompt", "system") == "fallback model response"
    assert called_models == ["primary", "fallback"]


def test_non_model_404_does_not_try_another_gemini_model(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")
    called_models = []

    def fake_gemini(system, prompt, json_mode, model=None):
        called_models.append(model)
        raise llm.LLMUnavailable("not found", error_code="provider_error", provider="gemini")

    monkeypatch.setattr(llm, "_gemini", fake_gemini)
    with pytest.raises(llm.LLMUnavailable):
        llm.generate("prompt", "system")
    assert called_models == ["primary"]


def test_actual_gemini_404_model_not_found_falls_back(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")
    responses = [
        _http_error(404, {"error": {"message": "models/primary is not found"}}),
        _gemini_response("fallback response"),
    ]
    called_urls = []

    def fake_post(url, **kwargs):
        called_urls.append(url)
        return responses.pop(0)

    monkeypatch.setattr(llm.httpx, "post", fake_post)

    assert llm.generate("prompt", "system") == "fallback response"
    assert len(called_urls) == 2
    assert "models/primary:" in called_urls[0]
    assert "models/fallback:" in called_urls[1]


def test_request_limiter_enforces_start_interval(isolated_env, monkeypatch):
    clock = [0.0]
    starts = []
    monkeypatch.setattr(config, "LLM_MIN_REQUEST_INTERVAL_SECONDS", 2)
    monkeypatch.setattr(llm.time, "monotonic", lambda: clock[0])

    def fake_sleep(seconds):
        clock[0] += seconds

    def fake_post(*args, **kwargs):
        starts.append(clock[0])
        return object()

    monkeypatch.setattr(llm.time, "sleep", fake_sleep)
    monkeypatch.setattr(llm.httpx, "post", fake_post)
    llm._limited_post("first")
    llm._limited_post("second")

    assert starts == [0.0, 2.0]


def test_request_limiter_serializes_concurrent_provider_calls(isolated_env, monkeypatch):
    monkeypatch.setattr(config, "LLM_MIN_REQUEST_INTERVAL_SECONDS", 0)
    first_started = threading.Event()
    release_first = threading.Event()
    second_started = threading.Event()
    active = [0]
    max_active = [0]
    active_lock = threading.Lock()

    def fake_post(url, **kwargs):
        with active_lock:
            active[0] += 1
            max_active[0] = max(max_active[0], active[0])
        if url == "first":
            first_started.set()
            release_first.wait(2)
        else:
            second_started.set()
        with active_lock:
            active[0] -= 1
        return object()

    monkeypatch.setattr(llm.httpx, "post", fake_post)
    first = threading.Thread(target=llm._limited_post, args=("first",))
    second = threading.Thread(target=llm._limited_post, args=("second",))
    first.start()
    assert first_started.wait(1)
    second.start()
    assert second_started.wait(0.05) is False
    release_first.set()
    first.join(2)
    second.join(2)

    assert not first.is_alive()
    assert not second.is_alive()
    assert max_active[0] == 1


def test_sqlite_cache_hit_and_prompt_sensitive_miss(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")
    calls = []

    def fake_gemini(system, prompt, json_mode, model=None):
        calls.append((system, prompt, json_mode, model))
        return f"response-{len(calls)}"

    monkeypatch.setattr(llm, "_gemini", fake_gemini)
    assert llm.generate("prompt", "system") == "response-1"
    assert llm.generate("prompt", "system") == "response-1"
    assert llm.generate("prompt", "different system") == "response-2"
    assert len(calls) == 2
    assert db.cache_get(llm._cache_key("gemini", "primary", "system", "prompt", False))


def test_cache_key_includes_provider_model_system_prompt_and_json_mode():
    original = llm._cache_key("gemini", "primary", "system", "prompt", False)
    alternatives = [
        llm._cache_key("openrouter", "primary", "system", "prompt", False),
        llm._cache_key("gemini", "other-model", "system", "prompt", False),
        llm._cache_key("gemini", "primary", "other-system", "prompt", False),
        llm._cache_key("gemini", "primary", "system", "other-prompt", False),
        llm._cache_key("gemini", "primary", "system", "prompt", True),
    ]

    assert all(key != original for key in alternatives)
    assert len(set(alternatives + [original])) == 6


def test_chat_provider_errors_are_sanitized_and_user_facing(isolated_env):
    limited = llm.LLMUnavailable(
        "raw vendor error payload", "rate_limited", provider="gemini", retry_after=6.2
    )
    quota = llm.LLMUnavailable(
        "raw vendor error payload",
        "daily_quota_exhausted",
        quota_exhausted=True,
        provider="gemini",
    )

    limited_message = chat._safe_llm_error(limited)["message"]
    quota_message = chat._safe_llm_error(quota)["message"]

    assert limited_message == "Gemini rate limit reached, retry in 7 seconds"
    assert quota_message == "Daily Gemini quota used up, showing evidence-only answers"
    assert "raw vendor error payload" not in limited_message
    assert "raw vendor error payload" not in quota_message


def test_failed_responses_are_not_cached(isolated_env, monkeypatch):
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")
    calls = []

    def fail_gemini(system, prompt, json_mode, model=None):
        calls.append(prompt)
        raise llm.LLMUnavailable("temporary failure", error_code="provider_error")

    monkeypatch.setattr(llm, "_gemini", fail_gemini)
    for _ in range(2):
        with pytest.raises(llm.LLMUnavailable):
            llm.generate("same prompt", "system")

    key = llm._cache_key("gemini", "primary", "system", "same prompt", False)
    assert db.cache_get(key) is None
    assert len(calls) == 2


def test_repeated_explain_uses_sqlite_cache(isolated_env, sample_repo, monkeypatch):
    from test_backend import _ingest_sync

    repo_id = _ingest_sync(sample_repo)
    _configure_gemini(monkeypatch)
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")
    calls = []

    def fake_gemini(system, prompt, json_mode, model=None):
        calls.append((system, prompt, model))
        return "Grounded cached explanation"

    monkeypatch.setattr(llm, "_gemini", fake_gemini)
    sha = services.graph(repo_id)["nodes"][0]["sha"]

    first = services.explain_commit(repo_id, sha)
    second = services.explain_commit(repo_id, sha)

    assert first["explanation"] == second["explanation"] == "Grounded cached explanation"
    assert len(calls) == 1
    assert first["provider"] == "gemini"


def test_repeated_insights_learning_path_is_deterministic_without_ai(
    isolated_env, sample_repo, monkeypatch
):
    from test_backend import _ingest_sync

    repo_id = _ingest_sync(sample_repo)

    def unexpected_generation(*args, **kwargs):
        raise AssertionError("learning path unexpectedly called an LLM")

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(llm, "generate_with_provider", unexpected_generation)
    monkeypatch.setattr(llm.httpx, "post", unexpected_generation)

    first = extras.learning_path(repo_id)
    second = extras.learning_path(repo_id)

    assert first == second


def test_chat_why_intent_is_deterministic_without_ai(isolated_env, sample_repo, monkeypatch):
    repo_id = _ingest_sync(sample_repo)
    calls = []
    monkeypatch.setattr(llm, "available", lambda: False)
    monkeypatch.setattr(
        llm,
        "generate_with_provider",
        lambda *args, **kwargs: calls.append(args) or ("unexpected", "gemini"),
    )

    result = chat.ask(repo_id, "Why was the database selected?")

    assert chat._is_why_question("Why was the database selected?") is True
    assert result["insufficient"] is True
    assert calls == []


def test_repository_ingestion_and_dashboard_data_do_not_call_ai(
    isolated_env, sample_repo, monkeypatch
):
    from fastapi.testclient import TestClient

    from app import main, services

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "")

    def unexpected_generation(*args, **kwargs):
        raise AssertionError("unexpected AI generation")

    monkeypatch.setattr(llm, "generate_with_provider", unexpected_generation)
    repo_id = _ingest_sync(sample_repo)

    with TestClient(main.app) as client:
        assert client.get("/api/health/llm").status_code == 200
        assert client.get(f"/api/repos/{repo_id}/graph").status_code == 200
        assert client.get(f"/api/repos/{repo_id}/modules").status_code == 200
        assert client.get(f"/api/repos/{repo_id}/ownership").status_code == 200

    assert services.require_repo(repo_id)["status"] == "ready"
