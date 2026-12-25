# Phase 1 implementation plan

## Goals

Establish a maintainable NOVA AI monorepo and a working local foundation before connecting external AI or search services.

## Completed work

- [x] Remove the previous tracked application source and create the NOVA AI structure.
- [x] Define architecture, dependency decisions, project structure, and phase boundaries.
- [x] Add a responsive dark/light Next.js application shell with original branding.
- [x] Add collapsible desktop navigation, mobile navigation, workspace tabs/actions, and an optional research panel.
- [x] Add persistent local settings API and settings dashboard.
- [x] Add conversation, message, pin, rename-ready, history, and safe-delete API behavior.
- [x] Add SQLAlchemy models, SQLite configuration, PostgreSQL URL support, and Alembic initial migration.
- [x] Add Dockerfiles and Compose orchestration with a persistent data volume.
- [x] Add backend and frontend automated tests.
- [x] Run backend tests, frontend tests, type checking, linting, Alembic upgrade, and production build.

## Verification commands

From the repository root on Linux/macOS:

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements-dev.txt

cd backend
pytest
DATABASE_URL=sqlite:///:memory: alembic upgrade head
cd ../apps/web
npm ci
npm test
npm run typecheck
npm run lint
npm run build
```

On Windows PowerShell, use `py -m venv .venv`, `.venv\Scripts\Activate.ps1`, and the equivalent commands.

## Explicitly not claimed in Phase 1

- Live search results or citations
- Model-backed answers or streaming inference
- Ollama or SearXNG connectivity
- Cloud provider quotas or automatic fallback
- Deep research execution
- Document uploads/extraction
- Tauri/Android binaries or offline PWA acceptance

These are implementation phases with acceptance tests, not hidden stubs or simulated features.
