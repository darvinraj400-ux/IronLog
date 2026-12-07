import type { RoutineInput } from '../database/routine-repository.ts';

export type PlanDraftEntry = {
  exerciseName: string;
  targetSets: number;
  targetRepsMin?: number | null;
  targetRepsMax?: number | null;
  targetWeightKg?: number | null;
  restSeconds?: number | null;
  notes?: string | null;
};

export type PlanDraft = {
  name: string;
  entries: PlanDraftEntry[];
};

const NO_PLAN_MESSAGE = 'This reply has no usable plan.';

export function normalizeExerciseName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function fail(): never {
  throw new Error(NO_PLAN_MESSAGE);
}

// Validated the same way normalizeInput validates in routine-repository:
// workouts fail loudly here so a bad model reply never reaches the database.
function parseDraftEntry(value: unknown): PlanDraftEntry {
  if (typeof value !== 'object' || value === null) fail();
  const entry = value as Record<string, unknown>;
  if (typeof entry.exerciseName !== 'string' || !entry.exerciseName.trim()) fail();
  if (!Number.isInteger(entry.targetSets) || (entry.targetSets as number) < 1) fail();
  for (const key of ['targetRepsMin', 'targetRepsMax'] as const) {
    const reps = entry[key];
    if (reps != null && (!Number.isInteger(reps) || (reps as number) < 1)) fail();
  }
  for (const key of ['targetWeightKg', 'restSeconds'] as const) {
    const num = entry[key];
    if (num != null && (typeof num !== 'number' || !Number.isFinite(num) || num < 0)) fail();
  }
  const min = entry.targetRepsMin as number | null | undefined;
  const max = entry.targetRepsMax as number | null | undefined;
  if (min != null && max != null && min > max) fail();
  if (entry.notes != null && typeof entry.notes !== 'string') fail();
  return {
    exerciseName: (entry.exerciseName as string).trim(),
    targetSets: entry.targetSets as number,
    targetRepsMin: (entry.targetRepsMin as number | null | undefined) ?? null,
    targetRepsMax: (entry.targetRepsMax as number | null | undefined) ?? null,
    targetWeightKg: (entry.targetWeightKg as number | null | undefined) ?? null,
    restSeconds: (entry.restSeconds as number | null | undefined) ?? null,
    notes: (entry.notes as string | null | undefined)?.trim() || null,
  };
}

export function parseIronlogPlan(reply: string): PlanDraft {
  const match = reply.match(/```ironlog-plan\s*\n?([\s\S]*?)```/);
  if (!match) fail();
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[1] ?? '');
  } catch {
    fail();
  }
  if (typeof parsed !== 'object' || parsed === null) fail();
  const { name, entries } = parsed as Record<string, unknown>;
  if (typeof name !== 'string' || !name.trim()) fail();
  if (!Array.isArray(entries) || entries.length === 0) fail();
  return { name: (name as string).trim(), entries: (entries as unknown[]).map(parseDraftEntry) };
}

export function matchExerciseName(
  name: string,
  library: { id: string; name: string }[],
): { id: string } | null {
  const wanted = normalizeExerciseName(name);
  if (!wanted) return null;
  // Never auto-resolve unknowns: exact normalized equality or nothing.
  const found = library.find((exercise) => normalizeExerciseName(exercise.name) === wanted);
  return found ? { id: found.id } : null;
}

// resolutions[i] is the library exercise id for draft.entries[i], or null to drop it.
export function buildRoutineInput(draft: PlanDraft, resolutions: (string | null)[]): RoutineInput {
  if (resolutions.length !== draft.entries.length) {
    throw new Error('Every plan entry needs a resolved exercise.');
  }
  return {
    name: draft.name,
    description: null,
    entries: draft.entries.flatMap((entry, index) => {
      const exerciseId = resolutions[index];
      if (!exerciseId) return [];
      return [
        {
          exerciseId,
          targetSets: entry.targetSets,
          targetRepsMin: entry.targetRepsMin,
          targetRepsMax: entry.targetRepsMax,
          targetWeightKg: entry.targetWeightKg,
          restSeconds: entry.restSeconds,
          notes: entry.notes,
        },
      ];
    }),
  };
}
