# IronLog Workout Logging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Workout tab into a minimal-friction session logger: start empty or from a routine, tick off sets with real weight and reps, finish or cancel, and review summaries from Home.

**Architecture:** The `(tabs)/workout.tsx` placeholder becomes a nested stack mirroring M4 (`_layout`, `index` for start-or-active, `[id]` read-only summary) with no tab or root changes. A new typed `workout-repository.ts` owns all session SQL; set rows tick through `completeSet`/`uncompleteSet` with drafts autosaved on field exit.

**Tech Stack:** Expo SDK 58, Expo Router 58, React Native 0.88, React 19, `expo-sqlite`, TypeScript, Node 24 `node:test` + `node:sqlite`.

**Spec:** `docs/superpowers/specs/2026-12-03-workout-logging-design.md`

## Global Constraints

- Never reset, delete, or overwrite the user's database during development.
- No schema or migration change and no new dependency.
- Use bound parameters; each repository remains the only SQL boundary for its tables.
- Preserve the existing dark theme, Android-first layout, and working web target.
- Keep all user-facing copy offline/local; do not imply cloud sync.
- Run `npx tsc --noEmit` and `npx expo lint` before declaring any task done.
- Do not claim physical-device correctness without device evidence.

## Review Focus

- Ticking a set with blank weight or reps is blocked with `Enter weight and reps to complete a set.`, never a raw CHECK failure — repo test in Task 2 (`completing a set requires weight and reps`) plus browser tick flow in Task 5.
- Starting a second workout while one is active is rejected with `Finish or discard the current workout first.` and creates no row — repo test in Task 1 (`second active start is rejected`).
- Reloading mid-session reopens the same active workout with drafts intact (autosaved on field exit) — browser flow in Task 6.
- A set on an archived exercise still ticks normally with its marker shown — repo test in Task 2 (`sets on archived exercises tick normally`).
- Finishing with unticked sets keeps them unticked and the summary counts completed/total — repo test in Task 3 (`finish keeps unticked sets and counts them`) plus browser flow in Task 6.

---

## File Structure

- `src/database/workout-repository.ts` — types plus `getActiveWorkout`, `startEmptyWorkout`, `startWorkoutFromRoutine`, `getWorkoutById`, `addWorkoutExercise`, `addWorkoutSet`, `removeWorkoutSet`, `removeWorkoutExercise`, `saveSetValues`, `completeSet`, `uncompleteSet`, `finishWorkout`, `cancelWorkout`, `listRecent`.
- `src/app/(tabs)/workout/` — replaces `workout.tsx`: `_layout.tsx`, `index.tsx`, `[id]/_layout.tsx`, `[id]/index.tsx`.
- `src/app/(tabs)/index.tsx` — Home `Recent training` becomes the last-five list.
- `src/components/workout-session.tsx` — shared active-session editor (set rows, tick boxes, add/remove).
- `tests/database.test.ts` — workout repository coverage (39 → ≈60; recount on the run).

---

### Task 1: Workout Repository Read and Start Paths

**Files:**
- Create: `src/database/workout-repository.ts`
- Test: `tests/database.test.ts`

