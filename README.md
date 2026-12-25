# NOVA AI

**Search Beyond Limits.**

NOVA AI is a local-first research workspace with a responsive web interface, a FastAPI backend, and persistent local storage. This repository contains the web application foundation and local workspace features.

## Quick start with Docker

1. Copy the configuration template:

   ```bash
   cp .env.example .env
   ```

2. Start the backend and web application:

   ```bash
   docker compose up --build
   ```

3. Open `http://localhost:3000`. The Next.js server proxies `/api` requests to the backend, so provider credentials and backend connection details are not required in browser code.

SQLite data is stored in the `nova_data` Docker volume. To stop the application, run `docker compose down`; the named volume is retained.

## Local development

### Linux / macOS

```bash
cp .env.example .env
python3 -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements-dev.txt

cd backend
alembic upgrade head
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

In a second terminal:

```bash
cd apps/web
npm ci
npm run dev
```

Open `http://localhost:3000`. The web process uses `API_INTERNAL_URL=http://127.0.0.1:8000` by default; change that server-side setting if your API runs elsewhere.

### Windows PowerShell

```powershell
copy .env.example .env
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r backend\requirements-dev.txt

cd backend
alembic upgrade head
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

In a second PowerShell window:

```powershell
cd apps\web
npm ci
npm run dev
```

The API documentation is available at `http://localhost:8000/api/docs` when the backend is running directly.

## Included features

- Dark-first and light themes, including system preference.
- Collapsible desktop navigation and touch-friendly mobile navigation.
- Persistent local settings and privacy preferences.
- Research workspaces with local notes, pinning, searchable history, and confirmed deletion.
- Health, settings, and conversation API endpoints with OpenAPI schemas.
- SQLite migrations and PostgreSQL-ready database URLs.
- Docker Compose deployment and automated backend/frontend checks.

## Integration scope

The current repository provides the application foundation and local persistence. Live web retrieval, external model providers, document processing, and native desktop/mobile packages require their corresponding service integrations and platform-specific verification. Navigation entries for those capabilities do not imply that an external service is connected.

The responsive web application includes a web manifest. Offline PWA behavior and native packages require the corresponding packaging configuration and verification.

## Project structure

```text
apps/web/          Next.js application and frontend tests
apps/desktop/      Desktop packaging notes
apps/mobile/       Mobile packaging notes
backend/app/       FastAPI routes, models, schemas, and services
backend/alembic/   Database migrations
infrastructure/    Container and service configuration
docs/              Architecture, security, and testing documentation
```

## Testing

```bash
cd backend
../.venv/bin/pytest

cd ../apps/web
npm test
npm run typecheck
npm run lint
npm run build
```

See [the testing guide](docs/testing.md) for the acceptance-test matrix and [the security notes](docs/security.md) for deployment controls.

## Documentation

- [Architecture and dependency decisions](docs/architecture.md)
- [Implementation plan and verification status](docs/phase-1-plan.md)
- [Security notes](docs/security.md)
- [Testing guide](docs/testing.md)
