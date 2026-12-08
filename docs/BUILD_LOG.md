# Build Log

## 2026-12-09 — LLM Reliability & On-Demand Generation

### Provider reliability
- Reworked Gemini 429 handling to parse numeric/date `Retry-After` headers and nested Gemini `retryDelay` metadata. Ambiguous 429s, including `RESOURCE_EXHAUSTED` without explicit daily quota metadata, are treated as temporary.
- Temporary Gemini limits wait for the parsed delay (maximum 20 seconds) and retry the same model once. Explicit daily/per-day quota metadata triggers a 30-minute in-process cooldown; Gemini is skipped during cooldown and OpenRouter is attempted directly.
- Gemini model fallbacks now require a confirmed model-not-found 404. Authentication, permanent errors, timeouts, and network failures are not retried. OpenRouter is attempted once.
- OpenRouter requests set one explicit `max_tokens: 2048` field. HTTP 402 is reported as `insufficient_credits` without retrying; Gemini 503, timeout, and quota failures fall back to OpenRouter, and dual-provider failures retain a sanitized reason for each provider.
- Provider logs and network exceptions avoid including raw response payloads or exception URLs that could expose credentials.
- A shared lock now covers provider HTTP requests themselves and enforces the configured two-second minimum between request starts.
- `/api/health/llm` reports configuration, last-known provider state, quota state, retry delay, and last successful provider without issuing provider requests.

### On-demand behavior and caching
- Kept startup, health, dashboard data, repository ingestion, and learning-path construction free of LLM calls. Chat uses deterministic question/rationale checks; each chat request enters one generation sequence. Explain remains click-triggered; Insights data is loaded when its tab opens.
- Successful, non-empty model responses continue to use SQLite `llm_cache`; cache lookup happens before provider requests and keys include provider, model, system prompt, user prompt, and JSON mode.
- Chat fallback warnings are sanitized and use amber styling. Successful Chat and Explain responses identify OpenRouter when it supplied the response.

### Verification
- Backend: `.venv\Scripts\python.exe -m pytest -q` — **37 passed**, 1 existing Starlette/AnyIO deprecation warning. The test process cleared inherited `GIT_*` variables because the VS Code host injects Git settings that otherwise break the local-repository fixtures.
- Startup: `.venv\Scripts\python.exe -c "import app.main"` — **succeeded**.
- Frontend: `npm run build` — **succeeded** (Vite production build). Vite emitted its existing chunk-size advisory for the 558 kB OrbitControls bundle.

## 2026-12-08 — Resumed Build & Backend Completion

### Audit & Cleanup
- Audited existing backend modules (`config.py`, `db.py`, `gitutil.py`, `deps.py`, `ingestion.py`, `llm.py`, `services.py`).
- Verified all required `db.*`, `gitutil.run`, `deps.*`, and `config.*` symbols and signatures.
- Removed unused imports/variables: `json` and `config` in `backend/app/deps.py`; `posixpath`, `datetime`, `srgb`/`_sort`, and unused `skipped` assignments in `backend/app/services.py`.

### Grounded Chat (`backend/app/chat.py`)
- Implemented retrieval across `commit`, `range`, `module`, and `unscoped` scopes.
- Added strict JSON LLM prompting and parsing with `INSUFFICIENT_INFO = "The repository does not contain enough information to answer this question."`.
- Implemented `validate_references()` to resolve/verify commit SHAs via `db.resolve_sha` and file paths via `db.file_exists`, dropping any non-existent references.
- Implemented deterministic fallback when the LLM is unavailable or fails, including "why" question rationale checks.

### Repository Insights (`backend/app/extras.py`)
- Implemented `hotspots`, `co_change`, `ownership`, and `learning_path`.

### FastAPI Routes (`backend/app/main.py`)
- Added `/api/health`, `/api/repos`, `/api/repos/{repo_id}`, `/api/repos/{repo_id}/progress` (SSE via `sse-starlette`), `/api/repos/{repo_id}/graph`, `/api/repos/{repo_id}/commits/{sha}`, `/api/repos/{repo_id}/commits/{sha}/explain`, `/api/repos/{repo_id}/range/explain`, `/api/repos/{repo_id}/modules`, `/api/repos/{repo_id}/modules/{name}`, `/api/repos/{repo_id}/chat`, `/api/repos/{repo_id}/hotspots`, `/api/repos/{repo_id}/co-change`, `/api/repos/{repo_id}/ownership`, and `/api/repos/{repo_id}/learning-path`.

### Fixes & Backend Test Verification
- Fixed `git cat-file --batch --buffer` in `backend/app/deps.py` (removed invalid `"65536"` positional argument that caused empty blob reads).
- Added local-repo `for-each-ref` and `.git` copy support in `backend/app/gitutil.py` and `backend/app/ingestion.py`.
- Added `backend/pyproject.toml`, `backend/tests/conftest.py`, and `backend/tests/test_backend.py`.
- Verified `python -c "import app.main"` and `pytest -q`: **7 passed**.

