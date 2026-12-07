/// <reference types="node" />
import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { test } from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from '../src/database/migrations.ts';
import {
  archiveExercise,
  createCustomExercise,
  getExerciseById,
  listActiveExercises,
  updateCustomExercise,
  type CustomExerciseInput,
} from '../src/database/exercise-repository.ts';
import {
  createRoutine,
  deleteRoutine,
  getRoutineById,
  listRoutines,
  updateRoutine,
  type RoutineInput,
} from '../src/database/routine-repository.ts';
import {
  addGoal,
  listGoals,
  removeGoal,
} from '../src/database/goals-repository.ts';
import {
  describeBests,
  est1RM,
  isPersonalRecord,
} from '../src/database/personal-records.ts';
import {
  exportDatabase,
  importBackup,
  parseBackupDocument,
  previewBackup,
  type BackupDocument,
} from '../src/database/backup.ts';
import {
  addWorkoutExercise,
  addWorkoutSet,
  cancelWorkout,
  completeSet,
  finishWorkout,
  getActiveWorkout,
  getExerciseBests,
  getExerciseVolumeTrend,
  getLastPerformance,
  getWorkoutById,
  listExerciseHistory,
  listRecent,
  removeWorkoutExercise,
  removeWorkoutSet,
  saveSetValues,
  startEmptyWorkout,
  startWorkoutFromRoutine,
  uncompleteSet,
  type ExerciseBests,
} from '../src/database/workout-repository.ts';
import { seedExercises } from '../src/database/seed-exercises.ts';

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
    getAllAsync: async <T>(source: string, params: SQLInputValue[] = []): Promise<T[]> => {
      return sqlite.prepare(source).all(...params) as T[];
    },
    runAsync: async (source: string, params: SQLInputValue[] = []) => {
      const result = sqlite.prepare(source).run(...params);
      return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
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
  overrides: { startedAt?: string; completedAt?: string | null } = {},
) {
  const startedAt = overrides.startedAt ?? NOW;
  const defaultCompletedAt = status === 'completed' ? LATER : null;
  const completedAt =
    overrides.completedAt === undefined ? defaultCompletedAt : overrides.completedAt;
  sqlite
    .prepare(
      `INSERT INTO workouts (id, routine_id, name, started_at, completed_at, status, notes)
       VALUES (?, NULL, ?, ?, ?, ?, NULL)`,
    )
    .run(id, id, startedAt, completedAt, status);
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

test('migration creates the core tables and is idempotent', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());

  await migrateDatabase(db);
  await migrateDatabase(db);

  const version = sqlite.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, 2);
  const tables = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((row) => (row as { name: string }).name);
  assert.deepEqual(tables, [
    'exercises',
    'goals',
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

test('workout lifecycle constraints reject invalid status and timestamps', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);

  assert.throws(
    () => insertWorkout(sqlite, 'completed_without_time', 'completed', { completedAt: null }),
    /CHECK constraint/,
  );
  assert.throws(
    () => insertWorkout(sqlite, 'active_with_time', 'active', { completedAt: LATER }),
    /CHECK constraint/,
  );
  assert.throws(
    () =>
      insertWorkout(sqlite, 'completed_before_start', 'completed', {
        startedAt: LATER,
        completedAt: NOW,
      }),
    /CHECK constraint/,
  );

  insertWorkout(sqlite, 'cancelled_open', 'cancelled', { completedAt: null });
  insertWorkout(sqlite, 'cancelled_closed', 'cancelled', { completedAt: LATER });
  const cancelled = sqlite
    .prepare("SELECT COUNT(*) AS count FROM workouts WHERE status = 'cancelled'")
    .get() as { count: number };
  assert.equal(cancelled.count, 2);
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

test('routine deletion nulls workout references and workout deletion cascades', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  insertExercise(sqlite, 'ex_test');
  sqlite
    .prepare(
      `INSERT INTO routines (id, name, description, created_at, updated_at)
       VALUES ('routine_test', 'Test Routine', NULL, ?, ?)`,
    )
    .run(NOW, NOW);
  sqlite
    .prepare(
      `INSERT INTO routine_exercises (
        id, routine_id, exercise_id, position, target_sets
      ) VALUES ('re_test', 'routine_test', 'ex_test', 0, 3)`,
    )
    .run();
  sqlite
    .prepare(
      `INSERT INTO workouts (id, routine_id, name, started_at, completed_at, status, notes)
       VALUES ('workout_test', 'routine_test', 'Test Workout', ?, NULL, 'active', NULL)`,
    )
    .run(NOW);
  insertWorkoutExercise(sqlite);
  insertSet(sqlite, { id: 'set_test', position: 0, weight: 50, reps: 10 });

  sqlite.prepare("DELETE FROM routines WHERE id = 'routine_test'").run();

  const routineExercises = sqlite
    .prepare('SELECT COUNT(*) AS count FROM routine_exercises')
    .get() as { count: number };
  const workout = sqlite
    .prepare("SELECT routine_id FROM workouts WHERE id = 'workout_test'")
    .get() as { routine_id: string | null };
  assert.equal(routineExercises.count, 0);
  assert.equal(workout.routine_id, null);

  sqlite.prepare("DELETE FROM workouts WHERE id = 'workout_test'").run();

  const workoutExercises = sqlite
    .prepare('SELECT COUNT(*) AS count FROM workout_exercises')
    .get() as { count: number };
  const sets = sqlite.prepare('SELECT COUNT(*) AS count FROM workout_sets').get() as {
    count: number;
  };
  assert.equal(workoutExercises.count, 0);
  assert.equal(sets.count, 0);
});

function customInput(name = 'Custom Test Press'): CustomExerciseInput {
  return {
    name,
    muscleGroup: 'Chest',
    equipment: 'Dumbbell',
    movementPattern: 'Horizontal Push',
    description: null,
  };
}

test('seeding twice keeps 21 unique built-in exercises', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);

  await seedExercises(db);
  await seedExercises(db);

  const exercises = await listActiveExercises(db);
  assert.equal(exercises.length, 21);
  assert.equal(new Set(exercises.map((exercise) => exercise.id)).size, 21);
  assert.equal(new Set(exercises.map((exercise) => exercise.name.toLowerCase())).size, 21);
  assert.ok(exercises.every((exercise) => !exercise.isCustom));
  assert.ok(exercises.some((exercise) => exercise.name === 'Bench Press'));
  assert.ok(exercises.some((exercise) => exercise.name === 'Plank'));
});

test('custom exercise creation returns a stable ID and appears in active listing', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  const created = await createCustomExercise(db, customInput('  Custom Test Press  '));

  assert.match(created.id, /^[0-9a-f]{32}$/);
  assert.equal(created.name, 'Custom Test Press');
  assert.equal(created.isCustom, true);
  assert.equal(created.createdAt, created.updatedAt);
  const active = await listActiveExercises(db);
  assert.ok(active.some((exercise) => exercise.id === created.id));
});

test('repository updates custom exercises but rejects built-in edits', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const created = await createCustomExercise(db, customInput());

  await updateCustomExercise(db, created.id, {
    ...customInput('Updated Test Press'),
    description: 'Updated instructions',
  });

  const active = await listActiveExercises(db);
  const updated = active.find((exercise) => exercise.id === created.id);
  assert.equal(updated?.name, 'Updated Test Press');
  assert.equal(updated?.description, 'Updated instructions');
  await updateCustomExercise(db, created.id, customInput('Updated Test Press'));
  await assert.rejects(
    updateCustomExercise(db, created.id, customInput('bench press')),
    /An exercise with this name already exists/,
  );
  await assert.rejects(
    updateCustomExercise(db, 'ex_bench_press', customInput('Renamed Built-In')),
    /Custom exercise not found or already archived/,
  );
  const builtIn = sqlite
    .prepare("SELECT name FROM exercises WHERE id = 'ex_bench_press'")
    .get() as { name: string };
  assert.equal(builtIn.name, 'Bench Press');
});

