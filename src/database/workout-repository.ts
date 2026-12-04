import type { SQLiteDatabase } from 'expo-sqlite';

import { getRoutineById } from './routine-repository.ts';

export type WorkoutSet = {
  id: string;
  workoutExerciseId: string;
  position: number;
  weightKg: number | null;
  reps: number | null;
  rpe: number | null;
  setType: 'working' | 'warmup';
  isCompleted: boolean;
  notes: string | null;
  createdAt: string;
};

export type WorkoutExercise = {
  id: string;
  workoutId: string;
  exerciseId: string;
  exerciseName: string | null;
  exerciseArchived: boolean;
  position: number;
  notes: string | null;
  restSeconds: number | null;
  sets: WorkoutSet[];
};

export type Workout = {
  id: string;
  name: string;
  routineId: string | null;
  status: 'active' | 'completed' | 'cancelled';
  startedAt: string;
  completedAt: string | null;
  notes: string | null;
  exercises: WorkoutExercise[];
};

export type WorkoutSummary = {
  id: string;
  name: string;
  status: 'active' | 'completed' | 'cancelled';
  startedAt: string;
  completedAt: string | null;
  exerciseCount: number;
  completedSets: number;
  totalSets: number;
};

type WorkoutRow = {
  id: string;
  name: string;
  routine_id: string | null;
  status: 'active' | 'completed' | 'cancelled';
  started_at: string;
  completed_at: string | null;
  notes: string | null;
};

type WorkoutExerciseRow = {
  id: string;
  workout_id: string;
  exercise_id: string;
  exercise_name: string | null;
  exercise_archived_at: string | null;
  position: number;
  notes: string | null;
};

type WorkoutSetRow = {
  id: string;
  workout_exercise_id: string;
  position: number;
  weight_kg: number | null;
  reps: number | null;
  rpe: number | null;
  set_type: 'working' | 'warmup';
  is_completed: number;
  notes: string | null;
  created_at: string;
};

type WorkoutSummaryRow = WorkoutRow & {
  exercise_count: number;
  completed_sets: number;
  total_sets: number;
};

function mapSet(row: WorkoutSetRow): WorkoutSet {
  return {
    id: row.id,
    workoutExerciseId: row.workout_exercise_id,
    position: row.position,
    weightKg: row.weight_kg,
    reps: row.reps,
    rpe: row.rpe,
    setType: row.set_type,
    isCompleted: row.is_completed === 1,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function autoWorkoutName(now = new Date()): string {
  const day = now.getDate();
  const month = now.toLocaleString('en-US', { month: 'short' });
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `Workout ${day} ${month} ${hours}:${minutes}`;
}

async function assertNoActiveWorkout(db: SQLiteDatabase): Promise<void> {
  const active = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM workouts WHERE status = 'active' LIMIT 1",
  );
  if (active) {
    throw new Error('Finish or discard the current workout first.');
  }
}

async function restByExercise(
  db: SQLiteDatabase,
  routineId: string | null,
): Promise<Map<string, number | null>> {
  const rest = new Map<string, number | null>();
  if (!routineId) return rest;
  const routine = await getRoutineById(db, routineId);
  for (const entry of routine?.entries ?? []) {
    if (!rest.has(entry.exerciseId)) {
      rest.set(entry.exerciseId, entry.restSeconds);
    }
  }
  return rest;
}

async function loadWorkout(db: SQLiteDatabase, id: string): Promise<Workout | null> {
  const row = await db.getFirstAsync<WorkoutRow>(
    'SELECT id, name, routine_id, status, started_at, completed_at, notes FROM workouts WHERE id = ?',
    [id],
  );
  if (!row) {
    return null;
  }
  const exerciseRows = await db.getAllAsync<WorkoutExerciseRow>(
    `SELECT we.id, we.workout_id, we.exercise_id, e.name AS exercise_name,
       e.archived_at AS exercise_archived_at, we.position, we.notes
     FROM workout_exercises we
     LEFT JOIN exercises e ON e.id = we.exercise_id
     WHERE we.workout_id = ?
     ORDER BY we.position`,
    [id],
  );
  const setRows = await db.getAllAsync<WorkoutSetRow>(
    `SELECT s.id, s.workout_exercise_id, s.position, s.weight_kg, s.reps, s.rpe,
       s.set_type, s.is_completed, s.notes, s.created_at
     FROM workout_sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     WHERE we.workout_id = ?
     ORDER BY we.position, s.position`,
    [id],
  );
  const setsByExercise = new Map<string, WorkoutSet[]>();
  for (const setRow of setRows) {
    const list = setsByExercise.get(setRow.workout_exercise_id) ?? [];
    list.push(mapSet(setRow));
    setsByExercise.set(setRow.workout_exercise_id, list);
  }
  const rest = await restByExercise(db, row.routine_id);
  return {
    id: row.id,
    name: row.name,
    routineId: row.routine_id,
    status: row.status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    notes: row.notes,
    exercises: exerciseRows.map((exercise) => ({
      id: exercise.id,
      workoutId: exercise.workout_id,
      exerciseId: exercise.exercise_id,
      exerciseName: exercise.exercise_name,
      exerciseArchived: exercise.exercise_archived_at !== null,
      position: exercise.position,
      notes: exercise.notes,
      restSeconds: rest.get(exercise.exercise_id) ?? null,
      sets: setsByExercise.get(exercise.id) ?? [],
    })),
  };
}

export async function getActiveWorkout(db: SQLiteDatabase): Promise<Workout | null> {
  const row = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM workouts WHERE status = 'active' LIMIT 1",
  );
  if (!row) {
    return null;
  }
  return loadWorkout(db, row.id);
}

