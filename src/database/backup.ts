import type { SQLiteDatabase } from 'expo-sqlite';

export type BackupExercise = {
  id: string;
  name: string;
  muscle_group: string;
  equipment: string;
  movement_pattern: string;
  description: string | null;
  is_custom: 0 | 1;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

export type BackupRoutine = {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
};

export type BackupRoutineExercise = {
  id: string;
  routine_id: string;
  exercise_id: string;
  position: number;
  target_sets: number;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_weight_kg: number | null;
  rest_seconds: number | null;
  notes: string | null;
};

export type BackupWorkout = {
  id: string;
  routine_id: string | null;
  name: string;
  started_at: string;
  completed_at: string | null;
  status: 'active' | 'completed' | 'cancelled';
  notes: string | null;
};

export type BackupWorkoutExercise = {
  id: string;
  workout_id: string;
  exercise_id: string;
  position: number;
  notes: string | null;
};

export type BackupWorkoutSet = {
  id: string;
  workout_exercise_id: string;
  position: number;
  weight_kg: number | null;
  reps: number | null;
  rpe: number | null;
  set_type: 'working' | 'warmup';
  is_completed: 0 | 1;
  notes: string | null;
  created_at: string;
};

export type BackupData = {
  exercises: BackupExercise[];
  routines: BackupRoutine[];
  routineExercises: BackupRoutineExercise[];
  workouts: BackupWorkout[];
  workoutExercises: BackupWorkoutExercise[];
  workoutSets: BackupWorkoutSet[];
};

export type BackupDocument = {
  format: 'ironlog-backup';
  version: 1;
  exportedAt: string;
  data: BackupData;
};

export type ImportSummary = {
  exercises: number;
  routines: number;
  routineExercises: number;
  workouts: number;
  workoutExercises: number;
  workoutSets: number;
};

const STATUSES = ['active', 'completed', 'cancelled'];
const SET_TYPES = ['working', 'warmup'];

function fail(message: string): never {
  throw new Error(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function tableName(key: keyof BackupData): string {
  switch (key) {
    case 'exercises':
      return 'exercises';
    case 'routines':
      return 'routines';
    case 'routineExercises':
      return 'routine_exercises';
    case 'workouts':
      return 'workouts';
    case 'workoutExercises':
      return 'workout_exercises';
    case 'workoutSets':
      return 'workout_sets';
  }
}

function rowError(table: string, index: number, problem: string): never {
  return fail(`Row ${index} of "${table}" ${problem}.`);
}

function reqString(row: Record<string, unknown>, table: string, index: number, field: string, what = field): string {
  const value = row[field];
  if (typeof value !== 'string' || value.trim().length === 0) {
    rowError(table, index, `is missing ${what}`);
  }
  return value as string;
}

function optString(row: Record<string, unknown>, table: string, index: number, field: string): string | null {
  const value = row[field];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    rowError(table, index, `has an invalid ${field}`);
  }
  return value as string;
}

function reqInt(row: Record<string, unknown>, table: string, index: number, field: string, min: number): number {
  const value = row[field];
  if (!Number.isInteger(value) || (value as number) < min) {
    rowError(table, index, `has an invalid ${field}`);
  }
  return value as number;
}

function optInt(row: Record<string, unknown>, table: string, index: number, field: string, min: number): number | null {
  const value = row[field];
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || (value as number) < min) {
    rowError(table, index, `has an invalid ${field}`);
  }
  return value as number;
}

function optNumber(row: Record<string, unknown>, table: string, index: number, field: string, min: number, max = Infinity): number | null {
  const value = row[field];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    rowError(table, index, `has an invalid ${field}`);
  }
  return value as number;
}

function optFlag(row: Record<string, unknown>, table: string, index: number, field: string): 0 | 1 {
  const value = row[field];
  if (value !== 0 && value !== 1) {
    rowError(table, index, `has an invalid ${field}`);
  }
  return value as 0 | 1;
}

function reqEnum(row: Record<string, unknown>, table: string, index: number, field: string, allowed: string[]): string {
  const value = row[field];
  if (typeof value !== 'string' || !allowed.includes(value)) {
    rowError(table, index, `has an invalid ${field} "${String(value)}"`);
  }
  return value as string;
}

