# Testing guide

## Current automated suites

### Backend

```bash
cd backend
../.venv/bin/pytest
```

The suite covers health checks, settings defaults and validation, conversation lifecycle, messages, pinning, deletion, web-search persistence, streaming progress stages, result validation/deduplication, Ollama/Gemini/OpenAI-compatible provider adapters, router fallback after expected and unexpected provider errors, citation validation, saved answers, safe source reading and SSRF redirect checks, invalid provider responses, safe provider failure, provider status authentication/error mapping, SearXNG JSON health probes and disabled/error states, and Ollama installed/loaded/usage reporting. Ollama chat requests include the configured negative keep-alive value, and a router regression test verifies one empty preload followed by retained generation requests.

### Frontend

```bash
cd apps/web
npm test
npm run typecheck
npm run lint
npm run build
```

The suite covers UI-state transitions, same-origin API/error behavior, provider status badges and refresh/retry states, Ollama memory/VRAM details, manual SearXNG check-button states and errors, search request payloads, streaming progress parsing, visible backend stage messages, active-chat submission routing, in-app source reader loading and errors, clickable answer citations, and sidebar tooltip behavior. The production build also runs Next.js type and lint checks.

### Migration smoke test

```bash
cd backend
DATABASE_URL=sqlite:///:memory: ../.venv/bin/alembic upgrade head
```

For a file-backed migration check, upgrade, downgrade, and upgrade again against a temporary SQLite URL.

## Search acceptance checks

1. Start SearXNG with JSON output enabled and configure `SEARXNG_BASE_URL`.
2. Submit a question from the main search box and watch the real backend stages: online search started, preparing citations, AI summarization started, then answer ready.
3. Confirm that the workspace saves the question and displays only results returned by SearXNG.
4. Select a result and confirm that readable source text opens inside NOVA AI; if a site blocks automated reading, use the in-app retry action instead of an external browser.
5. Reopen the workspace and confirm that its saved search and sources are present.
6. Configure Ollama or an explicitly permitted cloud provider and confirm that a cited answer appears in the workspace.
7. Stop SearXNG and confirm that the app shows a connection error without adding fabricated results.
8. Make the model provider unavailable and confirm that real search results remain visible with an answer-unavailable message.
9. Open the welcome workspace and Settings and confirm that all five provider badges render, Refresh performs a new backend check, and Ollama shows installed/loaded and usage details when available.
10. Simulate an HTTP 429 response in the provider status tests and confirm the rate/quota badge without claiming a remaining quota value.
11. Use **Check SearXNG** and confirm a real JSON probe result; then simulate disabled, empty-result, authentication, and unavailable responses and confirm their distinct messages.

## Later acceptance matrix

The following tests must be added and run before calling the complete product finished:

1. Model-backed answer with real retrieved citations.
2. Current-events answer based on live results.
3. Bounded deep-research report with sources.
4. Simulated provider HTTP 429 triggers an eligible fallback.
5. Exhausted cloud providers trigger Ollama automatically.
6. Offline local Ollama chat works when models are installed.
7. PDF upload, extraction, and document-grounded answers.
8. Multiple research tabs retain independent state.
9. Mobile viewport retains important functionality.
10. API keys and private documents are not exposed unintentionally.

Provider failure tests must use mocked provider responses; they must not claim real quota values or availability.