test('archiving hides an exercise without deleting its record', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const created = await createCustomExercise(db, customInput());

  await archiveExercise(db, created.id);

  const active = await listActiveExercises(db);
  assert.ok(!active.some((exercise) => exercise.id === created.id));
  const archived = sqlite
    .prepare('SELECT archived_at FROM exercises WHERE id = ?')
    .get(created.id) as { archived_at: string | null };
  assert.equal(typeof archived.archived_at, 'string');
  await assert.rejects(archiveExercise(db, created.id), /Custom exercise not found or already archived/);
});

test('blank required exercise fields reject without inserting a row', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  await assert.rejects(createCustomExercise(db, customInput('   ')), /required/);

  const count = sqlite.prepare('SELECT COUNT(*) AS count FROM exercises').get() as { count: number };
  assert.equal(count.count, 21);
});

test('exercise names reject case-insensitive duplicates', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  await assert.rejects(
    createCustomExercise(db, customInput('bench press')),
    /An exercise with this name already exists/,
  );
});

test('getExerciseById returns only active exercises', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const created = await createCustomExercise(db, customInput());

  const found = await getExerciseById(db, created.id);
  assert.equal(found?.id, created.id);
  assert.equal(found?.name, 'Custom Test Press');
  assert.equal(await getExerciseById(db, 'missing'), null);

  await archiveExercise(db, created.id);
  assert.equal(await getExerciseById(db, created.id), null);
});

test('archiving built-in exercises is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  await assert.rejects(
    archiveExercise(db, 'ex_bench_press'),
    /Custom exercise not found or already archived/,
  );

  const row = sqlite
    .prepare('SELECT archived_at FROM exercises WHERE id = ?')
    .get('ex_bench_press') as { archived_at: string | null };
  assert.equal(row.archived_at, null);
  const active = await listActiveExercises(db);
  assert.ok(active.some((exercise) => exercise.id === 'ex_bench_press'));
});

test('getExerciseById returns built-in exercises', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  const found = await getExerciseById(db, 'ex_bench_press');
  assert.equal(found?.name, 'Bench Press');
  assert.equal(found?.isCustom, false);
});

test('exercise names reject duplicates differing by case and spaces', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  await assert.rejects(
    createCustomExercise(db, customInput('  BENCH PRESS  ')),
    /An exercise with this name already exists/,
  );
});

test('updating with blank fields rejects without changing the row', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const created = await createCustomExercise(db, customInput());

  await assert.rejects(updateCustomExercise(db, created.id, customInput('   ')), /required/);

  const found = await getExerciseById(db, created.id);
  assert.equal(found?.name, 'Custom Test Press');
});

test('updating an exercise to its own name with different case succeeds', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const created = await createCustomExercise(db, customInput());

  await updateCustomExercise(db, created.id, customInput('CUSTOM TEST PRESS'));

  const found = await getExerciseById(db, created.id);
  assert.equal(found?.name, 'CUSTOM TEST PRESS');
});

test('duplicate insert reports the friendly error when the pre-check races', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  let reads = 0;
  const racingDb = {
    ...db,
    getFirstAsync: async <T>(): Promise<T | null> => {
      reads += 1;
      if (reads === 1) return null;
      if (reads === 2) throw new Error('Error finalizing statement');
      return { id: 'ex_bench_press' } as T;
    },
  } as unknown as SQLiteDatabase;

  await assert.rejects(
    createCustomExercise(racingDb, customInput('Bench Press')),
    /An exercise with this name already exists/,
  );
});

function routineInput(name = 'Test Routine', exerciseIds: string[]): RoutineInput {
  return {
    name,
    description: null,
    entries: exerciseIds.map((exerciseId) => ({ exerciseId, targetSets: 3 })),
  };
}

test('routine creation returns ordered entries and list summaries', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const first = await createCustomExercise(db, customInput('Routine Press A'));
  const second = await createCustomExercise(db, customInput('Routine Press B'));

  const created = await createRoutine(db, {
    name: '  Push Day  ',
    description: '  Chest focus  ',
    entries: [
      { exerciseId: first.id, targetSets: 4 },
      {
        exerciseId: second.id,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 12,
        targetWeightKg: 80,
        restSeconds: 180,
        notes: '  Pause at chest  ',
      },
    ],
  });

  assert.equal(created.name, 'Push Day');
  assert.equal(created.description, 'Chest focus');
  assert.equal(created.entries.length, 2);
  assert.equal(created.entries[0].exerciseId, first.id);
  assert.equal(created.entries[0].position, 0);
  assert.equal(created.entries[0].targetSets, 4);
  assert.equal(created.entries[1].exerciseId, second.id);
  assert.equal(created.entries[1].position, 1);
  assert.equal(created.entries[1].targetRepsMin, 8);
  assert.equal(created.entries[1].targetRepsMax, 12);
  assert.equal(created.entries[1].targetWeightKg, 80);
  assert.equal(created.entries[1].restSeconds, 180);
  assert.equal(created.entries[1].notes, 'Pause at chest');
  assert.equal(created.entries[1].exerciseArchived, false);

  const summaries = await listRoutines(db);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].id, created.id);
  assert.equal(summaries[0].exerciseCount, 2);
  assert.equal(summaries[0].totalSets, 7);
});

test('getRoutineById returns null for a missing id', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  assert.equal(await getRoutineById(db, 'missing'), null);
});

test('duplicate routine names are allowed', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  const first = await createRoutine(db, routineInput('Leg Day', [exercise.id]));
  const second = await createRoutine(db, routineInput('Leg Day', [exercise.id]));

  assert.notEqual(first.id, second.id);
  assert.equal((await listRoutines(db)).length, 2);
});

test('the same exercise may appear twice in one routine', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  const created = await createRoutine(db, routineInput('Warmup Plus', [exercise.id, exercise.id]));

  assert.equal(created.entries.length, 2);
  assert.equal(created.entries[0].exerciseId, exercise.id);
  assert.equal(created.entries[1].exerciseId, exercise.id);
  assert.equal(created.entries[1].position, 1);
});

test('archived exercise entry loads with marker', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const created = await createRoutine(db, routineInput('Keeps Going', [exercise.id]));

  await archiveExercise(db, exercise.id);
  const found = await getRoutineById(db, created.id);

  assert.equal(found?.entries.length, 1);
  assert.equal(found?.entries[0].exerciseId, exercise.id);
  assert.equal(found?.entries[0].exerciseName, 'Custom Test Press');
  assert.equal(found?.entries[0].exerciseArchived, true);
});

test('blank routine names reject without inserting a row', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  await assert.rejects(
    createRoutine(db, routineInput('   ', [exercise.id])),
    /Routine name is required/,
  );
  assert.equal((await listRoutines(db)).length, 0);
});

test('routines with zero entries are rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  await assert.rejects(
    createRoutine(db, { name: 'Empty', entries: [] }),
    /at least one exercise/,
  );
  assert.equal((await listRoutines(db)).length, 0);
});

test('routine update replaces entries and reorders', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const first = await createCustomExercise(db, customInput('Routine Press A'));
  const second = await createCustomExercise(db, customInput('Routine Press B'));
  const third = await createCustomExercise(db, customInput('Routine Press C'));
  const created = await createRoutine(db, routineInput('Reorder Me', [first.id, second.id]));
  const before = created.updatedAt;

  await updateRoutine(db, created.id, {
    name: 'Reordered',
    description: 'new notes',
    entries: [
      { exerciseId: second.id, targetSets: 5, targetRepsMin: 5, targetRepsMax: 5 },
      { exerciseId: first.id, targetSets: 3 },
      { exerciseId: third.id, targetSets: 4 },
    ],
  });

  const found = await getRoutineById(db, created.id);
  assert.equal(found?.name, 'Reordered');
  assert.equal(found?.description, 'new notes');
  assert.equal(found?.entries.length, 3);
  assert.equal(found?.entries[0].exerciseId, second.id);
  assert.equal(found?.entries[0].position, 0);
  assert.equal(found?.entries[0].targetSets, 5);
  assert.equal(found?.entries[1].exerciseId, first.id);
  assert.equal(found?.entries[2].exerciseId, third.id);
  assert.ok((found?.updatedAt ?? '') >= before);
  assert.equal((await listRoutines(db)).length, 1);
});

