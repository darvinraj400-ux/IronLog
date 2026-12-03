import type { ExerciseBests } from './workout-repository.ts';

export function est1RM(weightKg: number, reps: number): number | null {
  if (!Number.isInteger(reps) || reps < 1 || reps > 12) {
    return null;
  }
  if (!Number.isFinite(weightKg) || weightKg < 0) {
    return null;
  }
  return (weightKg * 36) / (37 - reps);
}

export function isPersonalRecord(
  weight: number | null,
  reps: number | null,
  bests: ExerciseBests,
): 'weight' | 'strength' | 'reps' | null {
  if (weight == null || reps == null) {
    return null;
  }
  if (
    bests.bestWeight == null &&
    bests.bestEst1RM == null &&
    bests.bestBodyweightReps == null
  ) {
    return null;
  }
  if (weight > 0 && weight > (bests.bestWeight ?? -Infinity)) {
    return 'weight';
  }
  const estimate = est1RM(weight, reps);
  if (weight > 0 && estimate != null && estimate > (bests.bestEst1RM ?? -Infinity)) {
    return 'strength';
  }
  if (weight === 0 && reps > (bests.bestBodyweightReps ?? -Infinity)) {
    return 'reps';
  }
  return null;
}
