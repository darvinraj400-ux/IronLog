# AI Research Grounding (C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ground every factual coach answer in Tavily web sources with mandatory citations, plus tap-to-read Firecrawl extracts, with both keys in SecureStore.

**Architecture:** Two small pure/testable modules under `src/ai/` (Tavily search + citation mapping; Firecrawl extract), key storage extended in `endpoint-config.ts`, and Coach-screen wiring (toggle, inject, Sources card, source view) plus two Settings fields. No schema change, no agent loop.

**Tech Stack:** React Native + Expo Router, `fetch` to Tavily `POST https://api.tavily.com/search` and Firecrawl `POST https://api.firecrawl.dev/v1/scrape`, existing Screen/Card/AppButton/AppTextInput/RowIcon primitives.

**Spec:** `docs/superpowers/specs/2026-12-09-ai-research-design.md`

## Global Constraints

- Offline-first; research failure or toggle-off degrades to data-only + explicit unverified framing, rest of app unaffected.
- Dark theme; existing primitives only.
- Install via `npx expo install`; approved new deps: none (plain fetch).
- API keys live in SecureStore (session memory on web with existing note); never in SQLite, logs, error text, or rendered UI.
- Training data only ever goes to the user's configured model endpoint. Tavily receives the query text only (plus active goal line); Firecrawl receives the tapped URL only.
- No user DB resets; no migration (no SQLite changes).
- `npx tsc --noEmit` clean, `npx expo lint` clean, `npm test` green (runs `tests/*.test.ts`).
- No physical-device claims; live-model and live-search verification PENDING user keys.

## Review Focus

- Tavily request body contains the query text only — never snapshot/history/goals beyond the single goal line; pinned by Task 2 tests asserting the captured body has no training terms.
- Firecrawl fetches only URLs from that message's injected result set — a model-emitted outside URL is never fetched; pinned by Task 3 tests asserting no fetch for non-allowlisted URLs.
- Out-of-range or hallucinated citation numbers are dropped from the Sources card, never shown as sources; pinned by Task 2 citation tests.
- Blank research keys mean zero network calls — data-only reply plus the inline one-tap settings prompt; verified by code inspection of the `handleSend` guard in `coach.tsx` (the no-key branch returns the data-only path before any network call). No coach-wiring unit tests exist, so this is not pinned by tests.
- Neither key appears in errors, logs, or rendered output (last-4 only, as with the model key); pinned by Task 1 redaction tests plus browser checks in Tasks 4–5.

---

### Task 1: Research key storage

**Files:**
- Modify: `src/ai/endpoint-config.ts`
- Test: `tests/ai.test.ts` (append)

**Interfaces:**
- Consumes: existing SecureStore-or-memory layer.
- Produces for Tasks 4–5: `getResearchKeys(): Promise<{ tavilyKey: string | null; firecrawlKey: string | null }>`; `saveResearchKeys(input: { tavilyKey?: string; firecrawlKey?: string }): Promise<void>` (blank string clears that key; never throws for blanks — keys are optional); storage keys `ironlog.ai.tavilyKey`, `ironlog.ai.firecrawlKey`.

- [ ] **Step 1: Write the failing tests in `tests/ai.test.ts`**

```ts
test('research keys save, read, and clear without echo', async () => {
  await saveResearchKeys({ tavilyKey: 'tv-key', firecrawlKey: '' });
  assert.deepEqual(await getResearchKeys(), { tavilyKey: 'tv-key', firecrawlKey: null });
  await saveResearchKeys({ tavilyKey: '', firecrawlKey: 'fc-key' });
  assert.deepEqual(await getResearchKeys(), { tavilyKey: null, firecrawlKey: 'fc-key' });
});
test('research key errors never include the key', async () => {
  // corrupt the store? No — assert save-then-read round-trips and that a forced failure path message contains no key material (mirror the Task 1 redaction style: attempt with invalid input is a no-op, error names the field).
});
```

(Write the second test against real behavior: `saveResearchKeys` never rejects for blanks, and any thrown error from the store layer is rethrown as `Could not save the research keys.` with no value interpolation.)

