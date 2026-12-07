import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  clearEndpointConfig,
  getEndpointConfig,
  normalizeEndpointUrl,
  readEndpointKey,
  saveEndpointConfig,
} from '../src/ai/endpoint-config.ts';
import { buildCoachContext } from '../src/ai/coach-context.ts';
import { migrateDatabase } from '../src/database/migrations.ts';
import {
  createCustomExercise,
  type CustomExerciseInput,
} from '../src/database/exercise-repository.ts';
import {
  createRoutine,
  type RoutineInput,
} from '../src/database/routine-repository.ts';
import { addGoal } from '../src/database/goals-repository.ts';
import { describeBests } from '../src/database/personal-records.ts';
import {
  completeSet,
  finishWorkout,
  getExerciseBests,
  startWorkoutFromRoutine,
} from '../src/database/workout-repository.ts';
import { seedExercises } from '../src/database/seed-exercises.ts';

test('endpoint URL normalization handles pasted variants', () => {
  assert.equal(normalizeEndpointUrl('https://api.openai.com/v1/'), 'https://api.openai.com/v1/chat/completions');
  assert.equal(normalizeEndpointUrl('https://api.openai.com/v1/chat/completions'), 'https://api.openai.com/v1/chat/completions');
  assert.equal(normalizeEndpointUrl('http://localhost:11434/v1'), 'http://localhost:11434/v1/chat/completions');
  assert.equal(normalizeEndpointUrl('  https://api.openai.com/v1/  '), 'https://api.openai.com/v1/chat/completions');
});

test('blank fields and blank key are rejected without echoing input', async () => {
  await assert.rejects(saveEndpointConfig({ baseUrl: '', model: 'm', key: 'k' }), /base URL/);
  await assert.rejects(saveEndpointConfig({ baseUrl: 'https://x/v1', model: 'm', key: '   ' }), /key/i);
  const error = await saveEndpointConfig({ baseUrl: '   ', model: 'UNIQUE-MODEL-VALUE', key: 'k' }).then(
    () => {
      throw new Error('should have rejected a blank base URL');
    },
    (cause: unknown) => cause as Error,
  );
  assert.match(error.message, /base URL/);
  assert.doesNotMatch(error.message, /UNIQUE-MODEL-VALUE/);
});

test('config round-trips through the memory fallback when SecureStore is unavailable', async () => {
  await saveEndpointConfig({ baseUrl: 'https://x/v1/', model: 'm', key: 'k' });
  const config = await getEndpointConfig();
  assert.equal(config.baseUrl, 'https://x/v1/chat/completions');
  assert.equal(config.model, 'm');
  assert.equal(config.hasKey, true);
  assert.equal(config.persisted, false);
  assert.equal(await readEndpointKey(), 'k');
  await clearEndpointConfig();
  const cleared = await getEndpointConfig();
  assert.equal(cleared.hasKey, false);
  assert.equal(await readEndpointKey(), null);
});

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

function customInput(name = 'Custom Test Press'): CustomExerciseInput {
  return {
    name,
    muscleGroup: 'Chest',
    equipment: 'Dumbbell',
    movementPattern: 'Horizontal Push',
    description: null,
  };
}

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

test('coach context snapshot is capped and shaped', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  const routine = await createRoutine(db, workoutRoutineInput('Push Day', exercise.id));
  await addGoal(db, { text: 'Squat 100 kg' });
  const workout = await startWorkoutFromRoutine(db, routine.id);
  const setId = workout.exercises[0]?.sets[0]?.id ?? '';
  await completeSet(db, setId, { weightKg: 80, reps: 6 });
  await finishWorkout(db, workout.id);

  const ctx = await buildCoachContext(db);

  assert.deepEqual(ctx.goals, ['Squat 100 kg']);
  assert.deepEqual(ctx.routines, [{ name: 'Push Day', exercises: [exercise.name] }]);
  assert.ok(ctx.recentWorkouts.length <= 20);
  assert.equal(ctx.recentWorkouts.length, 1);
  assert.equal(ctx.recentWorkouts[0]?.name, 'Push Day');
  assert.equal(ctx.recentWorkouts[0]?.completedSets, 1);
  assert.equal(ctx.recentWorkouts[0]?.totalSets, 3);
  assert.equal(typeof ctx.recentWorkouts[0]?.date, 'string');
  const bests = await getExerciseBests(db, exercise.id);
  assert.equal(ctx.bests.length, 1);
  assert.equal(ctx.bests[0]?.exerciseName, exercise.name);
  assert.equal(ctx.bests[0]?.summary, describeBests(bests).join(', '));
  assert.ok(!JSON.stringify(ctx).includes('archivedAt'));
});
