import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from './migrations';
import { seedExercises } from './seed-exercises';

export async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  await migrateDatabase(db);
  await seedExercises(db);
}
