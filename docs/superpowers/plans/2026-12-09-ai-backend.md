# Cloud AI Backend (B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move all third-party AI traffic to a Vercel backend (`backend/` monorepo dir) with a provider-adapter seam, and repoint the app at it — no provider keys on the device.

**Architecture:** New `backend/` package (own `package.json`/`tsconfig`, Node serverless functions, no framework): `lib/` (providers registry, shared-secret auth, error envelope) + `api/` routes (chat, research, extract, providers). App side: one new transport module plus signature changes in the three callers and a reworked Settings section; Coach/research UI flow otherwise untouched.

**Tech Stack:** Vercel Node serverless functions, TypeScript, `fetch` upstream; app side unchanged (Expo Router, expo-sqlite, expo-secure-store).

**Spec:** `docs/superpowers/specs/2026-12-09-ai-backend-design.md`

## Global Constraints

- Offline-first; all degraded paths and copy unchanged.
- Backend secrets only in env vars, never in code/logs/repo; app holds only backend URL + backend key in SecureStore (session memory on web with existing note).
- Tavily receives the query text only (plus active goal line). Firecrawl receives the tapped URL only, allowlisted server-side too.
- `npx tsc --noEmit` clean (app and backend), `npx expo lint` clean, `npm test` green (app) + backend suite green.
- No new app dependencies; backend runtime deps: none beyond the Node baseline.
- No user DB resets; no migration.
- No physical-device claims; live end-to-end stays PENDING user keys + deployed URL.
- No `git push`, no Vercel import by workers — Task 7's publish steps are explicitly user-executed (credentials are theirs).

## Review Focus

- Missing/wrong `x-ironlog-key` must 401 without touching upstream or leaking whether a provider exists; pinned by Task 2 auth tests asserting no fetch on auth failure.
- Upstream failures must never leak provider keys — error envelope carries only code + friendly message; pinned by Task 2 redaction tests asserting no key material in any error path.
- Extract allowlist enforced server-side too — a non-listed URL is rejected before fetch even if the app is bypassed; pinned by Task 4 tests asserting zero fetch.
- Unknown provider name yields a friendly error naming the provider, never a stack trace; pinned by Task 2 registry tests.
- Empty research results still inject the unverified rule (not the citation rule) — the Task 5 edge, preserved through the transport change; pinned by Task 4's `researchPromptFor` unit test (both arms).

---

### Task 1: Backend scaffold (registry + auth + errors)

**Files:**
- Create: `backend/package.json` (`{ "name": "ironlog-ai-backend", "type": "module", "scripts": { "test": "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/", "typecheck": "tsc --noEmit" } }`), `backend/tsconfig.json` (strict, Node types — use `node --types`? No new deps: rely on built-in `node:assert`/`node:test` types via `@types/node`? That IS a devDependency — allowed? "no new runtime deps" permits devDeps for types; keep it: `@types/node` dev only), `backend/lib/providers.ts`, `backend/lib/auth.ts`, `backend/lib/errors.ts`
- Test: `backend/tests/providers.test.ts`, `backend/tests/auth.test.ts`, `backend/tests/errors.test.ts`

**Interfaces:**
- Consumes: env vars (`PROVIDER_<NAME>_BASE_URL`, `PROVIDER_<NAME>_KEY`, `PROVIDER_<NAME>_HEADERS_JSON` optional, `TAVILY_KEY`, `FIRECRAWL_KEY`, `APP_SHARED_SECRET`).
- Produces for Task 2: `getProvider(name: string): { baseUrl: string; apiKey: string; extraHeaders: Record<string, string>; chatPath: string }` (throws `Unknown provider "<name>".` when name unconfigured); `listProviders(): string[]` (registry names with complete config only); `getTavilyKey(): string`, `getFirecrawlKey(): string` (throw `Research is not configured.` when blank); `requireAuth(headers: { 'x-ironlog-key'?: unknown }): void` (throws `{ status: 401, code: 'rejected' }` shaped error on mismatch — exact class: `HttpError(status, code, message)` exported from `errors.ts`); `toEnvelope(error: unknown): { status: number; body: { error: { code: string; message: string } } }` mapping upstream failures to `rejected` (401), `rate_limited` (429), `unreachable` (fetch throw/abort), `unusable` (bad JSON), `http_<status>` otherwise; `APP_AUTH_FAILED_MESSAGE = 'The backend did not accept the backend key.'`.

