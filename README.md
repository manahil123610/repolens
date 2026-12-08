# RepoLens — Explore • Understand • Build Better

AI-assisted Git repository intelligence platform with deterministic commit classification, parent-child commit DAG, AST-based module dependency architecture, grounded repository Q&A, and onboarding insights.

## Features & Pages

1. **Commit Graph**
   - Deterministic **Blue / Red / Yellow** commit dot classification (`change`, `error`, `feature`) with heuristic rule reasons and `feature_name` lane chips.
   - Interactive pan/zoom SVG Commit DAG with optional **3D Tilt** toggle, multi-parent merge edges, and combinable filters (`branch`, `author`, `date`, `path`, and kind chips).
   - Commit Inspector, Diff-bounded Commit & Range Explanations (with deterministic fallback when AI is unavailable).

2. **Architecture & Repo Details**
   - **Repo Details**: Metadata, license detection, language breakdown, detected stack, entry points, collapsible folder tree, and README summary.
   - **Architecture**: Layered dependency diagram with **Blast Radius** inspection and an optional lazy-loaded **3D View** toggle.
   - **Feature Map**: Six horizontal RepoLens feature lanes (`Repository Input`, `Commit & Branch Graph`, `Change Explanations`, `Dependency Map`, `Ask-the-Repository Chatbot`, `Insights & Extras`).
   - **How RepoLens Works**: Animated architecture flow diagram.
   - **Fork & Clone**: Computed clone/fork/run commands, reusable files, governance/single-author approval warnings, `.gitignore` never-commit rules, and license guidance.

3. **Grounded Chat**
   - Scoped Q&A (`unscoped`, `commit`, `range`, `module`) with strict JSON reference validation (`validate_references()` drops non-existent SHAs/paths).
   - Gemini model fallback (`GEMINI_MODEL_FALLBACKS`) only for confirmed model-not-found 404s; temporary rate limits retry once (capped at 20 seconds), while daily quota exhaustion pauses Gemini for 30 minutes before OpenRouter/evidence fallback.
   - The LLM health badge is non-billing and reports configured/last-known provider status without provider requests.

4. **Insights & Onboarding**
   - Repository activity timeline, contributor activity, change hotspots, co-change coupling, module ownership, and learning path.

## Setup & Running Locally

### Backend (FastAPI)
```powershell
cd git-history-explorer/backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### Frontend (React + Vite)
```powershell
cd git-history-explorer/frontend
npm install
npm run dev
```
Open `http://localhost:5173` (or the port printed by Vite). `/api/*` requests proxy to `http://127.0.0.1:8000`.

### Running Tests
```powershell
cd git-history-explorer/backend
.\.venv\Scripts\pytest.exe -q
```

## Fork this project

### What to copy / reuse
- `backend/app/` and `backend/tests/` — FastAPI services, git/AST analyzers, and pytest suite.
- `frontend/src/` and `frontend/public/` — React UI, 3D components, and Vite configuration.
- `backend/.env.example` — Environment template (copy to `backend/.env` locally).

### What needs author approval
- `LICENSE` / copyright notices and project branding (`RepoLens` mark).
- `backend/requirements.txt` & `frontend/package-lock.json` — Dependency policy if redistributing builds.
- `docs/BUILD_LOG.md` — Project history and engineering decisions.

### Which files must never be committed
- `backend/.env` (API keys: `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GITHUB_TOKEN`)
- `backend/data/` (SQLite database `app.db` and cloned bare repositories)
- `backend/.venv/` and `frontend/node_modules/`
- `frontend/dist/` and `__pycache__/`