test('updating a missing routine is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  await assert.rejects(
    updateRoutine(db, 'missing', routineInput('Ghost', [exercise.id])),
    /Routine not found/,
  );
});

test('updating with zero entries rejects without changing the routine', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const created = await createRoutine(db, routineInput('Stays Put', [exercise.id]));

  await assert.rejects(
    updateRoutine(db, created.id, { name: 'Emptied', entries: [] }),
    /at least one exercise/,
  );

  const found = await getRoutineById(db, created.id);
  assert.equal(found?.name, 'Stays Put');
  assert.equal(found?.entries.length, 1);
});

test('routine deletion cascades entries and nulls workout references', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const created = await createRoutine(db, routineInput('Doomed', [exercise.id]));
  sqlite
    .prepare(
      `INSERT INTO workouts (id, routine_id, name, started_at, completed_at, status, notes)
       VALUES ('w_routine', ?, 'Test Workout', ?, NULL, 'active', NULL)`,
    )
    .run(created.id, NOW);

  await deleteRoutine(db, created.id);

  assert.equal(await getRoutineById(db, created.id), null);
  assert.equal((await listRoutines(db)).length, 0);
  const entries = sqlite
    .prepare('SELECT COUNT(*) AS count FROM routine_exercises WHERE routine_id = ?')
    .get(created.id) as { count: number };
  assert.equal(entries.count, 0);
  const workout = sqlite
    .prepare('SELECT routine_id FROM workouts WHERE id = ?')
    .get('w_routine') as { routine_id: string | null };
  assert.equal(workout.routine_id, null);
});

test('deleting a missing routine is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  await assert.rejects(deleteRoutine(db, 'missing'), /Routine not found/);
});

test('non-positive target sets are rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  await assert.rejects(
    createRoutine(db, {
      name: 'Zero Sets',
      entries: [{ exerciseId: exercise.id, targetSets: 0 }],
    }),
    /at least 1/,
  );
  assert.equal((await listRoutines(db)).length, 0);
});

test('rep minimum above maximum is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  await assert.rejects(
    createRoutine(db, {
      name: 'Bad Range',
      entries: [{ exerciseId: exercise.id, targetSets: 3, targetRepsMin: 10, targetRepsMax: 8 }],
    }),
    /cannot exceed maximum/,
  );
  assert.equal((await listRoutines(db)).length, 0);
});

test('fractional target sets are rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  await assert.rejects(
    createRoutine(db, {
      name: 'Fractional',
      entries: [{ exerciseId: exercise.id, targetSets: 2.5 }],
    }),
    /whole number/,
  );
  assert.equal((await listRoutines(db)).length, 0);
});

test('zero minimum reps are rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  await assert.rejects(
    createRoutine(db, {
      name: 'Zero Reps',
      entries: [{ exerciseId: exercise.id, targetSets: 3, targetRepsMin: 0 }],
    }),
    /whole numbers of at least 1/,
  );
  assert.equal((await listRoutines(db)).length, 0);
});

test('negative target weight is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  await assert.rejects(
    createRoutine(db, {
      name: 'Negative Weight',
      entries: [{ exerciseId: exercise.id, targetSets: 3, targetWeightKg: -20 }],
    }),
    /valid numbers/,
  );
  assert.equal((await listRoutines(db)).length, 0);
});

test('unknown exercises are rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  await assert.rejects(
    createRoutine(db, routineInput('Ghost Exercise', ['missing'])),
    /Exercise not found/,
  );
  assert.equal((await listRoutines(db)).length, 0);
});

function workoutRoutineInput(name: string, exerciseId: string): RoutineInput {
  return {
    name,
    description: null,
    entries: [
      {
        exerciseId,
        targetSets: 3,
        targetRepsMin: 6,
        targetRepsMax: 10,
        targetWeightKg: 80,
        restSeconds: 180,
        notes: 'Cues',
      },
    ],
  };
}

test('no active workout initially', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  assert.equal(await getActiveWorkout(db), null);
  assert.equal((await listRecent(db)).length, 0);
});

test('empty start creates an active workout with an auto name', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  const created = await startEmptyWorkout(db);

  assert.equal(created.status, 'active');
  assert.match(created.name, /^Workout /);
  assert.equal(created.routineId, null);
  assert.equal((await getActiveWorkout(db))?.id, created.id);
});

test('routine start prefills sets from targets', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, workoutRoutineInput('Push Day', exercise.id));

  const created = await startWorkoutFromRoutine(db, routine.id);

  assert.equal(created.name, 'Push Day');
  assert.equal(created.routineId, routine.id);
  assert.equal(created.status, 'active');
  assert.equal(created.exercises.length, 1);
  const entry = created.exercises[0];
  assert.equal(entry?.exerciseId, exercise.id);
  assert.equal(entry?.notes, 'Cues');
  assert.equal(entry?.restSeconds, 180);
  assert.equal(entry?.sets.length, 3);
  assert.ok(entry?.sets.every((set) => !set.isCompleted));
  assert.ok(entry?.sets.every((set) => set.reps === 6));
  assert.ok(entry?.sets.every((set) => set.weightKg === 80));
  assert.deepEqual(
    entry?.sets.map((set) => set.position),
    [0, 1, 2],
  );
});

test('second active start is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, routineInput('Leg Day', [exercise.id]));
  await startEmptyWorkout(db);

  await assert.rejects(startEmptyWorkout(db), /Finish or discard/);
  await assert.rejects(startWorkoutFromRoutine(db, routine.id), /Finish or discard/);
  assert.equal((await listRecent(db)).length, 0);
  assert.ok((await getActiveWorkout(db))?.name.startsWith('Workout '));
});

test('missing routine start is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  await assert.rejects(startWorkoutFromRoutine(db, 'missing'), /Routine not found/);
  assert.equal(await getActiveWorkout(db), null);
});

test('bodyweight exercises prefill zero weight', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, {
    ...customInput('Bodyweight Press'),
    equipment: 'Bodyweight',
  });
  const routine = await createRoutine(db, routineInput('Bodyweight Day', [exercise.id]));

  const created = await startWorkoutFromRoutine(db, routine.id);

  assert.equal(created.exercises[0]?.sets.length, 3);
  assert.ok(created.exercises[0]?.sets.every((set) => set.weightKg === 0));
  assert.ok(created.exercises[0]?.sets.every((set) => set.reps === null));
  assert.ok(created.exercises[0]?.sets.every((set) => !set.isCompleted));
});

test('getWorkoutById returns null for a missing id', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  assert.equal(await getWorkoutById(db, 'missing'), null);
});

async function startSingleSetWorkout(db: SQLiteDatabase) {
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, {
    name: 'Single',
    description: null,
    entries: [{ exerciseId: exercise.id, targetSets: 1 }],
  });
  const workout = await startWorkoutFromRoutine(db, routine.id);
  const setId = workout.exercises[0]?.sets[0]?.id ?? '';
  const exerciseId = workout.exercises[0]?.id ?? '';
  return { workout, setId, workoutExerciseId: exerciseId };
}

async function completeAllSets(db: SQLiteDatabase): Promise<void> {
  const workout = await getActiveWorkout(db);
  assert.ok(workout);
  for (const entry of workout.exercises) {
    for (const set of entry.sets) {
      await completeSet(db, set.id, {
        weightKg: set.weightKg ?? 0,
        reps: set.reps ?? 1,
      });
    }
  }
}

