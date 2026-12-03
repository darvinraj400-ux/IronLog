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

export async function listRecent(db: SQLiteDatabase, limit = 5): Promise<WorkoutSummary[]> {
  const rows = await db.getAllAsync<WorkoutSummaryRow>(
    `SELECT w.id, w.name, w.status, w.started_at, w.completed_at, w.routine_id, w.notes,
       (SELECT COUNT(*) FROM workout_exercises we WHERE we.workout_id = w.id) AS exercise_count,
       (SELECT COUNT(*) FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
         WHERE we.workout_id = w.id AND s.is_completed = 1) AS completed_sets,
       (SELECT COUNT(*) FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
         WHERE we.workout_id = w.id) AS total_sets
     FROM workouts w
     WHERE w.status = 'completed'
     ORDER BY w.completed_at DESC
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
  const created = await db.getFirstAsync<{ id: string }>(
    `INSERT INTO workouts (id, routine_id, name, started_at, completed_at, status, notes)
     VALUES (lower(hex(randomblob(16))), NULL, ?, ?, NULL, 'active', NULL)
     RETURNING id`,
    [autoWorkoutName(), now],
  );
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
      const reps = entry.targetRepsMin ?? entry.targetRepsMax;
      const weight =
        entry.targetWeightKg ?? (equipment.get(entry.exerciseId) === 'Bodyweight' ? 0 : null);
      for (let setPosition = 0; setPosition < entry.targetSets; setPosition += 1) {
        await db.runAsync(
          `INSERT INTO workout_sets (id, workout_exercise_id, position, weight_kg, reps, set_type, is_completed, created_at)
           VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, 'working', 0, ?)`,
          [workoutExercise.id, setPosition, weight, reps, now],
        );
      }
    }
  });
  const workout = await loadWorkout(db, workoutId);
  if (!workout) {
    throw new Error('Could not start the workout.');
  }
  return workout;
}