export async function getWorkoutById(db: SQLiteDatabase, id: string): Promise<Workout | null> {
  return loadWorkout(db, id);
}

export async function listRecent(db: SQLiteDatabase, limit = 5): Promise<WorkoutSummary[]> {  const rows = await db.getAllAsync<WorkoutSummaryRow>(
    `SELECT w.id, w.name, w.status, w.started_at, w.completed_at, w.routine_id, w.notes,
       (SELECT COUNT(*) FROM workout_exercises we WHERE we.workout_id = w.id) AS exercise_count,
       (SELECT COUNT(*) FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
         WHERE we.workout_id = w.id AND s.is_completed = 1) AS completed_sets,
       (SELECT COUNT(*) FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
         WHERE we.workout_id = w.id) AS total_sets
     FROM workouts w
     WHERE w.status = 'completed'
     ORDER BY w.completed_at DESC, w.rowid DESC
     LIMIT ?`,
    [limit],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    exerciseCount: row.exercise_count,
    completedSets: row.completed_sets,
    totalSets: row.total_sets,
  }));
}

export async function startEmptyWorkout(db: SQLiteDatabase): Promise<Workout> {
  await assertNoActiveWorkout(db);
  const now = new Date().toISOString();
  let created;
  try {
    created = await db.getFirstAsync<{ id: string }>(
      `INSERT INTO workouts (id, routine_id, name, started_at, completed_at, status, notes)
       VALUES (lower(hex(randomblob(16))), NULL, ?, ?, NULL, 'active', NULL)
       RETURNING id`,
      [autoWorkoutName(), now],
    );
  } catch (error) {
    mapUniqueWorkoutError(error);
  }
  if (!created) {
    throw new Error('Could not start the workout.');
  }
  const workout = await loadWorkout(db, created.id);
  if (!workout) {
    throw new Error('Could not start the workout.');
  }
  return workout;
}

