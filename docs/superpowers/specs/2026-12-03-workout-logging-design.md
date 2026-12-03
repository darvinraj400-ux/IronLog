# IronLog Workout Logging Design

## Intent

Turn the Workout tab from a placeholder into the screen the user trains
with: start a session empty or from a routine, tick off each set with its
real weight and reps, finish or cancel, and see the summary in Home's
"Recent training." The interaction budget is one tap per set — values come
prefilled, the user adjusts only what differed, and "reps till failure"
just means typing the reps actually achieved. No rest timer, per the user:
rest stays a display-only value from the routine.

## Goals

- Start screen when no workout is active: `Start empty workout` plus a
  routine picker (name + counts, most recent first).
- Active session screen: exercises in order, one row per set showing
  editable weight and reps plus a large tick box; ticking validates both
  numbers are present.
- Prefill from routine targets (`target_sets` N → N set rows, reps =
  `targetRepsMin` ?? `targetRepsMax`, weight = target ?? blank); empty
  starts and added sets prefill from the previous set in the same exercise,
  else blank weight/reps.
- Add exercise mid-workout (same inline search-add as the routine editor)
  and add set per exercise; remove only unticked sets and exercises with
  no completed sets.
- Explicit `Finish workout` (anytime; unticked sets stay unticked) and
  `Cancel workout` (inline confirmation; record kept as cancelled).
- Resume: relaunching with an active workout reopens it where it left off.
- Home `Recent training`: last five completed workouts (name, date,
  completed/total sets); tap opens a read-only summary.

## Non-goals

- Rest timer, RPE input, warmup flags, per-set notes (schema columns stay
  for later; `set_type` remains `'working'`).
- Editing or deleting finished workouts; workout history screen and
  progress charts (later milestones).
- Renaming a workout after start (name is set at creation: routine name,
  or `Workout <date>` for empty starts).

## Anti-goals

- Ticking a set without weight and reps (the schema forbids it — the UI
  must enforce it, never work around it).
- Losing an in-progress session to an app restart (the active row is the
  source of truth; the tab reopens it).
- Two active workouts (schema partial unique index; starting while one is
  active offers Resume/Discard-first, never a silent second).

## Constraints

Same global constraints as M3–M5: no schema or migration change, no new
dependency, bound parameters with repositories as the only SQL boundary,
offline-first, dark theme + Android-first with working web target, never
reset the user's database, `tsc` + lint clean, no physical-device claims
without device evidence.

## Approaches

### Content: per-set tick rows with inline editable values — selected

