# IronLog SQLite Foundation Design

## Intent

Establish a safe, local-first SQLite foundation for every later IronLog feature. The database must survive restarts, migrate transactionally, seed the exercise library without duplicates, and preserve historical records. No workout or routine UI behaviour is added in this milestone.

## Goals

- Use the Expo SDK 58-compatible `expo-sqlite` package, included in Expo Go.
- Create the six core tables: exercises, routines, routine_exercises, workouts, workout_exercises, workout_sets.
- Enable WAL and foreign keys for the provider connection.
- Apply ordered migrations with `PRAGMA user_version` and transactions.
- Reject a database from a newer, unsupported schema version without modifying it.
- Seed all 21 brief-listed exercises idempotently with stable IDs.
- Add a typed exercise repository for listing, creating, editing custom exercises, and archiving.
- Initialize before screen consumers render, with visible loading and retryable error states.
- Test real migration and repository code against real SQLite without a new test framework.
- Keep Android, Expo Go, and the existing web target working.

## Non-goals

- No routines, workout sessions, history, progress, backup, AI, authentication, settings persistence, or exercise-management UI.
- No database reset, destructive migration, cloud sync, SQLCipher, ORM, Jest, or other new dependency beyond `expo-sqlite`.
- No empty repositories for future entities and no premature query/state-management framework.

## Approaches

### Stable SQLiteProvider plus small pure database modules — selected

A single provider owns `ironlog.db`; its `onInit` performs migration and seeding before descendants render. Migration, seed, and repository functions accept `SQLiteDatabase`, making them independent of React and straightforward to exercise with a small adapter in tests.

### Singleton connection managed by the root layout — rejected

A manually shared open promise and root loading effect would duplicate lifecycle handling that `SQLiteProvider` already provides and make connection ownership/retries harder to reason about.

### Jest with a mocked native module — rejected

Mocks would not prove SQL constraints, migration rollback, or seed behaviour. Node 24 provides `node:test`, TypeScript stripping, and `node:sqlite`, so real integration tests need no additional package.

## Schema decisions

### Common conventions

- IDs are stable `TEXT` values. Built-ins use `ex_<snake_case_name>`; custom exercises use `lower(hex(randomblob(16)))` from SQLite. Later entities can use stable IDs without a UUID dependency.
- Timestamps are required UTC ISO-8601 strings produced by TypeScript (`new Date().toISOString()`), except explicit session timestamps supplied by later workflows.
- Positions are zero-based integers with a unique constraint per parent.
- Boolean fields use integer `0`/`1` checks.
- User values always use bound parameters, never interpolated SQL.

### Tables and important rules

- `exercises`: unique case-insensitive nonblank name; required muscle group, equipment, and movement pattern; optional description/archive timestamp; `is_custom` check.
- `routines`: name, optional description, and timestamps. Names need not be unique so duplication remains possible later.
- `routine_exercises`: cascade from routine, restrict referenced exercise deletion, unique routine position, positive target sets, positive optional rep bounds, `min <= max`, nonnegative target weight/rest.
- `workouts`: nullable routine reference using `ON DELETE SET NULL`; `active`, `completed`, or `cancelled` status; completed sessions require `completed_at`; active sessions cannot have it; timestamps must be chronological.
- A partial unique index on `workouts(status) WHERE status = 'active'` permits only one active session.
- `workout_exercises`: cascade from workout, restrict exercise deletion, unique workout position.
- `workout_sets`: cascade from workout exercise, unique set position; `working` or `warmup`; nonnegative weight when present; positive reps when present; RPE 1–10 when present; completed sets require both weight and reps. In-progress sets may keep both null.
- SQLite affinity does not reject text or fractional values in `INTEGER` columns; workout repositories must validate numeric and integer values before writing.
- Indexes cover completed-workout chronology and exercise-specific progress lookups. Foreign-key relationships and parent/position uniqueness provide the other primary lookup indexes.

Archiving is the supported way to hide exercises. `ON DELETE RESTRICT` protects historical workout exercises. Routine deletion does not alter copied workout records.

## Initialization and errors

`initializeDatabase(db)` applies connection pragmas, migrates, then seeds. A small `DatabaseProvider` wraps the stable Expo provider and exposes a loading screen while initialization is pending and a startup-error screen with Try Again on failure. Retrying remounts the provider; it never deletes or recreates the database intentionally.

The web target uses Expo's documented Metro `wasm` asset and COOP/COEP middleware configuration. The dev server sends `Cross-Origin-Embedder-Policy: credentialless` and `Cross-Origin-Opener-Policy: same-origin`; production web hosting must send the same headers or the deployed build cannot use SQLite. No native directories are generated.

## Testing strategy

`npm test` runs `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/database.test.ts`. The root package stays CommonJS for Expo tooling; only Node's module-typeless performance warning is suppressed, while all other warnings remain visible. The test file is included in TypeScript and ESLint checks. A small adapter exposes the async Expo methods used by production modules while delegating to an in-memory `DatabaseSync`. Tests therefore execute actual production migrations, seeds, repositories, constraints, and transactions against SQLite rather than mocks.

Coverage includes:

- Empty migration to version 1 and all six tables.
- Rejection of a newer schema without changes.
- Rollback on a mid-migration failure while preserving pre-existing rows.
- One-active-workout, workout status/chronology, and set constraints.
- Routine `SET NULL`, workout cascade deletion, and historical exercise deletion restriction.
- Completed-set validation, negative weight, invalid reps/RPE, and nullable in-progress sets.
- Historical exercise deletion restriction.
- Seeding twice without duplicates.
- Custom exercise create/list/edit/archive, stable IDs, validation, and case-insensitive duplicate rejection.
- Static checks, Expo Doctor, Android bundling, and browser/native initialization.

Physical Android evidence for actual provider persistence and seed counts across restarts was confirmed by the user on 2026-12-03. Tests never touch the app's on-device database.
