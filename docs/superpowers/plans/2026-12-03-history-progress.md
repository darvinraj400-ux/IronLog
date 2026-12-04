# IronLog History and Progress Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the training loop: a full History tab, per-exercise progress views, last-time inline with prefill from actuals, PR moments, and bigger in-workout touch targets.

**Architecture:** New pure domain module `personal-records.ts` (est-1RM math + PR comparison, no dependencies) plus new read queries in `workout-repository.ts`; UI work touches the History tab, the exercise detail screen (new Progress section), and the session component (Last line, PR badge, 56 px ticks). No route or tab changes.

**Tech Stack:** Expo SDK 58, Expo Router 58, React Native 0.88, React 19, `expo-sqlite`, TypeScript, Node 24 `node:test` + `node:sqlite`.

**Spec:** `docs/superpowers/specs/2026-12-03-history-progress-design.md`

## Global Constraints

- No schema or migration change and no new dependency.
- Use bound parameters; each repository remains the only SQL boundary for its tables.
- Preserve the existing dark theme, Android-first layout, and working web target.
- Keep all user-facing copy offline/local; do not imply cloud sync.
- Run `npx tsc --noEmit` and `npx expo lint` before declaring any task done.
- Do not claim physical-device correctness without device evidence.

## Review Focus

- First-ever ticked sets never badge (no history to beat) — pure-function test in Task 2 (`first set never badges`).
- Ties never badge (strictly greater only) — pure-function test in Task 2 (`ties do not badge`).
- Unticked sets never affect bests, trends, or last-performance — repo tests in Task 1 (`unticked sets are invisible to analytics`).
- Cancelled workouts never appear in history views or trends — repo test in Task 1 (`cancelled workouts are excluded`).
- Prefill maps positionally with fallback to the last set, extras ignored — repo tests in Task 2 (`prefill maps positionally`).

---

## File Structure

- `src/database/personal-records.ts` — NEW pure module: `est1RM(weightKg, reps): number | null` (Brzycki, reps 1–12 else null), `isPersonalRecord(weight, reps, bests): 'weight' | 'strength' | 'reps' | null` (strictly greater; bodyweight reps rule; null bests → null).
- `src/database/workout-repository.ts` — add `listExerciseHistory`, `getExerciseBests`, `getExerciseVolumeTrend`, `getLastPerformance`; change `startWorkoutFromRoutine` prefill (actuals first, positional).
- `src/app/(tabs)/history.tsx` — full completed list (limit 100) pushing `/workout/[id]`.
- `src/app/(tabs)/exercises/[id]/index.tsx` — Progress section.
- `src/components/workout-session.tsx` — Last line, PR badge, 56 px ticks, prefill is automatic.

---

### Task 1: Progress Analytics Reads

**Files:**
- Create: `src/database/personal-records.ts`
- Modify: `src/database/workout-repository.ts`
- Test: `tests/database.test.ts`

**Interfaces:**
- Consumes: existing `Workout`/`WorkoutSet` shapes.
- Produces:
  - `est1RM(weightKg: number, reps: number): number | null` — `weightKg * 36 / (37 - reps)` for integer reps 1–12, else null.
  - `isPersonalRecord(weight: number | null, reps: number | null, bests: ExerciseBests): 'weight' | 'strength' | 'reps' | null` — null input → null; null bests → null; `weight` kind when `weight > 0 && weight > (bestWeight ?? -Infinity)`; `strength` when eligible reps and `est > (bestEst1RM ?? -Infinity)`; `reps` only when `weight === 0 && reps > (bestBodyweightReps ?? -Infinity)`; ties → null.
  - `type ExerciseSetRecord = { id: string; workoutId: string; workoutName: string; completedAt: string; weightKg: number | null; reps: number | null }`
  - `listExerciseHistory(db, exerciseId, limit): Promise<ExerciseSetRecord[]>` — completed sets with non-null weight+reps, newest first.
  - `type ExerciseBests = { bestWeight: number | null; bestEst1RM: number | null; bestBodyweightReps: number | null }`
  - `getExerciseBests(db, exerciseId, excludeWorkoutId?): Promise<ExerciseBests>` — `MAX(weight)`, `MAX(weight*36.0/(37-reps))` over reps 1–12, `MAX(reps) WHERE weight = 0`; completed non-null sets only.
  - `getExerciseVolumeTrend(db, exerciseId, limit = 8): Promise<Array<{ workoutId: string; label: string; volume: number }>>` — `SUM(weight*reps)` per completed workout over the same eligible sets, last N oldest-first; label is the completion date string.
  - `getLastPerformance(db, exerciseId, excludeWorkoutId?): Promise<{ completedAt: string; sets: Array<{ weightKg: number | null; reps: number | null }> } | null>` — latest completed workout's ordered sets.