export function parseBackupDocument(text: string): BackupDocument {
  if (typeof text !== 'string' || text.trim().length === 0) {
    fail('Paste an IronLog backup to import.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    fail('This is not a valid backup file. Paste the JSON text from an IronLog export.');
  }
  if (!isRecord(parsed) || parsed.format !== 'ironlog-backup') {
    fail('This file is not an IronLog backup.');
  }
  if (parsed.version !== 1) {
    if (typeof parsed.version === 'number' && parsed.version > 1) {
      fail('This backup needs a newer version of IronLog. Update the app and try again.');
    }
    fail('Unsupported backup version.');
  }
  if (!isRecord(parsed.data)) {
    fail('This file is not an IronLog backup.');
  }
  const data = parsed.data;
  const tables = ['exercises', 'routines', 'routineExercises', 'workouts', 'workoutExercises', 'workoutSets'] as const;
  const out = {} as Record<string, unknown[]>;
  for (const key of tables) {
    if (!Array.isArray(data[key])) {
      fail(`Backup is missing the "${tableName(key)}" section.`);
    }
    out[key] = data[key] as unknown[];
  }

  const seenIds = new Map<string, Set<string>>();
  const seenPositions = new Map<string, Set<string>>();
  const seenNames = new Map<string, string>();
  function uniqueId(table: string, index: number, id: unknown): string {
    if (typeof id !== 'string' || id.length === 0) {
      rowError(table, index, 'is missing its id');
    }
    let set = seenIds.get(table);
    if (!set) {
      set = new Set();
      seenIds.set(table, set);
    }
    if (set.has(id as string)) {
      rowError(table, index, `duplicates id "${id as string}"`);
    }
    set.add(id as string);
    return id as string;
  }
  function uniquePosition(table: string, index: number, parent: string, position: number) {
    const key = `${parent}:${position}`;
    let set = seenPositions.get(table);
    if (!set) {
      set = new Set();
      seenPositions.set(table, set);
    }
    if (set.has(key)) {
      rowError(table, index, `duplicates position ${position} in ${parent}`);
    }
    set.add(key);
  }

  const exercises: BackupExercise[] = (out.exercises as unknown[]).map((entry, index) => {
    if (!isRecord(entry)) rowError('exercises', index, 'is not an object');
    const row = entry as Record<string, unknown>;
    const id = uniqueId('exercises', index, row.id);
    const name = reqString(row, 'exercises', index, 'name');
    const folded = name.trim().toLowerCase();
    if (seenNames.has(folded)) {
      fail(`Two exercises share the name "${name.trim()}".`);
    }
    seenNames.set(folded, id);
    return {
      id,
      name,
      muscle_group: reqString(row, 'exercises', index, 'muscle_group'),
      equipment: reqString(row, 'exercises', index, 'equipment'),
      movement_pattern: reqString(row, 'exercises', index, 'movement_pattern'),
      description: optString(row, 'exercises', index, 'description'),
      is_custom: optFlag(row, 'exercises', index, 'is_custom'),
      created_at: reqString(row, 'exercises', index, 'created_at', 'created_at'),
      updated_at: reqString(row, 'exercises', index, 'updated_at', 'updated_at'),
      archived_at: optString(row, 'exercises', index, 'archived_at'),
    };
  });

  const routines: BackupRoutine[] = (out.routines as unknown[]).map((entry, index) => {
    if (!isRecord(entry)) rowError('routines', index, 'is not an object');
    const row = entry as Record<string, unknown>;
    return {
      id: uniqueId('routines', index, row.id),
      name: reqString(row, 'routines', index, 'name'),
      description: optString(row, 'routines', index, 'description'),
      created_at: reqString(row, 'routines', index, 'created_at', 'created_at'),
      updated_at: reqString(row, 'routines', index, 'updated_at', 'updated_at'),
    };
  });

  const routineExercises: BackupRoutineExercise[] = (out.routineExercises as unknown[]).map((entry, index) => {
    if (!isRecord(entry)) rowError('routine_exercises', index, 'is not an object');
    const row = entry as Record<string, unknown>;
    const id = uniqueId('routine_exercises', index, row.id);
    const routineId = reqString(row, 'routineExercises', index, 'routine_id', 'routine_id');
    const exerciseId = reqString(row, 'routineExercises', index, 'exercise_id', 'exercise_id');
    const position = reqInt(row, 'routine_exercises', index, 'position', 0);
    uniquePosition('routine_exercises', index, routineId, position);
    const targetSets = reqInt(row, 'routine_exercises', index, 'target_sets', 1);
    const targetRepsMin = optInt(row, 'routine_exercises', index, 'target_reps_min', 1);
    const targetRepsMax = optInt(row, 'routine_exercises', index, 'target_reps_max', 1);
    if (targetRepsMin != null && targetRepsMax != null && targetRepsMin > targetRepsMax) {
      rowError('routine_exercises', index, 'has minimum reps above maximum reps');
    }
    return {
      id,
      routine_id: routineId,
      exercise_id: exerciseId,
      position,
      target_sets: targetSets,
      target_reps_min: targetRepsMin,
      target_reps_max: targetRepsMax,
      target_weight_kg: optNumber(row, 'routine_exercises', index, 'target_weight_kg', 0),
      rest_seconds: optNumber(row, 'routine_exercises', index, 'rest_seconds', 0),
      notes: optString(row, 'routine_exercises', index, 'notes'),
    };
  });

  const workouts: BackupWorkout[] = (out.workouts as unknown[]).map((entry, index) => {
    if (!isRecord(entry)) rowError('workouts', index, 'is not an object');
    const row = entry as Record<string, unknown>;
    const id = uniqueId('workouts', index, row.id);
    const routineIdRaw = row.routine_id;
    const routineId = routineIdRaw === undefined || routineIdRaw === null ? null : String(routineIdRaw);
    if (routineIdRaw != null && typeof routineIdRaw !== 'string') {
      rowError('workouts', index, 'has an invalid routine_id');
    }
    const startedAt = reqString(row, 'workouts', index, 'started_at', 'started_at');
    const completedAt = optString(row, 'workouts', index, 'completed_at');
    if (completedAt != null && completedAt < startedAt) {
      rowError('workouts', index, 'ends before it starts');
    }
    const status = reqEnum(row, 'workouts', index, 'status', STATUSES) as BackupWorkout['status'];
    if (status === 'completed' && completedAt == null) {
      rowError('workouts', index, 'needs completed_at for a completed workout');
    }
    if (status === 'active' && completedAt != null) {
      rowError('workouts', index, 'must not have completed_at while active');
    }
    return {
      id,
      routine_id: routineId,
      name: reqString(row, 'workouts', index, 'name'),
      started_at: startedAt,
      completed_at: completedAt,
      status,
      notes: optString(row, 'workouts', index, 'notes'),
    };
  });

  const workoutExercises: BackupWorkoutExercise[] = (out.workoutExercises as unknown[]).map((entry, index) => {
    if (!isRecord(entry)) rowError('workout_exercises', index, 'is not an object');
    const row = entry as Record<string, unknown>;
    const id = uniqueId('workout_exercises', index, row.id);
    const workoutId = reqString(row, 'workoutExercises', index, 'workout_id', 'workout_id');
    const exerciseId = reqString(row, 'workoutExercises', index, 'exercise_id', 'exercise_id');
    const position = reqInt(row, 'workout_exercises', index, 'position', 0);
    uniquePosition('workout_exercises', index, workoutId, position);
    return {
      id,
      workout_id: workoutId,
      exercise_id: exerciseId,
      position,
      notes: optString(row, 'workout_exercises', index, 'notes'),
    };
  });

  const workoutSets: BackupWorkoutSet[] = (out.workoutSets as unknown[]).map((entry, index) => {
    if (!isRecord(entry)) rowError('workout_sets', index, 'is not an object');
    const row = entry as Record<string, unknown>;
    const id = uniqueId('workout_sets', index, row.id);
    const workoutExerciseId = reqString(row, 'workoutSets', index, 'workout_exercise_id', 'workout_exercise_id');
    const position = reqInt(row, 'workout_sets', index, 'position', 0);
    uniquePosition('workout_sets', index, workoutExerciseId, position);
    const weightKg = optNumber(row, 'workout_sets', index, 'weight_kg', 0);
    const reps = optInt(row, 'workout_sets', index, 'reps', 1);
    const rpe = optNumber(row, 'workout_sets', index, 'rpe', 1, 10);
    const setType = reqEnum(row, 'workout_sets', index, 'set_type', SET_TYPES) as BackupWorkoutSet['set_type'];
    const isCompleted = optFlag(row, 'workout_sets', index, 'is_completed');
    if (isCompleted === 1 && (weightKg == null || reps == null)) {
      rowError('workout_sets', index, 'needs weight and reps when completed');
    }
    return {
      id,
      workout_exercise_id: workoutExerciseId,
      position,
      weight_kg: weightKg,
      reps,
      rpe,
      set_type: setType,
      is_completed: isCompleted,
      notes: optString(row, 'workout_sets', index, 'notes'),
      created_at: reqString(row, 'workout_sets', index, 'created_at', 'created_at'),
    };
  });

  const exerciseIds = new Set(exercises.map((row) => row.id));
  const routineIds = new Set(routines.map((row) => row.id));
  const workoutIds = new Set(workouts.map((row) => row.id));
  const workoutExerciseIds = new Set(workoutExercises.map((row) => row.id));
  function ref(table: string, index: number, kind: string, value: string, known: Set<string>) {
    if (!known.has(value)) {
      rowError(table, index, `refers to unknown ${kind} "${value}"`);
    }
  }
  routineExercises.forEach((row, index) => {
    ref('routine_exercises', index, 'routine', row.routine_id, routineIds);
    ref('routine_exercises', index, 'exercise', row.exercise_id, exerciseIds);
  });
  workouts.forEach((row, index) => {
    if (row.routine_id != null) {
      ref('workouts', index, 'routine', row.routine_id, routineIds);
    }
  });
  workoutExercises.forEach((row, index) => {
    ref('workout_exercises', index, 'workout', row.workout_id, workoutIds);
    ref('workout_exercises', index, 'exercise', row.exercise_id, exerciseIds);
  });
  workoutSets.forEach((row, index) => {
    ref('workout_sets', index, 'workout exercise', row.workout_exercise_id, workoutExerciseIds);
  });

  const activeCount = workouts.filter((row) => row.status === 'active').length;
  if (activeCount > 1) {
    fail('Backup contains more than one active workout.');
  }

  return {
    format: 'ironlog-backup',
    version: 1,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date(0).toISOString(),
    data: { exercises, routines, routineExercises, workouts, workoutExercises, workoutSets },
  };
}

export function previewBackup(doc: BackupDocument): ImportSummary {
  return {
    exercises: doc.data.exercises.length,
    routines: doc.data.routines.length,
    routineExercises: doc.data.routineExercises.length,
    workouts: doc.data.workouts.length,
    workoutExercises: doc.data.workoutExercises.length,
    workoutSets: doc.data.workoutSets.length,
  };
}

export async function importBackup(db: SQLiteDatabase, input: unknown): Promise<ImportSummary> {
  let text: string;
  if (typeof input === 'string') {
    text = input;
  } else {
    try {
      const serialized = JSON.stringify(input ?? null);
      if (typeof serialized !== 'string') {
        throw new Error('not-serializable');
      }
      text = serialized;
    } catch {
      throw new Error('This file is not an IronLog backup.');
    }
  }
  const doc = parseBackupDocument(text);
  const active = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM workouts WHERE status = 'active' LIMIT 1",
  );
  if (active) {
    throw new Error('Finish or discard the current workout first.');
  }
  const summary = previewBackup(doc);
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM workout_sets');
    await db.execAsync('DELETE FROM workout_exercises');
    await db.execAsync('DELETE FROM workouts');
    await db.execAsync('DELETE FROM routine_exercises');
    await db.execAsync('DELETE FROM routines');
    await db.execAsync('DELETE FROM exercises WHERE is_custom = 1');
    const remaining = await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM exercises');
    const namesInDb = new Map(remaining.map((row) => [row.name.trim().toLowerCase(), row.id]));
    const idsInDb = new Set(remaining.map((row) => row.id));
    for (const row of doc.data.exercises) {
      if (row.is_custom === 1 && idsInDb.has(row.id)) {
        throw new Error(`An exercise with this id already exists: "${row.id}".`);
      }
      const clash = namesInDb.get(row.name.trim().toLowerCase());
      if (clash !== undefined && clash !== row.id) {
        throw new Error(`An exercise named "${row.name.trim()}" already exists.`);
      }
      namesInDb.set(row.name.trim().toLowerCase(), row.id);
    }
    for (const row of doc.data.exercises) {
      const name = row.name.trim();
      if (row.is_custom === 1) {
        await db.runAsync(
          `INSERT INTO exercises (id, name, muscle_group, equipment, movement_pattern,
            description, is_custom, created_at, updated_at, archived_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
          [row.id, name, row.muscle_group, row.equipment, row.movement_pattern, row.description, row.created_at, row.updated_at, row.archived_at],
        );
      } else {
        await db.runAsync(
          `INSERT OR REPLACE INTO exercises (id, name, muscle_group, equipment, movement_pattern,
            description, is_custom, created_at, updated_at, archived_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
          [row.id, name, row.muscle_group, row.equipment, row.movement_pattern, row.description, row.created_at, row.updated_at, row.archived_at],
        );
      }
    }
    for (const row of doc.data.routines) {
      await db.runAsync(
        'INSERT INTO routines (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [row.id, row.name, row.description, row.created_at, row.updated_at],
      );
    }
    for (const row of doc.data.routineExercises) {
      await db.runAsync(
        `INSERT INTO routine_exercises (id, routine_id, exercise_id, position, target_sets,
          target_reps_min, target_reps_max, target_weight_kg, rest_seconds, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [row.id, row.routine_id, row.exercise_id, row.position, row.target_sets, row.target_reps_min, row.target_reps_max, row.target_weight_kg, row.rest_seconds, row.notes],
      );
    }
    for (const row of doc.data.workouts) {
      await db.runAsync(
        `INSERT INTO workouts (id, routine_id, name, started_at, completed_at, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [row.id, row.routine_id, row.name, row.started_at, row.completed_at, row.status, row.notes],
      );
    }
    for (const row of doc.data.workoutExercises) {
      await db.runAsync(
        'INSERT INTO workout_exercises (id, workout_id, exercise_id, position, notes) VALUES (?, ?, ?, ?, ?)',
        [row.id, row.workout_id, row.exercise_id, row.position, row.notes],
      );
    }
    for (const row of doc.data.workoutSets) {
      await db.runAsync(
        `INSERT INTO workout_sets (id, workout_exercise_id, position, weight_kg, reps, rpe, set_type, is_completed, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [row.id, row.workout_exercise_id, row.position, row.weight_kg, row.reps, row.rpe, row.set_type, row.is_completed, row.notes, row.created_at],
      );
    }
  });
  return summary;
}

export async function exportDatabase(db: SQLiteDatabase): Promise<BackupDocument> {
  const exercises = await db.getAllAsync<BackupExercise>(
    `SELECT id, name, muscle_group, equipment, movement_pattern, description,
       is_custom, created_at, updated_at, archived_at
     FROM exercises ORDER BY rowid`,
  );
  const routines = await db.getAllAsync<BackupRoutine>(
    'SELECT id, name, description, created_at, updated_at FROM routines ORDER BY rowid',
  );
  const routineExercises = await db.getAllAsync<BackupRoutineExercise>(
    `SELECT id, routine_id, exercise_id, position, target_sets, target_reps_min,
       target_reps_max, target_weight_kg, rest_seconds, notes
     FROM routine_exercises ORDER BY routine_id, position`,
  );
  const workouts = await db.getAllAsync<BackupWorkout>(
    `SELECT id, routine_id, name, started_at, completed_at, status, notes
     FROM workouts ORDER BY rowid`,
  );
  const workoutExercises = await db.getAllAsync<BackupWorkoutExercise>(
    `SELECT id, workout_id, exercise_id, position, notes
     FROM workout_exercises ORDER BY workout_id, position`,
  );
  const workoutSets = await db.getAllAsync<BackupWorkoutSet>(
    `SELECT id, workout_exercise_id, position, weight_kg, reps, rpe, set_type,
       is_completed, notes, created_at
     FROM workout_sets ORDER BY workout_exercise_id, position`,
  );
  return {
    format: 'ironlog-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: { exercises, routines, routineExercises, workouts, workoutExercises, workoutSets },
  };
}
