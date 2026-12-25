# NOVA AI security notes

## Current controls

- Provider credentials are absent from source and from `.env.example`; real values must never be committed.
- The frontend uses relative `/api` URLs. `API_INTERNAL_URL` is a server-only Next.js rewrite destination.
- CORS is disabled for credentials and defaults to explicit localhost origins. Direct deployments must set a JSON allowlist in `CORS_ORIGINS`.
- Pydantic validates settings, titles, roles, content lengths, regions, languages, result limits, and search requests.
- Conversation deletion requires browser confirmation and uses ORM cascade behavior.
- Next.js sends `X-Content-Type-Options: nosniff` and a strict referrer policy.
- SQLite is the default local store; no cloud document upload endpoint exists.
- SearXNG result URLs must use HTTP/HTTPS, may not contain credentials, and are deduplicated after fragment removal.
- In-app source reading accepts only saved HTTP/HTTPS sources, blocks credentials and private/loopback/link-local targets, revalidates redirects, limits redirects and response size, and returns extracted text rather than executable markup.
- Search provider failures return safe messages and never substitute fabricated results.
- Model API keys remain in backend environment variables and are never included in settings responses or browser code.
- Cloud providers require explicit workspace permission; Ollama is the final fallback.
- Answers are accepted only with citation markers that reference retrieved sources; invalid markers trigger fallback or an answer-unavailable state.
- The optional SearXNG deployment requires an environment-provided secret; no secret is committed.

## Required controls for later phases

1. Keep provider keys in backend-only secret storage. Never return them in settings or model-registry responses.
2. Encrypt sensitive local configuration where appropriate and restrict data-directory permissions on Windows and Linux.
3. Treat every retrieved webpage as untrusted evidence. Do not execute its code or follow instructions embedded in it.
4. Continue hardening source fetching with DNS-rebinding-resistant connection pinning and additional SSRF tests; retain redirect revalidation, timeouts, and response-size limits.
5. Continue treating extracted HTML as untrusted evidence and render source excerpts as text, not executable markup.
6. Allow only approved document extensions and sizes; scan and isolate uploads; keep documents local unless the user explicitly grants cloud use.
7. Add authentication/authorization before exposing the API beyond a trusted local interface. Use secure CORS and CSRF protections for cookie-based deployments.
8. Provide an emergency stop for background research and bound all autonomous jobs by time, queries, sources, tokens, and concurrency.
9. Test SSRF, prompt-injection, upload, secret-leak, CORS, and destructive-action scenarios in the security suite.

## Preview and deployment

The local Next.js preview must be able to embed the application shell. Production deployments should use an explicit frame-ancestors policy appropriate to their hosting environment rather than disabling all browser security controls.
