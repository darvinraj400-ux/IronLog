import type { SQLiteDatabase } from 'expo-sqlite';

export type Goal = {
  id: string;
  text: string;
  targetDate: string | null;
  createdAt: string;
};

export type GoalInput = {
  text: string;
  targetDate?: string | null;
};

type GoalRow = {
  id: string;
  text: string;
  target_date: string | null;
  created_at: string;
};

function mapGoal(row: GoalRow): Goal {
  return {
    id: row.id,
    text: row.text,
    targetDate: row.target_date,
    createdAt: row.created_at,
  };
}

export async function listGoals(db: SQLiteDatabase): Promise<Goal[]> {
  const rows = await db.getAllAsync<GoalRow>(
    'SELECT id, text, target_date, created_at FROM goals ORDER BY created_at DESC, rowid DESC',
  );
  return rows.map(mapGoal);
}

export async function addGoal(db: SQLiteDatabase, input: GoalInput): Promise<Goal> {
  const text = input.text.trim();
  if (!text) {
    throw new Error('Goal text is required.');
  }
  try {
    const row = await db.getFirstAsync<GoalRow>(
      `INSERT INTO goals (id, text, target_date, created_at)
       VALUES (lower(hex(randomblob(16))), ?, ?, ?)
       RETURNING id, text, target_date, created_at`,
      [text, input.targetDate ?? null, new Date().toISOString()],
    );
    if (!row) {
      throw new Error('Could not save the goal.');
    }
    return mapGoal(row);
  } catch (error) {
    if (error instanceof Error && error.message === 'Could not save the goal.') {
      throw error;
    }
    throw new Error('Could not save the goal.');
  }
}

export async function removeGoal(db: SQLiteDatabase, id: string): Promise<void> {
  const result = await db.runAsync('DELETE FROM goals WHERE id = ?', [id]);
  if (result.changes !== 1) {
    throw new Error('Goal not found.');
  }
}