- [ ] **Step 1: Write the failing tests**

```ts
test('unknown provider names a friendly error', () => {
  assert.throws(() => getProvider('nope'), /Unknown provider "nope"/);
});
test('missing shared secret rejects without upstream contact', () => {
  assert.throws(() => requireAuth({}), /did not accept/);
});
test('error envelope redacts keys', () => {
  const out = toEnvelope(Object.assign(new Error('x'), { key: 'SECRET-should-never-appear' }));
  assert.ok(!JSON.stringify(out).includes('SECRET-should-never-appear'));
});
```

(Plus registry happy-path with stubbed `process.env`, Tavily/Firecrawl missing-key throws.)

- [ ] **Step 2: Run to verify it fails**

Run: `cd backend && npm test`
Expected: FAIL, modules not defined.

- [ ] **Step 3: Implement `lib/providers.ts`, `lib/auth.ts`, `lib/errors.ts`**

Env names upper-snake of provider name (`opencode` → `PROVIDER_OPENCODE_BASE_URL`); `HEADERS_JSON` parsed leniently (invalid JSON → `{}`); chat path default `/chat/completions`.

- [ ] **Step 4: Verify**

Run: `cd backend && npm test`, then `npx tsc --noEmit -p backend/tsconfig.json`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add backend/
git commit -m "feat: add backend provider registry, auth, and errors"
```

### Task 2: Backend routes (chat / research / extract / providers)

**Files:**
- Create: `backend/api/chat.ts`, `backend/api/research.ts`, `backend/api/extract.ts`, `backend/api/providers.ts`, `backend/DEPLOY.md` (env table, root-directory setting, redeploy-on-change rule, secret generation command)
- Test: `backend/tests/routes.test.ts` (stub `globalThis.fetch`, set `process.env` per test with restore)

**Interfaces:**
- Consumes: Task 1 lib.
- Produces for Tasks 3–4 (the exact wire contract): `POST /api/chat { provider, model, system, messages }` → `{ reply }`; `POST /api/research { query, maxResults? }` → `{ results: WebSource[] }` (`{ title, url, snippet, publishedDate }`, cap 20 server-side); `POST /api/extract { url, allowedUrls }` → `{ markdown }` (server rejects non-listed URLs before fetch); `GET /api/providers` → `{ providers: string[] }`. Every route requires `x-ironlog-key`; failures return the Task 1 envelope (HTTP status = envelope status).

- [ ] **Step 1: Write the failing tests**

```ts
test('chat forwards through the registry and returns the reply', async (t) => {
  // stub fetch: capture url/init/body, return OpenAI-shape choices
  // assert URL is baseUrl + chatPath, Bearer header is the env key, body passes model/system/messages through
});
test('research caps results and never sends training data', async (t) => {
  // request body is { query, max_results } only
});
test('extract enforces the allowlist server-side', async (t) => {
  // non-listed url → rejected, fetch not called
});
test('routes reject without the shared secret and skip upstream', async (t) => {
  // call handler without header → 401 envelope, fetch not called
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd backend && npm test`
Expected: FAIL, route modules not defined.

- [ ] **Step 3: Implement the four routes (Vercel Node function signature)**

Each route: `requireAuth` first, parse/validate JSON body (missing fields → 400 `{ code: 'http_400', message: 'The request was incomplete.' }`), forward with 60s `AbortController`, map via `toEnvelope`. Research injects nothing but the query (plus caller's goal line, which arrives inside `query`).

- [ ] **Step 4: Verify**

Run: `cd backend && npm test`, `npx tsc --noEmit -p backend/tsconfig.json`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add backend/
git commit -m "feat: add backend chat, research, extract, and providers routes"
```

### Task 3: App transport refactor (point callers at the backend)

**Files:**
- Create: `src/ai/backend-client.ts` — `callBackend(input: { baseUrl: string; backendKey: string; path: '/api/chat' | '/api/research' | '/api/extract' | '/api/providers'; body?: unknown }): Promise<any>` (trims trailing slashes off baseUrl, sends `x-ironlog-key`, parses envelope; non-ok or `{ error }` → `throw new Error(error.message)`; network throw → existing offline message).
- Modify: `src/ai/coach-client.ts` → `sendCoachMessage(input: { backendUrl: string; backendKey: string; provider: string; model: string; system: string; messages: ChatMessage[] }): Promise<string>` (calls `/api/chat`, returns `reply`; offline/timeout mapping kept client-side for fetch-to-backend failures).
- Modify: `src/ai/research.ts` → `searchTavily(input: { backendUrl: string; backendKey: string; query: string; maxResults?: number }): Promise<WebSource[]>` (calls `/api/research`; keeps `buildResearchQuery`/`formatSourcesBlock`/`citeSources` pure logic untouched).
- Modify: `src/ai/extract.ts` → `extractSource(input: { backendUrl: string; backendKey: string; url: string; allowedUrls: string[] }): Promise<string>` (calls `/api/extract`; client-side allowlist pre-check kept).
- Modify: `src/ai/endpoint-config.ts` — add `BACKEND_URL_KEY`/`BACKEND_KEY_KEY` + `getBackendConfig(): Promise<{ baseUrl: string; hasBackendKey: boolean; persisted: boolean }>`, `saveBackendConfig({ baseUrl, backendKey })` (blank key keeps stored — same rule as research fix), `clearBackendConfig()`; remove model-key/research-key storage functions left unused after Task 4 (verify with grep first — delete only what no longer has callers).
- Test: `tests/ai.test.ts` (rewrite affected blocks; keep the no-network rule — stub fetch, assert backend URL/paths/headers, envelope error mapping, no direct provider calls)

**Interfaces:**
- Consumes: Task 2 wire contract.
- Produces for Task 4: transport + storage used by Settings/Coach.

- [ ] **Step 1: Write the failing tests**

```ts
test('coach send posts to the backend, never the provider', async (t) => {
  // stub fetch: assert url is `${base}/api/chat`, header x-ironlog-key === 'bk', body carries provider+model+system+messages, no Authorization header present
  // envelope { reply } → returns it; envelope { error } → throws its message; fetch throws → offline message
});
```

(Plus research/extract equivalents: correct paths, allowlist still pre-checked client-side, key functions removed have no callers — assert via the passing suite + `tsc`.)

- [ ] **Step 2: Run to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/ai.test.ts`
Expected: FAIL, new signatures missing.

- [ ] **Step 3: Implement transport + refactor callers + storage**

Keep all pure helpers (citation/parse/match logic, trailing-slash strip for backend URLs — do NOT reuse `normalizeEndpointUrl`, which appends a chat path) untouched.

- [ ] **Step 4: Verify**

Run: ai tests, `npm test`, `npx tsc --noEmit`, `npx expo lint`
Expected: all green (suite count changes as tests are rewritten — record it).

- [ ] **Step 5: Commit**

```bash
git add src/ai/ tests/ai.test.ts
git commit -m "feat: route AI calls through the backend"
```

### Task 4: Settings backend section + Coach rewiring

**Files:**
- Modify: `src/app/(tabs)/settings.tsx` (AI coach section: backend URL + backend key + Test connection via authed `GET /api/providers` + provider dropdown from that endpoint + free-text model + updated privacy note; remove model-key/Tavily/Firecrawl fields; keep session-only note logic), `src/app/(tabs)/coach.tsx`, `src/ai/research.ts` (append `researchPromptFor` only), `tests/ai.test.ts` (read backend config + provider/model, pass through; setup prompt when no backend URL; toggle/research/Sources/plan flows unchanged)

**Interfaces:**
- Consumes: Tasks 1–3.

- [ ] **Step 1: Rework the Settings section and Coach plumbing**

Blank backend key keeps stored (same rule); Clear wipes backend pair; provider dropdown populated on focus, manual refresh on failure; helper text documents cutover (old provider keys orphaned, never read). The empty-vs-nonempty sources branch lives in a pure helper in `src/ai/research.ts` — `researchPromptFor(sources: WebSource[]): { rule: string; notice: string | null }` (empty → unverified rule + notice, non-empty → citation rule + null) — with a unit test asserting both arms; `handleSend` calls it and injects the result.

- [ ] **Step 2: Browser-verify on web (port 8082)**

Settings renders new fields, masked key, provider list against a stubbed backend? No stubbing in-app — verify states reachable without keys (setup prompts, validation, session note, dropdown error state). Zero console errors.
Expected: all reachable states render; no key material in UI.

- [ ] **Step 3: Verify**

Run: `npx tsc --noEmit`, `npx expo lint`, `npm test`
Expected: all green.

- [ ] **Step 4: Commit**

```bash
git add src/app/\(tabs\)/settings.tsx src/app/\(tabs\)/coach.tsx src/ai/research.ts tests/ai.test.ts
git commit -m "feat: wire settings and coach to the backend"
```

### Task 5: Full verification and record

**Files:**
- Modify: `docs/superpowers/plans/2026-12-09-ai-backend.md` (append record)

- [ ] **Step 1: Run the full suite**

Run: `npm test` (record exact count), backend `cd backend && npm test` (record count), `npx tsc --noEmit` (both), `npx expo lint`, `npx expo-doctor`, Android entry bundle HTTP 200 + module count, browser pass over all six tabs with zero console errors.
Expected: everything green; record exact numbers.

- [ ] **Step 2: Append the verification record and commit**

```bash
git add docs/superpowers/plans/2026-12-09-ai-backend.md
git commit -m "docs: record AI backend verification"
```

---

## Verification Record (2026-12-09)

- App `npm test`: 134 pass / 0 fail / 0 skipped (up from 126 in the ai-research record; Task 3–4 transport, storage, and prompt-helper blocks).
- Backend suite (`cd backend && npm test`): 23 pass / 0 fail / 0 skipped.
- `npx tsc --noEmit` (app) and `npx tsc --noEmit -p backend/tsconfig.json`: both clean (no output, exit 0). `npx expo lint`: clean (no output, exit 0).
- `npx expo-doctor`: 19/20 — one check failed (packages vs SDK 58: `react-native-screens 4.30.1` vs `~4.31.0`; patch drift on `@expo/ui`, `expo`, `expo-router`, `expo-secure-store`, `expo-status-bar`). Pre-existing (`git diff 208591a -- package.json` empty; Tasks 1–5 add no app deps — backend adds only `@types/node` dev), so left untouched as out of scope.
- Android entry bundle: HTTP 200, `Content-Type: application/javascript; charset=UTF-8`, 6,895,070 bytes, 1432 `__d(` modules (`node_modules/expo-router/entry.bundle?platform=android&dev=true&hot=false`, dev server on port 8082; port 8081 verified free via `netstat` before starting).
- Browser pass (dev web target, port 8082): all six routes (`/`, `/workout`, `/exercises`, `/history`, `/coach`, `/settings`) rendered real content with the correct tab selected; zero console errors at level `error` on every route (cumulative 15 messages, 0 errors, 0 warnings). Coach shows the no-backend setup path with an "Open Settings" button; Settings renders the new backend section (Backend URL + Backend key fields, provider dropdown, free-text model, Save/Test connection/Clear, cutover note, session-only note); no key material in UI. Server output shows clean bundles, no Metro errors. Live backend end-to-end PENDING deployed URL + user keys — not exercised, no user keys available.
- Physical-device checks: PENDING user device evidence; do not claim it.

---

## Task 6: Publish (USER-EXECUTED — workers stop before this)

Not implementer work: no subagent, no review. The human runs these in order; controller verifies `git status` clean and branch pushed afterwards.

- [ ] **Step 1 (user): Connect the repo and push.** In a terminal on this machine, in the project root:
  ```bash
  git remote add origin https://github.com/darvinraj400-ux/IronLog.git
  git push -u origin master
  ```
  (Prompts for GitHub auth in the browser/terminal — that is why a worker cannot do it.)
- [ ] **Step 2 (user): Create the Vercel project.** At vercel.com → Add New → Project → Import `darvinraj400-ux/IronLog` → set **Root Directory** to `backend` → deploy once (builds with no env vars; routes return 401 without a key — expected).
- [ ] **Step 3 (user): Add env vars and redeploy.** Vercel → Project → Settings → Environment Variables: `APP_SHARED_SECRET` (output of `openssl rand -hex 32` run locally), `PROVIDER_OPENCODE_BASE_URL` + `PROVIDER_OPENCODE_KEY` (+ optional `PROVIDER_OPENCODE_HEADERS_JSON`), `PROVIDER_OPENAI_BASE_URL` + `PROVIDER_OPENAI_KEY`, `TAVILY_KEY`, `FIRECRAWL_KEY`. Redeploy from the Deployments tab.
- [ ] **Step 4 (user): Point the app at it.** Settings → AI coach → backend URL = `https://<project>.vercel.app`, backend key = the `APP_SHARED_SECRET` value, provider from the dropdown, model as before. Send a Coach message.
- [ ] **Step 5 (user): Report back** — paste any error text verbatim (or success). Live end-to-end is verified by the human, not the suite.