### Frontend (`frontend/`)
- Created Vite + React application (`package.json`, `vite.config.js` with `/api` proxy, `index.html`, `src/main.jsx`, `src/styles.css`, `src/api.js`).
- Implemented `App.jsx` with repository URL ingestion, SSE progress bar, recent repository selector, and fallback indicator.
- Implemented `CommitGraph.jsx` (branch/author/path/date filters, SVG lane timeline, Commit Inspector, AI/fallback commit & range explanations).
- Implemented `ArchitectureView.jsx` (module cards, dependency edges table, Module Inspector with `depends_on` / `depended_by`).
- Implemented `ChatPanel.jsx` (scoped Q&A across `unscoped`, `commit`, `range`, `module`, verified reference pills, insufficient-evidence indicator).
- Implemented `InsightsView.jsx` (learning path, hotspots, co-change coupling, ownership breakdown).
- Verified `npm run build` (`vite build` succeeded, 34 modules transformed).

### Futuristic 3D Frontend Upgrade
- Installed `three`, `framer-motion`, and `lucide-react` in `frontend/package.json`.
- Applied dark futuristic palette (`#090A12`, `#10121D`, `#151827`, `#1B1D30`, `#8B3DFF`, `#B44CFF`, `#00D9FF`, `#00E5B0`, `#348BFF`) and glassmorphism in `frontend/src/styles.css`.
- Added `NeuralNetwork3D.jsx` (layered 3D neural network with OrbitControls, floating nodes, progressive edge glow, travelling particles, hover raycaster tooltips, visibility pausing, resource disposal, and WebGL fallback).
- Added `Architecture3D.jsx` (interactive 3D module dependency map with curved edges, travelling particles, camera focus on selection, and connected module highlighting).
- Upgraded `App.jsx`, `AnimatedNumber.jsx`, `CommitGraph.jsx` (pan/zoom SVG DAG + glowing nodes/edges), `ArchitectureView.jsx`, `ChatPanel.jsx` (animated loader, code blocks, citations, suggested questions, missing-key notice), and `InsightsView.jsx` (real-data SVG activity/contributor/hotspot charts).
- Verified `npm run build` (`vite build` succeeded).

### RepoLens Branding & Logo
- Added custom SVG logo & favicon (`frontend/public/favicon.svg`) matching the RepoLens hexagon + git branch + orbital ring mark.
- Updated `frontend/index.html`, `frontend/src/App.jsx`, and `frontend/src/styles.css` with **RepoLens** wordmark and `Explore • Understand • Build Better` tagline.

### Part 1 — AI Chatbot Fix & LLM Health
- Loaded `backend/.env` with explicit absolute `ENV_PATH` in `backend/app/config.py` and added `GEMINI_MODEL_FALLBACKS` + startup provider logging (without key values).
- Updated `backend/app/llm.py` to log provider HTTP errors, auto-try `GEMINI_MODEL_FALLBACKS` on 404 before OpenRouter, raise structured `LLMUnavailable(message, error_code)`, and expose `health_check()`.
- Updated `backend/app/chat.py` to attach `llm_error` while always returning the deterministic grounded fallback when providers fail.
- Added `GET /api/health/llm` in `backend/app/main.py`.
- Updated `frontend/src/api.js`, `App.jsx` (top-bar LLM health pill), and `ChatPanel.jsx` (60s timeout + Retry button, disabled input while waiting, styled `llm_error` bubble, clickable reference chips).
- Added pytest coverage for Gemini 404 fallback and dual-provider failure fallback.

### Part 2 — Commit Dot Types (Blue / Red / Yellow)
- Added `backend/app/classify.py` with deterministic heuristic rules for `kind` (`feature` / `error` / `change`), `kind_reason`, and `feature_name`, plus unit tests in `backend/tests/test_backend.py`.
- Wired `kind`, `kind_reason`, `feature_name`, and `feature_group_start` into `services.graph()` and `services.commit_detail()`.
- Updated `frontend/src/components/CommitGraph.jsx` with colored dots, `feature_name` group chips, heuristic legend tooltip, combinable filter chips, stat strip, and 3D tilt toggle.

### Parts 3–6 — Architecture Page, Fork & Clone Guide, Softer Palette, 3D & Animations
- Added `backend/app/overview.py` and routes `GET /api/repos/{id}/overview` and `GET /api/repos/{id}/contribute` with pytest coverage (`11 passed`).
- Created `frontend/src/data/features.ts` and `frontend/src/components/ArchitecturePage.jsx` with 5 tabs: Repo Details, Architecture (layered diagram + Blast Radius + lazy 3D toggle), Feature Map, How RepoLens Works (animated pulse diagram), and Fork & Clone.
- Applied softer palette (`#0f0d1a`, `#1a1730`, `#8b7bd8 → #a98bd6`, `#ece9f7`, `#a7a3bd`, `#6f9fd8`, `#d9808a`, `#dcc27a`, `#6fbf9b`) across `styles.css`, `NeuralNetwork3D.jsx`, `Architecture3D.jsx`, `CommitGraph.jsx`, `ChatPanel.jsx`, `InsightsView.jsx`, and `App.jsx`.
- Lazy-loaded 3D components via `React.lazy`/`Suspense`, added `3D Tilt` toggle to Commit Graph, capped `devicePixelRatio` at 2, and respected `prefers-reduced-motion`.
- Created `README.md` with setup, new pages, and "Fork this project" guidance.