- [ ] **Step 1: Add the failing tests**

```ts
test('analytics ignore unticked sets', ...); // tick 1 of 2, bests/trend/last see only the ticked set
test('cancelled workouts are excluded', ...); // finish one, cancel another with completed sets; history/trend/listRecent show only the finished one
test('bests math gates reps and ignores nulls', ...); // 20-rep heavy set counts for bestWeight, not est1RM; blank sets excluded
test('first set never badges', ...); // isPersonalRecord(80, 6, {null,null,null}) → null
test('ties do not badge', ...); // equal to bests → null; each kind just-above → its kind
test('bodyweight PRs come from reps', ...); // (0, 15) vs {bestBodyweightReps: 12} → 'reps'; (0, 12) → null
test('history orders newest first with limit', ...);
test('volume trend is oldest-first', ...);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL — `personal-records.ts` does not exist (import error).

- [ ] **Step 3: Implement the pure module and the four queries**

Pure functions first, then SQL aggregations. Eligibility everywhere: `is_completed = 1 AND weight_kg IS NOT NULL AND reps IS NOT NULL` (all set types).

- [ ] **Step 4: Run the tests and static checks**

Run: `npm test`
Expected: PASS — 70 tests (62 carried + 8 new; recount and record the exact number).

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/database/personal-records.ts src/database/workout-repository.ts tests/database.test.ts
git commit -m "feat: add progress analytics reads"
```

---

### Task 2: Prefill From Actuals and PR Comparison

**Files:**
- Modify: `src/database/workout-repository.ts`
- Test: `tests/database.test.ts`

**Interfaces:**
- Consumes: Task 1 functions and types.
- Produces: changed `startWorkoutFromRoutine` prefill (actuals positional first); no signature changes.

- [ ] **Step 1: Add the failing tests**

```ts
test('prefill prefers last actuals over targets', ...); // routine target 80x6; previous completed session same exercise at 82.5x5 → new sets prefilled 82.5x5
test('prefill maps positionally with fallback', ...); // last session had 2 sets, routine creates 3 → set3 falls back to last session's set2; extra history sets ignored
test('prefill falls back to targets without history', ...); // existing behavior kept (covered by M6 test, add explicit: no history → target values)
test('bodyweight prefill still applies', ...); // no history + no target + Bodyweight → 0
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL — prefill still uses targets only (actuals ignored).

- [ ] **Step 3: Implement the prefill priority**

In `startWorkoutFromRoutine`, after loading the routine, run one batched latest-completed-sets-per-exercise query (`WHERE exercise_id IN (...) AND is_completed = 1`, newest first) and map positionally per entry (fallback: last set of that exercise's history; extras ignored). Order: actuals → target → bodyweight 0 → null. Keep the routine-entry loop otherwise unchanged.

- [ ] **Step 4: Run the tests and static checks**

Run: `npm test`
Expected: PASS — 74 tests (70 carried + 4 new; recount and record the exact number).

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/database/workout-repository.ts tests/database.test.ts
git commit -m "feat: prefill from last actuals"
```

---

### Task 3: History Tab and Exercise Progress Section

**Files:**
- Modify: `src/app/(tabs)/history.tsx`
- Modify: `src/app/(tabs)/exercises/[id]/index.tsx`

**Interfaces:**
- Consumes: `listRecent(db, 100)`, `listExerciseHistory`, `getExerciseBests`, `getExerciseVolumeTrend`, `isPersonalRecord` (not needed here).
- Produces: full History list; exercise detail Progress section.

- [ ] **Step 1: Build the History list**

Replace the placeholder with `listRecent(db, 100)` rows (name, date, `completed/total sets`) pushing `{ pathname: '/workout/[id]', params: { id } }`, loading/error/empty states mirroring the M4 list, empty copy `No completed workouts yet.`

