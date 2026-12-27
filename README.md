# NOVA AI

**Search Beyond Limits.**

NOVA AI is a local-first research workspace with a responsive web interface, a FastAPI backend, persistent local storage, real SearXNG retrieval, and cited answers from configurable model providers.

## Quick start with Docker

1. Copy the configuration template:

   ```bash
   cp .env.example .env
   ```

2. Start the backend and web application:

   ```bash
   docker compose up --build
   ```

3. Open `http://localhost:3000`. The Next.js server proxies `/api` requests to the backend, so provider credentials and backend connection details are not required in browser code. In this Compose setup, the web service uses `http://backend:8000` internally; the browser uses `http://localhost:3000`.

SQLite data is stored in the `nova_data` Docker volume. To stop the application, run `docker compose down`; the named volume is retained.

## Web search with SearXNG

The main search box now retrieves real web results through a configurable SearXNG server and saves the returned sources with the research workspace. Each result links to its original page. The app does not invent results or present an answer when no model provider is connected.

### Voice input and spoken answers

The welcome and top search boxes include a microphone button when the browser supports `SpeechRecognition` (including the `webkitSpeechRecognition` variant). Interim dictation appears in the existing query field; a final transcript is submitted through the same conversation/search flow as typed input. Microphone access requires browser permission, and unsupported browsers or permission errors leave typed search available. Recognition is handled by the browser rather than a NOVA AI microphone endpoint.

English remains the default. After a generated answer, **Speak in English** uses `en-GB-SoniaNeural` and **Speak in Hindi** uses `hi-IN-SwaraNeural`; each request explicitly selects its voice, and switching languages cancels the previous request or audio. **Stop/Cancel** stops playback or cancels a pending request. The search-language selector also controls SearXNG's `lang` parameter and microphone recognition (`en-IN` or `hi-IN`), so Hindi and English queries can be typed or dictated. **Check Edge TTS** in the welcome workspace or Settings performs a read-only check for the selected voice and reports an error if that exact voice is unavailable; it never substitutes another voice or generates speech. Edge TTS requires outbound network access to Microsoft's speech service. Configure the voices and timeout with `EDGE_TTS_VOICE`, `EDGE_TTS_HINDI_VOICE`, and `EDGE_TTS_TIMEOUT_SECONDS` in the backend environment. Catalog availability should be checked against Microsoft before deployment; a configured identifier is not a live availability guarantee.

### Docker search profile

1. In `.env`, set `SEARXNG_SECRET` to a long random value and set `SEARXNG_BASE_URL=http://searxng:8080` for container-to-container communication.
2. Start the optional search service and the application:

   ```bash
   docker compose --profile search up --build
   ```

3. Open `http://localhost:3000` and submit a question. If the provider is unavailable, the workspace keeps the question and shows a connection error instead of fake results.

The supplied profile is local-only and disables SearXNG's limiter because it does not include Valkey. Do not expose this profile publicly without adding Valkey and enabling the limiter again. Individual search engines can fail without preventing other engines from returning results.

For a non-Docker installation, run SearXNG separately, set the backend's `SEARXNG_BASE_URL` to its reachable URL (normally `http://127.0.0.1:8080`), and restart the backend. JSON output must be enabled in the SearXNG configuration; the supplied `infrastructure/searxng/settings.yml` enables it.

## Answers and model providers

Answers are generated from the retrieved search excerpts, not from invented citations. The backend router tries eligible providers in its configured order and finishes with Ollama. When a cloud provider returns HTTP 429 or another quota-exhaustion response, the router tries the remaining providers and then automatically uses the configured local Ollama model; it does not start another Ollama server. Every accepted answer must contain valid citation markers tied to the retrieved source list; otherwise the app preserves the search results and shows an answer-unavailable message. If the local fallback is also unavailable or its model is missing, the app retains the real SearXNG results and reports that the answer is unavailable.

### Local Ollama

Install and start Ollama separately and keep that one server running in the background; NOVA AI does not start or stop it. Then set `OLLAMA_BASE_URL` and `OLLAMA_MODEL` in the backend environment. The Settings default-model field can override the model for a workspace; leave it as `auto` to use the backend default. No model is downloaded automatically. When routing reaches Ollama, the backend preloads the selected model once per process with an empty chat request and uses `keep_alive: -1` by default (`OLLAMA_KEEP_ALIVE=-1`), so the first load is retained instead of being unloaded after five minutes. Set the same value in the Ollama server environment when using a separately managed server. Use `ollama ps` to inspect the loaded model. For the optional Docker profile, set `OLLAMA_BASE_URL=http://ollama:11434` and start `ollama` with `docker compose --profile ollama up -d ollama`; install a model into its persistent volume only after approval. If Ollama runs on the Windows host while NOVA AI runs in Docker, use `OLLAMA_BASE_URL=http://host.docker.internal:11434` and recreate the backend after changing `.env`. `127.0.0.1` inside the backend container points to that container, not the Windows host. The host Ollama process must listen on `0.0.0.0:11434` or another reachable interface; set `OLLAMA_HOST=0.0.0.0:11434` in the host Ollama environment and restart Ollama if it is bound only to localhost.

### Optional cloud providers