export async function startWorkoutFromRoutine(
  db: SQLiteDatabase,
  routineId: string,
): Promise<Workout> {
  const routine = await getRoutineById(db, routineId);
  if (!routine) {
    throw new Error('Routine not found.');
  }
  await assertNoActiveWorkout(db);
  const equipment = new Map<string, string>();
  const lastByExercise = new Map<string, { weight: number; reps: number }[]>();
  if (routine.entries.length > 0) {
    const ids = [...new Set(routine.entries.map((entry) => entry.exerciseId))];
    const placeholders = ids.map(() => '?').join(', ');
    const rows = await db.getAllAsync<{ id: string; equipment: string }>(
      `SELECT id, equipment FROM exercises WHERE id IN (${placeholders})`,
      ids,
    );
    for (const row of rows) {
      equipment.set(row.id, row.equipment);
    }
    const history = await db.getAllAsync<{
      exercise_id: string;
      workout_id: string;
      weight_kg: number;
      reps: number;
    }>(
      `SELECT we.exercise_id, we.workout_id, s.weight_kg, s.reps
       FROM workout_sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id
       JOIN workouts w ON w.id = we.workout_id
       WHERE we.exercise_id IN (${placeholders}) AND w.status = 'completed'
         AND s.is_completed = 1 AND s.weight_kg IS NOT NULL AND s.reps IS NOT NULL
       ORDER BY w.completed_at DESC, w.rowid DESC, s.position ASC`,
      ids,
    );
    const latestWorkout = new Map<string, string>();
    for (const row of history) {
      const first = latestWorkout.get(row.exercise_id);
      if (first === undefined) {
        latestWorkout.set(row.exercise_id, row.workout_id);
      } else if (first !== row.workout_id) {
        continue;
      }
      let list = lastByExercise.get(row.exercise_id);
      if (!list) {
        list = [];
        lastByExercise.set(row.exercise_id, list);
      }
      list.push({ weight: row.weight_kg, reps: row.reps });
    }
  }
  const now = new Date().toISOString();
  let workoutId = '';
  await db.withTransactionAsync(async () => {
    const parent = await db.getFirstAsync<{ id: string }>(
      `INSERT INTO workouts (id, routine_id, name, started_at, completed_at, status, notes)
       VALUES (lower(hex(randomblob(16))), ?, ?, ?, NULL, 'active', NULL)
       RETURNING id`,
      [routine.id, routine.name, now],
    );
    if (!parent) {
      throw new Error('Could not start the workout.');
    }
    workoutId = parent.id;
    for (const [position, entry] of routine.entries.entries()) {
      const workoutExercise = await db.getFirstAsync<{ id: string }>(
        `INSERT INTO workout_exercises (id, workout_id, exercise_id, position, notes)
         VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?)
         RETURNING id`,
        [workoutId, entry.exerciseId, position, entry.notes],
      );
      if (!workoutExercise) {
        throw new Error('Could not start the workout.');
      }
      const history = lastByExercise.get(entry.exerciseId) ?? [];
      for (let setPosition = 0; setPosition < entry.targetSets; setPosition += 1) {
        const previous = history[Math.min(setPosition, Math.max(0, history.length - 1))];
        const reps = previous?.reps ?? entry.targetRepsMin ?? entry.targetRepsMax;
        const weight =
          previous?.weight ??
          entry.targetWeightKg ??
          (equipment.get(entry.exerciseId) === 'Bodyweight' ? 0 : null);
        await db.runAsync(
          `INSERT INTO workout_sets (id, workout_exercise_id, position, weight_kg, reps, set_type, is_completed, created_at)
           VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, 'working', 0, ?)`,
          [workoutExercise.id, setPosition, weight, reps, now],
        );
      }
    }
  }).catch(mapUniqueWorkoutError);
  const workout = await loadWorkout(db, workoutId);
  if (!workout) {
    throw new Error('Could not start the workout.');
  }
  return workout;
}

export type SetValues = {
  weightKg: number | null;
  reps: number | null;
};

function mapUniqueWorkoutError(error: unknown): never {
  if (error instanceof Error && /UNIQUE/i.test(error.message)) {
    throw new Error('Finish or discard the current workout first.');
  }
  throw error;
}

type SetContext = {
  setId: string;
  exerciseId: string;
  workoutId: string;
  isCompleted: boolean;
};

async function setContext(db: SQLiteDatabase, setId: string): Promise<SetContext> {
  const row = await db.getFirstAsync<{
    set_id: string;
    exercise_id: string;
    workout_id: string;
    is_completed: number;
    status: string;
  }>(
    `SELECT s.id AS set_id, we.id AS exercise_id, w.id AS workout_id,
       s.is_completed, w.status
     FROM workout_sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE s.id = ?`,
    [setId],
  );
  if (!row) {
    throw new Error('Workout set not found.');
  }
  if (row.status !== 'active') {
    throw new Error('Workout is not active.');
  }
  return {
    setId: row.set_id,
    exerciseId: row.exercise_id,
    workoutId: row.workout_id,
    isCompleted: row.is_completed === 1,
  };
}

