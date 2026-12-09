# Cloud AI Backend (B: proxy + adapter seam) — design (2026-12-09)

## Intent and why
Move all third-party AI traffic server-side so the phone app never holds
provider keys and provider quirks (OpenCode session header, path shapes,
error dialects) live in one visible, fixable place. The app keeps its
offline-first behavior; only the transport behind the existing coach
functions changes.

## Goals
- Vercel-hosted backend (monorepo `backend/` dir, Node serverless functions)
  with three thin routes sharing a provider registry: `POST /api/chat`
  (model replies), `POST /api/research` (Tavily search), `POST /api/extract`
  (Firecrawl scrape).
- Provider registry (`lib/providers.ts`, env-driven): name → { baseUrl, key,
  extraHeaders, pathStyle }. OpenAI-compatible shared adapter; per-provider
  overrides for quirks (e.g. `x-opencode-session`).
- Normalized envelope back to the app: `{ reply }` / `{ sources }` /
  `{ markdown }` on success, `{ error: { code, message } }` on failure with
  the existing friendly messages preserved.
- Shared-secret auth: app sends `x-ironlog-key`; backend compares against
  `APP_SHARED_SECRET` env. Single user, no accounts.
- App changes only at the transport layer: `sendCoachMessage`,
  `searchTavily`, `extractSource` POST to the backend URL with the provider
  name; Settings holds backend URL + backend key (+ provider dropdown fed
  by `GET /api/providers` names-only, model stays free-text).
- Research privacy preserved: Tavily gets query text only, Firecrawl the
  tapped URL only — enforced server-side.
- Deploy docs: repo import, root-directory setting, env var table, redeploy
  on provider change.

## Non-goals
- No streaming, no usage dashboards, no per-user accounts, no IP rate
  limiting (single user; shared secret suffices).
- No auto-redeploy on provider change (manual env edit + redeploy).
- No local inference, no chat-history persistence change (still in-memory).
- No live end-to-end verification without the user's real keys (PENDING).

## Anti-goals
- Provider secrets anywhere except backend env vars (never app, logs, repo).
- Training data to anyone except the configured model endpoint; research
  minimization unchanged.
- Backend ever blocking offline app use (same degrade paths, unchanged copy).
- Over-built multi-tenant machinery for a single user.

## Constraints
- Offline-first; all existing degrade paths and copy unchanged.
- Dark theme; existing primitives (settings/coach UI extended, not remade).
- Backend: TypeScript serverless functions, `fetch` upstream, 60s timeout,
  no new runtime deps beyond the Vercel/Node baseline.
- App: `npx expo install` only, no new deps; `tsc` + lint clean; tests green.
- No user DB resets, no migration (no schema change).
- Verification on web target + Android bundle; no physical-device claims.

## Approaches
- A (considered): thin proxy, untouched forwarding. Smallest, but quirks
  need exact-match rules — fragile as providers differ.
- B (picked): proxy with adapter seam. The layer that would have saved the
  OpenCode debugging week; quirks live in one server file.
- C (rejected): hybrid direct-device fallback. Two code paths, two test
  surfaces — complexity without a user.

## Decided
- Monorepo `backend/` (Vercel root-directory setting) over a separate repo —
  one checkout, one history.
- Env-driven registry: `PROVIDER_<NAME>_BASE_URL`, `PROVIDER_<NAME>_KEY`,
  `PROVIDER_<NAME>_HEADERS_JSON` (optional), plus `TAVILY_KEY`,
  `FIRECRAWL_KEY`, `APP_SHARED_SECRET`.
- `GET /api/providers` returns configured provider *names* only.
- App keeps SecureStore for the backend URL + backend key (same pattern as
  today); provider model-key fields are superseded (left in place, ignored
  once a backend URL is set — documented in Settings helper text).
- Error envelope carries the existing friendly strings; gateway detail
  snippet included server-side (truncated, key-free).

## Left to the builder
Exact registry code shape, timeout values, provider-list caching, source-view
rendering (unchanged from app), deploy doc screenshots, test-connection
semantics against the backend (cheap `GET /api/providers` with the secret).