test('analytics ignore unticked sets', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const extra = await createCustomExercise(db, customInput('Second Press'));
  const routine = await createRoutine(db, {
    name: 'Two Set Day',
    description: null,
    entries: [
      { exerciseId: exercise.id, targetSets: 1 },
      { exerciseId: extra.id, targetSets: 1 },
    ],
  });
  const workout = await startWorkoutFromRoutine(db, routine.id);
  const firstId = workout.exercises[0]?.sets[0]?.id ?? '';
  await completeSet(db, firstId, { weightKg: 80, reps: 6 });

  const otherBests = await getExerciseBests(db, extra.id);
  assert.equal(otherBests.bestWeight, null);
  const trend = await getExerciseVolumeTrend(db, exercise.id);
  assert.equal(trend.length, 0);
  await finishWorkout(db, workout.id);
  const bests = await getExerciseBests(db, exercise.id);
  assert.equal(bests.bestWeight, 80);
  assert.equal(bests.bestBodyweightReps, null);
  const finished = await getWorkoutById(db, workout.id);
  assert.equal(finished?.status, 'completed');
  const trendAfter = await getExerciseVolumeTrend(db, exercise.id);
  assert.equal(trendAfter.length, 1);
  assert.equal(trendAfter[0]?.volume, 480);
  const last = await getLastPerformance(db, exercise.id);
  assert.equal(last?.sets.length, 1);
  assert.equal(last?.sets[0]?.weightKg, 80);
  assert.equal(last?.sets[0]?.reps, 6);
  const history = await listExerciseHistory(db, exercise.id, 10);
  assert.equal(history.length, 1);
  assert.equal(history[0]?.workoutName, 'Two Set Day');
});

test('cancelled workouts are excluded', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, workoutRoutineInput('Keep Me', exercise.id));
  const cancelledRoutine = await createRoutine(db, routineInput('Drop Me', [exercise.id]));

  const kept = await startWorkoutFromRoutine(db, routine.id);
  await completeSet(db, kept.exercises[0]?.sets[0]?.id ?? '', { weightKg: 50, reps: 5 });
  await finishWorkout(db, kept.id);

  const dropped = await startWorkoutFromRoutine(db, cancelledRoutine.id);
  await completeSet(db, dropped.exercises[0]?.sets[0]?.id ?? '', { weightKg: 200, reps: 3 });
  await cancelWorkout(db, dropped.id);

  assert.equal((await listRecent(db)).length, 1);
  const history = await listExerciseHistory(db, exercise.id, 10);
  assert.equal(history.length, 1);
  assert.ok(history.every((row) => row.workoutName === 'Keep Me'));
  const trend = await getExerciseVolumeTrend(db, exercise.id);
  assert.equal(trend.length, 1);
  const bests = await getExerciseBests(db, exercise.id);
  assert.equal(bests.bestWeight, 50);
});

test('bests math gates reps and ignores nulls', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, workoutRoutineInput('Heavy Day', exercise.id));
  const workout = await startWorkoutFromRoutine(db, routine.id);
  for (const set of workout.exercises[0]?.sets ?? []) {
    await saveSetValues(db, set.id, { weightKg: null, reps: null });
  }
  await completeSet(db, workout.exercises[0]?.sets[0]?.id ?? '', { weightKg: 100, reps: 20 });
  await finishWorkout(db, workout.id);

  const bests = await getExerciseBests(db, exercise.id);
  assert.equal(bests.bestWeight, 100);
  assert.equal(bests.bestEst1RM, null);
  assert.equal(isPersonalRecord(100, 20, bests), null);
  assert.equal(isPersonalRecord(101, 20, bests), 'weight');
  assert.equal(isPersonalRecord(null, 8, bests), null);
});

test('first set never badges', async (t) => {
  assert.equal(est1RM(100, 5), 112.5);
  assert.equal(est1RM(100, 0), null);
  assert.equal(est1RM(100, 13), null);
  assert.equal(
    isPersonalRecord(80, 6, { bestWeight: null, bestEst1RM: null, bestBodyweightReps: null }),
    null,
  );
});

test('bests summaries describe the right records', async (t) => {
  assert.deepEqual(describeBests({ bestWeight: 100, bestEst1RM: 112.5, bestBodyweightReps: null }), [
    'Best: 100 kg',
    'est 1RM 112.5 kg',
  ]);
  assert.deepEqual(describeBests({ bestWeight: null, bestEst1RM: null, bestBodyweightReps: null }), []);
  assert.deepEqual(describeBests({ bestWeight: 0, bestEst1RM: 0, bestBodyweightReps: 15 }), [
    'Best BW: 15 reps',
  ]);
  assert.deepEqual(describeBests({ bestWeight: 0, bestEst1RM: null, bestBodyweightReps: 12 }), [
    'Best BW: 12 reps',
  ]);
});

test('ties do not badge', async (t) => {
  const bests: ExerciseBests = { bestWeight: 100, bestEst1RM: 112.5, bestBodyweightReps: 10 };
  assert.equal(isPersonalRecord(100, 5, bests), null);
  assert.equal(isPersonalRecord(100.5, 5, bests), 'weight');
  assert.equal(isPersonalRecord(90, 5, { bestWeight: 100, bestEst1RM: 100, bestBodyweightReps: null }), 'strength');
  assert.equal(isPersonalRecord(0, 10, bests), null);
  assert.equal(isPersonalRecord(0, 11, bests), 'reps');
});

test('bodyweight PRs come from reps', async (t) => {
  const bests: ExerciseBests = { bestWeight: null, bestEst1RM: null, bestBodyweightReps: 12 };
  assert.equal(isPersonalRecord(0, 15, bests), 'reps');
  assert.equal(isPersonalRecord(0, 12, bests), null);
  assert.equal(isPersonalRecord(0, 15, { bestWeight: 200, bestEst1RM: 250, bestBodyweightReps: 12 }), 'reps');
});

test('history orders newest first with limit', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  for (const name of ['First Round', 'Second Round']) {
    const routine = await createRoutine(db, routineInput(name, [exercise.id]));
    const workout = await startWorkoutFromRoutine(db, routine.id);
    await completeSet(db, workout.exercises[0]?.sets[0]?.id ?? '', { weightKg: 60, reps: 8 });
    await finishWorkout(db, workout.id);
  }

  const history = await listExerciseHistory(db, exercise.id, 10);
  assert.equal(history.length, 2);
  assert.equal(history[0]?.workoutName, 'Second Round');
  assert.equal(history[1]?.workoutName, 'First Round');
  const limited = await listExerciseHistory(db, exercise.id, 1);
  assert.equal(limited.length, 1);
  assert.equal(limited[0]?.workoutName, 'Second Round');
});

test('history breaks completed_at ties deterministically', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  const first = await startWorkoutFromRoutine(db, (await createRoutine(db, routineInput('Tie A', [exercise.id]))).id);
  await completeSet(db, first.exercises[0]?.sets[0]?.id ?? '', { weightKg: 60, reps: 8 });
  await finishWorkout(db, first.id);
  const second = await startWorkoutFromRoutine(db, (await createRoutine(db, routineInput('Tie B', [exercise.id]))).id);
  await completeSet(db, second.exercises[0]?.sets[0]?.id ?? '', { weightKg: 60, reps: 8 });
  await finishWorkout(db, second.id);
  const tiedAt = new Date(Date.now() + 3600000).toISOString();
  sqlite.prepare("UPDATE workouts SET completed_at = ? WHERE status = 'completed'").run(tiedAt);

  const recent = await listRecent(db);
  assert.deepEqual(
    recent.map((workout) => workout.name),
    ['Tie B', 'Tie A'],
  );
  const history = await listExerciseHistory(db, exercise.id, 10);
  assert.deepEqual(
    history.map((row) => row.workoutName),
    ['Tie B', 'Tie A'],
  );
  assert.equal((await getLastPerformance(db, exercise.id))?.completedAt, tiedAt);
});