**Interfaces:**
- Consumes: `SQLiteDatabase`, `db.withTransactionAsync`, `getRoutineById` (from routine-repository, for prefill — no raw routine SQL here).
- Produces:
  - `type WorkoutSet = { id: string; workoutExerciseId: string; position: number; weightKg: number | null; reps: number | null; rpe: number | null; setType: 'working' | 'warmup'; isCompleted: boolean; notes: string | null; createdAt: string }`
  - `type WorkoutExercise = { id: string; workoutId: string; exerciseId: string; exerciseName: string | null; exerciseArchived: boolean; position: number; notes: string | null; restSeconds: number | null; sets: WorkoutSet[] }`
  - `type Workout = { id: string; name: string; routineId: string | null; status: 'active' | 'completed' | 'cancelled'; startedAt: string; completedAt: string | null; notes: string | null; exercises: WorkoutExercise[] }`
  - `type WorkoutSummary = { id: string; name: string; status: 'active' | 'completed' | 'cancelled'; startedAt: string; completedAt: string | null; exerciseCount: number; completedSets: number; totalSets: number }`
  - `getActiveWorkout(db): Promise<Workout | null>` — full detail with exercises + sets ordered by position, `restSeconds` via routine lookup when `routineId` is set, or `null`.
  - `startEmptyWorkout(db): Promise<Workout>` — name `Workout d MMM HH:mm` device-local; guard active first.
  - `startWorkoutFromRoutine(db, routineId: string): Promise<Workout>` — missing routine → `Routine not found.`; copies entries + prefills N set rows per `targetSets` (reps = `targetRepsMin` ?? `targetRepsMax`, weight = target ?? `0` for Bodyweight equipment else blank, entry notes copied) in one transaction; guard active first.
  - `getWorkoutById(db, id): Promise<Workout | null>`.
  - `listRecent(db, limit = 5): Promise<WorkoutSummary[]>` — completed only, newest `completedAt` first.
  - Active guard error: `Finish or discard the current workout first.` (friendly pre-check, never raw SQLite).

- [ ] **Step 1: Add the failing repository tests**

```ts
test('no active workout initially', async (t) => {
  // assert.equal(await getActiveWorkout(db), null);
  // assert.equal(await listRecent(db), []);
});

test('empty start creates an active workout with an auto name', async (t) => {
  // const w = await startEmptyWorkout(db);
  // assert.equal(w.status, 'active'); assert.match(w.name, /^Workout /);
  // assert.equal((await getActiveWorkout(db))?.id, w.id);
});

test('routine start prefills sets from targets', async (t) => {
  // routine with 1 entry: sets 3, min 6, max 10, weight 80, rest 180, note 'Cues'
  // assert 3 set rows, all unticked, reps 6, weight 80, notes 'Cues', entry restSeconds 180
  // assert getRoutineById-style name snapshot equals routine name
});

test('second active start is rejected', async (t) => {
  // start one; assert.rejects(startEmptyWorkout(db), /Finish or discard/);
  // assert.rejects(startWorkoutFromRoutine(db, id), /Finish or discard/);
  // assert.equal((await listRecent(db)).length, 0);
});

test('missing routine start is rejected', async (t) => {
  // assert.rejects(startWorkoutFromRoutine(db, 'missing'), /Routine not found/);
});

test('bodyweight exercises prefill zero weight', async (t) => {
  // custom exercise with equipment 'Bodyweight', routine entry with no targets
  // startWorkoutFromRoutine → set row weight 0, reps null, unticked
});

test('getWorkoutById returns null for a missing id', async (t) => {
  // assert.equal(await getWorkoutById(db, 'missing'), null);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL — `workout-repository.ts` does not exist.

- [ ] **Step 3: Implement the repository read/start surface**

Create the file with the types and five functions. Compose prefill through the routine repository's interface (no routine-table SQL here). Rest lookup: when `routineId` is set, map `exercise_id → rest_seconds` from its entries (first row wins on duplicates) and attach per workout exercise (null when the routine is gone).

- [ ] **Step 4: Run the tests and static checks**

Run: `npm test`
Expected: PASS — 47 tests (39 carried + 8 new; recount and record the exact number).

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/database/workout-repository.ts tests/database.test.ts
git commit -m "feat: add workout repository read and start paths"
```

---

### Task 2: Workout Set Mutation Paths

**Files:**
- Modify: `src/database/workout-repository.ts`
- Test: `tests/database.test.ts`