Each set row shows weight × reps inputs plus a tick box; tick = validate +
save + mark complete; untick reopens with values kept. Rejected: ticking
whole exercises at once (loses per-set data, fights the schema's set grain)
and read-only prefilled rows with a separate edit step (every failure set
would detour through an edit screen — the friction the user rejected).

### Structure: `(tabs)/workout` stack mirroring M4 — selected

`(tabs)/workout/_layout.tsx` header-hidden Stack, `index.tsx` rendering
the start screen or the active session, `[id]/index.tsx` read-only summary
for completed or cancelled workouts. No tab or root-layout changes; the tab
bar stays visible throughout, matching the M4 detail screens. Rejected:
completing inside a modal (worse deep links and back behavior) and a
root-level workouts stack (would hide the tabs, unlike M4).

### Finish semantics: permissive explicit finish — selected

`Finish workout` is always available and stamps `completed_at`; unticked
sets stay unticked and summaries count completed/total. Rejected: blocking
finish until all sets tick (annoying when skipping an exercise) and
auto-deleting unticked sets on finish (silent data loss).

## Routes and screens

- `(tabs)/workout/index.tsx`: no active workout → start screen (`Start
  empty workout`, routine list, each row pushing a start action, not a
  route); active workout → session screen with `Screen` title = workout
  name, description = elapsed/date.
- Session: exercise cards in order (name + archived marker if the exercise
  was archived mid-workout — rows stay fully tickable, marker is
  informational only), set rows with two numeric inputs + tick box
  (≥ 44 px), per-exercise `Add set` (copies weight + reps from the previous
  set, else blanks), `Add exercise` via the M5 inline search (active
  exercises only, new entry starts with one blank set), routine rest shown
  as small text when present; `Finish workout` primary and `Cancel workout`
  danger with M5-style inline confirmation. Draft values save on field exit
  (`saveSetValues`), so a restart loses nothing even unticked.
- `(tabs)/workout/[id]/index.tsx`: read-only summary (title, date,
  per-exercise sets with weight × reps, tick state, notes); missing →
  not-found card with back action.
- Home `Recent training`: replaces the placeholder with the last five
  completed summaries; rows push the summary route; empty state keeps the
  current copy.

## Data and refresh

- New `src/database/workout-repository.ts`: `getActiveWorkout` (full
  detail with exercises + sets, or null), `startEmptyWorkout` (creates the
  row immediately so adds have a parent; name auto-set, see below),
  `startWorkoutFromRoutine(routineId)` (copies entries + prefills sets in
  one transaction: reps = `targetRepsMin` ?? `targetRepsMax`, weight =
  target ?? blank; entry notes copied once), `getWorkoutById`,
  `addWorkoutExercise` (one blank set), `addWorkoutSet`,
  `removeWorkoutSet` / `removeWorkoutExercise` (unticked-only, else `Only
  unticked work can be removed.`; positions appended at max + 1 and
  renumbered contiguously on remove, in-transaction), `saveSetValues` +
  `completeSet` / `uncompleteSet` (`Enter weight and reps to complete a
  set.` when blank), `finishWorkout` (requires ≥ 1 exercise, else `Add at
  least one exercise to finish.`; zero completed sets allowed; stamps
  `completed_at`), `cancelWorkout` (keeps everything as-is with
  `completed_at` NULL), `listRecent` (completed only, newest first,
  limit 5).
- One active workout enforced by the schema index; the repository checks
  first with a friendly query (`Finish or discard the current workout
  first.`) so the message never leaks raw SQLite. There is no separate
  discard UI: while a session is active the tab shows it, so the conflict
  is reachable only via double-tap races (covered by `busyRef`) — and
  "discard" always means `cancelWorkout`, which keeps the cancelled record;
  rows are never hard-deleted.
- Workout names are snapshots at creation (routine name, or `Workout d MMM
  HH:mm` device-local for empty starts). Rest text resolves live from the
  routine at read time (display-only; follows routine edits, vanishes if
  the routine is deleted). Routine picker order is `updated_at DESC`, same
  as the M5 list. Starting from a routine containing archived entries is
  allowed.
- Screens use `useSQLiteContext()` with the M4/M5 focus-reload pattern.
  Draft values save on field exit and ticks write through immediately, so
  a restart loses nothing; reloads only replace rows the user is not
  actively editing.

## UI decisions

- Reuse `Screen` (+ `onBack`), `Card`, `AppButton` variants, `AppTextInput`
  (`keyboardType="numeric"`), tick boxes as 48 px `Pressable`s with
  `accessibilityRole="checkbox"` + `accessibilityState={{ checked }}`.
- Errors inline in `danger` with `accessibilityRole="alert"`; `busyRef`
  guards on Finish/Cancel/start actions.
- Bodyweight convention: 0 kg (schema requires non-null weight on
  completed sets; 0 satisfies `>= 0`).

## Testing and verification

- Extend `tests/database.test.ts`: empty start; routine start prefill
  mapping (sets count, reps = min, blank weight when no target, notes
  carried); second active start rejected; tick requires weight+reps;
  untick reopens; finish stamps and lists in recent; cancel keeps the
  cancelled record out of recent; resume returns the active workout.
- Run `npm test`, `tsc`, lint, Expo Doctor, Android bundle check, and a
  browser flow (start from routine, tick with edited failure reps, add
  set/exercise, finish, recent + summary, restart-resume, cancel path);
  physical-device checks stay pending until the app is usable, per the user.

## Risks

- The active-workout write path is the first hot loop in the app (a write
  per tick); single-row statements keep each write atomic and cheap.
- `dismissTo` back targets must land inside the tab group (detail/edit
  lesson from M5: verify deep links in the browser).

## Left to the builder

Exact summary-line formatting, elapsed-time display, and internal file
layout — settled in the implementation plan.
