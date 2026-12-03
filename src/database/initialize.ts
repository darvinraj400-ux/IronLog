import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from './migrations';
import { seedExercises } from './seed-exercises';

export async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  try {
    await migrateDatabase(db);
    await seedExercises(db);
  } catch (error) {
    // Expo's provider does not close a database whose onInit rejects.
    await db.closeAsync().catch(() => {});
    throw error;
  }
}