async function exerciseContext(
  db: SQLiteDatabase,
  workoutExerciseId: string,
): Promise<{ exerciseId: string; workoutId: string }> {
  const row = await db.getFirstAsync<{ exercise_id: string; workout_id: string; status: string }>(
    `SELECT we.id AS exercise_id, w.id AS workout_id, w.status
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.id = ?`,
    [workoutExerciseId],
  );
  if (!row) {
    throw new Error('Workout exercise not found.');
  }
  if (row.status !== 'active') {
    throw new Error('Workout is not active.');
  }
  return { exerciseId: row.exercise_id, workoutId: row.workout_id };
}

function validateDraftValues(weightKg: number | null, reps: number | null): void {
  if (weightKg != null && (!Number.isFinite(weightKg) || weightKg < 0)) {
    throw new Error('Enter valid numbers for weight and reps.');
  }
  if (reps != null && (!Number.isInteger(reps) || reps < 1)) {
    throw new Error('Enter valid numbers for weight and reps.');
  }
}

export async function saveSetValues(db: SQLiteDatabase, setId: string, values: SetValues): Promise<void> {
  validateDraftValues(values.weightKg, values.reps);
  const context = await setContext(db, setId);
  if (context.isCompleted && (values.weightKg == null || values.reps == null)) {
    throw new Error('Enter weight and reps to complete a set.');
  }
  await db.runAsync('UPDATE workout_sets SET weight_kg = ?, reps = ? WHERE id = ?', [
    values.weightKg,
    values.reps,
    context.setId,
  ]);
}

export async function completeSet(db: SQLiteDatabase, setId: string, values: SetValues): Promise<void> {
  if (values.weightKg == null || values.reps == null) {
    throw new Error('Enter weight and reps to complete a set.');
  }
  validateDraftValues(values.weightKg, values.reps);
  const context = await setContext(db, setId);
  await db.runAsync(
    'UPDATE workout_sets SET weight_kg = ?, reps = ?, is_completed = 1 WHERE id = ?',
    [values.weightKg, values.reps, context.setId],
  );
}

export async function uncompleteSet(db: SQLiteDatabase, setId: string): Promise<void> {
  const context = await setContext(db, setId);
  await db.runAsync('UPDATE workout_sets SET is_completed = 0 WHERE id = ?', [context.setId]);
}

export async function addWorkoutExercise(
  db: SQLiteDatabase,
  workoutId: string,
  exerciseId: string,
): Promise<void> {
  const workout = await db.getFirstAsync<{ id: string; status: string }>(
    'SELECT id, status FROM workouts WHERE id = ?',
    [workoutId],
  );
  if (!workout) {
    throw new Error('Workout not found.');
  }
  if (workout.status !== 'active') {
    throw new Error('Workout is not active.');
  }
  const exercise = await db.getFirstAsync<{ id: string; equipment: string }>(
    'SELECT id, equipment FROM exercises WHERE id = ?',
    [exerciseId],
  );
  if (!exercise) {
    throw new Error('Exercise not found.');
  }
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    const position = await db.getFirstAsync<{ position: number }>(
      'SELECT COALESCE(MAX(position), -1) + 1 AS position FROM workout_exercises WHERE workout_id = ?',
      [workoutId],
    );
    const created = await db.getFirstAsync<{ id: string }>(
      `INSERT INTO workout_exercises (id, workout_id, exercise_id, position, notes)
       VALUES (lower(hex(randomblob(16))), ?, ?, ?, NULL)
       RETURNING id`,
      [workoutId, exerciseId, position?.position ?? 0],
    );
    if (!created) {
      throw new Error('Could not add the exercise.');
    }
    await db.runAsync(
      `INSERT INTO workout_sets (id, workout_exercise_id, position, weight_kg, reps, set_type, is_completed, created_at)
       VALUES (lower(hex(randomblob(16))), ?, 0, ?, NULL, 'working', 0, ?)`,
      [created.id, exercise.equipment === 'Bodyweight' ? 0 : null, now],
    );
  });
}

