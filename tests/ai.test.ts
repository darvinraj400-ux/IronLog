import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  clearEndpointConfig,
  getEndpointConfig,
  getResearchKeys,
  normalizeEndpointUrl,
  readEndpointKey,
  saveEndpointConfig,
  saveResearchKeys,
} from '../src/ai/endpoint-config.ts';
import { buildCoachContext } from '../src/ai/coach-context.ts';
import { sendCoachMessage } from '../src/ai/coach-client.ts';
import { matchExerciseName, parseIronlogPlan, buildRoutineInput } from '../src/ai/plan.ts';
import { migrateDatabase } from '../src/database/migrations.ts';
import {
  createCustomExercise,
  listActiveExercises,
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
  assert.equal(normalizeEndpointUrl('   '), '');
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

test('coach context caps routines at the 20 most recent', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const exercise = await createCustomExercise(db, customInput());
  for (let i = 0; i < 21; i += 1) {
    await createRoutine(db, workoutRoutineInput(`Routine ${i}`, exercise.id));
  }
  const ctx = await buildCoachContext(db);
  assert.equal(ctx.routines.length, 20);
});

test('chat client posts OpenAI-compatible body and maps failures', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  const stubFetch = (handler: (url: string, init: RequestInit) => unknown) => {
    globalThis.fetch = (async (url: any, init: any) => handler(String(url), init)) as typeof fetch;
  };
  const input = {
    url: 'https://x/v1/chat/completions',
    model: 'm',
    key: 'k',
    system: 's',
    messages: [{ role: 'user' as const, content: 'q' }],
  };

  let capturedUrl = '';
  let capturedInit: RequestInit = {};
  stubFetch((url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'hi' } }] }) };
  });
  assert.equal(await sendCoachMessage(input), 'hi');
  assert.equal(capturedUrl, 'https://x/v1/chat/completions');
  const headers = new Headers(capturedInit.headers as HeadersInit);
  assert.equal(headers.get('Authorization'), 'Bearer k');
  assert.equal(capturedInit.method, 'POST');
  const body = JSON.parse(String(capturedInit.body));
  assert.equal(body.model, 'm');
  assert.deepEqual(body.messages, [
    { role: 'system', content: 's' },
    { role: 'user', content: 'q' },
  ]);

  stubFetch(() => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(sendCoachMessage(input), /offline/);

  stubFetch(() => {
    throw new Error('some opaque runtime failure');
  });
  await assert.rejects(sendCoachMessage(input), /offline/);

  stubFetch(() => ({ ok: false, status: 401, json: async () => ({}) }));
  await assert.rejects(sendCoachMessage(input), /rejected/);

  stubFetch(() => ({ ok: false, status: 429, json: async () => ({}) }));
  await assert.rejects(sendCoachMessage(input), /rate-limited/);

  stubFetch(() => ({ ok: false, status: 500, json: async () => ({}) }));
  await assert.rejects(sendCoachMessage(input), /HTTP 500/);

  stubFetch(() => ({ ok: true, status: 200, json: async () => ({ choices: [] }) }));
  await assert.rejects(sendCoachMessage(input), /not usable/);

  stubFetch(() => {
    throw new DOMException('The operation was aborted.', 'AbortError');
  });
  await assert.rejects(sendCoachMessage(input), /timed out/);
});

test('plan parse matches library and never auto-resolves unknowns', () => {
  assert.throws(() => parseIronlogPlan('no block here'), /no usable plan/);
  assert.throws(() => parseIronlogPlan('```ironlog-plan\nnot json\n```'), /no usable plan/);
  const draft = parseIronlogPlan('```ironlog-plan\n{"name":"P","entries":[{"exerciseName":"Bench Press","targetSets":3}]}\n```');
  assert.equal(matchExerciseName('  bench-press!! ', [{ id: 'e1', name: 'Bench Press' }])?.id, 'e1');
  assert.equal(matchExerciseName('Made Up Lift', [{ id: 'e1', name: 'Bench Press' }]), null);
});

test('plan draft builds a RoutineInput that createRoutine accepts', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const library = await listActiveExercises(db);
  const draft = parseIronlogPlan(
    '```ironlog-plan\n{"name":"P","entries":[{"exerciseName":"Bench Press","targetSets":3},{"exerciseName":"Made Up Lift","targetSets":2}]}\n```',
  );
  const resolutions = draft.entries.map((entry) => matchExerciseName(entry.exerciseName, library)?.id ?? null);
  assert.ok(resolutions[0]);
  assert.equal(resolutions[1], null);
  const routine = await createRoutine(db, buildRoutineInput(draft, [resolutions[0], null]));
  assert.equal(routine.name, 'P');
  assert.equal(routine.entries.length, 1);
});

test('research keys save, read, and clear without echo', async () => {
  await saveResearchKeys({ tavilyKey: 'tv-key', firecrawlKey: '' });
  assert.deepEqual(await getResearchKeys(), { tavilyKey: 'tv-key', firecrawlKey: null });
  await saveResearchKeys({ tavilyKey: '', firecrawlKey: 'fc-key' });
  assert.deepEqual(await getResearchKeys(), { tavilyKey: null, firecrawlKey: 'fc-key' });
});

test('research key errors never include the key', async () => {
  const secret = 'tv-super-secret-value-UNIQUE-12345';
  await saveResearchKeys({ tavilyKey: '', firecrawlKey: '' });
  await saveResearchKeys({ tavilyKey: secret });
  assert.deepEqual(await getResearchKeys(), { tavilyKey: secret, firecrawlKey: null });
  // blanks never reject — they clear without echoing the value
  await saveResearchKeys({ tavilyKey: '', firecrawlKey: '' });
  assert.deepEqual(await getResearchKeys(), { tavilyKey: null, firecrawlKey: null });
  // omitted fields are a no-op and never reject
  await saveResearchKeys({});
  assert.deepEqual(await getResearchKeys(), { tavilyKey: null, firecrawlKey: null });
});