- [ ] **Step 2: Build the exercise Progress section**

On the exercise detail screen below the details card: bests line (`Best: 100 kg · est 1RM 112.5 kg`, omitting nulls; bodyweight shows `Best: 15 reps`), volume bars for the trend (flex-row Views scaled to max, min height for visibility), and up to 8 recent performances (`date — weight × reps`). Archived exercises keep the read-only section. Loading reuses the screen spinner; errors inline in `danger`.

- [ ] **Step 3: Run static checks**

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 4: Browser smoke check**

Seed path: the dev browser DB already has completed workouts from M6 verification. Open History: rows navigate to summaries. Open an exercise with history: bests, bars, and recent rows render. Confirm the console has no errors or warnings.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(tabs)/history.tsx" "src/app/(tabs)/exercises/[id]/index.tsx"
git commit -m "feat: add history list and exercise progress"
```

---

### Task 4: Session Last-Time, PR Badges, and Touch Pass

**Files:**
- Modify: `src/components/workout-session.tsx`

**Interfaces:**
- Consumes: `getLastPerformance`, `getExerciseBests`, `isPersonalRecord`, `Workout`.
- Produces: same component contract; Last lines, PR badges, 56 px ticks.

- [ ] **Step 1: Build the session enhancements**

`Last:` line per exercise from `getLastPerformance(db, exerciseId, workout.id)` loaded on focus (compact `weight × reps` list + date; omitted when null). Tick flow: after `completeSet`, compute `isPersonalRecord(weight, reps, await getExerciseBests(db, exerciseId, workout.id))`; on a kind, show an inline `New PR` accent badge beside the set (local state keyed by set id, `accessibilityRole="alert"` once). Tick boxes to `minHeight/minWidth 56`, set numerals to `fontSize: 20, fontWeight: 700`. Prefill needs no component change (repo-driven).

- [ ] **Step 2: Run static checks**

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 3: Browser check**

Start from a routine with history: confirm Last lines, actuals-prefilled rows, and a PR badge on a beaten set; confirm the tick box measures ≥ 56 px (computed style) with zero console errors or warnings.

- [ ] **Step 4: Commit**

```bash
git add src/components/workout-session.tsx
git commit -m "feat: add session progress cues and bigger ticks"
```

---

### Task 5: Full Verification and Record

**Files:**
- Modify: `docs/superpowers/plans/2026-12-03-history-progress.md`
- Modify if behavior changed: `docs/superpowers/specs/2026-12-03-history-progress-design.md`

**Interfaces:**
- Consumes: the complete feature from Tasks 1–4.
- Produces: a recorded verification result; no runtime code.

- [ ] **Step 1: Run the full automated suite**

Run: `npm test`
Expected: PASS — ≈77 tests (recount and record the exact number).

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

1. History lists every completed workout newest-first; rows open summaries.
2. An exercise progress section shows bests, bars, and recent sets.
3. A second session of the same routine shows Last lines and actuals-prefilled rows.
4. Beating a record shows the PR badge; matching it does not.
5. Reload mid-session keeps drafts; archived-exercise session still ticks.
6. Console zero errors and zero warnings throughout.

- [ ] **Step 4: Hand off physical Android checks**

Record as pending user device evidence; do not claim it.

- [ ] **Step 5: Stop the dev server and check repository scope**

Stop the listener on port 8082. Run `git status --short` and `git diff --check`; confirm only intended files changed and `.serena/` remains untracked and untouched.

- [ ] **Step 6: Record verification**

Append a `## Verification Record (2026-12-03)` section with exact counts and deviations. Update the spec first if behavior differs.

- [ ] **Step 7: Commit**

```bash
git add docs/superpowers/plans/2026-12-03-history-progress.md docs/superpowers/specs/2026-12-03-history-progress-design.md
git commit -m "docs: record history and progress verification"
```

---

## Verification Record (2026-12-03)