- [ ] **Step 2: Run to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/ai.test.ts`
Expected: FAIL, `getResearchKeys`/`saveResearchKeys` not defined.

- [ ] **Step 3: Implement in `src/ai/endpoint-config.ts`**

Reuse the existing `secureStore` memo + memory fallback and key-name namespacing; blank input clears (writes null path = `deleteItemAsync` or memory delete).

- [ ] **Step 4: Verify**

Run: ai tests, `npx tsc --noEmit`, `npx expo lint`, `npm test`
Expected: all green (suite grows).

- [ ] **Step 5: Commit**

```bash
git add src/ai/endpoint-config.ts tests/ai.test.ts
git commit -m "feat: add research key storage"
```

### Task 2: Tavily search + citation mapping

**Files:**
- Create: `src/ai/research.ts`
- Test: `tests/ai.test.ts` (append; stub `globalThis.fetch` per test, restore after)

**Interfaces:**
- Consumes: Task 1 keys (takes resolved `{ key, query }` params, fetch-pure).
- Produces for Task 5: `WebSource = { title: string; url: string; snippet: string; publishedDate: string | null }`; `searchTavily(input: { key: string; query: string }): Promise<WebSource[]>` (POST `https://api.tavily.com/search`, `{ query, max_results: 5, search_depth: 'basic', include_answer: false }`, `Authorization: Bearer <key>`; empty-result → `[]`; TypeError/abort → `Research is unreachable. Check your connection.`; 401/403 → `The research key was rejected.`; other non-200 → `Research failed (HTTP <n>).`); `buildResearchQuery(message: string, goal: string | null): string` (message + goal line when present); `formatSourcesBlock(results: WebSource[]): string` (`## Web sources` with 1-based `[n] title — url — snippet (date)` lines); `citeSources(reply: string, results: WebSource[]): WebSource[]` (ordered unique valid 1-based refs; drop out-of-range/zero/negative).

- [ ] **Step 1: Write the failing tests**

```ts
test('tavily search maps results and guards the payload', async (t) => {
  // stub fetch: capture url/body/headers; return { results: [{ title, url, content, published_date }] }
  const results = await searchTavily({ key: 'k', query: 'protein target' });
  assert.equal(results[0]?.url, '...');
  assert.ok(!(JSON.stringify(capturedBody).includes('Bench Press')), 'query only, no training data');
  // then: TypeError → /unreachable/, 401 → /rejected/, empty results → []
});
test('citation mapping keeps order and drops bad refs', () => {
  const cited = citeSources('See [2] and [9] and [0]', [a, b, c]);
  assert.deepEqual(cited, [b]);
});
test('research query appends the goal line only', () => {
  assert.equal(buildResearchQuery('how much protein?', 'Gain muscle'), 'how much protein?\nGoal: Gain muscle');
  assert.equal(buildResearchQuery('hi', null), 'hi');
});
```

- [ ] **Step 2: Run to verify it fails**

Run: ai tests file only
Expected: FAIL, `searchTavily` not defined.

- [ ] **Step 3: Implement with the same 60s AbortController pattern as `coach-client.ts`**

- [ ] **Step 4: Verify**

Run: ai tests, `npx tsc --noEmit`, `npx expo lint`, `npm test`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add src/ai/research.ts tests/ai.test.ts
git commit -m "feat: add Tavily search and citations"
```

### Task 3: Firecrawl extract (allowlisted)

**Files:**
- Create: `src/ai/extract.ts`
- Test: `tests/ai.test.ts` (append; stubbed fetch)

**Interfaces:**
- Consumes: Task 1 keys (takes resolved `{ key, url, allowedUrls: string[] }`).
- Produces for Task 5: `extractSource(input: { key: string; url: string; allowedUrls: string[] }): Promise<string>` (rejects with `This source is not from the cited results.` without fetching when `!allowedUrls.includes(url)`; else POST `https://api.firecrawl.dev/v1/scrape` `{ url, formats: ['markdown'] }`, Bearer key; returns markdown string; TypeError/abort → `The page could not be read. Check your connection.`; 401/403 → `The extract key was rejected.`; other non-200 → `Reading the page failed (HTTP <n>).`; non-string/empty markdown → `The page had no readable text.`).

- [ ] **Step 1: Write the failing tests**

```ts
test('extract fetches only allowlisted urls and returns markdown', async (t) => {
  // stub fetch returning { data: { markdown: '# Hi' } }; assert returned, and assert fetch NOT called for a non-listed url (rejects /not from the cited results/)
  // then: TypeError → /could not be read/, 401 → /rejected/
});
```

- [ ] **Step 2: Run to verify it fails**

Run: ai tests file only
Expected: FAIL, `extractSource` not defined.

- [ ] **Step 3: Implement with the same timeout/error pattern as the chat client**

- [ ] **Step 4: Verify**

Run: ai tests, `npx tsc --noEmit`, `npx expo lint`, `npm test`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add src/ai/extract.ts tests/ai.test.ts
git commit -m "feat: add Firecrawl extract"
```

### Task 4: Settings research fields

**Files:**
- Modify: `src/app/(tabs)/settings.tsx` (extend the AI coach section; no Backup logic edits)

**Interfaces:**
- Consumes: Task 1 store.
- Produces: persisted research keys for Task 5.

- [ ] **Step 1: Add two optional key fields**

Tavily key + Firecrawl key (`secureTextEntry`, last-4 display; a blank field keeps its stored key so updating one key never wipes the other, and Clear removes both keys — deliberate deviation from the brief's literal "blank clears that key", per commit `2947ca3`), updated privacy note (`Research queries — and only what's needed — also go to Tavily/Firecrawl.`), session-only note reuse when `persisted === false`. Save/Clear/Test-connection behavior for the model key unchanged.