test('volume trend is oldest-first', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());

  const light = await createRoutine(db, workoutRoutineInput('Light Day', exercise.id));
  const startedLight = await startWorkoutFromRoutine(db, light.id);
  await completeSet(db, startedLight.exercises[0]?.sets[0]?.id ?? '', { weightKg: 60, reps: 8 });
  await finishWorkout(db, startedLight.id);

  const heavy = await createRoutine(db, {
    name: 'Heavy Day',
    description: null,
    entries: [{ exerciseId: exercise.id, targetSets: 1, targetWeightKg: 100, targetRepsMin: 5 }],
  });
  const startedHeavy = await startWorkoutFromRoutine(db, heavy.id);
  await completeSet(db, startedHeavy.exercises[0]?.sets[0]?.id ?? '', { weightKg: 100, reps: 5 });
  await finishWorkout(db, startedHeavy.id);

  const trend = await getExerciseVolumeTrend(db, exercise.id);
  assert.equal(trend.length, 2);
  assert.equal(trend[0]?.volume, 480);
  assert.equal(trend[1]?.volume, 500);
});

test('last performance only includes completed sets', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, {
    name: 'Partial Day',
    description: null,
    entries: [{ exerciseId: exercise.id, targetSets: 3 }],
  });
  const workout = await startWorkoutFromRoutine(db, routine.id);
  await completeSet(db, workout.exercises[0]?.sets[0]?.id ?? '', { weightKg: 60, reps: 8 });
  await saveSetValues(db, workout.exercises[0]?.sets[1]?.id ?? '', { weightKg: 70, reps: null });
  await finishWorkout(db, workout.id);

  const last = await getLastPerformance(db, exercise.id);
  assert.deepEqual(
    last?.sets.map((set) => [set.weightKg, set.reps]),
    [[60, 8]],
  );
});

async function finishWorkoutWithSets(
  db: SQLiteDatabase,
  exerciseId: string,
  sets: Array<{ weight: number | null; reps: number | null }>,
): Promise<void> {
  const routine = await createRoutine(db, {
    name: 'History Builder',
    description: null,
    entries: sets.map(() => ({ exerciseId, targetSets: 1 })),
  });
  const workout = await startWorkoutFromRoutine(db, routine.id);
  for (const [index, set] of (workout.exercises[0]?.sets ?? []).entries()) {
    const values = sets[index];
    if (values) {
      await completeSet(db, set.id, { weightKg: values.weight, reps: values.reps });
    }
  }
  await finishWorkout(db, workout.id);
}

async function finishWorkoutFully(db: SQLiteDatabase, exerciseId: string): Promise<void> {
  const routine = await createRoutine(db, {
    name: 'Backup Builder',
    description: null,
    entries: [
      {
        exerciseId,
        targetSets: 2,
        targetRepsMin: 6,
        targetRepsMax: 10,
        targetWeightKg: 80,
        restSeconds: 120,
        notes: 'Cues',
      },
    ],
  });
  const workout = await startWorkoutFromRoutine(db, routine.id);
  for (const set of workout.exercises[0]?.sets ?? []) {
    const draft = (await getWorkoutById(db, workout.id))?.exercises[0]?.sets.find(
      (row) => row.id === set.id,
    );
    await completeSet(db, set.id, {
      weightKg: draft?.weightKg ?? 0,
      reps: draft?.reps ?? 1,
    });
  }
  await finishWorkout(db, workout.id);
}

function validBackupDocument(): BackupDocument {
  return {
    format: 'ironlog-backup',
    version: 1,
    exportedAt: '2026-01-01T00:00:00.000Z',
    data: {
      exercises: [],
      routines: [],
      routineExercises: [],
      workouts: [],
      workoutExercises: [],
      workoutSets: [],
    },
  };
}

test('export includes all six tables in deterministic order', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, workoutRoutineInput('Backup Day', exercise.id));
  const workout = await startWorkoutFromRoutine(db, routine.id);
  await completeSet(db, workout.exercises[0]?.sets[0]?.id ?? '', { weightKg: 80, reps: 6 });
  await finishWorkout(db, workout.id);

  const first = await exportDatabase(db);
  assert.equal(first.data.exercises.length, 22);
  assert.equal(first.data.routines.length, 1);
  assert.equal(first.data.routineExercises.length, 1);
  assert.equal(first.data.workouts.length, 1);
  assert.equal(first.data.workoutExercises.length, 1);
  assert.equal(first.data.workoutSets.length, 3);
  assert.ok(first.data.exercises.some((row) => row.name === 'Custom Test Press'));
  assert.equal(first.format, 'ironlog-backup');
  assert.equal(first.version, 1);

  const second = await exportDatabase(db);
  assert.equal(JSON.stringify(second.data), JSON.stringify(first.data));
});

test('parse rejects malformed JSON', async (t) => {
  assert.throws(() => parseBackupDocument('  '), /Paste an IronLog backup/);
  assert.throws(() => parseBackupDocument('{oops'), /not a valid backup file/);
});

test('parse rejects wrong envelope', async (t) => {
  assert.throws(() => parseBackupDocument('null'), /not an IronLog backup/);
  assert.throws(() => parseBackupDocument('{"format":"x"}'), /not an IronLog backup/);
});

test('parse rejects newer versions with an update hint', async (t) => {
  const doc = { ...validBackupDocument(), version: 2 };
  assert.throws(() => parseBackupDocument(JSON.stringify(doc)), /newer version of IronLog/);
  const ancient = { ...validBackupDocument(), version: 0 };
  assert.throws(() => parseBackupDocument(JSON.stringify(ancient)), /Unsupported backup version/);
});

test('parse rejects missing tables', async (t) => {
  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  delete raw.data.workouts;
  assert.throws(() => parseBackupDocument(JSON.stringify(raw)), /"workouts"/);
});

test('parse rejects dangling references', async (t) => {
  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.routineExercises.push({
    id: 're_orphan',
    routine_id: 'missing',
    exercise_id: 'missing',
    position: 0,
    target_sets: 3,
    target_reps_min: null,
    target_reps_max: null,
    target_weight_kg: null,
    rest_seconds: null,
    notes: null,
  });
  assert.throws(() => parseBackupDocument(JSON.stringify(raw)), /unknown|dangling/i);
});

test('parse rejects duplicate ids', async (t) => {
  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  const row = {
    id: 'dup',
    name: 'Dup Day',
    description: null,
    created_at: NOW,
    updated_at: NOW,
  };
  raw.data.routines.push(row, { ...row });
  assert.throws(() => parseBackupDocument(JSON.stringify(raw)), /duplicate/i);
});

test('parse rejects bad enum values', async (t) => {
  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.workouts.push({
    id: 'w_bad',
    routine_id: null,
    name: 'Bad',
    started_at: NOW,
    completed_at: null,
    status: 'done',
    notes: null,
  });
  assert.throws(() => parseBackupDocument(JSON.stringify(raw)), /status/i);
});

test('preview counts rows', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exported = await exportDatabase(db);

  assert.deepEqual(previewBackup(exported), {
    exercises: 21,
    routines: 0,
    routineExercises: 0,
    workouts: 0,
    workoutExercises: 0,
    workoutSets: 0,
  });
});

test('prefill prefers last actuals over targets', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  await finishWorkoutWithSets(db, exercise.id, [{ weight: 82.5, reps: 5 }]);

  const routine = await createRoutine(db, {
    name: 'New Cycle',
    description: null,
    entries: [{ exerciseId: exercise.id, targetSets: 1, targetWeightKg: 80, targetRepsMin: 6, targetRepsMax: 8 }],
  });
  const workout = await startWorkoutFromRoutine(db, routine.id);

  assert.equal(workout.exercises[0]?.sets[0]?.weightKg, 82.5);
  assert.equal(workout.exercises[0]?.sets[0]?.reps, 5);
  assert.equal(workout.exercises[0]?.sets[0]?.isCompleted, false);
});

test('prefill maps positionally with fallback', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const historyRoutine = await createRoutine(db, {
    name: 'History Builder',
    description: null,
    entries: [{ exerciseId: exercise.id, targetSets: 2 }],
  });
  const historyWorkout = await startWorkoutFromRoutine(db, historyRoutine.id);
  await completeSet(db, historyWorkout.exercises[0]?.sets[0]?.id ?? '', { weightKg: 70, reps: 8 });
  await completeSet(db, historyWorkout.exercises[0]?.sets[1]?.id ?? '', { weightKg: 72, reps: 6 });
  await finishWorkout(db, historyWorkout.id);

  const routine = await createRoutine(db, {
    name: 'Three Set Day',
    description: null,
    entries: [{ exerciseId: exercise.id, targetSets: 3 }],
  });
  const workout = await startWorkoutFromRoutine(db, routine.id);
  const sets = workout.exercises[0]?.sets ?? [];

  assert.equal(sets.length, 3);
  assert.deepEqual(
    sets.map((set) => [set.weightKg, set.reps]),
    [
      [70, 8],
      [72, 6],
      [72, 6],
    ],
  );
});

