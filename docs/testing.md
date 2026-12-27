# Testing guide

## Current automated suites

### Backend

```bash
cd backend
../.venv/bin/pytest
```

The suite covers health checks, settings defaults and validation, conversation lifecycle, messages, pinning, deletion, web-search persistence, streaming progress stages, result validation/deduplication, Ollama/Gemini/OpenAI-compatible provider adapters, lazy automatic cloud model discovery, free/zero-cost pricing and free-marker selection, rejection of paid/unknown-price and non-chat models, explicit model overrides, all-cloud quota-exhaustion fallback to local Ollama, router fallback after expected and unexpected provider errors, citation validation, saved answers, safe source reading, Wikipedia-style boilerplate removal and structured source blocks, SSRF redirect checks, invalid provider responses, safe provider failure, provider status authentication/error mapping, read-only automatic catalog checks, SearXNG JSON health probes and disabled/error states, and Ollama installed/loaded/usage reporting. Ollama chat requests include the configured negative keep-alive value, and a router regression test verifies one empty preload followed by retained generation requests. Automatic-mode tests use mocked catalogs and never claim real account quota or availability. Speech tests mock Edge TTS and cover English Sonia and Hindi Swara selection, strict health failures without voice fallback, MP3 chunk collection, blank input, unknown languages, and empty audio responses. Search tests cover per-request English/Hindi language forwarding to SearXNG's `lang` parameter.

### Frontend

```bash
cd apps/web
npm test
npm run typecheck
npm run lint
npm run build
```

The suite covers UI-state transitions, same-origin API/error behavior, provider status badges and refresh/retry states, automatic free-first model labels and quota caveats, Ollama memory/VRAM details, manual SearXNG check-button states and errors, English/Hindi search request payloads, streaming progress parsing, visible backend stage messages, active-chat submission routing, in-app source reader loading, structured headings/paragraphs/lists and errors, clickable answer citations, separate English/Hindi speech playback/cancellation and errors, browser microphone interim/final transcripts with `en-IN`/`hi-IN` recognition and permission errors, language-aware Edge TTS health checks, same-origin API calls, and sidebar tooltip behavior. The production build also runs Next.js type and lint checks.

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
12. With a cloud API key/base URL and blank `MODEL`, confirm automatic mode performs a catalog GET before the first answer, selects only an explicitly free/zero-cost chat model, and shows the automatic badge without claiming quota. Confirm paid-only or unknown-price catalogs report unavailability and fall back without a paid chat request; confirm an explicit `MODEL` bypasses discovery.
13. Select Hindi in the search-language selector, type or dictate a Hindi query, and confirm SearXNG receives `lang=hi` and microphone recognition uses `hi-IN`. Switch to English and confirm `lang=en` and `en-IN`.
14. On a completed answer, choose separate English and Hindi playback buttons and confirm the backend receives the corresponding explicit language. Stop/Cancel must stop the active request or audio; switching languages must not replay stale audio. Check each voice's health independently and confirm an unavailable requested voice produces an error rather than a fallback.

## Later acceptance matrix

The following tests must be added and run before calling the complete product finished:

1. Model-backed answer with real retrieved citations.
2. Current-events answer based on live results.
3. Bounded deep-research report with sources.
4. Simulated provider HTTP 429 triggers an eligible fallback.
5. Exhausted cloud providers—including HTTP 429 responses after automatic free-model discovery—trigger the configured local Ollama model automatically without starting another Ollama server.
6. Offline local Ollama chat works when models are installed.
7. PDF upload, extraction, and document-grounded answers.
8. Multiple research tabs retain independent state.
9. Mobile viewport retains important functionality.
10. API keys and private documents are not exposed unintentionally.

Provider failure tests must use mocked provider responses; they must not claim real quota values or availability.