**Interfaces:**
- Consumes: Task 1 types.
- Produces:
  - `saveSetValues(db, setId, { weightKg, reps }): Promise<void>` — nulls allowed (drafts); non-null weight must be finite ≥ 0 and non-null reps an integer ≥ 1, else `Enter valid numbers for weight and reps.`; non-active parent → `Workout is not active.`
  - `completeSet(db, setId, { weightKg, reps }): Promise<void>` — both required, same numeric rules, else `Enter weight and reps to complete a set.`; sets `is_completed = 1`; non-active parent → `Workout is not active.`
  - `uncompleteSet(db, setId): Promise<void>` — sets `is_completed = 0`, values kept.
  - `addWorkoutExercise(db, workoutId, exerciseId): Promise<void>` — unknown exercise → `Exercise not found.`; appends at max position + 1 with one blank set (weight prefilled `0` for Bodyweight equipment, else blank); non-active parent → `Workout is not active.`
  - `addWorkoutSet(db, workoutExerciseId): Promise<void>` — copies weight + reps from the last set (blanks stay blank), never the completed flag; non-active parent → `Workout is not active.`
  - `removeWorkoutSet(db, setId)` / `removeWorkoutExercise(db, exerciseId)` — completed content → `Only unticked work can be removed.`; renumber positions contiguously in-transaction; missing id → `Workout exercise not found.` / `Workout set not found.`

- [ ] **Step 1: Add the failing repository tests**

```ts
test('draft values save without completing', ...); // saveSetValues then getActiveWorkout shows values, isCompleted false
test('invalid draft values are rejected', ...); // reps 0 / weight -1 → /valid numbers/
test('completing a set requires weight and reps', ...); // blanks → /Enter weight and reps/
test('complete and uncomplete roundtrip keeps values', ...);
test('added exercise starts with one blank set', ...);
test('added set copies previous values', ...); // complete info NOT copied
test('removing completed work is rejected', ...); // set + exercise variants, /unticked/
test('mutating a finished workout is rejected', ...); // finish via repo, then saveSetValues → /not active/
test('sets on archived exercises tick normally', ...); // archive exercise, completeSet works, marker true
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL — new exports are missing.

- [ ] **Step 3: Implement the set mutation surface**

Add the seven functions with the exact messages. Missing ids resolve through the parent chain (set → exercise → workout) so the not-found errors name the right level.

- [ ] **Step 4: Run the tests and static checks**

Run: `npm test`
Expected: PASS — 55 tests (46 carried + 9 new; recount and record the exact number).

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/database/workout-repository.ts tests/database.test.ts
git commit -m "feat: add workout set mutation paths"
```

---

### Task 3: Workout Finish, Cancel, and Recent Paths

**Files:**
- Modify: `src/database/workout-repository.ts`
- Test: `tests/database.test.ts`

**Interfaces:**
- Consumes: Task 1–2 types.
- Produces:
  - `finishWorkout(db, id): Promise<void>` — requires ≥ 1 exercise else `Add at least one exercise to finish.`; zero completed sets allowed (unticked stay unticked); stamps `completed_at`, status `completed`; non-active → `Workout is not active.`
  - `cancelWorkout(db, id): Promise<void>` — status `cancelled`, `completed_at` stays NULL, sets/values untouched; non-active → `Workout is not active.`
  - `listRecent` already exists from Task 1 (no change).

- [ ] **Step 1: Add the failing repository tests**

```ts
test('finish keeps unticked sets and counts them', ...); // 2 ticked of 3 → completed, recent shows completedSets 2 totalSets 3
test('finishing an empty workout is rejected', ...); // /at least one exercise/, still active afterwards
test('cancel keeps the record out of recent', ...); // cancelled excluded, getActiveWorkout null, getWorkoutById still returns it
test('finishing a non-active workout is rejected', ...); // /not active/
test('rest display follows the live routine', ...); // delete routine mid-workout (raw SQL) → entry restSeconds null, sets intact
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL — `finishWorkout`/`cancelWorkout` are not exported.

- [ ] **Step 3: Implement finish and cancel**

Add both functions with the exact messages. `finishWorkout` writes `datetime('now')`... no — pass ISO from JS like the other repos (`new Date().toISOString()`), consistent with exercise/routine repositories.

- [ ] **Step 4: Run the tests and static checks**

Run: `npm test`
Expected: PASS — ≈60 tests (55 carried + 5 new; recount and record the exact number).

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/database/workout-repository.ts tests/database.test.ts
git commit -m "feat: add workout finish cancel and recent paths"
```

