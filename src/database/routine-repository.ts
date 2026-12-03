import type { SQLiteDatabase } from 'expo-sqlite';

export type RoutineEntryInput = {
  exerciseId: string;
  targetSets: number;
  targetRepsMin?: number | null;
  targetRepsMax?: number | null;
  targetWeightKg?: number | null;
  restSeconds?: number | null;
  notes?: string | null;
};

export type RoutineInput = {
  name: string;
  description?: string | null;
  entries: RoutineEntryInput[];
};

export type RoutineEntry = {
  id: string;
  exerciseId: string;
  exerciseName: string | null;
  exerciseArchived: boolean;
  position: number;
  targetSets: number;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  targetWeightKg: number | null;
  restSeconds: number | null;
  notes: string | null;
};

export type Routine = {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  entries: RoutineEntry[];
};

export type RoutineSummary = {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  exerciseCount: number;
  totalSets: number;
};

type RoutineRow = {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
};

type RoutineEntryRow = {
  id: string;
  exercise_id: string;
  exercise_name: string | null;
  exercise_archived_at: string | null;
  position: number;
  target_sets: number;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_weight_kg: number | null;
  rest_seconds: number | null;
  notes: string | null;
};

type RoutineSummaryRow = RoutineRow & {
  exercise_count: number;
  total_sets: number;
};

function mapRoutineEntry(row: RoutineEntryRow): RoutineEntry {
  return {
    id: row.id,
    exerciseId: row.exercise_id,
    exerciseName: row.exercise_name,
    exerciseArchived: row.exercise_archived_at !== null,
    position: row.position,
    targetSets: row.target_sets,
    targetRepsMin: row.target_reps_min,
    targetRepsMax: row.target_reps_max,
    targetWeightKg: row.target_weight_kg,
    restSeconds: row.rest_seconds,
    notes: row.notes,
  };
}

function normalizeInput(input: RoutineInput) {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Routine name is required.');
  }
  if (input.entries.length === 0) {
    throw new Error('A routine needs at least one exercise.');
  }
  return {
    name,
    description: input.description?.trim() || null,
    entries: input.entries.map((entry) => {
      if (!Number.isInteger(entry.targetSets)) {
        throw new Error('Target sets must be a whole number.');
      }
      if (entry.targetSets < 1) {
        throw new Error('Target sets must be at least 1.');
      }
      if (
        entry.targetRepsMin != null &&
        (!Number.isInteger(entry.targetRepsMin) || entry.targetRepsMin < 1)
      ) {
        throw new Error('Reps must be whole numbers of at least 1.');
      }
      if (
        entry.targetRepsMax != null &&
        (!Number.isInteger(entry.targetRepsMax) || entry.targetRepsMax < 1)
      ) {
        throw new Error('Reps must be whole numbers of at least 1.');
      }
      if (entry.targetWeightKg != null && (!Number.isFinite(entry.targetWeightKg) || entry.targetWeightKg < 0)) {
        throw new Error('Enter valid numbers for sets, reps, weight, and rest.');
      }
      if (entry.restSeconds != null && (!Number.isFinite(entry.restSeconds) || entry.restSeconds < 0)) {
        throw new Error('Enter valid numbers for sets, reps, weight, and rest.');
      }
      if (
        entry.targetRepsMin != null &&
        entry.targetRepsMax != null &&
        entry.targetRepsMin > entry.targetRepsMax
      ) {
        throw new Error('Minimum reps cannot exceed maximum reps.');
      }
      return {
        exerciseId: entry.exerciseId,
        targetSets: entry.targetSets,
        targetRepsMin: entry.targetRepsMin ?? null,
        targetRepsMax: entry.targetRepsMax ?? null,
        targetWeightKg: entry.targetWeightKg ?? null,
        restSeconds: entry.restSeconds ?? null,
        notes: entry.notes?.trim() || null,
      };
    }),
  };
}

