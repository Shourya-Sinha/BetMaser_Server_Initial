# NOVA AI architecture

## Current scope

NOVA AI is a local-first research platform with a responsive web application, a FastAPI backend, persistent local workspaces, SearXNG-backed web retrieval, configurable model routing, and an in-app readable-source viewer. The current release includes the application shell, settings, conversations, saved web searches, cited answers, source links, database migrations, Docker configuration, and automated tests.

Deep research, document intelligence, and native desktop/mobile packages remain separate integrations. Model answers require a reachable Ollama or explicitly permitted cloud provider. Navigation entries for those capabilities do not imply that a service is connected.

## Product principles

- **Search Beyond Limits** is the original product identity; no proprietary branding or assets are copied.
- Local-first privacy: SQLite is the default, private documents stay local by default, and no provider keys are sent to the browser.
- Real evidence only: search results and source links come from the configured provider. The app does not invent results, URLs, titles, or snippets.
- Bounded autonomy: future deep research will have query, source, time, token, and concurrency limits plus pause/resume/cancel controls.
- Responsive by design: desktop, mobile browser, and eventual native shells share the same API.

## Technology decisions

| Layer | Decision | Reason |
| --- | --- | --- |
| Web | Next.js 15, React 19, TypeScript | App Router, server-side proxying, strong typing, and a lightweight client bundle |
| Styling | Tailwind CSS, CSS variables, Framer Motion | Dark-first visual system, light mode, responsive layouts, and restrained motion |
| Client state | Zustand + TanStack Query | Small UI state store and server-state caching/invalidation |
| Icons | Lucide | Consistent original interface iconography |
| API | Python, FastAPI, Pydantic | Typed validation, OpenAPI documentation, and synchronous database endpoints suitable for the initial local workload |
| Database | SQLAlchemy 2, Alembic, SQLite | Local installation with a migration path to PostgreSQL |
| Web search | SearXNG JSON adapter | Configurable real metasearch with validated, deduplicated results |
| AI routing | Ollama + Gemini + Groq/OpenRouter/Cerebras-compatible adapters | Backend-only providers, citation validation, and local fallback |
| Native | Tauri 2 for Windows; Capacitor for Android | Planned packaging around the responsive web application |

Exact direct backend versions are pinned in `backend/requirements.txt`, with complete resolved runtime and development trees in `backend/requirements.lock` and `backend/requirements-dev.lock`. Frontend versions and the complete transitive tree are locked in `apps/web/package-lock.json`.

## Project structure

```text
nova-ai/
  apps/
    web/src/
      app/                 # Next.js routes, metadata, global visual system
      components/          # Shell, workspace, search results, settings, history
      lib/                 # Typed API client and shared utilities
      stores/              # Zustand UI state
      test/                # Frontend unit and component tests
    desktop/               # Desktop packaging notes
    mobile/                # Mobile packaging notes
  backend/
    app/
      api/routes/          # Health, settings, providers, conversations, web search
      core/config.py       # Environment and service configuration
      database/            # SQLAlchemy base and request sessions
      models/              # Local persistence entities
      schemas/             # Pydantic request/response contracts
      services/            # Conversation, settings, and search behavior
    alembic/               # Initial schema and search-result migrations
    tests/                 # Backend API and adapter tests
  infrastructure/
    docker/                # Backend and web images
    searxng/               # JSON-enabled search configuration
  docs/                    # Architecture, security, and testing documentation
  docker-compose.yml       # Application and optional search services
  .env.example             # Secret-free configuration template
```

## Request flow

