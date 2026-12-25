# NOVA AI architecture

## Status and scope

NOVA AI is being built incrementally from an empty replacement of the previous repository. **Phase 1 is a working foundation**, not a claim that the complete research browser is finished. The current milestone provides a responsive application shell, local settings, persistent conversations, a FastAPI API, SQLite/PostgreSQL-ready persistence, Alembic migrations, Docker images, and automated tests.

Live web search, SearXNG retrieval, Ollama inference, cloud providers, model routing, deep research, document intelligence, Tauri packaging, and Android packaging are later phases. The UI labels those areas instead of returning simulated answers or citations.

## Product principles

- **Search Beyond Limits** is the original product identity; no proprietary branding or assets are copied.
- Local-first privacy: SQLite is the default, private documents stay local by default, and no provider keys are sent to the browser.
- Real evidence only: future answers must cite retrieved sources and must say when evidence is insufficient.
- Bounded autonomy: deep research will have query, source, time, token, and concurrency limits plus pause/resume/cancel controls.
- Automatic fallback: the future router will try eligible cloud providers in configurable order and finish at local Ollama.
- Responsive by design: desktop, mobile browser, and eventually installable PWA/native shells share the same API.

## Technology decisions

| Layer | Decision | Reason |
| --- | --- | --- |
| Web | Next.js 15, React 19, TypeScript | App Router, server-side proxying, strong typing, and a lightweight client bundle |
| Styling | Tailwind CSS, CSS variables, Framer Motion | Dark-first visual system, light mode, responsive layouts, and restrained motion |
| Client state | Zustand + TanStack Query | Small UI state store and server-state caching/invalidation |
| Icons | Lucide | Consistent original interface iconography |
| API | Python, FastAPI, Pydantic | Typed validation, OpenAPI documentation, and synchronous database endpoints suitable for the initial local workload |
| Database | SQLAlchemy 2, Alembic, SQLite | Local installation with a migration path to PostgreSQL |
| Future AI | Ollama + extensible provider adapters | Local inference and automatic cloud fallback without coupling features to one vendor |
| Future search | SearXNG adapter | Configurable metasearch without hardcoded result data |
| Native | Tauri 2 for Windows; Capacitor for Android | Planned Phase 8 packaging around the responsive web application |

Exact direct backend versions are pinned in `backend/requirements.txt`, with complete resolved runtime and development trees in `backend/requirements.lock` and `backend/requirements-dev.lock`. Frontend versions and the complete transitive tree are locked in `apps/web/package-lock.json`.

## Project structure

```text
nova-ai/
  apps/
    web/src/
      app/                 # Next.js routes, metadata, global visual system
      components/          # Shell, workspace, settings, history, research panel
      lib/                 # Typed API client and shared utilities
      stores/              # Zustand UI state
      test/                # Frontend unit tests
    desktop/src-tauri/     # Reserved for the Phase 8 Tauri shell
    mobile/                # Reserved for Capacitor configuration in Phase 8
  backend/
    app/
      api/routes/          # Health, settings, conversations
      core/config.py       # Environment and CORS configuration
      database/            # SQLAlchemy base and request sessions
      models/              # Local persistence entities
      schemas/             # Pydantic request/response contracts
      services/            # Settings and conversation behavior
    alembic/               # Initial schema migration
    tests/                 # Backend API tests
  infrastructure/
    docker/                # Backend and web images
    searxng/               # Reserved for the Phase 3 search adapter
  docs/                    # Architecture, security, testing, and phase plan
  docker-compose.yml       # Local backend + web deployment
  .env.example             # Secret-free configuration template
```

## Request flow

1. The browser calls same-origin `/api/*` URLs.
2. Next.js rewrites those requests to `API_INTERNAL_URL` on the server. The browser never needs a backend hostname or provider credential.
3. FastAPI validates input with Pydantic and uses a request-scoped SQLAlchemy session.
4. Services persist settings and conversations in SQLite (or the configured PostgreSQL URL).
5. TanStack Query caches and invalidates server data; Zustand owns transient sidebar, panel, and navigation state.

For a direct backend deployment, `CORS_ORIGINS` must be an explicit JSON array of trusted origins. The default is localhost only; a wildcard is not used.

## Data model

The initial migration creates:

- `local_profiles`: a future single-user/local profile foundation.
- `application_settings`: keyed JSON settings with validated API representations.
- `conversations`: persistent research workspaces with pinning and timestamps.
- `messages`: ordered conversation content with conversation/time indexes.

The model layer is designed to add research sessions, sources, citations, documents, providers, token usage, and quota snapshots in later migrations without changing the API client indiscriminately.

## Security boundaries

- No API keys are hardcoded or exposed to frontend code.
- Extracted webpages will be treated as untrusted evidence, never executable instructions.
- Future webpage fetching will use an SSRF-safe URL policy, redirect revalidation, timeouts, size limits, and private-network blocking.
- File uploads will have allowlisted types, size limits, local storage, and explicit cloud-permission checks.
- Destructive operations require confirmation in the UI.
- The backend uses least-privilege local configuration and secure response headers.

See [security.md](security.md) for the Phase 1 controls and future requirements.

## Phase roadmap

1. **Foundation** — current milestone: shell, API, database, settings, Docker, tests.
2. **Ollama integration** — discovery, local chat streaming, embeddings verification.
3. **Live search** — SearXNG, webpage extraction/ranking, real citations.
4. **Model router** — providers, quotas, health, capability routing, automatic Ollama fallback.
5. **Perplexity-style experience** — modes, streaming answers, source panels, follow-ups.
6. **Deep research** — bounded planner, verification, progress, reports.
7. **Advanced features** — documents, multimedia, collections, bookmarks, export.
8. **Desktop and mobile** — Tauri, offline PWA, optional Android packaging.
9. **Testing and optimization** — failure/security suites, profiling, packaging verification.

The ten acceptance tests in the master prompt remain a release checklist, not a claim of current completion.