- [ ] **Step 2: Browser-verify on web (port 8082)**

Save keys → masked last-4 only, nothing sensitive rendered; a blank field keeps its stored key while Clear wipes both keys (per commit `2947ca3`); validation/inline errors friendly. Zero console errors.
Expected: section works, no key material in UI.

- [ ] **Step 3: Verify**

Run: `npx tsc --noEmit`, `npx expo lint`, `npm test`
Expected: all green.

- [ ] **Step 4: Commit**

```bash
git add src/app/\(tabs\)/settings.tsx
git commit -m "feat: add research key settings"
```

### Task 5: Coach wiring — toggle, inject, Sources card, source view

**Files:**
- Modify: `src/app/(tabs)/coach.tsx`

**Interfaces:**
- Consumes: Tasks 1–4 (`buildResearchQuery`, `searchTavily`, `formatSourcesBlock`, `citeSources`, `extractSource`, research keys, existing send flow).

- [ ] **Step 1: Wire the research flow**

Research toggle in the Coach header (`useState(true)`); in `handleSend`, when toggle ON: read research keys; if Tavily key present → `searchTavily` → append `formatSourcesBlock` to the system prompt + add the citation rule (`Factual claims must cite [n] from ## Web sources; if the sources don't cover it, say so.`); on search failure → proceed data-only with the unverified rule (`State explicitly that this answer is unverified.`); if no key → proceed data-only with the inline one-tap settings prompt (no network call). Replies store their `WebSource[]` alongside the message (extend the in-memory message shape with an optional `sources` field — no persistence change). Render a Sources card under replies with `citeSources` output (title + tappable URL); tap → `extractSource` with that message's URLs as allowlist → source view card with markdown text + Close. PR/draft bridge and goals flows untouched.

- [ ] **Step 2: Browser-verify states on web (port 8082)**

Toggle off → sends without fetch (verify no Tavily call via network log); no key → inline prompt, no fetch, data-only reply path; stubbed search is NOT available in-app, so live grounding PENDING user keys — verify the error/unverified paths render and inputs survive. Zero console errors.
Expected: all reachable states render; no key material in UI; no fetch without a key.

- [ ] **Step 3: Verify**

Run: `npx tsc --noEmit`, `npx expo lint`, `npm test`
Expected: all green.

- [ ] **Step 4: Commit**

```bash
git add src/app/\(tabs\)/coach.tsx
git commit -m "feat: wire research grounding into coach"
```

### Task 6: Full verification and record

**Files:**
- Modify: `docs/superpowers/plans/2026-12-09-ai-research.md` (append record)

- [ ] **Step 1: Run the full suite**

Run: `npm test` (record exact count), `npx tsc --noEmit`, `npx expo lint`, `npx expo-doctor` (expect 20/20), Android entry bundle HTTP 200 + module count, browser pass over all six tabs with zero console errors.
Expected: everything green; record exact numbers.

- [ ] **Step 2: Append the verification record and commit**

```bash
git add docs/superpowers/plans/2026-12-09-ai-research.md
git commit -m "docs: record AI research verification"
```

---

## Verification Record (2026-12-09)

- `npm test`: 126 pass / 0 fail / 0 skipped (baseline 119 + 7 new research tests: key save/read/clear, key-error redaction, Tavily map+payload guard, citation order/drop, query+goal line, sources block, allowlisted extract).
- `npx tsc --noEmit`: clean (no output, exit 0). `npx expo lint`: clean (no output, exit 0).
- `npx expo-doctor`: 19/20 — one check failed (packages vs SDK 58: `react-native-screens 4.30.1` vs `~4.31.0`; patch drift on `@expo/ui`, `expo`, `expo-router`, `expo-secure-store`, `expo-status-bar`). Pre-existing on `master` (`git diff master -- package.json package-lock.json` empty; Tasks 1–5 add no deps, plain fetch only), so left untouched as out of scope — run `npx expo install --check` separately to resolve.
- Android entry bundle: HTTP 200, 6,891,160 bytes, 1432 `__d(` modules (`node_modules/expo-router/entry.bundle?platform=android&dev=true&hot=false`, dev server on port 8082; port 8081 verified free and unused).
- Browser pass (dev web target, port 8082): all six routes (`/`, `/workout`, `/exercises`, `/history`, `/coach`, `/settings`) rendered real content with the correct tab selected; zero console errors at level `error` on every route. Coach shows the no-key setup path; no research fetch fires without a Tavily key (verified by code inspection of the `handleSend` guard in `coach.tsx` — no coach-wiring unit tests exist). Live Tavily/Firecrawl grounding PENDING user keys (their device + their Tavily/Firecrawl keys) — not exercised, no user keys available.
- Physical-device checks: PENDING user device evidence; do not claim it.
