import type { SQLiteDatabase } from 'expo-sqlite';

import { listGoals } from '../database/goals-repository.ts';
import { describeBests } from '../database/personal-records.ts';
import { getRoutineById, listRoutines } from '../database/routine-repository.ts';
import { getExerciseBests, getWorkoutById, listRecent } from '../database/workout-repository.ts';

export type CoachRoutineSnapshot = {
  name: string;
  exercises: string[];
};

export type CoachWorkoutSnapshot = {
  date: string | null;
  name: string;
  completedSets: number;
  totalSets: number;
};

export type CoachBestSnapshot = {
  exerciseName: string;
  summary: string;
};

export type CoachContext = {
  goals: string[];
  routines: CoachRoutineSnapshot[];
  recentWorkouts: CoachWorkoutSnapshot[];
  bests: CoachBestSnapshot[];
};

export async function buildCoachContext(db: SQLiteDatabase): Promise<CoachContext> {
  const [goals, routineSummaries, recent] = await Promise.all([
    listGoals(db),
    listRoutines(db),
    listRecent(db, 20),
  ]);

  const routines: CoachRoutineSnapshot[] = [];
  // listRoutines is newest-first (ORDER BY updated_at DESC); cap like workouts.
  for (const summary of routineSummaries.slice(0, 20)) {
    const full = await getRoutineById(db, summary.id);
    if (!full) continue;
    routines.push({
      name: full.name,
      exercises: full.entries.flatMap((entry) =>
        entry.exerciseName == null ? [] : [entry.exerciseName],
      ),
    });
  }

  const recentWorkouts: CoachWorkoutSnapshot[] = recent.map((workout) => ({
    date: workout.completedAt,
    name: workout.name,
    completedSets: workout.completedSets,
    totalSets: workout.totalSets,
  }));

  const namesByExerciseId = new Map<string, string>();
  for (const workout of recent) {
    const full = await getWorkoutById(db, workout.id);
    for (const entry of full?.exercises ?? []) {
      if (!namesByExerciseId.has(entry.exerciseId)) {
        namesByExerciseId.set(entry.exerciseId, entry.exerciseName ?? 'Unknown exercise');
      }
    }
  }

  const bests: CoachBestSnapshot[] = [];
  for (const [exerciseId, exerciseName] of namesByExerciseId) {
    const bestsForExercise = await getExerciseBests(db, exerciseId);
    bests.push({ exerciseName, summary: describeBests(bestsForExercise).join(', ') });
  }

  return {
    goals: goals.map((goal) => goal.text),
    routines,
    recentWorkouts,
    bests,
  };
}
