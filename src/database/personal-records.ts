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

export function formatWeightNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function describeBests(bests: ExerciseBests): string[] {
  const lines: string[] = [];
  if (bests.bestWeight != null && bests.bestWeight > 0) {
    lines.push(`Best: ${formatWeightNumber(bests.bestWeight)} kg`);
  }
  if (bests.bestEst1RM != null && bests.bestEst1RM > 0) {
    lines.push(`est 1RM ${formatWeightNumber(bests.bestEst1RM)} kg`);
  }
  if (bests.bestBodyweightReps != null) {
    lines.push(`Best BW: ${bests.bestBodyweightReps} reps`);
  }
  return lines;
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
