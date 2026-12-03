import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { test } from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from '../src/database/migrations.ts';

const NOW = '2026-01-01T00:00:00.000Z';
const LATER = '2026-01-01T01:00:00.000Z';

function createTestDatabase() {
  const sqlite = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  const db = {
    execAsync: async (source: string) => {
      sqlite.exec(source);
    },
    getFirstAsync: async <T>(source: string, params: SQLInputValue[] = []): Promise<T | null> => {
      const row = sqlite.prepare(source).get(...params) as T | undefined;
      return row ?? null;
    },
    withTransactionAsync: async (operation: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try {
        await operation();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;

  return { db, sqlite };
}

function insertExercise(sqlite: DatabaseSync, id: string, name = id) {
  sqlite
    .prepare(
      `INSERT INTO exercises (
        id, name, muscle_group, equipment, movement_pattern, description,
        is_custom, created_at, updated_at, archived_at
      ) VALUES (?, ?, 'Chest', 'Barbell', 'Horizontal Push', NULL, 0, ?, ?, NULL)`,
    )
    .run(id, name, NOW, NOW);
}

function insertWorkout(
  sqlite: DatabaseSync,
  id: string,
  status: 'active' | 'completed' | 'cancelled',
) {
  sqlite
    .prepare(
      `INSERT INTO workouts (id, routine_id, name, started_at, completed_at, status, notes)
       VALUES (?, NULL, ?, ?, ?, ?, NULL)`,
    )
    .run(id, id, NOW, status === 'completed' ? LATER : null, status);
}

function insertWorkoutExercise(sqlite: DatabaseSync, exerciseId = 'ex_test') {
  sqlite
    .prepare(
      `INSERT INTO workout_exercises (id, workout_id, exercise_id, position, notes)
       VALUES ('we_test', 'workout_test', ?, 0, NULL)`,
    )
    .run(exerciseId);
}

function insertSet(
  sqlite: DatabaseSync,
  options: {
    id: string;
    position: number;
    weight: number | null;
    reps: number | null;
    rpe?: number | null;
    completed?: number;
  },
) {
  sqlite
    .prepare(
      `INSERT INTO workout_sets (
        id, workout_exercise_id, position, weight_kg, reps, rpe,
        set_type, is_completed, notes, created_at
      ) VALUES (?, 'we_test', ?, ?, ?, ?, 'working', ?, NULL, ?)`,
    )
    .run(
      options.id,
      options.position,
      options.weight,
      options.reps,
      options.rpe ?? null,
      options.completed ?? 1,
      NOW,
    );
}

test('migration creates the six core tables and is idempotent', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());

  await migrateDatabase(db);
  await migrateDatabase(db);

  const version = sqlite.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, 1);
  const tables = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((row) => (row as { name: string }).name);
  assert.deepEqual(tables, [
    'exercises',
    'routine_exercises',
    'routines',
    'workout_exercises',
    'workout_sets',
    'workouts',
  ]);
});

test('migration rejects a newer schema without changing its version', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  sqlite.exec('PRAGMA user_version = 99');

  await assert.rejects(migrateDatabase(db), /newer version of IronLog/);

  const version = sqlite.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, 99);
});

test('failed migration rolls back new tables and preserves existing rows', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  sqlite.exec("CREATE TABLE workouts (id TEXT PRIMARY KEY, name TEXT NOT NULL)");
  sqlite.prepare("INSERT INTO workouts (id, name) VALUES ('keep', 'Keep me')").run();

  await assert.rejects(migrateDatabase(db));

  const version = sqlite.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, 0);
  assert.equal(
    sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'routines'").get(),
    undefined,
  );
  const retained = sqlite.prepare('SELECT id, name FROM workouts').get() as {
    id: string;
    name: string;
  };
  assert.equal(retained.id, 'keep');
  assert.equal(retained.name, 'Keep me');
});

test('only one active workout is allowed', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  insertWorkout(sqlite, 'workout_active', 'active');

  assert.throws(() => insertWorkout(sqlite, 'workout_duplicate', 'active'), /UNIQUE constraint/);

  sqlite
    .prepare("UPDATE workouts SET status = 'completed', completed_at = ? WHERE id = 'workout_active'")
    .run(LATER);
  insertWorkout(sqlite, 'workout_next', 'active');
  const active = sqlite
    .prepare("SELECT COUNT(*) AS count FROM workouts WHERE status = 'active'")
    .get() as { count: number };
  assert.equal(active.count, 1);
});

test('set constraints allow drafts but reject invalid completed values', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  insertExercise(sqlite, 'ex_test');
  insertWorkout(sqlite, 'workout_test', 'active');
  insertWorkoutExercise(sqlite);

  insertSet(sqlite, { id: 'draft', position: 0, weight: null, reps: null, completed: 0 });

  const invalidSets = [
    { id: 'missing_reps', weight: 50, reps: null, rpe: null },
    { id: 'missing_weight', weight: null, reps: 10, rpe: null },
    { id: 'negative_weight', weight: -1, reps: 10, rpe: null },
    { id: 'zero_reps', weight: 50, reps: 0, rpe: null },
    { id: 'high_rpe', weight: 50, reps: 10, rpe: 11 },
  ];
  for (const [index, input] of invalidSets.entries()) {
    assert.throws(
      () => insertSet(sqlite, { ...input, position: index + 1 }),
      /CHECK constraint/,
      input.id,
    );
  }
});

test('foreign keys preserve referenced exercises but allow unreferenced deletion', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  insertExercise(sqlite, 'ex_test');
  insertWorkout(sqlite, 'workout_test', 'active');
  insertWorkoutExercise(sqlite);

  assert.throws(() => sqlite.prepare("DELETE FROM exercises WHERE id = 'ex_test'").run(), /FOREIGN KEY/);

  insertExercise(sqlite, 'ex_unreferenced');
  const result = sqlite.prepare("DELETE FROM exercises WHERE id = 'ex_unreferenced'").run();
  assert.equal(result.changes, 1);
});