1. The browser calls same-origin `/api/*` URLs.
2. Next.js rewrites those requests to `API_INTERNAL_URL` on the server. The browser never needs a backend hostname or provider credential. Docker Compose passes this value as both a web-image build argument and a runtime environment variable because Next.js evaluates rewrites during `next build`.
3. FastAPI validates input with Pydantic and uses a request-scoped SQLAlchemy session.
4. A submission from a new workspace creates a conversation and saves the question as a local message; a follow-up in the active chat is saved to that conversation instead.
5. The web-search endpoint calls the configured SearXNG `/search` endpoint with JSON output, validates and deduplicates returned HTTP/HTTPS results, and saves the query and sources. The streaming endpoint emits real progress events for online search, citation preparation, and AI summarization.
6. The answer service builds a bounded prompt from up to eight retrieved excerpts. The router tries eligible providers in order, requires valid citation markers, and finishes with Ollama. A cloud provider with an API key/base URL but no configured model lazily discovers an exact chat-capable model using free-first catalog metadata; it never selects a paid model when no safe free choice exists. Explicit `*_MODEL` values bypass discovery. Answers and answer errors are saved with the search.
7. The conversation API returns saved searches with the workspace. The UI renders the answer with citations that open an in-app reader; the reader fetches readable text through a size-limited source endpoint with private-network checks.

`POST /api/search/stream` uses server-sent events for live UI progress. Its final event contains the saved search and answer. The existing `POST /api/search` JSON endpoint remains available for compatibility and uses the same workflow internally.
8. TanStack Query caches and invalidates server data; Zustand owns transient sidebar, panel, and navigation state.
9. `GET /api/providers/status` runs bounded read-only provider checks for the welcome and Settings badges. Cloud checks use model-list endpoints and never expose keys; automatic mode can select and display a free/zero-cost catalog model without generating an answer, while explicitly reporting that plan availability and remaining quota were not tested. Ollama checks installed and running models through `/api/tags` and `/api/ps`. These checks do not generate answers. When routing reaches Ollama, it preloads the selected model once per backend process with an empty chat request; Ollama chat requests use `keep_alive: -1` by default so the first loaded summarization model remains resident.
10. `GET /api/search/status` backs the manual **Check SearXNG** button. It performs one read-only JSON search probe, reports reachability and result count, and does not save results or generate an answer.

For a direct backend deployment, `CORS_ORIGINS` must be an explicit JSON array of trusted origins. The default is localhost only; a wildcard is not used.

## Data model

The migrations create:

- `local_profiles`: a future single-user/local profile foundation.
- `application_settings`: keyed JSON settings with validated API representations.
- `conversations`: persistent research workspaces with pinning and timestamps.
- `messages`: ordered conversation content with conversation/time indexes.
- `search_queries`: saved queries associated with a conversation, including answer content/provider/model, token counts, and answer errors.
- `sources`: validated result URLs, titles, domains, snippets, engines, scores, and retrieval timestamps associated with a search.

The model layer can add research sessions, citations, documents, providers, token usage, and quota snapshots in later migrations without changing the API client indiscriminately.

## Security boundaries

- No API keys are hardcoded or exposed to frontend code or settings responses.
- SearXNG credentials, model credentials, and secrets remain in backend/deployment configuration.
- Cloud providers are used only after explicit workspace permission; Ollama remains the final fallback.
- Search result URLs are restricted to HTTP/HTTPS, credentials are rejected, fragments are removed for deduplication, and duplicate URLs are discarded.
- Provider failures return safe errors; no fallback result data is fabricated.
- In-app webpage reading treats retrieved content as untrusted text: it validates and resolves fetch targets, blocks private networks, revalidates redirects, enforces timeouts and response-size limits, and never renders raw page markup.
- File uploads will have allowlisted types, size limits, local storage, and explicit cloud-permission checks.
- Destructive operations require confirmation in the UI.

See [security.md](security.md) for current controls and future requirements.

## Integration roadmap

1. Application foundation and local persistence.
2. Ollama discovery, local chat streaming, and embeddings verification.
3. SearXNG retrieval, saved results, source links, and cited answers — current increment.
4. Provider health, quotas, capability routing, and expanded fallback controls.
5. Streaming answers, source panels, and follow-up questions.
6. Bounded deep research and verification.
7. Documents, multimedia, collections, bookmarks, and export.
8. Tauri, offline PWA, and optional Android packaging.
9. Failure/security suites, profiling, and packaging verification.
