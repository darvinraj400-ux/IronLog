# IronLog History and Progress Design

## Intent

Close the training loop: every logged set becomes visible progress. The
History tab becomes the full completed-workout list, each exercise gains a
progress view (past performances, bests, volume trend), the session shows
"last time" inline and prefills from actuals, and new records get a PR
moment. Alongside, a touch-target and hierarchy pass makes the in-workout
screen more glanceable. No chart library, no social, no streaks.

## Goals

- History tab: all completed workouts, newest first (name, date,
  completed/total sets); rows push the existing read-only summary.
- Per-exercise progress, as a section on the exercise detail screen:
  best weight, best estimated 1RM (Brzycki, sets with 1–12 reps only),
  last 8 sessions volume bars (plain Views, no dependency), and recent
  performances (date, weight × reps).
- Session "last time" line under each exercise (the latest completed
  session's sets, mapped position-wise: `80 × 6, 80 × 6` with its date;
  new sets beyond the last session's count fall back to its last set).
- Prefill priority for new sets becomes: last actuals position-wise (same
  fallback) → routine target → bodyweight 0 → blank. (Changes M6, which
  starts at the routine target.) Mid-workout added sets keep today's
  copy-previous behavior.
- PR badge on a ticked set when it beats the previous best weight, best
  estimated 1RM (weight > 0, reps 1–12), or — for bodyweight sets only —
  best reps at weight 0 (previous = anything before the current workout;
  first-ever sets don't badge; ties don't badge).
- Touch pass: tick boxes to 56 px minimum with the first unticked set
  visually dominant; inputs and the remove button keep their current sizes
  under the 44 px floor.

## Non-goals

- Chart libraries, body measurements, RPE/notes analytics (still stored,
  not analyzed), streaks or any shame-adjacent gamification, social
  features, editing or deleting workout history, rest timer changes.

## Anti-goals

- Prefill that overwrites anything the user typed (blanks only, at
  creation time).
- PR badges on drafts or unticked sets — only completed ticks.
- Showing cancelled workouts as progress (completed only, existing rule).
- Blocking the session on analytics queries (small per-screen queries,
  computed lazily).

## Constraints

Same global constraints as M3–M6: no schema or migration change, no new
dependency, bound parameters with repositories as the SQL boundary,
offline-first, dark theme + Android-first with working web target, never
reset the user's database, `tsc` + lint clean, no physical-device claims
without device evidence.

## Approaches

### Content: the full loop — selected

History + per-exercise progress + last-time inline + prefill from actuals +
PR moments + touch pass. Rejected: history-only (ships the "dead list"
reviewers complain about — full list, no progress views, no last-time, no
PRs) and polish-only (better looking, but logged numbers still go nowhere
visible). The user picked the full loop: logging and looking back should
reinforce each other.

## Routes and screens

- `(tabs)/history.tsx` stays a file route (no stack needed): list of all
  completed workouts via a full-history query (limit 100); rows push the
  existing `/workout/[id]` summary; empty state keeps the current copy
  minus the stale M6 sentence.
- Exercise detail (`(tabs)/exercises/[id]`) gains a `Progress` section
  below the details card: bests line, volume bars, recent performances
  (last 8). Archived exercises show history read-only as today.
- Session (`workout-session.tsx`): "Last:" line per exercise, prefilled
  inputs per the new priority, PR badge on qualifying ticks, 56 px ticks
  with enlarged set numerals.
- No tab, root-layout, or route-tree changes.

## Data and refresh

- New workout-repository reads (computation in SQL where aggregate, over
  completed sets with non-null weight and reps regardless of set type —
  warmups count, as no UI marks them):
  `listExerciseHistory(exerciseId, limit)` (completed sets newest-first
  with workout name + date), `getExerciseBests(exerciseId,
  excludeWorkoutId?)` (`MAX(weight)`, `MAX(weight * 36.0 / (37 - reps))`
  over reps 1–12, plus `MAX(reps) WHERE weight = 0` for bodyweight PRs),
  `getExerciseVolumeTrend(exerciseId, limit = 8)` (`SUM(weight * reps)` per
  workout over the same eligible sets, last 8 such workouts oldest-first;
  fewer when fewer exist),
  `getLastPerformance(exerciseId, excludeWorkoutId?)` (latest completed
  workout's completed sets only, ordered: weight/reps/date, or null when new).
- `startWorkoutFromRoutine` prefills position-wise from last actuals first
  (single batched latest-per-exercise query; extras beyond the last
  session's count fall back to its last set), then routine targets, then
  bodyweight 0, then blank. Mid-workout added sets keep today's
  copy-previous behavior.
- `listRecent` gains an optional higher limit for the History tab (default
  stays 5 for Home; History passes 100 — a hard cap, pagination is future
  work). History orders by `completed_at DESC, rowid DESC` and displays the
  completion date.
- Tick-time PR check compares against bests excluding the current workout;
  badge state is local UI state (not stored).
- Screens reuse `useSQLiteContext()` + focus reload; analytics queries run
  per screen and stay small (bounded limits, indexed columns).

## UI decisions

- Reuse `Screen`, `Card`, `AppButton`, `AppTextInput`, `ThemedText`;
  volume bars are flex-row `View`s with accent fill scaled to the max.
- PR badge: small accent `ThemedText` (`New PR`) beside the ticked set's
  summary; announced via `accessibilityRole="alert"` once per set.
- "Last:" line in `textSecondary` small type; omitted when no history.
- Errors inline in `danger` as established; busy/disable patterns unchanged.

## Testing and verification

- Extend `tests/database.test.ts`: history ordering (completed_at DESC,
  rowid DESC tiebreak) and exclusion of cancelled; bests math (1–12 gate
  is est-1RM-only, best weight counts any reps, ties don't badge,
  bodyweight PRs come from max reps at weight 0); volume trend shape
  (SUM over eligible sets, last 8 oldest-first); last-performance
  position-wise prefill mapping (extras fall back to the last set);
  prefill priority (actuals beat targets; targets beat blank).
- Run `npm test`, `tsc`, lint, Expo Doctor, Android bundle check, and a
  browser flow (complete a second session to see last-time + prefill,
  badge a PR set, open History + an exercise progress section, reload
  persistence); physical-device checks stay pending until the app is
  usable, per the user.

## Risks

- Estimated 1RM is an estimate (Brzycki degrades past ~10 reps; gated to
  ≤ 12) — presented as "est." everywhere, never as a prescription.
- Bests computed over completed sets only; unticked work never sets
  records, consistent with the schema's completed-set CHECK.

## Left to the builder

Exact bar rendering, date strings, PR badge copy variants, and internal
file layout — settled in the implementation plan.
