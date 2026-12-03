import type { SQLiteDatabase } from 'expo-sqlite';

export type CustomExerciseInput = {
  name: string;
  muscleGroup: string;
  equipment: string;
  movementPattern: string;
  description?: string | null;
};

export type Exercise = CustomExerciseInput & {
  id: string;
  isCustom: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
};

type ExerciseRow = {
  id: string;
  name: string;
  muscle_group: string;
  equipment: string;
  movement_pattern: string;
  description: string | null;
  is_custom: number;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

const EXERCISE_COLUMNS = `
  id, name, muscle_group, equipment, movement_pattern, description,
  is_custom, created_at, updated_at, archived_at
`;

function mapExercise(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    name: row.name,
    muscleGroup: row.muscle_group,
    equipment: row.equipment,
    movementPattern: row.movement_pattern,
    description: row.description,
    isCustom: row.is_custom === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
  };
}

function normalizeInput(input: CustomExerciseInput) {
  const normalized = {
    name: input.name.trim(),
    muscleGroup: input.muscleGroup.trim(),
    equipment: input.equipment.trim(),
    movementPattern: input.movementPattern.trim(),
    description: input.description?.trim() || null,
  };

  if (
    !normalized.name ||
    !normalized.muscleGroup ||
    !normalized.equipment ||
    !normalized.movementPattern
  ) {
    throw new Error('Exercise name, muscle group, equipment, and movement pattern are required.');
  }

  return normalized;
}

function rethrowRepositoryError(error: unknown): never {
  if (
    error instanceof Error &&
    error.message.includes('UNIQUE constraint failed: exercises.name')
  ) {
    throw new Error('An exercise with this name already exists.');
  }
  throw error;
}

async function assertNameAvailable(
  db: SQLiteDatabase,
  name: string,
  excludeId?: string,
): Promise<void> {
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM exercises WHERE name = ? COLLATE NOCASE AND id != ?',
    [name, excludeId ?? ''],
  );
  if (existing) {
    throw new Error('An exercise with this name already exists.');
  }
}

async function rethrowSaveError(
  db: SQLiteDatabase,
  name: string,
  excludeId: string | undefined,
  error: unknown,
): Promise<never> {
  try {
    await assertNameAvailable(db, name, excludeId);
  } catch (duplicate) {
    throw duplicate;
  }
  rethrowRepositoryError(error);
}

export async function listActiveExercises(db: SQLiteDatabase): Promise<Exercise[]> {
  const rows = await db.getAllAsync<ExerciseRow>(
    `SELECT ${EXERCISE_COLUMNS} FROM exercises
     WHERE archived_at IS NULL
     ORDER BY is_custom, name COLLATE NOCASE`,
  );
  return rows.map(mapExercise);
}

export async function getExerciseById(
  db: SQLiteDatabase,
  id: string,
): Promise<Exercise | null> {
  const row = await db.getFirstAsync<ExerciseRow>(
    `SELECT ${EXERCISE_COLUMNS} FROM exercises
     WHERE id = ? AND archived_at IS NULL`,
    [id],
  );
  return row ? mapExercise(row) : null;
}

export async function createCustomExercise(
  db: SQLiteDatabase,
  input: CustomExerciseInput,
): Promise<Exercise> {
  const values = normalizeInput(input);
  const now = new Date().toISOString();

  try {
    await assertNameAvailable(db, values.name);
    const row = await db.getFirstAsync<ExerciseRow>(
      `INSERT INTO exercises (
        id, name, muscle_group, equipment, movement_pattern, description,
        is_custom, created_at, updated_at, archived_at
      ) VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, 1, ?, ?, NULL)
      RETURNING ${EXERCISE_COLUMNS}`,
      [values.name, values.muscleGroup, values.equipment, values.movementPattern, values.description, now, now],
    );
    if (!row) {
      throw new Error('Could not create the exercise.');
    }
    return mapExercise(row);
  } catch (error) {
    return rethrowSaveError(db, values.name, undefined, error);
  }
}

export async function updateCustomExercise(
  db: SQLiteDatabase,
  id: string,
  input: CustomExerciseInput,
): Promise<void> {
  const values = normalizeInput(input);

  try {
    await assertNameAvailable(db, values.name, id);
    const result = await db.runAsync(
      `UPDATE exercises
       SET name = ?, muscle_group = ?, equipment = ?, movement_pattern = ?, description = ?, updated_at = ?
       WHERE id = ? AND is_custom = 1 AND archived_at IS NULL`,
      [values.name, values.muscleGroup, values.equipment, values.movementPattern, values.description, new Date().toISOString(), id],
    );
    if (result.changes !== 1) {
      throw new Error('Custom exercise not found or already archived.');
    }
  } catch (error) {
    return rethrowSaveError(db, values.name, id, error);
  }
}

export async function archiveExercise(db: SQLiteDatabase, id: string): Promise<void> {
  const now = new Date().toISOString();
  const result = await db.runAsync(
    'UPDATE exercises SET archived_at = ?, updated_at = ? WHERE id = ? AND is_custom = 1 AND archived_at IS NULL',
    [now, now, id],
  );
  if (result.changes !== 1) {
    throw new Error('Custom exercise not found or already archived.');
  }
}
