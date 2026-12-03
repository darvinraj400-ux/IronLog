# IronLog SQLite Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a tested, migration-safe SQLite foundation with idempotent exercise seeding and a typed exercise repository, initialized before IronLog's screens render.

**Architecture:** One stable Expo `SQLiteProvider` owns `ironlog.db`. Pure async migration, seed, and repository functions accept `SQLiteDatabase`; Node's real in-memory SQLite exercises those same functions through a small test adapter. The app uses no ORM or global query-state framework.

**Tech Stack:** Expo SDK 58, `expo-sqlite` (~58.0.18 recommended by SDK docs), TypeScript, Node 24 `node:test` + `node:sqlite`, Expo Router, React Native.

**Spec:** `docs/superpowers/specs/2026-12-03-sqlite-foundation-design.md`

## Global Constraints

- Never reset, delete, or overwrite the user's database during development.
- Use bound parameters for every user value; enable foreign keys and write related records transactionally.
- Add no dependency other than `expo-sqlite`; use the existing Node runtime for tests.
- Do not implement routine/workout/history/progress/backup/AI behaviour or exercise-management screens.
- Keep the existing Expo SDK, Router, dark theme, five routes, and Expo Go compatibility.
- Preserve `.serena/` and generate no native project directories.

## Review Focus

- **Newer or damaged databases:** unsupported versions and failed migrations must not destroy or partially rewrite data; Task 1 adds rejection and rollback tests.
- **Repeated initialization:** app restarts must not duplicate built-ins or drift schema versions; Task 1 checks version idempotence and Task 2 seeds twice, with Task 4 device verification.
- **Historical references and active sessions:** referenced exercises must survive archiving and only one active workout may exist; Task 1 tests foreign keys and the partial unique index.
- **Invalid in-progress/completed sets:** blank drafts are allowed but completed sets need valid values; Task 1 tests the constraint boundary instead of silently substituting zero.
- **Real provider/platform differences:** a Node adapter cannot prove Expo's provider lifecycle or web/native SQLite packaging; Task 3 keeps loading/error handling visible and Task 4 verifies browser and Android initialization without claiming untested device persistence.

---

### Task 1: Dependency and transactional schema migrations

**Files:**
- Modify: `package.json` and `package-lock.json`
- Create: `src/database/migrations.ts`
- Create: `tests/database.test.ts`
- Create: `docs/superpowers/specs/2026-12-03-sqlite-foundation-design.md`
- Create: `docs/superpowers/plans/2026-12-03-sqlite-foundation.md`

**Interfaces:**
- Consumes: Expo `SQLiteDatabase` async `execAsync`, `getFirstAsync`, and `withTransactionAsync`; Node 24 `DatabaseSync` for tests.
- Produces: `migrateDatabase(db: SQLiteDatabase): Promise<void>` and `DATABASE_VERSION = 1`; the Node adapter used by later database tests.

- [x] **Step 1: Install only the approved native dependency and add the test command**

Run: `npx expo install expo-sqlite`
Expected: SDK-compatible `expo-sqlite` (~58.0.18) is added without an Expo upgrade.

Add package script `test: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/database.test.ts`. This suppresses only Node's intentional CommonJS-package/ES-module performance warning; all other warnings remain visible. Do not add Jest, tsx, or another test package.

- [x] **Step 2: Write failing migration and constraint tests**

Create the Node adapter and tests importing `migrateDatabase` from `../src/database/migrations.ts`. Test:
1. Empty migration sets `user_version = 1`, creates exactly the six specified tables, and a second call leaves version 1 unchanged.
2. `user_version = 99` rejects with the newer-version error and leaves version 99 unchanged.
3. A pre-existing conflicting `workouts` table causes rejection; rollback removes tables created earlier in the migration, preserves the conflicting table's row, and leaves `user_version = 0`.
4. Two active workouts reject, while a completed old workout and one new active workout are accepted.
5. A null-weight/null-reps incomplete set is accepted; completed sets missing weight or reps reject; negative weight, nonpositive reps, and out-of-range RPE reject.
6. Deleting an exercise referenced by `workout_exercises` rejects; deleting an unreferenced custom exercise succeeds.

