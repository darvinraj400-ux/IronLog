# IronLog Routines Design

## Intent

Turn the Home screen's Routines placeholder into a real library of training
templates. A routine is a programmed template — a name plus an ordered list
of exercises with target sets and optional reps, weight, rest, and notes —
built to be followed between sets and, in Milestone 6, to start a workout
from. This milestone is the bridge between the M4 exercise library and M6
workout logging: everything it stores must transfer cleanly into a logged
workout later.

## Goals

- Routines list surfaced on Home, replacing the placeholder copy.
- Routine detail reading like a workout card: entries in order with a
  per-entry target summary and notes.
- Create, edit, and hard-delete routines with an inline confirmation.
- In-editor exercise picker reusing the active exercise library.
- Entry reordering without new dependencies.
- Archived exercises referenced by a routine show an explanatory marker
  instead of silently vanishing.

## Non-goals

- Starting a workout from a routine (Milestone 6 owns execution).
- Rest timer, set logging, or anything that runs during training.
- Built-in routine templates, sharing, cloud sync, history/progress UI.

## Anti-goals

- Targets stored in a shape M6 cannot prefill workout sets from.
- Entries pointing at archived exercises with no explanation.
- Web/Android behavior divergence (inline confirmations, no native Alert).

## Constraints

Same global constraints as M3/M4: no schema or migration change, no new
dependency, bound parameters with the repository as the only SQL boundary,
offline-first with no network calls, existing dark theme and Android-first
layout with a working web target, never reset or overwrite the user's
database during development, `tsc` + lint clean, no physical-device claims
without device evidence.

## Approaches

### Content: programmed template with optional targets — selected

Each entry requires an exercise and target sets; rep range, weight, rest,
and notes are optional per entry. Rejected: checklist with no targets
(strands four schema columns, forces an editor rebuild in M6) and
sets-and-reps-only (nearly as much UI, hides fields M6 needs). The user
picked this approach; only exercise + sets are required so a quick list
stays quick to enter.

### Placement: nested `/routines` stack surfaced on Home — selected

Home keeps its Routines section (the placeholder already promises routines
there) backed by a nested Expo Router stack: list rows and New routine push
`/routines/[id]`, `/routines/new`, `/routines/[id]/edit`. The five-tab bar
is unchanged. Routines screens render above the tab bar (root-Stack
siblings of the tab group), so the tabs hide on detail/new/edit — accepted
as standard drill-in behavior. Rejected: a sixth Routines tab (crowds the
Android tab bar, contradicts the Home placeholder) and modal-only editing
(worse deep links and back behavior, same argument as M4).

### Picker: inline search section in the editor — selected

Instead of a separate picker route with return-params, the routine editor
contains its own search field plus tappable results drawn from
`listActiveExercises`, excluding already-added entries. Tapping adds the
entry with defaults (3 sets, no other targets) and clears the search. No
cross-screen draft state, no param plumbing. Rejected: a dedicated picker
route (needs draft persistence across navigation).

### Reorder: up/down chevrons — selected

Each entry row gets move-up/move-down buttons (44px targets); positions
are assigned from array order on save. Rejected: drag-to-reorder (needs a
new dependency for gesture handling).

## Routes and screens

File tree mirrors M4 minus the list screen: `src/app/routines/_layout.tsx`
(`Stack`, headers hidden), `new.tsx`, `[id]/_layout.tsx`,
`[id]/index.tsx`, `[id]/edit.tsx`. There is no `routines/index.tsx` — Home
is the list — and no tab trigger changes. Rows and New routine push the
stack; back and post-delete navigation use `router.dismissTo('/')`
(verified pattern from M4, where deep-linked details dismiss to their
parent). Exact stack mounting is confirmed with a browser smoke in the
plan, as with M4's typed-routes surprise.

- Home `Routines` section: rows showing routine name, exercise count, and
  total target sets, plus a `New routine` button. Rows push the detail.
  Empty state keeps the current "No routines saved yet." copy.