Set the relevant backend environment variables. An API key and base URL are enough to enable **automatic free-first mode** when the corresponding `MODEL` is blank (the base URLs have defaults). During answer generation, the backend reads the provider's model catalog and selects only a chat-capable model with explicit free/zero-cost metadata. OpenRouter automatic mode uses its authenticated account catalog. If no safe free choice is available, that provider reports unavailability and routing continues without silently selecting a paid model. Set `GROQ_MODEL`, `GEMINI_MODEL`, `OPENROUTER_MODEL`, or `CEREBRAS_MODEL` to an exact chat-capable ID to override discovery; an explicit override is used as configured, so check its plan and price yourself.

Gemini uses the documented `generateContent` API and defaults to `https://generativelanguage.googleapis.com/v1beta`. **Allow cloud AI usage** must be enabled in Settings before cloud providers are eligible. Provider priority is controlled by `AI_PROVIDER_PRIORITY` (the default is `groq,gemini,openrouter,cerebras,ollama`). API keys are never sent to the browser or included in settings responses. Automatic model discovery is lazy during answer generation; restart or recreate the backend after changing `.env` so it reloads provider configuration. A free key or catalog entry does not guarantee remaining quota, which is only learned from the provider response.

If no provider is available, or a provider returns an unverified answer, NOVA AI still shows the real SearXNG results and explains that the answer is unavailable.

### Provider status badges

The welcome workspace and Settings show Groq, Gemini, OpenRouter, Cerebras, and local Ollama badges. `GET /api/providers/status` performs bounded, backend-only read-only checks: cloud providers use their model-list endpoints to verify reachability and API-key acceptance, while Ollama checks `/api/tags` and `/api/ps` for installed/loaded models, memory, VRAM, and expiry. Automatic cloud badges can show the catalog-selected model and **Automatic free-first** label, but they do not verify plan availability or remaining quota. The checks never generate an answer or return API keys. HTTP 429 is shown as a rate/quota limit; a successful check does not claim that quota remains. Use Refresh after changing provider settings or Ollama state.

### Windows and Docker troubleshooting

- **Cloud badge says “Not configured”:** the backend is missing the API key or base URL, not necessarily because the key is invalid. Set each provider's `API_KEY` and `BASE_URL`; its `MODEL` is optional in automatic free-first mode. If automatic mode says no explicitly free chat model is available, set that provider's `MODEL` to an exact ID after verifying its plan and price. Enable **Allow cloud AI usage** in Settings and save. After editing `.env`, recreate the backend with `docker compose up -d --force-recreate backend` (or restart a directly running Uvicorn process).
- **Ollama is running but the badge is not connected:** `ollama ps` with no rows means no model is currently loaded; it does not mean Ollama is offline. `/api/tags` confirms installed models. Choose an installed chat-capable model for `OLLAMA_MODEL`; an embedding-only model may not be suitable for summarization. The `ollama serve` bind error means another Ollama server already owns port 11434—do not start a second server. If changing the listener is necessary, restart the existing Ollama server once with `OLLAMA_HOST=0.0.0.0:11434`, then keep that one server running.
- **NOVA AI runs in Docker and Ollama runs natively on Windows:** set `OLLAMA_BASE_URL=http://host.docker.internal:11434`. The Windows Ollama listener must be reachable through the Docker host gateway (for example, `0.0.0.0:11434` with appropriate firewall controls); `127.0.0.1` inside the backend container is not the Windows host. For a directly running backend on the same Windows machine, use `http://127.0.0.1:11434` instead.
- **SearXNG check:** use the **Check SearXNG** button in the welcome workspace or Settings. In Compose, set `SEARXNG_BASE_URL=http://searxng:8080`; for a direct backend, use `http://127.0.0.1:8080`. The button performs one read-only JSON search probe, does not save results, and does not generate an AI answer. “No results” means SearXNG responded but its upstream engines returned none.

### In-app source reader

Selecting a result card or citation opens readable page text inside NOVA AI instead of requiring another browser. The NOVA AI reader extracts the main article, removes navigation, infobox, contents, and reference boilerplate, and presents headings, paragraphs, lists, and quotes as a structured reading view instead of a raw page-text dump. During research, the UI shows real backend stages for online search, citation preparation, AI summarization, and the final answer. The backend fetches only saved HTTP/HTTPS sources, blocks private-network addresses and unsafe redirects, limits response size, and removes scripts and embedded content. Some websites block automated reading; in that case NOVA AI shows a safe error and an in-app retry action instead of opening an external browser.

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
- Health, settings, conversation, and web-search API endpoints with OpenAPI schemas.
- Real SearXNG result retrieval with URL validation, deduplication, and saved source links, plus a manual SearXNG health-check button.
- Provider connection badges for cloud models and local Ollama, including configuration and quota-limit diagnostics.
- Backend model routing with Ollama/cloud fallback, saved answers, and validated clickable citations.
- Hover and keyboard-focus descriptions for every sidebar destination.
- SQLite migrations and PostgreSQL-ready database URLs.
- Docker Compose deployment and automated backend/frontend checks.

## Integration scope

The current repository provides the application foundation, local persistence, SearXNG-backed web retrieval, and configurable model routing. Model answers require a reachable Ollama or explicitly permitted cloud provider. Document processing, deep research, and native desktop/mobile packages require their corresponding service integrations and platform-specific verification. Navigation entries for those capabilities do not imply that an external service is connected.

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
