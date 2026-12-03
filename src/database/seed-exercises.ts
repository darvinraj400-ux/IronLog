import type { SQLiteDatabase } from 'expo-sqlite';

type SeedExercise = {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  movementPattern: string;
};

const DEFAULT_EXERCISES: readonly SeedExercise[] = [
  { id: 'ex_bench_press', name: 'Bench Press', muscleGroup: 'Chest', equipment: 'Barbell', movementPattern: 'Horizontal Push' },
  { id: 'ex_incline_bench_press', name: 'Incline Bench Press', muscleGroup: 'Chest', equipment: 'Barbell', movementPattern: 'Horizontal Push' },
  { id: 'ex_dumbbell_bench_press', name: 'Dumbbell Bench Press', muscleGroup: 'Chest', equipment: 'Dumbbell', movementPattern: 'Horizontal Push' },
  { id: 'ex_overhead_press', name: 'Overhead Press', muscleGroup: 'Shoulders', equipment: 'Barbell', movementPattern: 'Vertical Push' },
  { id: 'ex_lateral_raise', name: 'Lateral Raise', muscleGroup: 'Shoulders', equipment: 'Dumbbell', movementPattern: 'Shoulder Abduction' },
  { id: 'ex_barbell_row', name: 'Barbell Row', muscleGroup: 'Back', equipment: 'Barbell', movementPattern: 'Horizontal Pull' },
  { id: 'ex_seated_cable_row', name: 'Seated Cable Row', muscleGroup: 'Back', equipment: 'Cable', movementPattern: 'Horizontal Pull' },
  { id: 'ex_lat_pulldown', name: 'Lat Pulldown', muscleGroup: 'Back', equipment: 'Cable', movementPattern: 'Vertical Pull' },
  { id: 'ex_pull_up', name: 'Pull-Up', muscleGroup: 'Back', equipment: 'Bodyweight', movementPattern: 'Vertical Pull' },
  { id: 'ex_deadlift', name: 'Deadlift', muscleGroup: 'Posterior Chain', equipment: 'Barbell', movementPattern: 'Hip Hinge' },
  { id: 'ex_squat', name: 'Squat', muscleGroup: 'Legs', equipment: 'Barbell', movementPattern: 'Squat' },
  { id: 'ex_leg_press', name: 'Leg Press', muscleGroup: 'Legs', equipment: 'Machine', movementPattern: 'Squat' },
  { id: 'ex_leg_extension', name: 'Leg Extension', muscleGroup: 'Legs', equipment: 'Machine', movementPattern: 'Knee Extension' },
  { id: 'ex_leg_curl', name: 'Leg Curl', muscleGroup: 'Legs', equipment: 'Machine', movementPattern: 'Knee Flexion' },
  { id: 'ex_romanian_deadlift', name: 'Romanian Deadlift', muscleGroup: 'Posterior Chain', equipment: 'Barbell', movementPattern: 'Hip Hinge' },
  { id: 'ex_bicep_curl', name: 'Bicep Curl', muscleGroup: 'Arms', equipment: 'Dumbbell', movementPattern: 'Elbow Flexion' },
  { id: 'ex_hammer_curl', name: 'Hammer Curl', muscleGroup: 'Arms', equipment: 'Dumbbell', movementPattern: 'Elbow Flexion' },
  { id: 'ex_tricep_pushdown', name: 'Tricep Pushdown', muscleGroup: 'Arms', equipment: 'Cable', movementPattern: 'Elbow Extension' },
  { id: 'ex_tricep_extension', name: 'Tricep Extension', muscleGroup: 'Arms', equipment: 'Dumbbell', movementPattern: 'Elbow Extension' },
  { id: 'ex_calf_raise', name: 'Calf Raise', muscleGroup: 'Legs', equipment: 'Machine', movementPattern: 'Ankle Plantarflexion' },
  { id: 'ex_plank', name: 'Plank', muscleGroup: 'Core', equipment: 'Bodyweight', movementPattern: 'Isometric' },
];

export async function seedExercises(db: SQLiteDatabase): Promise<void> {
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    for (const exercise of DEFAULT_EXERCISES) {
      // shortcut: INSERT OR IGNORE silently skips any conflicting row; add conflict resolution and a post-seed ID check before changing the seed list.
      await db.runAsync(
        `INSERT OR IGNORE INTO exercises (
          id, name, muscle_group, equipment, movement_pattern, description,
          is_custom, created_at, updated_at, archived_at
        ) VALUES (?, ?, ?, ?, ?, NULL, 0, ?, ?, NULL)`,
        [
          exercise.id,
          exercise.name,
          exercise.muscleGroup,
          exercise.equipment,
          exercise.movementPattern,
          now,
          now,
        ],
      );
    }
  });
}
