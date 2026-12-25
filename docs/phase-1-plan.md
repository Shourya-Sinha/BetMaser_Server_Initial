# Implementation plan and verification status

## Completed foundation

- [x] Replace the previous tracked application source with the NOVA AI structure.
- [x] Define architecture, dependency decisions, project structure, and integration boundaries.
- [x] Add a responsive dark/light Next.js application shell with original branding.
- [x] Add collapsible desktop navigation, mobile navigation, workspaces, and an optional research panel.
- [x] Add persistent local settings and privacy preferences.
- [x] Add conversation, message, pinning, history, and safe-delete API behavior.
- [x] Add SQLAlchemy models, SQLite configuration, PostgreSQL URL support, and Alembic migrations.
- [x] Add Dockerfiles and Compose orchestration with persistent data volumes.
- [x] Add backend and frontend automated tests.

## Web-search increment

- [x] Add a SearXNG JSON adapter with timeouts and safe provider errors.
- [x] Validate result URLs, reject credentials and unsafe schemes, remove fragments, and deduplicate URLs.
- [x] Persist searches and retrieved sources with their conversation.
- [x] Render real result links, snippets, counts, and earlier searches in the web interface.
- [x] Add an optional Docker search profile and JSON-enabled SearXNG configuration.
- [x] Test successful retrieval, persistence, deduplication, invalid responses, and provider failure.

## Verification commands

From the repository root on Linux/macOS:

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements-dev.txt

cd backend
pytest
alembic upgrade head
cd ../apps/web
npm ci
npm test
npm run typecheck
npm run lint
npm run build
```

On Windows PowerShell, use `py -m venv .venv`, `.venv\Scripts\Activate.ps1`, and the equivalent commands.

## Separate integrations

The following are not claimed as connected by the current search increment:

- Model-backed answers or streaming inference
- Cloud provider quotas or automatic fallback
- Deep research execution
- Document uploads/extraction
- Tauri/Android binaries or offline PWA acceptance

These remain implementation milestones with acceptance tests, not hidden stubs or simulated features.
