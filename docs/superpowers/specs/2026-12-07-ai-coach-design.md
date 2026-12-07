# AI Fitness Coach (C: chat + apply-as-draft) — design (2026-12-07)

## Intent and why
Give IronLog a Personal AI Fitness Coach that understands the user's own
training data and guides them toward their goals. The user chose approach C:
a single data-aware conversation covering all seven roles, plus one bridge
that turns advice into app data (apply a generated plan as a routine draft).
Why chat-first: analysis, nutrition, recovery, and motivation need no local
data model; only plan generation benefits from writing into the library.

## Goals (the seven roles, all served in conversation)
1. Trainer — personalized workout plans from history + goals.
2. Analyst — history and performance analysis grounded in the DB snapshot.
3. Advisor — weights/sets/reps and progressive-overload recommendations.
4. Nutritionist — calorie/protein/meal guidance, conversational only.
5. Progress Coach — goal monitoring against recent performance.
6. Recovery Advisor — frequency/fatigue guidance from training dates.
7. Motivator — feedback, encouragement, accountability.
8. Bridge — "Apply as routine draft": a generated plan becomes an editable
   routine in the library after explicit user confirm. Never auto-saved.

## Non-goals
- No nutrition/meal database or macro logging (nutrition stays conversational).
- No offline inference; no bundled model.
- No automatic writes to the library or history without a confirm step.
- No multi-session chat history in v1 (history lives in memory per open;
  endpoint config + goals persist). Follow-up if the user asks.
- No streaming responses in v1 (plain request/response; streaming later).

## Anti-goals
- Training data sent anywhere except the user's own configured endpoint.
- API key in plaintext SQLite or logs — SecureStore only.
- Advice without data context (every coach call carries the DB snapshot).
- Coach blocking offline use of the app (offline → clear notice, app works).
- A second vendor account or IronLog cloud of any kind.

## Constraints
- Offline-first; coach degrades to an explicit offline notice.
- Dark theme; existing `Screen`/`Card`/`AppButton` primitives.
- `npx expo install` only; new dep expected: `expo-secure-store`.
- Endpoint contract: OpenAI-compatible `POST {baseUrl}/chat/completions`
  with `{model, messages}`; key sent as `Authorization: Bearer`.
- `tsc --noEmit` + `npx expo lint` clean; repo tests for new config/snapshot/
  plan-parse code; no user DB resets (additive migration only).
- Verification on web target + Android bundle; no physical-device claims.

## Approaches
- A (considered): single Coach chat, text-only advice. Cheapest, but plans
  stay as text the user must retype — drops the highest-value action.
- B (rejected): deep per-role integrations (analyst cards, advisor
  suggestions, nutrition DB). Needs new tables/screens per role — a second
  app; rejected for scope.
- C (picked): chat coach for all seven roles + apply-as-draft bridge.
  All roles work day one; one explicit write path into the library.

## Decided
- Endpoint screen (Settings section): base URL, API key (SecureStore,
  masked display, test-connection button), model name, privacy note
  ("your training data only ever goes to this endpoint").
- Context snapshot builder `buildCoachContext(db)`: profile goal(s),
  routine summaries, last ~20 completed workouts (date, name, sets),
  per-exercise bests, current streak/frequency. Token-capped; pure function,
  unit-tested.
- System prompt encodes the seven roles + "cite the user's data" +
  plan-output format: a fenced `ironlog-plan` JSON block
  `{name, entries: [{exerciseName, targetSets, ...}]}`.
- Chat screen: sixth tab ("Coach") beside Home/Workout; message list,
  pending/busy states, retry on failure, friendly errors (offline, 401,
  timeout), empty state suggesting first questions, minimal goals
  add/remove list. In-memory history.
- Apply-as-draft: detect `ironlog-plan` block → Validate (unknown
  exercises flagged, user maps or drops them) → preview → confirm →
  `createRoutine`, then land in the routine editor with the draft open.
  Reuses the existing routine editor for edits.
- Goals: one small `goals` table via additive migration
  `(id, text, target_date, created_at)`; Progress Coach reads it.
  Only schema addition; no existing tables touched.
- Cost guardrails: snapshot capped, model name shown per reply,
  no background/per-message auto-calls.
- Calls from builder check (my decisions, correct me): endpoint fields
  (base URL, model) live in SecureStore alongside the key — one storage
  layer, no new table, no new dep; fields start empty with placeholder
  hints (no vendor prefill); base URL normalized (trailing slashes
  stripped, `/chat/completions` appended unless present).
- Plan exercise matching: normalized compare (case/space/punctuation
  insensitive) against the library; unknown names offer create-as-custom
  (reuses `createCustomExercise`) or drop, chosen per item in preview.
- Goals UI: minimal add/remove list inside the Coach screen; snapshot
  reads the `goals` table. No separate goals screen in v1.
- Web: SecureStore with graceful fallback checked against current Expo
  docs during planning; offline detected via fetch failure only (no new
  dep for connectivity checks).

## Left to the builder
Exact snapshot caps, prompt wording, plan-JSON schema details, message
bubble styling, test-connection semantics (minimal `models` ping vs
tiny completion), goals-screen placement (coach tab vs settings).