Run: `npm test`
Expected: FAIL because `src/database/migrations.ts` does not exist; no production migration file yet.

- [x] **Step 3: Implement the initial schema and migration runner**

Create `DATABASE_VERSION = 1`, a static ordered migration list, and `migrateDatabase`. Apply WAL/foreign keys before the transaction, reject newer versions, run each newer migration inside `withTransactionAsync`, and set `user_version` inside the same transaction. Implement the exact schema rules and indexes in the spec; do not include preferences or future calculated-statistics tables.

- [x] **Step 4: Verify real SQL behaviour**

Run: `npm test`
Expected: all Task 1 tests PASS against `node:sqlite`.

Run: `npx tsc --noEmit`, `npx expo lint`, and `npx expo-doctor` sequentially.
Expected: TypeScript/ESLint PASS and Doctor 20/20 PASS.

- [x] **Step 5: Commit the schema foundation**

```bash
git add package.json package-lock.json src/database/migrations.ts tests/database.test.ts docs/superpowers/specs/2026-12-03-sqlite-foundation-design.md docs/superpowers/plans/2026-12-03-sqlite-foundation.md
git commit -m "feat: add transactional sqlite schema"
```

### Task 2: Idempotent exercise seed and repository

**Files:**
- Create: `src/database/seed-exercises.ts`
- Create: `src/database/exercise-repository.ts`
- Modify: `tests/database.test.ts`

**Interfaces:**
- Consumes: `migrateDatabase` and the Task 1 Node adapter/schema; extend the adapter with `runAsync` and `getAllAsync` for repository calls.
- Produces: `seedExercises(db): Promise<void>`; `listActiveExercises(db): Promise<Exercise[]>`; `createCustomExercise(db, input): Promise<Exercise>`; `updateCustomExercise(db, id, input): Promise<void>`; `archiveExercise(db, id): Promise<void>`.
- Types: `CustomExerciseInput = { name: string; muscleGroup: string; equipment: string; movementPattern: string; description?: string | null }`; `Exercise` adds `id`, `isCustom`, `createdAt`, `updatedAt`, and `archivedAt` to those fields.

- [x] **Step 1: Add failing seed and repository tests**

Append tests importing the two new modules. Test:
1. Seeding twice yields 21 distinct built-ins, including Bench Press and Plank, with no duplicates and `isCustom = false`.
2. Creating a valid custom exercise returns a 32-character stable ID and custom flag; active listing contains it.
3. Updating a custom exercise changes its fields; attempting to update a built-in rejects and leaves it unchanged.
4. Archiving removes an exercise from active listing while its row and `archived_at` remain.
5. Blank required fields reject without inserting a row.
6. A case-insensitive duplicate of Bench Press rejects with the duplicate-name message.

Run: `npm test`
Expected: FAIL because the seed/repository modules do not exist.

- [x] **Step 2: Implement transactional built-in seeding**

Create the 21 exercises named in the brief with stable `ex_` IDs, relevant muscle group/equipment/movement pattern, null optional descriptions, `is_custom = 0`, and UTC timestamps. Insert or ignore by stable ID inside one transaction; never update archive state or user-created rows during seeding.

- [x] **Step 3: Implement the typed exercise repository**

Use bound parameters and snake-case row mapping. Trim/validate required values; generate custom IDs with SQLite `randomblob`; use `INSERT ... RETURNING` for creation; restrict updates to unarchived custom rows; archive by setting `archived_at`; translate unique-name violations into `An exercise with this name already exists.` Check affected-row counts rather than silently succeeding.

- [x] **Step 4: Verify seed and repository behaviour**

Run: `npm test`, then `npx tsc --noEmit` and `npx expo lint` sequentially.
Expected: all database tests PASS; TypeScript and ESLint PASS.

- [x] **Step 5: Commit the exercise persistence layer**

```bash
git add src/database/seed-exercises.ts src/database/exercise-repository.ts tests/database.test.ts
git commit -m "feat: add local exercise persistence"
```

### Task 3: Provider initialization and user-visible failure handling