async function assertExercisesExist(db: SQLiteDatabase, exerciseIds: string[]): Promise<void> {
  const unique = [...new Set(exerciseIds)];
  if (unique.length === 0) return;
  const placeholders = unique.map(() => '?').join(', ');
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM exercises WHERE id IN (${placeholders})`,
    unique,
  );
  if (rows.length !== unique.length) {
    throw new Error('Exercise not found.');
  }
}

export async function listRoutines(db: SQLiteDatabase): Promise<RoutineSummary[]> {
  const rows = await db.getAllAsync<RoutineSummaryRow>(
    `SELECT r.id, r.name, r.description, r.created_at, r.updated_at,
       (SELECT COUNT(*) FROM routine_exercises re WHERE re.routine_id = r.id) AS exercise_count,
       (SELECT COALESCE(SUM(re.target_sets), 0) FROM routine_exercises re WHERE re.routine_id = r.id) AS total_sets
     FROM routines r
     ORDER BY r.updated_at DESC`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    exerciseCount: row.exercise_count,
    totalSets: row.total_sets,
  }));
}

export async function getRoutineById(
  db: SQLiteDatabase,
  id: string,
): Promise<Routine | null> {
  const row = await db.getFirstAsync<RoutineRow>(
    'SELECT id, name, description, created_at, updated_at FROM routines WHERE id = ?',
    [id],
  );
  if (!row) {
    return null;
  }
  const entries = await db.getAllAsync<RoutineEntryRow>(
    `SELECT re.id, re.exercise_id, e.name AS exercise_name, e.archived_at AS exercise_archived_at,
       re.position, re.target_sets, re.target_reps_min, re.target_reps_max,
       re.target_weight_kg, re.rest_seconds, re.notes
     FROM routine_exercises re
     LEFT JOIN exercises e ON e.id = re.exercise_id
     WHERE re.routine_id = ?
     ORDER BY re.position`,
    [id],
  );
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    entries: entries.map(mapRoutineEntry),
  };
}

export async function updateRoutine(
  db: SQLiteDatabase,
  id: string,
  input: RoutineInput,
): Promise<void> {
  const values = normalizeInput(input);
  const now = new Date().toISOString();
  await assertExercisesExist(
    db,
    values.entries.map((entry) => entry.exerciseId),
  );
  await db.withTransactionAsync(async () => {
    const result = await db.runAsync(
      'UPDATE routines SET name = ?, description = ?, updated_at = ? WHERE id = ?',
      [values.name, values.description, now, id],
    );
    if (result.changes !== 1) {
      throw new Error('Routine not found.');
    }
    await db.runAsync('DELETE FROM routine_exercises WHERE routine_id = ?', [id]);
    for (const [position, entry] of values.entries.entries()) {
      await db.runAsync(
        `INSERT INTO routine_exercises (
           id, routine_id, exercise_id, position, target_sets, target_reps_min,
           target_reps_max, target_weight_kg, rest_seconds, notes
         ) VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          entry.exerciseId,
          position,
          entry.targetSets,
          entry.targetRepsMin,
          entry.targetRepsMax,
          entry.targetWeightKg,
          entry.restSeconds,
          entry.notes,
        ],
      );
    }
  });
}

export async function deleteRoutine(db: SQLiteDatabase, id: string): Promise<void> {
  const result = await db.runAsync('DELETE FROM routines WHERE id = ?', [id]);
  if (result.changes !== 1) {
    throw new Error('Routine not found.');
  }
}

export async function createRoutine(
  db: SQLiteDatabase,
  input: RoutineInput,
): Promise<Routine> {
  const values = normalizeInput(input);
  const now = new Date().toISOString();
  await assertExercisesExist(
    db,
    values.entries.map((entry) => entry.exerciseId),
  );
  let routineId = '';
  await db.withTransactionAsync(async () => {
    const parent = await db.getFirstAsync<{ id: string }>(
      `INSERT INTO routines (id, name, description, created_at, updated_at)
       VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?)
       RETURNING id`,
      [values.name, values.description, now, now],
    );
    if (!parent) {
      throw new Error('Could not create the routine.');
    }
    routineId = parent.id;
    for (const [position, entry] of values.entries.entries()) {
      await db.runAsync(
        `INSERT INTO routine_exercises (
           id, routine_id, exercise_id, position, target_sets, target_reps_min,
           target_reps_max, target_weight_kg, rest_seconds, notes
         ) VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          routineId,
          entry.exerciseId,
          position,
          entry.targetSets,
          entry.targetRepsMin,
          entry.targetRepsMax,
          entry.targetWeightKg,
          entry.restSeconds,
          entry.notes,
        ],
      );
    }
  });
  const created = await getRoutineById(db, routineId);
  if (!created) {
    throw new Error('Could not create the routine.');
  }
  return created;
}