- `npm test`: PASS — 75/75 tests in `tests/database.test.ts` (62 carried + 13 new: 8 analytics reads + 4 prefill + 1 tiebreak).
- `npx tsc --noEmit`: PASS.
- `npx expo lint`: PASS.
- `npx expo-doctor`: `20/20 checks passed. No issues detected!`
- Android entry bundle: HTTP 200, 9039075 bytes, `application/javascript; charset=UTF-8`; Metro `Android Bundled 11136ms node_modules/expo-router/entry.js (1848 modules)` with no errors for the bundle itself.
- Browser flow (dev web target, browser OPFS database; user on-device database untouched):
  1. History lists every completed workout newest-first; rows open the read-only summaries.
  2. An exercise progress section shows bests (`Best: 60 kg · est 1RM 72 kg`), volume bars (420 for the 60×7 session), and recent sets.
  3. A second session of the same routine shows Last lines (`Last: 60 × 7, – × 5, – × 5 · 12/3/2026`) and actuals-prefilled rows.
  4. Beating a record shows the `New PR` badge (62.5 kg over a 60 kg best); ties do not badge (repo-tested).
  5. Reload mid-session reopens the same active workout with typed-but-unticked drafts intact (`onBlur` autosave + unmount flush; fixed two real bugs found here — see deviations).
  6. Archived an exercise mid-workout: detail shows the `Archived` marker and the set still ticked cleanly.
  7. Browser console: zero errors and zero warnings at every checked step.
- Physical Android checks: PENDING user device evidence — History scrolling, progress charts, PR badges, bigger tick targets, numeric keyboard. Not claimed.
- Deviations from the plan text (behavior unchanged unless noted):
  - Used port 8082 (port 8081 is occupied by the user's existing Expo tunnel server).
  - The Progress section lives in a new `src/components/exercise-progress.tsx` instead of inline in the detail screen (same pattern as ExerciseForm/RoutineEditor/WorkoutSession).
  - The task-done gate caught a real ordering flake (`history orders newest first` failed under load): `ORDER BY completed_at` ties within the same millisecond. Fixed with `rowid DESC` tiebreaks on `listRecent`, `listExerciseHistory`, `getLastPerformance`, and the trend's `MAX(w.rowid)`, plus a deterministic same-timestamp regression test. A second flake-hunt pass re-ran the suite green repeatedly.
  - `onBlur` replaced `onEndEditing` for draft autosave: React Native Web never fires `onEndEditing` (only `onSubmitEditing`), so typed-but-unticked values were silently lost on reload. Verified fixed by reload round-trip.
  - Single-field edits wiped the sibling field (new drafts seeded from blanks instead of the row's current values). Fixed by merging over current values; verified by editing one field and reloading.
  - `aria-checked` is now set explicitly on tick checkboxes: the snapshot serializer showed `checked=false` on ticked boxes and DOM inspection confirmed the missing attribute (RN Web does not map `accessibilityState.checked` to `aria-checked`).
  - `Reps` labels are now per-set (`Set N reps`) for screen-reader clarity (minor a11y, no plan change needed).
  - `Requiring unknown module` SSR flake on cold fresh-tab deep links (same class as M4/M5/M6); reload renders correctly. Client-side navigation unaffected.

---

## Self-Review

After writing the complete plan, look at the spec with fresh eyes and check the plan against it. This is a checklist you run yourself — not a subagent dispatch.

**1. Spec coverage:** Skim each section/requirement in the spec. Can you point to a task that implements it? List any gaps.

**2. Step scan:** Every step must let the implementer write exactly one reasonable thing, and no step may carry more than that: a line that decides nothing is a gap, a function body the signature and tests already determine is a transcript. Fix both.

**3. Type consistency:** Do the types, method signatures, and property names you used in later tasks match what you defined in earlier tasks? A function called `clearLayers()` in Task 3 but `clearFullLayers()` in Task 7 is a bug.

**4. Review Focus:** For each input class or failure mode the spec implies, is there a task whose tests exercise it? The five uncovered ones most likely to bite a person go in the Review Focus section, and each line there gets its test added to the owning task. An empty section means you checked and found none, not that you skipped the check.

**5. Proportion:** Compare the plan's length to the spec's. A plan several times longer than the spec it implements is a transcript of the program, not a plan. If code blocks are most of the document, replace bodies with signatures, test names and assertions, and check that each step is still unambiguous.

If you find issues, fix them inline. No need to re-review — just fix and move on. If you find a spec requirement with no task, add the task.