test('prefill falls back to targets without history', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, {
    name: 'Fresh Start',
    description: null,
    entries: [{ exerciseId: exercise.id, targetSets: 2, targetWeightKg: 90, targetRepsMin: 10, restSeconds: 120 }],
  });

  const workout = await startWorkoutFromRoutine(db, routine.id);

  assert.ok(
    workout.exercises[0]?.sets.every((set) => set.weightKg === 90 && set.reps === 10),
  );
  assert.equal(workout.exercises[0]?.sets.length, 2);
});

test('bodyweight prefill still applies', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, {
    ...customInput('Bodyweight Fresh'),
    equipment: 'Bodyweight',
  });
  const routine = await createRoutine(db, routineInput('Bodyweight Fresh Day', [exercise.id]));

  const workout = await startWorkoutFromRoutine(db, routine.id);

  assert.ok(workout.exercises[0]?.sets.every((set) => set.weightKg === 0 && set.reps === null));
});

test('draft values save without completing', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const { setId } = await startSingleSetWorkout(db);

  await saveSetValues(db, setId, { weightKg: 60, reps: 8 });

  const found = await getActiveWorkout(db);
  assert.equal(found?.exercises[0]?.sets[0]?.weightKg, 60);
  assert.equal(found?.exercises[0]?.sets[0]?.reps, 8);
  assert.equal(found?.exercises[0]?.sets[0]?.isCompleted, false);
});

test('invalid draft values are rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const { setId } = await startSingleSetWorkout(db);

  await assert.rejects(saveSetValues(db, setId, { weightKg: -1, reps: 8 }), /valid numbers/);
  await assert.rejects(saveSetValues(db, setId, { weightKg: 60, reps: 0 }), /valid numbers/);

  const found = await getActiveWorkout(db);
  assert.equal(found?.exercises[0]?.sets[0]?.weightKg, null);
});

test('completing a set requires weight and reps', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const { setId } = await startSingleSetWorkout(db);

  await assert.rejects(completeSet(db, setId, { weightKg: null, reps: null }), /Enter weight and reps/);
  await assert.rejects(completeSet(db, setId, { weightKg: 60, reps: null }), /Enter weight and reps/);

  const found = await getActiveWorkout(db);
  assert.equal(found?.exercises[0]?.sets[0]?.isCompleted, false);
});

test('complete and uncomplete roundtrip keeps values', async (t) => {  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const { setId } = await startSingleSetWorkout(db);

  await completeSet(db, setId, { weightKg: 60, reps: 8 });
  assert.equal((await getActiveWorkout(db))?.exercises[0]?.sets[0]?.isCompleted, true);

  await uncompleteSet(db, setId);
  const found = await getActiveWorkout(db);
  assert.equal(found?.exercises[0]?.sets[0]?.isCompleted, false);
  assert.equal(found?.exercises[0]?.sets[0]?.weightKg, 60);
  assert.equal(found?.exercises[0]?.sets[0]?.reps, 8);
});

test('clearing a completed set is rejected without changing the row', async (t) => {  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const { setId } = await startSingleSetWorkout(db);
  await completeSet(db, setId, { weightKg: 60, reps: 8 });

  await assert.rejects(
    saveSetValues(db, setId, { weightKg: null, reps: 8 }),
    /Enter weight and reps/,
  );

  const found = await getActiveWorkout(db);
  assert.equal(found?.exercises[0]?.sets[0]?.weightKg, 60);
  assert.equal(found?.exercises[0]?.sets[0]?.reps, 8);
  assert.equal(found?.exercises[0]?.sets[0]?.isCompleted, true);
});

test('concurrent starts report the friendly message', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  const [first, second] = await Promise.allSettled([startEmptyWorkout(db), startEmptyWorkout(db)]);
  const fulfilled = [first, second].filter((result) => result.status === 'fulfilled');
  const rejected = [first, second].filter((result) => result.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.match(
    (rejected[0] as PromiseRejectedResult).reason.message,
    /Finish or discard/,
  );
  assert.equal((await listRecent(db)).length, 0);
});

test('added exercise starts with one blank set', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const first = await createCustomExercise(db, customInput('First Press'));
  const second = await createCustomExercise(db, customInput('Second Press'));
  const routine = await createRoutine(db, routineInput('Add To Me', [first.id]));
  const workout = await startWorkoutFromRoutine(db, routine.id);

  await addWorkoutExercise(db, workout.id, second.id);

  const found = await getActiveWorkout(db);
  assert.equal(found?.exercises.length, 2);
  assert.equal(found?.exercises[1]?.exerciseId, second.id);
  assert.equal(found?.exercises[1]?.position, 1);
  assert.equal(found?.exercises[1]?.sets.length, 1);
  assert.equal(found?.exercises[1]?.sets[0]?.weightKg, null);
  assert.equal(found?.exercises[1]?.sets[0]?.isCompleted, false);
});

test('added set copies previous values', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const { workoutExerciseId, setId } = await startSingleSetWorkout(db);
  await completeSet(db, setId, { weightKg: 60, reps: 8 });

  await addWorkoutSet(db, workoutExerciseId);

  const found = await getActiveWorkout(db);
  assert.equal(found?.exercises[0]?.sets.length, 2);
  assert.equal(found?.exercises[0]?.sets[1]?.weightKg, 60);
  assert.equal(found?.exercises[0]?.sets[1]?.reps, 8);
  assert.equal(found?.exercises[0]?.sets[1]?.isCompleted, false);
});

test('removing completed work is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const { workoutExerciseId, setId } = await startSingleSetWorkout(db);
  await completeSet(db, setId, { weightKg: 60, reps: 8 });

  await assert.rejects(removeWorkoutSet(db, setId), /unticked/);
  await assert.rejects(removeWorkoutExercise(db, workoutExerciseId), /unticked/);

  assert.equal((await getActiveWorkout(db))?.exercises[0]?.sets.length, 1);
});

test('mutating a finished workout is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const { workout, setId, workoutExerciseId } = await startSingleSetWorkout(db);
  const finishedAt = new Date(Date.now() + 3600000).toISOString();
  sqlite
    .prepare("UPDATE workouts SET status = 'completed', completed_at = ? WHERE id = ?")
    .run(finishedAt, workout.id);

  await assert.rejects(saveSetValues(db, setId, { weightKg: 60, reps: 8 }), /not active/);
  await assert.rejects(addWorkoutSet(db, workoutExerciseId), /not active/);
  await assert.rejects(uncompleteSet(db, setId), /not active/);
  await assert.rejects(removeWorkoutSet(db, setId), /not active/);
});

test('sets on archived exercises tick normally', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, routineInput('Archive Midway', [exercise.id]));
  const workout = await startWorkoutFromRoutine(db, routine.id);
  await archiveExercise(db, exercise.id);

  const setId = workout.exercises[0]?.sets[0]?.id ?? '';
  await completeSet(db, setId, { weightKg: 60, reps: 8 });

  const found = await getActiveWorkout(db);
  assert.equal(found?.exercises[0]?.exerciseArchived, true);
  assert.equal(found?.exercises[0]?.exerciseName, 'Custom Test Press');
  assert.equal(found?.exercises[0]?.sets[0]?.isCompleted, true);
});

