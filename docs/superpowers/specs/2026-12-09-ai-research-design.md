# AI Research Grounding (C: grounded by default) — design (2026-12-09)

## Intent and why
The coach must not make things up. Every factual answer should be checked
against live web sources and show them, so the user can confirm claims
(nutrition numbers, training science, exercise guidance) instead of trusting
a frozen model. Approach C does this without an agent loop: the app searches
first, the model answers from the results, citations are mandatory.

## Goals
- One Tavily search per user message (query = message text, `max_results` 5,
  `search_depth` basic) whose results are injected into the coach context.
- Mandatory citation rule in the system prompt; replies render a Sources card
  (title + URL per cited result).
- Tappable citations open a source view backed by Firecrawl extract.
- Firecrawl + Tavily keys live in SecureStore next to the model key;
  validation rejects blanks; keys never logged, rendered, or embedded.
- Predictable cost: ~1 search per message; extracts only on explicit tap.
- Research toggle per conversation (default ON); OFF or offline answers from
  local data with an explicit "unverified" framing.

## Non-goals
- No agent/tool loop, no multi-round browsing, no auto-crawl.
- No streaming changes, no chat-history changes, no meal DB.
- No test-connection buttons for research keys (non-blank validation only).
- No live-model verification in repo (needs the user's real keys/endpoint).

## Anti-goals
- Silent browsing with no visible sources.
- Training-data dumps to third parties: only the query goes out; conversation
  context is included only as needed to answer (documented in the note).
- Unverified claims presented as fact; key or URL echoes in errors/logs.
- Research blocking offline use: failure degrades to data-only + unverified.

## Constraints
- Offline-first; research failure or toggle-off degrades gracefully.
- Dark theme; existing Screen/Card/AppButton/RowIcon primitives.
- `npx expo install` only; new deps expected: none (fetch to Tavily +
  Firecrawl REST endpoints).
- `tsc --noEmit` + `npx expo lint` clean; repo tests for query build,
  injection formatting, citation parsing, key validation; no user DB resets
  (no schema change — keys in SecureStore, nothing in SQLite).
- Verification on web target + Android bundle; no physical-device claims.

## Approaches
- A (considered): full agent tool loop with model-chosen calls. Most
  autonomous, but unbounded cost, hardest to verify, biggest build.
- B (rejected): manual "verify" button per reply. Cheapest, but grounding
  depends on the user remembering — unchallenged answers stay made up.
- C (picked): app-run Tavily search injected per message + tappable
  Firecrawl extracts. Predictable cost, no loop, citations by construction.

## Decided
- Tavily `POST https://api.tavily.com/search` (`{query, max_results: 5,
  search_depth: "basic", include_answer: false}`); key as `Authorization:
  Bearer` (Tavily accepts bearer).
- Firecrawl `POST https://api.firecrawl.dev/v1/scrape` (`{url,
  formats: ["markdown"]}`, key as `Authorization: Bearer`) only from
  citation taps; extracted markdown shown in a source view.
- Context block `## Web sources` (title, URL, snippet, published date);
  system rule: factual claims cite `[n]`; no sources → say so, don't invent.
- Settings endpoint section gains two optional key fields + updated privacy
  note (queries, and only what's needed, also go to Tavily/Firecrawl).
- Toggle lives in the Coach screen header (default ON).

## Left to the builder
Exact snippet caps, citation rendering details, source-viewer layout,
toggle placement, test-connection semantics for research keys (left out).

## Builder-check resolutions (my calls — correct me)
- Query = raw message text plus the active goal line if one exists; history
  stays out of the query. Relevance without leaking training data.
- Tavily receives the query only. Firecrawl receives the tapped URL only.
  The model receives snippets plus the normal snapshot.
- Research ON with blank keys: send proceeds data-only with an inline
  one-tap prompt to add keys in Settings (never a silent pass, never a
  hard block).
- Toggle is `useState(true)` per screen mount — no persistence, matching
  in-memory history; toggling mid-chat affects subsequent sends only.
- Citations are 1:1 ordered refs into the injected results; the Sources
  card lists cited results in citation order; out-of-range numbers are
  dropped from the card.
- Degraded mode sends the same prompt minus the `## Web sources` block
  plus an explicit "state this is unverified" rule; search failure
  auto-falls-back, never blocks the model call.
- Citation taps scrape only URLs from that message's injected result set;
  model-emitted URLs outside the set are not fetched.
