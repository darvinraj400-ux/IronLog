import type { SQLiteDatabase } from 'expo-sqlite';

type Migration = {
  version: number;
  statements: readonly string[];
};

const migrations: readonly Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE exercises (
        id TEXT PRIMARY KEY,
        -- shortcut: SQLite NOCASE folds ASCII only; add a normalized key if Unicode names need case-insensitive uniqueness.
        name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(trim(name)) > 0),
        muscle_group TEXT NOT NULL CHECK (length(trim(muscle_group)) > 0),
        equipment TEXT NOT NULL CHECK (length(trim(equipment)) > 0),
        movement_pattern TEXT NOT NULL CHECK (length(trim(movement_pattern)) > 0),
        description TEXT,
        is_custom INTEGER NOT NULL DEFAULT 0 CHECK (is_custom IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        archived_at TEXT
      )`,
      `CREATE TABLE routines (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL CHECK (length(trim(name)) > 0),
        description TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE routine_exercises (
        id TEXT PRIMARY KEY,
        routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
        exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
        position INTEGER NOT NULL CHECK (position >= 0),
        target_sets INTEGER NOT NULL CHECK (target_sets > 0),
        target_reps_min INTEGER CHECK (target_reps_min IS NULL OR target_reps_min > 0),
        target_reps_max INTEGER CHECK (target_reps_max IS NULL OR target_reps_max > 0),
        target_weight_kg REAL CHECK (target_weight_kg IS NULL OR target_weight_kg >= 0),
        rest_seconds INTEGER CHECK (rest_seconds IS NULL OR rest_seconds >= 0),
        notes TEXT,
        UNIQUE (routine_id, position),
        CHECK (target_reps_min IS NULL OR target_reps_max IS NULL OR target_reps_min <= target_reps_max)
      )`,
      `CREATE TABLE workouts (
        id TEXT PRIMARY KEY,
        routine_id TEXT REFERENCES routines(id) ON DELETE SET NULL,
        name TEXT NOT NULL CHECK (length(trim(name)) > 0),
        started_at TEXT NOT NULL,
        completed_at TEXT,
        status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'cancelled')),
        notes TEXT,
        CHECK (status <> 'completed' OR completed_at IS NOT NULL),
        CHECK (status <> 'active' OR completed_at IS NULL),
        CHECK (completed_at IS NULL OR completed_at >= started_at)
      )`,
      `CREATE TABLE workout_exercises (
        id TEXT PRIMARY KEY,
        workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
        exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
        position INTEGER NOT NULL CHECK (position >= 0),
        notes TEXT,
        UNIQUE (workout_id, position)
      )`,
      `CREATE TABLE workout_sets (
        id TEXT PRIMARY KEY,
        workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
        position INTEGER NOT NULL CHECK (position >= 0),
        weight_kg REAL CHECK (weight_kg IS NULL OR weight_kg >= 0),
        reps INTEGER CHECK (reps IS NULL OR reps > 0),
        rpe REAL CHECK (rpe IS NULL OR (rpe >= 1 AND rpe <= 10)),
        set_type TEXT NOT NULL DEFAULT 'working' CHECK (set_type IN ('working', 'warmup')),
        is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
        notes TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (workout_exercise_id, position),
        CHECK (is_completed = 0 OR (weight_kg IS NOT NULL AND reps IS NOT NULL))
      )`,
      `CREATE UNIQUE INDEX workouts_one_active
        ON workouts(status) WHERE status = 'active'`,
      `CREATE INDEX workouts_completed_at ON workouts(completed_at)`,
      `CREATE INDEX workouts_routine_id ON workouts(routine_id)`,
      `CREATE INDEX routine_exercises_exercise_id ON routine_exercises(exercise_id)`,
      `CREATE INDEX workout_exercises_exercise_id ON workout_exercises(exercise_id)`,
      `CREATE INDEX exercises_active_name ON exercises(archived_at, name)`,
    ],
  },
  {
    version: 2,
    statements: [
      `CREATE TABLE goals (id TEXT PRIMARY KEY, text TEXT NOT NULL CHECK (length(trim(text)) > 0), target_date TEXT, created_at TEXT NOT NULL)`,
    ],
  },
];

export const DATABASE_VERSION = migrations[migrations.length - 1]?.version ?? 0;

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const result = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (!result) {
    throw new Error('Could not read the database schema version.');
  }
  if (result.user_version > DATABASE_VERSION) {
    throw new Error('This database was created by a newer version of IronLog.');
  }

  for (const migration of migrations) {
    if (migration.version <= result.user_version) {
      continue;
    }

    await db.withTransactionAsync(async () => {
      for (const statement of migration.statements) {
        await db.execAsync(statement);
      }
      // Versions are static application constants, never user input.
      await db.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
  }
}