export async function addWorkoutSet(db: SQLiteDatabase, workoutExerciseId: string): Promise<void> {
  const context = await exerciseContext(db, workoutExerciseId);
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    const position = await db.getFirstAsync<{ position: number }>(
      'SELECT COALESCE(MAX(position), -1) + 1 AS position FROM workout_sets WHERE workout_exercise_id = ?',
      [context.exerciseId],
    );
    const last = await db.getFirstAsync<{ weight_kg: number | null; reps: number | null }>(
      `SELECT weight_kg, reps FROM workout_sets
       WHERE workout_exercise_id = ?
       ORDER BY position DESC LIMIT 1`,
      [context.exerciseId],
    );
    await db.runAsync(
      `INSERT INTO workout_sets (id, workout_exercise_id, position, weight_kg, reps, set_type, is_completed, created_at)
       VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, 'working', 0, ?)`,
      [context.exerciseId, position?.position ?? 0, last?.weight_kg ?? null, last?.reps ?? null, now],
    );
  });
}

async function renumberSets(db: SQLiteDatabase, workoutExerciseId: string): Promise<void> {
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM workout_sets WHERE workout_exercise_id = ? ORDER BY position',
    [workoutExerciseId],
  );
  for (const [position, row] of rows.entries()) {
    await db.runAsync('UPDATE workout_sets SET position = ? WHERE id = ?', [position, row.id]);
  }
}

async function renumberExercises(db: SQLiteDatabase, workoutId: string): Promise<void> {
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM workout_exercises WHERE workout_id = ? ORDER BY position',
    [workoutId],
  );
  for (const [position, row] of rows.entries()) {
    await db.runAsync('UPDATE workout_exercises SET position = ? WHERE id = ?', [position, row.id]);
  }
}

export async function removeWorkoutSet(db: SQLiteDatabase, setId: string): Promise<void> {
  const context = await setContext(db, setId);
  if (context.isCompleted) {
    throw new Error('Only unticked work can be removed.');
  }
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM workout_sets WHERE id = ?', [context.setId]);
    await renumberSets(db, context.exerciseId);
  });
}

export async function finishWorkout(db: SQLiteDatabase, id: string): Promise<void> {
  const workout = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM workouts WHERE id = ? AND status = 'active'",
    [id],
  );
  if (!workout) {
    const exists = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM workouts WHERE id = ?',
      [id],
    );
    throw new Error(exists ? 'Workout is not active.' : 'Workout not found.');
  }
  const exercises = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM workout_exercises WHERE workout_id = ?',
    [id],
  );
  if (!exercises || exercises.count === 0) {
    throw new Error('Add at least one exercise to finish.');
  }
  await db.runAsync(
    'UPDATE workouts SET status = ?, completed_at = ? WHERE id = ?',
    ['completed', new Date().toISOString(), id],
  );
}

export async function cancelWorkout(db: SQLiteDatabase, id: string): Promise<void> {
  const workout = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM workouts WHERE id = ? AND status = 'active'",
    [id],
  );
  if (!workout) {
    const exists = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM workouts WHERE id = ?',
      [id],
    );
    throw new Error(exists ? 'Workout is not active.' : 'Workout not found.');
  }
  await db.runAsync("UPDATE workouts SET status = 'cancelled' WHERE id = ?", [id]);
}

export async function removeWorkoutExercise(db: SQLiteDatabase, workoutExerciseId: string): Promise<void> {
  const context = await exerciseContext(db, workoutExerciseId);
  const completed = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM workout_sets WHERE workout_exercise_id = ? AND is_completed = 1 LIMIT 1',
    [context.exerciseId],
  );
  if (completed) {
    throw new Error('Only unticked work can be removed.');
  }
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM workout_sets WHERE workout_exercise_id = ?', [context.exerciseId]);
    await db.runAsync('DELETE FROM workout_exercises WHERE id = ?', [context.exerciseId]);
    await renumberExercises(db, context.workoutId);
  });
}

export type ExerciseSetRecord = {
  id: string;
  workoutId: string;
  workoutName: string;
  completedAt: string;
  weightKg: number | null;
  reps: number | null;
};

export type ExerciseBests = {
  bestWeight: number | null;
  bestEst1RM: number | null;
  bestBodyweightReps: number | null;
};

export type ExerciseVolumePoint = {
  workoutId: string;
  label: string;
  volume: number;
};

export type LastPerformance = {
  completedAt: string;
  sets: { weightKg: number | null; reps: number | null }[];
} | null;

const ELIGIBLE_SETS = `s.is_completed = 1 AND s.weight_kg IS NOT NULL AND s.reps IS NOT NULL`;

