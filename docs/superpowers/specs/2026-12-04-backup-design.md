# IronLog Backup and Restore Design

## Intent

Your training data currently lives only in the on-device SQLite file: no
way out, no way back in. M8 makes it portable — a human-readable JSON
document you can save wherever you like and restore from later — without
new dependencies, cloud accounts, or schema changes. Export and import
both live in the Settings tab, which is still a static placeholder.

## Goals

- Export the full training library to a versioned JSON document:
  exercises (built-in and custom, including archived), routines with
  entries, workouts with exercises and sets.
- Share the export through the native share sheet (React Native core
  `Share`, no new dependency); on web, where `Share` is unavailable,
  present the JSON in a selectable field for manual copy.
- Import by pasting a previously exported document, with validation
  first, an explicit confirm screen showing counts, and a single-transaction
  replace on confirm.
- Import is blocked while a workout is active
  (`Finish or discard the current workout first.`), so an in-progress
  session can never be half-wiped.

## Non-goals

- Cloud sync, accounts, automatic or scheduled backups (nowhere to
  silently write files without new dependencies or a schema change).
- Selective restore, merge-instead-of-replace, CSV or other formats.
- File pickers, filenames, or direct file access (all need new native
  modules).
- Editing history, deleting workouts, body measurements (other milestones).

## Anti-goals

- Silent overwrite: import always confirms with counts first.
- Merge-on-import (duplicates everything on second restore; rejected in
  favor of replace).
- Raw SQLite or JSON errors reaching the user: every failure maps to a
  plain sentence naming what is wrong with the document.

## Constraints

Same global constraints as M3–M7: no new dependency, no schema or
migration change, bound parameters with repositories as the SQL boundary,
offline-first, dark theme + Android-first with working web target, never
reset or overwrite the user's database except through the explicit import
confirm, `tsc` + lint clean, no physical-device claims without device
evidence.

## Approaches

### Content: Share-sheet export + paste import — selected

Export via core `Share.share({ message, title })`; web falls back to a
selectable read-only field (long-press to copy). Import pastes that text
back into a multiline field. Rejected: export-only (a backup you cannot
restore is half a feature); file-based transfer via `expo-sharing` /
`expo-document-picker` (nicer UX, but new native modules — violates the
constraint every milestone so far has kept).

### Import semantics: validated full replace — selected

Parse and fully validate first; show counts per table on a confirm card;
on confirm, wipe routines, workouts, sets, and custom exercises, then
insert everything inside one transaction. Built-ins match by stable id
(`INSERT OR REPLACE` makes re-imports idempotent). Rejected: merge
(silently duplicates on every restore) and silent overwrite (destructive
without consent).

## Routes and screens

- Settings tab gains a `Backup` section (no new routes, no tab or root
  changes): `Export backup` button, `Import backup` button revealing a
  multiline paste field, then a confirm card (`Import this backup?` with
  per-table counts + `It will replace your current library, routines,
  and workout history.`) and Cancel/Import actions.
- Exported text is shown for copy on web only; on native the share sheet
  handles the handoff.
- Errors (bad JSON, wrong envelope, unsupported version, dangling
  exercise references) render inline in `danger`; success confirms with
  counts and navigates nowhere (stays in Settings).

## Data and refresh

- New `src/database/backup.ts`, the only SQL boundary for backup:
  `exportDatabase(db): Promise<BackupDocument>` (all six tables, ordered
  by position/creation for deterministic output; active workouts export
  as-is),
  `parseBackupDocument(text: string): BackupDocument` (throws the first
  friendly error found: bad JSON; wrong `format`; `version` missing,
  non-1, or newer than supported — newer versions say to update the app;
  tables not arrays; per-row required fields, types, enums (`status`,
  `set_type`), integers, finite non-negative numbers where the schema
  demands, `target_reps_min <= target_reps_max`,
  `completed_at >= started_at`; intra-doc duplicate ids and
  `UNIQUE(parent,position)` collisions; case-insensitive duplicate
  exercise names; dangling `exercise_id`/`routine_id`/`workout_id`
  references; at most one `active` workout — unknown extra keys and
  missing nullables are tolerated, `exportedAt` is ignored),
  `previewBackup(doc): { exercises, routines, routineExercises, workouts,
  workoutExercises, workoutSets }` (pure counts, no DB),
  `importBackup(db, doc): Promise<ImportSummary>` (order: parse →
  validate → block if a workout is active in the current database →
  confirm counts in UI → single `withTransactionAsync` doing explicit
  deletes in dependency order — sets, workout_exercises, workouts,
  routine_exercises, routines, exercises `WHERE is_custom = 1` (seeds are
  never deleted and never re-seeded on import; untouched local seeds
  survive a backup that lacks them) — then inserts dependency-first with
  original ids preserved: built-ins via `INSERT OR REPLACE` by stable id,
  everything else plain `INSERT`).
- Envelope: `{ format: 'ironlog-backup', version: 1, exportedAt: string,
  data: { exercises, routines, routineExercises, workouts,
  workoutExercises, workoutSets } }` with the exact row shapes the tables
  hold (snake_case, `archived_at` included for full fidelity).
- UI state is local to the Settings screen; lists elsewhere refresh on
  next focus via the existing patterns.

## UI decisions

- Reuse `Screen`, `Card`, `AppButton` variants, `AppTextInput`
  (`multiline`, tall, `textAlignVertical: 'top'` for paste/display).
- Copy states that the backup is a portable file the user keeps themselves;
  no cloud language anywhere.
- Validation and busy states mirror the M4/M5 form patterns (`busyRef`,
  disabled buttons, inline `danger` errors with `accessibilityRole`).

## Testing and verification

- Extend `tests/database.test.ts`: export→wipe→import round trip restores
  identical rows across all six tables (including archived flags and
  ordering); import rejects malformed JSON, wrong envelope/version, and
  dangling references without writing anything; built-in re-import does
  not duplicate and untouched seeds survive a backup that lacks them;
  import blocked while a workout is active; a doc with two active
  workouts is rejected; an active workout in the doc restores as active;
  empty database (migrated, unseeded) exports and re-imports cleanly
  without touching seeds.
- Run `npm test`, `tsc`, lint, Expo Doctor, Android bundle check, and a
  browser flow (export shows share/copy UI, paste round-trips a custom
  exercise + routine + completed workout, cancel leaves data untouched,
  duplicate import is stable); physical-device share-sheet behavior stays
  pending (share/copy UI is verified, the native sheet itself is not).

## Risks

- `Share.share` with very large libraries on low-end devices: personal
  training logs are kilobytes to low megabytes; accepted without chunking.
- Paste-to-import is clunkier than a file picker; accepted as the price of
  zero new dependencies, and the confirm screen makes it deliberate.
- Web `Share` absence is detected via `Platform.OS` + capability check,
  not user-agent sniffing; the copy fallback is always available.

## Left to the builder

Exact copy wording, field heights, and internal file layout — settled in
the implementation plan.