**Files:**
- Create: `src/database/initialize.ts`
- Create: `src/components/database-provider.tsx`
- Create: `metro.config.js`
- Modify: `src/app/_layout.tsx`
- Modify: `src/app/settings.tsx`

**Interfaces:**
- Consumes: `migrateDatabase`, `seedExercises`, and Expo `SQLiteProvider`.
- Produces: `initializeDatabase(db): Promise<void>` and `DatabaseProvider({ children }: PropsWithChildren)`; stable `onInit` that completes before tabs render.

- [x] **Step 1: Implement initialization and the provider gate**

Make `initializeDatabase` run migration then seed. Create `DatabaseProvider` with stable callbacks, a dark loading screen while `onInit` is pending, and a startup-error screen showing a clear message plus Try Again. Retry increments an attempt key to remount the provider without touching the database file.

- [x] **Step 2: Integrate the provider and web SQLite support**

Wrap `AppTabs` in `DatabaseProvider` inside the existing theme provider. Create the SDK 58 Metro config that extends Expo defaults, adds `wasm` assets, and sets `Cross-Origin-Embedder-Policy: credentialless` and `Cross-Origin-Opener-Policy: same-origin`. Update Settings to say SQLite storage is active on this device, not merely planned.

- [x] **Step 3: Verify integration statically**

Run: `npm test`, `npx tsc --noEmit`, `npx expo lint`, and `npx expo-doctor` sequentially.
Expected: all tests PASS, TypeScript/ESLint PASS, Doctor 20/20 PASS.

- [x] **Step 4: Commit provider initialization**

```bash
git add src/database/initialize.ts src/components/database-provider.tsx metro.config.js src/app/_layout.tsx src/app/settings.tsx
git commit -m "feat: initialize local database at startup"
```

### Task 4: Verify platform startup and repository scope

**Files:**
- Modify only to fix a root-caused verification failure in Tasks 1–3.

**Interfaces:**
- Consumes: the completed database foundation and existing Expo scripts.
- Produces: recorded verification evidence and a short physical-device persistence checklist.

- [x] **Step 1: Run the full available suite**

Run: `npm test`, `npx tsc --noEmit`, `npx expo lint`, and `npx expo-doctor` sequentially.
Expected: all database tests PASS, TypeScript/ESLint PASS, Doctor 20/20 PASS.

- [x] **Step 2: Verify Android bundling and browser initialization**

Start `npx expo start --offline`, confirm `packager-status:running`, and request the Android entry bundle. Expected: HTTP 200 without Metro errors. Open `/` in Chromium, confirm the loading gate resolves to Home with zero browser console errors, then stop only the test server.

- [x] **Step 3: Verify repository scope**

Run: `git status --short` and inspect the diff since Task 1's base.
Expected: only the approved SQLite dependency/config/source/tests/docs; no native folders, deleted user files, or workout database files committed.

- [ ] **Step 4: Complete or hand off physical persistence verification**

On the phone, open IronLog twice and confirm normal startup with no storage error or duplicate exercise seed. If available, use Expo CLI Shift+M → Open expo-sqlite to verify 21 exercise rows. Record device evidence or mark this explicitly pending; never reset the database to make the check easier.

## Verification Record (2026-12-03)

- `npm test`: 14/14 pass against real in-memory SQLite.
- `npx tsc --noEmit`: pass; the test file is included in typechecking.
- `npx expo lint`: pass; the test file is linted.
- `npx expo-doctor`: 20/20 checks pass.
- Android entry bundle: HTTP 200, 8,864,644 bytes, 1,825 modules, no Metro errors.
- Web `/`: loading gate resolved to Home; Settings shows the active SQLite copy; `crossOriginIsolated=true`; SharedArrayBuffer and OPFS available; 0 console errors or warnings.
- Repository scope: diff since `43f938e` contains only approved SQLite dependency/config/source/tests/docs; no native folders or database files; `.serena/` remains untracked.
- Physical Android persistence across restarts: **pending user device verification** — open IronLog twice and confirm no storage error or duplicate seed; optionally use Expo CLI `Shift+M` → **Open expo-sqlite** to confirm 21 exercise rows.
