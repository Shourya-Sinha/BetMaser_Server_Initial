# Testing guide

## Current automated suites

### Backend

```bash
cd backend
../.venv/bin/pytest
```

The suite covers health checks, safe settings defaults, settings validation/persistence, conversation creation, messages, pinning, listing, deletion, and invalid input.

### Frontend

```bash
cd apps/web
npm test
npm run typecheck
npm run lint
npm run build
```

The suite covers UI-state transitions and same-origin API/error behavior. The production build also runs Next.js type and lint checks.

### Migration smoke test

```bash
cd backend
DATABASE_URL=sqlite:///:memory: ../.venv/bin/alembic upgrade head
```

## Phase 9 acceptance matrix

The following tests must be added and run before calling the full product complete:

1. Cloud answer with real retrieved citations.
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