test('finish keeps unticked sets and counts them', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, workoutRoutineInput('Finish Me', exercise.id));
  const workout = await startWorkoutFromRoutine(db, routine.id);
  const sets = workout.exercises[0]?.sets ?? [];
  await completeSet(db, sets[0]?.id ?? '', { weightKg: 80, reps: 6 });
  await completeSet(db, sets[1]?.id ?? '', { weightKg: 80, reps: 6 });

  await finishWorkout(db, workout.id);

  const finished = await getWorkoutById(db, workout.id);
  assert.equal(finished?.status, 'completed');
  assert.equal(typeof finished?.completedAt, 'string');
  assert.equal(finished?.exercises[0]?.sets.filter((set) => set.isCompleted).length, 2);
  assert.equal(finished?.exercises[0]?.sets.length, 3);
  assert.equal(await getActiveWorkout(db), null);
  const recent = await listRecent(db);
  assert.equal(recent.length, 1);
  assert.equal(recent[0]?.completedSets, 2);
  assert.equal(recent[0]?.totalSets, 3);
  assert.equal(recent[0]?.exerciseCount, 1);
});

test('finishing an empty workout is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const workout = await startEmptyWorkout(db);

  await assert.rejects(finishWorkout(db, workout.id), /at least one exercise/);

  assert.equal((await getActiveWorkout(db))?.id, workout.id);
  assert.equal((await listRecent(db)).length, 0);
});

test('cancel keeps the record out of recent', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const { workout, setId } = await startSingleSetWorkout(db);
  await completeSet(db, setId, { weightKg: 60, reps: 8 });

  await cancelWorkout(db, workout.id);

  assert.equal(await getActiveWorkout(db), null);
  assert.equal((await listRecent(db)).length, 0);
  const cancelled = await getWorkoutById(db, workout.id);
  assert.equal(cancelled?.status, 'cancelled');
  assert.equal(cancelled?.completedAt, null);
  assert.equal(cancelled?.exercises[0]?.sets[0]?.isCompleted, true);
});

test('finishing a non-active workout is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const { workout } = await startSingleSetWorkout(db);

  await finishWorkout(db, workout.id);
  await assert.rejects(finishWorkout(db, workout.id), /not active/);
  await assert.rejects(cancelWorkout(db, workout.id), /not active/);
});

test('rest display follows the live routine', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, workoutRoutineInput('Vanishing Program', exercise.id));
  const workout = await startWorkoutFromRoutine(db, routine.id);
  assert.equal(workout.exercises[0]?.restSeconds, 180);

  await deleteRoutine(db, routine.id);

  const found = await getActiveWorkout(db);
  assert.equal(found?.routineId, null);
  assert.equal(found?.exercises.length, 1);
  assert.equal(found?.exercises[0]?.restSeconds, null);
  assert.equal(found?.exercises[0]?.sets.length, 3);
});

async function wipeUserData(sqlite: DatabaseSync) {
  sqlite.exec('DELETE FROM workout_sets');
  sqlite.exec('DELETE FROM workout_exercises');
  sqlite.exec('DELETE FROM workouts');
  sqlite.exec('DELETE FROM routine_exercises');
  sqlite.exec('DELETE FROM routines');
  sqlite.exec("DELETE FROM exercises WHERE is_custom = 1");
}

function countRows(sqlite: DatabaseSync) {
  const count = (table: string, where = '') =>
    (sqlite.prepare(`SELECT COUNT(*) AS count FROM ${table} ${where}`).get() as { count: number }).count;
  return {
    exercises: count('exercises'),
    routines: count('routines'),
    routineExercises: count('routine_exercises'),
    workouts: count('workouts'),
    workoutExercises: count('workout_exercises'),
    workoutSets: count('workout_sets'),
  };
}

test('round trip restores identical rows', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const archived = await createCustomExercise(db, customInput('Archived One'));
  await archiveExercise(db, archived.id);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, workoutRoutineInput('Round Trip', exercise.id));
  const workout = await startWorkoutFromRoutine(db, routine.id);
  await completeSet(db, workout.exercises[0]?.sets[0]?.id ?? '', { weightKg: 80, reps: 6 });
  await finishWorkout(db, workout.id);

  const exported = await exportDatabase(db);
  const before = countRows(sqlite);
  wipeUserData(sqlite);
  assert.deepEqual(countRows(sqlite), {
    exercises: 21,
    routines: 0,
    routineExercises: 0,
    workouts: 0,
    workoutExercises: 0,
    workoutSets: 0,
  });

  const summary = await importBackup(db, JSON.parse(JSON.stringify(exported)));
  assert.deepEqual(summary, previewBackup(exported));
  assert.deepEqual(countRows(sqlite), before);

  const restored = await exportDatabase(db);
  assert.equal(JSON.stringify(restored.data), JSON.stringify(exported.data));
});

test('built-in re-import does not duplicate', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exported = await exportDatabase(db);

  await importBackup(db, JSON.parse(JSON.stringify(exported)));
  await importBackup(db, JSON.parse(JSON.stringify(exported)));

  assert.equal((await listActiveExercises(db)).length, 21);
  const second = await exportDatabase(db);
  assert.equal(JSON.stringify(second.data), JSON.stringify(exported.data));
});

test('seeds survive a backup that lacks them', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  await createRoutine(db, routineInput('Temporary', [exercise.id]));

  await importBackup(db, {
    format: 'ironlog-backup',
    version: 1,
    exportedAt: NOW,
    data: {
      exercises: [],
      routines: [],
      routineExercises: [],
      workouts: [],
      workoutExercises: [],
      workoutSets: [],
    },
  });

  assert.equal((await listActiveExercises(db)).length, 21);
  assert.equal((await listRoutines(db)).length, 0);
});

test('import is blocked while a workout is active', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const before = countRows(sqlite);
  await startEmptyWorkout(db);

  await assert.rejects(importBackup(db, await exportDatabase(db)), /Finish or discard/);
  assert.deepEqual(countRows(sqlite), { ...before, workouts: 1 });
});

test('doc with two active workouts is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);

  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  const base = {
    routine_id: null,
    started_at: NOW,
    completed_at: null,
    status: 'active',
    notes: null,
  };
  raw.data.workouts.push({ ...base, id: 'w1', name: 'One' }, { ...base, id: 'w2', name: 'Two' });
  await assert.rejects(importBackup(db, raw), /more than one active/);
  assert.deepEqual(countRows(sqlite), {
    exercises: 0,
    routines: 0,
    routineExercises: 0,
    workouts: 0,
    workoutExercises: 0,
    workoutSets: 0,
  });
});

test('active workout in doc restores as active', async (t) => {
  const first = createTestDatabase();
  t.after(() => first.sqlite.close());
  await migrateDatabase(first.db);
  const active = await startEmptyWorkout(first.db);
  const exported = await exportDatabase(first.db);

  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await importBackup(db, JSON.parse(JSON.stringify(exported)));

  const restored = await getActiveWorkout(db);
  assert.equal(restored?.id, active.id);
  assert.equal(restored?.name, active.name);
  assert.equal(restored?.status, 'active');
});

test('import of nothing-compatible does nothing', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  await importBackup(db, validBackupDocument());

  assert.deepEqual(countRows(sqlite), {
    exercises: 21,
    routines: 0,
    routineExercises: 0,
    workouts: 0,
    workoutExercises: 0,
    workoutSets: 0,
  });
});

test('NOCASE duplicate names are rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const before = countRows(sqlite);

  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.exercises.push({
    id: 'ex_dup',
    name: '  BENCH PRESS  ',
    muscle_group: 'Chest',
    equipment: 'Barbell',
    movement_pattern: 'Horizontal Push',
    description: null,
    is_custom: 1,
    created_at: NOW,
    updated_at: NOW,
    archived_at: null,
  });
  await assert.rejects(importBackup(db, raw), /already exists/i);
  assert.deepEqual(countRows(sqlite), before);
});