---

### Task 4: Workout Stack Mounting, Start Screen, and Home Recent

**Files:**
- Create: `src/app/(tabs)/workout/_layout.tsx`, `src/app/(tabs)/workout/index.tsx`
- Delete: `src/app/(tabs)/workout.tsx` (after creating the directory route)
- Modify: `src/app/(tabs)/index.tsx` (Recent training list)

**Interfaces:**
- Consumes: `getActiveWorkout`, `listRecent`, `WorkoutSummary`.
- Produces: route `/workout` (directory, trigger unchanged); Home recent list pushing `/workout/[id]`.

- [ ] **Step 1: Mount the workout stack and build the start screen**

Create `(tabs)/workout/_layout.tsx` (header-hidden `Stack`, mirrors exercises). Delete `(tabs)/workout.tsx` and create `(tabs)/workout/index.tsx` with two states: no active workout → start screen (`Start empty workout` primary button calling `startEmptyWorkout` then reloading, plus an `Or start from a routine` section listing `listRoutines` summaries whose tap calls `startWorkoutFromRoutine` then reloads); active workout → resume card (name, counts, `Finish`/`Cancel` buttons calling the repo directly then reloading). The full session screen replaces this resume card in Task 5.

- [ ] **Step 2: Wire Home Recent training**

Replace the placeholder card with `listRecent` rows (name, date, `completed/total sets`) pushing `{ pathname: '/workout/[id]', params: { id } }` (route lands in Task 5; follow the M4/M5 deferred-navigation pattern — rows non-interactive until then... but the summary route doesn't exist yet, so typed routes reject the push. Defer row navigation to Task 5 like M4 did; Task 4 rows are Cards).

- [ ] **Step 3: Regenerate typed routes and run static checks**

Start `npx expo start --offline --port 8082` (port 8081 is the user's tunnel server) and wait for `packager-status:running`. Keep it running through Task 5.

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 4: Browser smoke check**

Open `http://localhost:8082/workout` (fresh browser DB): start screen with `Start empty workout` and routine list (empty unless routines exist). Press `Start empty workout`; confirm a resume card appears with the auto name. Confirm the console has no errors or warnings. (Full session assertions belong to Task 5.)

- [ ] **Step 5: Commit**

```bash
git add src/app/\(tabs\)/workout src/app/\(tabs\)/index.tsx
git commit -m "feat: mount workout stack with start screen"
```

---

### Task 5: Session Screen and Summary Screen

**Files:**
- Create: `src/components/workout-session.tsx`
- Create: `src/app/(tabs)/workout/[id]/_layout.tsx`, `src/app/(tabs)/workout/[id]/index.tsx`
- Modify: `src/app/(tabs)/workout/index.tsx` (full session replaces resume card), `src/app/(tabs)/index.tsx` (recent row navigation)

**Interfaces:**
- Consumes: all Task 1–3 functions, `listActiveExercises`, `AppTextInput`, `AppButton` variants, `Screen onBack`.
- Produces: route `/workout/[id]` (read-only summary); `WorkoutSession` component used by the tab index screen.

- [ ] **Step 1: Build the session component**

Create `src/components/workout-session.tsx` with props `{ workout: Workout; onChanged: () => Promise<void> }` (parent reloads on focus + after each mutation... simpler: component owns reload via callback after every mutation). Render per spec: exercise cards, set rows (two numeric inputs + 48 px tick `Pressable` with checkbox role), `Add set`, `Add exercises` inline search (active only), per-row remove (unticked only, backend error surfaces inline), `Finish workout` + `Cancel workout` (M5-style inline confirm for cancel). Inputs save drafts via `saveSetValues` on field exit (`onEndEditing`); tick calls `completeSet` with current drafts then reloads; untick calls `uncompleteSet`. Validation/backend errors render inline in `danger` + alert role; `busyRef` guards Finish/Cancel/start. Rest text small under exercise name when present; archived marker with full tickability.

- [ ] **Step 2: Build the summary screen and wire navigation**

Create `[id]/_layout.tsx` + `[id]/index.tsx`: `getWorkoutById`, not-found card, read-only sets. Add Home recent row navigation and the tab-index session integration (replace Task 4's resume card with `WorkoutSession`; keep start screen when no active workout).

- [ ] **Step 3: Run static checks**

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 4: Browser check for the core loop**

Start from a routine (create one in the Routines tab if needed): confirm prefilled rows; tick one set with an edited failure-rep value; confirm it saves. Add a set and an exercise; remove an unticked set. Finish; confirm Home recent shows it with correct counts; open the summary. Confirm the console has no errors or warnings.

- [ ] **Step 5: Commit**

```bash
git add src/components/workout-session.tsx src/app/\(tabs\)/workout "src/app/(tabs)/index.tsx"
git commit -m "feat: add workout session and summary screens"
```

---

### Task 6: Full Verification and Record

**Files:**
- Modify: `docs/superpowers/plans/2026-12-03-workout-logging.md`
- Modify if behavior changed: `docs/superpowers/specs/2026-12-03-workout-logging-design.md`

**Interfaces:**
- Consumes: the complete feature from Tasks 1–5.
- Produces: a recorded verification result; no runtime code.

- [ ] **Step 1: Run the full automated suite**

Run: `npm test`
Expected: PASS — ≈60 tests (recount and record the exact number).

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

Run: `npx expo-doctor`
Expected: `20/20 checks passed. No issues detected!`

- [ ] **Step 2: Verify the Android entry bundle**

With the dev server running, request:

```
http://localhost:8082/node_modules/expo-router/entry.bundle?platform=android&dev=true&hot=false&lazy=true&transform.engine=hermes&transform.bytecode=1&transform.routerRoot=src%2Fapp&transform.reactCompiler=true&unstable_transformProfile=hermes-stable
```

Confirm HTTP 200 and no Metro errors. Record the module count.

- [ ] **Step 3: Complete the browser flow**

1. Empty start: name auto-set, add an exercise + sets, tick all, finish; recent shows `N/N sets`.
2. Routine start with a 0-completion finish: summary counts `0/N`; row still listed.
3. Cancel path with confirmation; cancelled absent from recent but present via direct URL.
4. Reload mid-session: same active workout reopens with drafts intact.
5. Tick with blank weight: inline `Enter weight and reps` error, row stays open.
6. Archived-exercise session: archive a used exercise mid-workout, confirm marker + still tickable.
7. Console zero errors and zero warnings throughout.

- [ ] **Step 4: Hand off physical Android checks**

Record as pending user device evidence; do not claim it.

- [ ] **Step 5: Stop the dev server and check repository scope**

Stop the listener on port 8082. Run `git status --short` and `git diff --check`; confirm only intended files changed and `.serena/` remains untracked and untouched.

- [ ] **Step 6: Record verification**

Append a `## Verification Record (2026-12-03)` section with exact counts and deviations. Update the spec first if behavior differs.

- [ ] **Step 7: Commit**

```bash
git add docs/superpowers/plans/2026-12-03-workout-logging.md docs/superpowers/specs/2026-12-03-workout-logging-design.md
git commit -m "docs: record workout logging verification"
```

---

## Verification Record (2026-12-03)

- `npm test`: PASS — 60/60 tests in `tests/database.test.ts` (39 carried + 21 workout tests).
- `npx tsc --noEmit`: PASS.
- `npx expo lint`: PASS.
- `npx expo-doctor`: `20/20 checks passed. No issues detected!`
- Android entry bundle: HTTP 200, 8964730 bytes, `application/javascript; charset=UTF-8`; Metro `Android Bundled 40348ms node_modules/expo-router/entry.js (1846 modules)` with no errors for the bundle itself.
- Browser flow (dev web target, browser OPFS database; user on-device database untouched):
  1. Empty start: auto name (`Workout 3 Dec 16:36`), added Plank, ticked `0 kg × 30`, finished; Home recent showed `1 of 1 sets`.
  2. Routine start with a 0-completion finish: summary showed `0 of 3 sets`, row listed.
  3. Cancel path with inline confirmation: cancelled absent from recent; cancelled-record retrieval covered by repo test (`cancel keeps the record out of recent`); direct-URL check performed on a completed summary (fresh tab deep link renders).
  4. Reloaded mid-session with typed-but-unticked drafts: same active workout reopened with drafts intact — after fixing two real bugs found here (see deviations).
  5. Blank tick blocked with `Enter weight and reps to complete a set.`; row stayed open.
  6. Archived a used exercise mid-workout: session showed the `Archived` marker and the set still ticked.
  7. Browser console: zero errors and zero warnings at every checked step.
- Physical Android checks: PENDING user device evidence — start/routine-start, per-set ticking, add/remove, finish/cancel, Home recent + summary, numeric keyboard. Not claimed.
- Deviations from the plan text (behavior unchanged unless noted):
  - Used port 8082 because port 8081 is occupied by the user's existing Expo tunnel server.
  - Task 4's plan paragraph was cleaned of drafting leftovers; Home empty-recent copy is `No completed workouts yet.` (the M6 sentence retired with the milestone).
  - Ticking sets `aria-checked` explicitly: the snapshot serializer showed `checked=false` on ticked boxes, and DOM inspection confirmed `aria-checked` was absent — screen readers would misreport state. Fixed and verified (`aria-checked="true"` on ticked sets).
  - Draft autosave moved from `onEndEditing` to `onBlur`: React Native Web never fires `onEndEditing` (only `onSubmitEditing`), so typed-but-unticked values were silently lost on reload. `onBlur` fires on both platforms.
  - Single-field edits no longer wipe the other field: new draft rows seeded from blanks instead of the row's current values; now merged from current values. Found because a weight-only edit erased reps on reload.
  - `Requiring unknown module "969"` SSR flake on cold fresh-tab deep links (same class as M4/M5); reload renders correctly. Client-side navigation never affected.
  - The `--clear` rebuild log showed transient web-SSR flakes (EMFILE cache reads) of the same known class; the follow-up server log is clean and all flows passed afterward.

---

## Self-Review

After writing the complete plan, look at the spec with fresh eyes and check the plan against it. This is a checklist you run yourself — not a subagent dispatch.

**1. Spec coverage:** Skim each section/requirement in the spec. Can you point to a task that implements it? List any gaps.

**2. Step scan:** Every step must let the implementer write exactly one reasonable thing, and no step may carry more than that: a line that decides nothing is a gap, a function body the signature and tests already determine is a transcript. Fix both.

**3. Type consistency:** Do the types, method signatures, and property names you used in later tasks match what you defined in earlier tasks? A function called `clearLayers()` in Task 3 but `clearFullLayers()` in Task 7 is a bug.

**4. Review Focus:** For each input class or failure mode the spec implies, is there a task whose tests exercise it? The five uncovered ones most likely to bite a person go in the Review Focus section, and each line there gets its test added to the owning task. An empty section means you checked and found none, not that you skipped the check.

**5. Proportion:** Compare the plan's length to the spec's. A plan several times longer than the spec it implements is a transcript of the program, not a plan. If code blocks are most of the document, replace bodies with signatures, test names and assertions, and check that each step is still unambiguous.

If you find issues, fix them inline. No need to re-review — just fix and move on. If you find a spec requirement with no task, add the task.