export async function listExerciseHistory(
  db: SQLiteDatabase,
  exerciseId: string,
  limit: number,
): Promise<ExerciseSetRecord[]> {
  const rows = await db.getAllAsync<
    ExerciseSetRecord & { workout_id: string; workout_name: string; completed_at: string; weight_kg: number | null }
  >(
    `SELECT s.id, we.workout_id, w.name AS workout_name, w.completed_at,
       s.weight_kg, s.reps
     FROM workout_sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND w.status = 'completed' AND ${ELIGIBLE_SETS}
     ORDER BY w.completed_at DESC, w.rowid DESC, s.position ASC
     LIMIT ?`,
    [exerciseId, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    workoutId: row.workout_id,
    workoutName: row.workout_name,
    completedAt: row.completed_at,
    weightKg: row.weight_kg,
    reps: row.reps,
  }));
}

export async function getExerciseBests(
  db: SQLiteDatabase,
  exerciseId: string,
  excludeWorkoutId?: string,
): Promise<ExerciseBests> {
  const params: string[] = [exerciseId];
  let exclusion = '';
  if (excludeWorkoutId) {
    exclusion = 'AND we.workout_id != ?';
    params.push(excludeWorkoutId);
  }
  const row = await db.getFirstAsync<{
    best_weight: number | null;
    best_est_1rm: number | null;
    best_bodyweight_reps: number | null;
  }>(
    `SELECT MAX(s.weight_kg) AS best_weight,
       MAX(CASE WHEN s.reps BETWEEN 1 AND 12 THEN s.weight_kg * 36.0 / (37 - s.reps) END) AS best_est_1rm,
       MAX(CASE WHEN s.weight_kg = 0 THEN s.reps END) AS best_bodyweight_reps
     FROM workout_sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND w.status = 'completed' AND ${ELIGIBLE_SETS} ${exclusion}`,
    params,
  );
  return {
    bestWeight: row?.best_weight ?? null,
    bestEst1RM: row?.best_est_1rm ?? null,
    bestBodyweightReps: row?.best_bodyweight_reps ?? null,
  };
}

export async function getExerciseVolumeTrend(
  db: SQLiteDatabase,
  exerciseId: string,
  limit = 8,
): Promise<ExerciseVolumePoint[]> {
  const rows = await db.getAllAsync<{ workout_id: string; completed_at: string; volume: number }>(
    `SELECT we.workout_id, w.completed_at, SUM(s.weight_kg * s.reps) AS volume
     FROM workout_sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND w.status = 'completed' AND ${ELIGIBLE_SETS}
     GROUP BY we.workout_id
     ORDER BY MAX(w.completed_at) DESC, MAX(w.rowid) DESC
     LIMIT ?`,
    [exerciseId, limit],
  );
  return rows
    .slice()
    .reverse()
    .map((row) => ({
      workoutId: row.workout_id,
      label: row.completed_at,
      volume: row.volume,
    }));
}

export async function getLastPerformance(
  db: SQLiteDatabase,
  exerciseId: string,
  excludeWorkoutId?: string,
): Promise<LastPerformance> {
  const params: string[] = [exerciseId];
  let exclusion = '';
  if (excludeWorkoutId) {
    exclusion = 'AND w.id != ?';
    params.push(excludeWorkoutId);
  }
  const workout = await db.getFirstAsync<{ id: string; completed_at: string }>(
    `SELECT DISTINCT w.id, w.completed_at
     FROM workouts w
     JOIN workout_exercises we ON we.workout_id = w.id
     JOIN workout_sets s ON s.workout_exercise_id = we.id
     WHERE we.exercise_id = ? AND w.status = 'completed' AND ${ELIGIBLE_SETS} ${exclusion}
     ORDER BY w.completed_at DESC, w.rowid DESC
     LIMIT 1`,
    params,
  );
  if (!workout) {
    return null;
  }
  const sets = await db.getAllAsync<{ weight_kg: number | null; reps: number | null }>(
    `SELECT s.weight_kg, s.reps
     FROM workout_sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id
     WHERE we.workout_id = ? AND we.exercise_id = ?
       AND s.is_completed = 1 AND s.weight_kg IS NOT NULL AND s.reps IS NOT NULL
     ORDER BY s.position ASC`,
    [workout.id, exerciseId],
  );
  return {
    completedAt: workout.completed_at,
    sets: sets.map((set) => ({ weightKg: set.weight_kg, reps: set.reps })),
  };
}