- `/routines/[id]`: title, description, ordered entry cards (exercise name,
  target summary, notes), Edit and Delete actions. Delete uses the M4-style
  inline confirmation card; copy states that past workouts are kept
  (deletion sets their `routine_id` to NULL).
- `/routines/new` and `/routines/[id]/edit`: shared routine editor —
  name, description, entry list, inline exercise search/add.
- Archived exercise entries render the last-known name with an `Archived`
  marker and a Remove button only (no target editing); the routine stays
  openable and editable otherwise.

## Data and refresh

- New `src/database/routine-repository.ts`, the only SQL boundary:
  `listRoutines` (exercise/set counts via subquery, `ORDER BY updated_at
  DESC`), `getRoutineById` (entries ordered by position with a
  LEFT JOIN for exercise name + archived flag), `createRoutine` and
  `updateRoutine` (entry replace inside a transaction), `deleteRoutine`
  (hard delete; entries cascade, workouts SET NULL per schema).
- Validation mirrors the exercise repository: trimmed name required,
  at least one entry, `target_sets > 0`, `min <= max` when both reps are set.
  Routine names may duplicate (foundation spec), so there is no name
  pre-check and no duplicate-name error.
  The same exercise may appear twice in one routine (warm-up + working
  sets); positions, not exercises, are unique. The picker excludes
  already-added exercises, and each entry row offers a Duplicate action
  for the warm-up/working case.
- `updateRoutine` deletes all entries and re-inserts from the edited order
  (new entry ids, positions assigned from array order) inside the
  transaction, and bumps `routines.updated_at` (which drives list order).
  Archived entries count toward the at-least-one-entry rule; saving with
  zero entries is rejected.
- Archived means `exercises.archived_at IS NOT NULL`; the name comes live
  from the still-present row. The join is a LEFT JOIN, and a null exercise
  side (should not happen under RESTRICT, but cheap insurance) renders as
  "Unavailable exercise" with remove-only editing.
- Screens use `useSQLiteContext()` with the M4 `useFocusEffect` reload
  pattern so creates, edits, and deletes are visible on return.

### M6 transfer (non-binding proposal, M6's call)

The schema already stores everything a workout needs, so M5 changes
nothing for transfer. Intended mapping when M6 arrives: `target_sets` N
→ N `workout_sets` rows; rep prefill = `target_reps_min` (falling back to
max when only max is set); `rest_seconds` is display-only during the
workout (no `workout_*` column exists); entry notes seed
`workout_exercises.notes`. M6 may revise this.

## UI decisions

- Reuse `Screen` (+ `onBack`), `Card`, `AppButton` variants, `AppTextInput`,
  `ThemedText`; numeric fields use the numeric keyboard.
- Target summary composes only present fields, e.g.
  `3 × 8–12 @ 80 kg · 180 s rest`.
- Validation and load errors render inline in `danger` with
  `accessibilityRole="alert"`; touch targets stay ≥ 44 px.

## Testing and verification

- Extend `tests/database.test.ts`: create returns ordered entries; update
  replaces entries and reorders; delete cascades entries and nulls workout
  `routine_id`; blank name / zero sets / `min > max` reject; archived
  exercise entry still loads with its marker; duplicate exercise in one
  routine is allowed.
- Run `npm test`, `tsc`, lint, Expo Doctor, Android bundle check, and a
  browser flow (create a 2-exercise routine with targets, reorder, edit,
  delete, archived-exercise marker); physical-device checks stay pending
  until the app is usable, per the user.

## Risks

- `UNIQUE (routine_id, position)`: assign positions from array order at
  save time, never trust client-supplied positions.
- Home query cost: counts come from subqueries in one statement, no N+1
  per-row loads.

## Left to the builder

Exact summary-line formatting, numeric input parsing details, and internal
file layout — settled in the implementation plan.