test('position collisions are rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.routines.push({ id: 'r1', name: 'R', description: null, created_at: NOW, updated_at: NOW });
  raw.data.exercises.push({
    id: 'e1',
    name: 'Solo',
    muscle_group: 'Chest',
    equipment: 'Barbell',
    movement_pattern: 'Horizontal Push',
    description: null,
    is_custom: 1,
    created_at: NOW,
    updated_at: NOW,
    archived_at: null,
  });
  const entry = {
    routine_id: 'r1',
    exercise_id: 'e1',
    position: 0,
    target_sets: 3,
    target_reps_min: null,
    target_reps_max: null,
    target_weight_kg: null,
    rest_seconds: null,
    notes: null,
  };
  raw.data.routineExercises.push({ ...entry, id: 're1' }, { ...entry, id: 're2' });
  await assert.rejects(importBackup(db, raw), /duplicate/i);
});

test('completed_at before started_at is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.workouts.push({
    id: 'w_bad',
    routine_id: null,
    name: 'Backwards',
    started_at: LATER,
    completed_at: NOW,
    status: 'completed',
    notes: null,
  });
  await assert.rejects(importBackup(db, raw), /ends before it starts/);
});

test('clearing a completed set during import is rejected without writing', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.exercises.push({
    id: 'ex_bench_press',
    name: 'Bench Press',
    muscle_group: 'Chest',
    equipment: 'Barbell',
    movement_pattern: 'Horizontal Push',
    description: null,
    is_custom: 0,
    created_at: NOW,
    updated_at: NOW,
    archived_at: null,
  });
  raw.data.workouts.push({
    id: 'w_bad',
    routine_id: null,
    name: 'Bad',
    started_at: NOW,
    completed_at: LATER,
    status: 'completed',
    notes: null,
  });
  raw.data.workoutExercises.push({
    id: 'we_bad',
    workout_id: 'w_bad',
    exercise_id: 'ex_bench_press',
    position: 0,
    notes: null,
  });
  raw.data.workoutSets.push({
    id: 's_bad1',
    workout_exercise_id: 'we_bad',
    position: 0,
    weight_kg: null,
    reps: 8,
    rpe: null,
    set_type: 'working',
    is_completed: 1,
    notes: null,
    created_at: NOW,
  });
  await assert.rejects(importBackup(db, raw), /needs weight and reps when completed/);
  const count = sqlite.prepare('SELECT COUNT(*) AS count FROM workouts').get() as { count: number };
  assert.equal(count.count, 0);
});

test('imported active workout without completed_at is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.workouts.push({
    id: 'w_bad',
    routine_id: null,
    name: 'Bad',
    started_at: NOW,
    completed_at: '2026-01-01T01:00:00.000Z',
    status: 'active',
    notes: null,
  });
  await assert.rejects(importBackup(db, raw), /must not have completed_at/);
  const count = sqlite.prepare('SELECT COUNT(*) AS count FROM workouts').get() as { count: number };
  assert.equal(count.count, 0);
});

test('imported completed workout without completed_at is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.workouts.push({
    id: 'w_bad',
    routine_id: null,
    name: 'Bad',
    started_at: NOW,
    completed_at: null,
    status: 'completed',
    notes: null,
  });
  await assert.rejects(importBackup(db, raw), /needs completed_at/);
  const count = sqlite.prepare('SELECT COUNT(*) AS count FROM workouts').get() as { count: number };
  assert.equal(count.count, 0);
});

test('custom exercise reusing a seed id is rejected without writing', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.exercises.push({
    id: 'ex_bench_press',
    name: 'Custom Impostor',
    muscle_group: 'Chest',
    equipment: 'Barbell',
    movement_pattern: 'Horizontal Push',
    description: null,
    is_custom: 1,
    created_at: NOW,
    updated_at: NOW,
    archived_at: null,
  });
  await assert.rejects(importBackup(db, raw), /already exists/);
  const count = sqlite.prepare("SELECT COUNT(*) AS count FROM exercises WHERE is_custom = 1").get() as { count: number };
  assert.equal(count.count, 0);
});

test('parse rejects intra-doc NOCASE duplicate exercise names', async (t) => {  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.exercises.push(
    {
      id: 'e_dup_a',
      name: 'Stepper',
      muscle_group: 'Legs',
      equipment: 'Machine',
      movement_pattern: 'Stepping',
      description: null,
      is_custom: 1,
      created_at: NOW,
      updated_at: NOW,
      archived_at: null,
    },
    {
      id: 'e_dup_b',
      name: '  STEPPER ',
      muscle_group: 'Legs',
      equipment: 'Machine',
      movement_pattern: 'Stepping',
      description: null,
      is_custom: 1,
      created_at: NOW,
      updated_at: NOW,
      archived_at: null,
    },
  );
  assert.throws(() => parseBackupDocument(JSON.stringify(raw)), /share the name/i);
});

test('completed workouts need completed_at, active ones must not have it', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const before = countRows(sqlite);
  const completed = JSON.parse(JSON.stringify(validBackupDocument()));
  completed.data.workouts.push({
    id: 'w_no_date',
    routine_id: null,
    name: 'No Date',
    started_at: NOW,
    completed_at: null,
    status: 'completed',
    notes: null,
  });
  await assert.rejects(importBackup(db, completed), /needs completed_at/);
  const active = JSON.parse(JSON.stringify(validBackupDocument()));
  active.data.workouts.push({
    id: 'w_dated',
    routine_id: null,
    name: 'Dated',
    started_at: NOW,
    completed_at: LATER,
    status: 'active',
    notes: null,
  });
  await assert.rejects(importBackup(db, active), /must not have completed_at/);
  assert.deepEqual(countRows(sqlite), before);
});

test('truncated backup writes nothing on import', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const before = countRows(sqlite);
  await assert.rejects(importBackup(db, '{oops'), /not a valid backup file/);
  assert.deepEqual(countRows(sqlite), before);
});

test('position collisions write nothing on import', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const before = countRows(sqlite);
  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.routines.push({ id: 'r1', name: 'R', description: null, created_at: NOW, updated_at: NOW });
  raw.data.exercises.push({
    id: 'e1',
    name: 'Solo',
    muscle_group: 'Chest',
    equipment: 'Barbell',
    movement_pattern: 'Horizontal Push',
    description: null,
    is_custom: 1,
    created_at: NOW,
    updated_at: NOW,
    archived_at: null,
  });
  const entry = {
    routine_id: 'r1',
    exercise_id: 'e1',
    position: 0,
    target_sets: 3,
    target_reps_min: null,
    target_reps_max: null,
    target_weight_kg: null,
    rest_seconds: null,
    notes: null,
  };
  raw.data.routineExercises.push({ ...entry, id: 're1' }, { ...entry, id: 're2' });
  await assert.rejects(importBackup(db, raw), /duplicate/i);
  assert.deepEqual(countRows(sqlite), before);
});

test('bad dates write nothing on import', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const before = countRows(sqlite);
  const raw = JSON.parse(JSON.stringify(validBackupDocument()));
  raw.data.workouts.push({
    id: 'w_bad',
    routine_id: null,
    name: 'Backwards',
    started_at: LATER,
    completed_at: NOW,
    status: 'completed',
    notes: null,
  });
  await assert.rejects(importBackup(db, raw), /ends before it starts/);
  assert.deepEqual(countRows(sqlite), before);
});

test('goals round-trip newest-first and reject blanks', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);

  const first = await addGoal(db, { text: '  Squat 100 kg  ' });
  assert.match(first.id, /^[0-9a-f]{32}$/);
  assert.equal(first.text, 'Squat 100 kg');
  assert.equal(first.targetDate, null);
  assert.equal(typeof first.createdAt, 'string');
  const second = await addGoal(db, { text: 'Run 5k', targetDate: '2026-06-01' });
  assert.equal(second.targetDate, '2026-06-01');

  assert.deepEqual(
    (await listGoals(db)).map((goal) => goal.id),
    [second.id, first.id],
  );

  await assert.rejects(addGoal(db, { text: '   ' }), /required/);
  await assert.rejects(addGoal(db, { text: '   ', targetDate: '2026-06-01' }), /required/);
  await assert.rejects(removeGoal(db, 'missing'), /Goal not found/);
  assert.equal((await listGoals(db)).length, 2);

  await removeGoal(db, first.id);
  assert.deepEqual(
    (await listGoals(db)).map((goal) => goal.id),
    [second.id],
  );
});
