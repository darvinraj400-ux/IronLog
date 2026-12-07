import { useSQLiteContext } from 'expo-sqlite';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppTextInput } from '@/components/ui/text-input';
import { Colors, Spacing } from '@/constants/theme';
import { listActiveExercises, type Exercise } from '@/database/exercise-repository';
import { isPersonalRecord } from '@/database/personal-records';
import {
  addWorkoutExercise,
  addWorkoutSet,
  cancelWorkout,
  completeSet,
  finishWorkout,
  getExerciseBests,
  getLastPerformance,
  removeWorkoutExercise,
  removeWorkoutSet,
  saveSetValues,
  uncompleteSet,
  type LastPerformance,
  type Workout,
  type WorkoutSet,
} from '@/database/workout-repository';

type WorkoutSessionProps = {
  workout: Workout;
  onChanged: () => Promise<void>;
};

type Draft = {
  weight: string;
  reps: string;
};

export function WorkoutSession({ workout, onChanged }: WorkoutSessionProps) {
  const db = useSQLiteContext();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [library, setLibrary] = useState<Exercise[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyRef] = useState(() => ({ current: false }));
  const [lastMap, setLastMap] = useState<Record<string, LastPerformance>>({});
  const [prBadges, setPrBadges] = useState<Record<string, string>>({});
  const prLabels: Record<string, string> = {
    weight: 'New PR — weight',
    strength: 'New PR — est 1RM',
    reps: 'New PR — reps',
  };

  // Flushes typed-but-unblurred drafts on unmount (e.g. tab switch mid-keystroke).
  const liveRef = useRef({ workout, drafts });
  useEffect(() => {
    liveRef.current = { workout, drafts };
  });
  useEffect(() => {
    return () => {
      const snapshot = liveRef.current;
      for (const entry of snapshot.workout.exercises) {
        for (const set of entry.sets) {
          const draft = snapshot.drafts[set.id];
          if (!draft) continue;
          const weight = draft.weight.trim() === '' ? null : Number(draft.weight);
          const reps = draft.reps.trim() === '' ? null : Number(draft.reps);
          if (typeof weight === 'number' && (!Number.isFinite(weight) || weight < 0)) continue;
          if (typeof reps === 'number' && (!Number.isInteger(reps) || reps < 1)) continue;
          if (weight === set.weightKg && reps === set.reps) continue;
          void saveSetValues(db, set.id, { weightKg: weight, reps }).catch(() => undefined);
        }
      }
    };
  }, [db]);

  const loadedLastFor = useRef<string | null>(null);
  useEffect(() => {
    const key = `${workout.id}:${workout.exercises.map((entry) => entry.exerciseId).join(',')}`;
    if (loadedLastFor.current === key) return;
    loadedLastFor.current = key;
    let cancelled = false;
    void (async () => {
      try {
        const entries = await Promise.all(
          workout.exercises.map(async (entry) => ({
            id: entry.exerciseId,
            last: await getLastPerformance(db, entry.exerciseId, workout.id),
          })),
        );
        if (!cancelled) {
          const map: Record<string, LastPerformance> = {};
          for (const row of entries) {
            map[row.id] = row.last;
          }
          setLastMap(map);
        }
      } catch {
        // Last-time lines are enhancement-only; failures stay silent.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, workout]);

  function draftFor(set: WorkoutSet): Draft {
    return (
      drafts[set.id] ?? {
        weight: set.weightKg?.toString() ?? '',
        reps: set.reps?.toString() ?? '',
      }
    );
  }

  function updateDraft(set: WorkoutSet, patch: Partial<Draft>) {
    setDrafts((prev) => {
      const base = prev[set.id] ?? {
        weight: set.weightKg?.toString() ?? '',
        reps: set.reps?.toString() ?? '',
      };
      return { ...prev, [set.id]: { ...base, ...patch } };
    });
  }

  async function refresh() {
    await onChanged();
  }

  // Serializes blur-saves so a tap that follows typing waits for the save
  // instead of being silently dropped by the busy guard below.
  const saveTail = useRef(Promise.resolve());
  function enqueueSave(operation: () => Promise<void>): Promise<void> {
    const run = saveTail.current.then(operation);
    saveTail.current = run.catch(() => undefined);
    return run;
  }

  async function runGuarded(operation: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await saveTail.current;
      await operation();
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update the workout.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function parseDraft(value: string): number | null | undefined {
    if (value.trim() === '') return null;
    const parsed = Number(value);
    return Number.isNaN(parsed) ? undefined : parsed;
  }

  // onBlur, not onEndEditing: React Native Web never fires onEndEditing,
  // so blur is the cross-platform save trigger.
  async function handleEndEditing(set: WorkoutSet) {
    const draft = draftFor(set);
    const weight = parseDraft(draft.weight);
    const reps = parseDraft(draft.reps);
    if (weight === undefined || reps === undefined) {
      setError('Enter valid numbers for weight and reps.');
      return;
    }
    if (
      (weight != null && (!Number.isFinite(weight) || weight < 0)) ||
      (reps != null && (!Number.isInteger(reps) || reps < 1))
    ) {
      setError('Enter valid numbers for weight and reps.');
      return;
    }
    if (set.isCompleted && (weight == null || reps == null)) {
      setError('Enter weight and reps to complete a set.');
      return;
    }
    setError(null);
    enqueueSave(() => saveSetValues(db, set.id, { weightKg: weight, reps })).catch(
      (err: unknown) => {
        setError(err instanceof Error ? err.message : 'Could not update the workout.');
      },
    );
  }

  async function handleTick(set: WorkoutSet, exerciseId: string) {
    if (set.isCompleted) {
      setPrBadges((prev) => {
        if (!(set.id in prev)) return prev;
        const next = { ...prev };
        delete next[set.id];
        return next;
      });
      await runGuarded(() => uncompleteSet(db, set.id));
      return;
    }
    const draft = draftFor(set);
    const weight = parseDraft(draft.weight);
    const reps = parseDraft(draft.reps);
    if (weight == null || reps == null) {
      setError('Enter weight and reps to complete a set.');
      return;
    }
    await runGuarded(async () => {
      const bests = await getExerciseBests(db, exerciseId, workout.id);
      await completeSet(db, set.id, { weightKg: weight, reps });
      const kind = isPersonalRecord(weight, reps, bests);
      if (kind) {
        setPrBadges((prev) => ({ ...prev, [set.id]: prLabels[kind] ?? 'New PR' }));
      }
    });
  }

  async function ensureLibrary() {
    if (library !== null) return;
    try {
      setLibrary(await listActiveExercises(db));
    } catch {
      setLibrary([]);
    }
  }

  const needle = query.trim().toLowerCase();
  const results =
    needle.length === 0
      ? []
      : (library ?? [])
          .filter((exercise) => exercise.name.toLowerCase().includes(needle))
          .slice(0, 8);

  return (
    <View style={styles.session}>
      {workout.exercises.map((entry) => {
        const last = lastMap[entry.exerciseId];
        return (
          <Card key={entry.id}>
            <View style={styles.entryHeader}>
              <ThemedText style={styles.entryName}>
                {entry.exerciseName ?? 'Unavailable exercise'}
              </ThemedText>
              {entry.exerciseArchived ? (
                <ThemedText type="small" themeColor="accent">
                  Archived
                </ThemedText>
              ) : null}
            </View>
            {last ? (
              <ThemedText type="small" themeColor="textSecondary">
                Last: {formatLastSets(last.sets)} · {formatDate(last.completedAt)}
              </ThemedText>
            ) : null}
            {entry.restSeconds != null ? (
            <ThemedText type="small" themeColor="textSecondary">
              Rest {entry.restSeconds}s
            </ThemedText>
          ) : null}
          {entry.notes ? <ThemedText themeColor="textSecondary">{entry.notes}</ThemedText> : null}

          {entry.sets.map((set, index) => {
            const draft = draftFor(set);
            const prLabel = prBadges[set.id];
            return (
              <Fragment key={set.id}>
              <View style={styles.setRow}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: set.isCompleted }}
                  aria-checked={set.isCompleted}
                  accessibilityLabel={`Mark set ${index + 1} ${set.isCompleted ? 'not done' : 'done'}`}
                  disabled={busy}
                  onPress={() => void handleTick(set, entry.exerciseId)}
                  style={({ pressed }) => [
                    styles.tick,
                    set.isCompleted && styles.tickDone,
                    pressed && styles.pressed,
                  ]}>
                  {set.isCompleted ? <ThemedText type="smallBold">✓</ThemedText> : null}
                </Pressable>
                <View style={styles.setFields}>
                  <View style={styles.numberField}>
                    <AppTextInput
                      label={`Set ${index + 1} weight (kg)`}
                      placeholder="0"
                      value={draft.weight}
                      onChangeText={(value) => updateDraft(set, { weight: value })}
                      onBlur={() => void handleEndEditing(set)}
                      keyboardType="numeric"
                      editable={!busy}
                      style={styles.setInput}
                    />
                  </View>
                  <View style={styles.numberField}>
                    <AppTextInput
                      label={`Set ${index + 1} reps`}
                      placeholder="0"
                      value={draft.reps}
                      onChangeText={(value) => updateDraft(set, { reps: value })}
                      onBlur={() => void handleEndEditing(set)}
                      keyboardType="numeric"
                      editable={!busy}
                      style={styles.setInput}
                    />
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove set ${index + 1}`}
                  disabled={busy}
                  onPress={() =>
                    void runGuarded(() => removeWorkoutSet(db, set.id))
                  }
                  style={({ pressed }) => [styles.miniButton, pressed && styles.pressed]}>
                  <ThemedText type="smallBold" themeColor="textSecondary">
                    ✕
                  </ThemedText>
                </Pressable>
              </View>
              {prLabel ? (
                <ThemedText themeColor="accentSecondary" accessibilityRole="alert">
                  {prLabel}
                </ThemedText>
              ) : null}
              </Fragment>
            );
          })}

          <View style={styles.entryActions}>
            <AppButton
              label="Add set"
              variant="secondary"
              disabled={busy}
              onPress={() => void runGuarded(() => addWorkoutSet(db, entry.id))}
            />
            <AppButton
              label="Remove exercise"
              variant="secondary"
              disabled={busy}
              onPress={() => void runGuarded(() => removeWorkoutExercise(db, entry.id))}
            />
          </View>
          </Card>
        );
      })}

      <ThemedText type="small" themeColor="textSecondary">
        Add exercises
      </ThemedText>
      <AppTextInput
        accessibilityLabel="Search exercises to add"
        placeholder="Search exercises"
        value={query}
        onChangeText={(value) => {
          setQuery(value);
          void ensureLibrary();
        }}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {results.map((exercise) => (
        <Pressable
          key={exercise.id}
          accessibilityRole="button"
          accessibilityLabel={`Add ${exercise.name}`}
          onPress={() =>
            void runGuarded(() =>
              addWorkoutExercise(db, workout.id, exercise.id).then(() => setQuery('')),
            )
          }
          style={({ pressed }) => pressed && styles.pressed}>
          <Card>
            <ThemedText>{exercise.name}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {exercise.muscleGroup} · {exercise.equipment}
            </ThemedText>
          </Card>
        </Pressable>
      ))}

      {error ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}

      <AppButton
        label={busy ? 'Finishing…' : 'Finish workout'}
        disabled={busy}
        onPress={() => void runGuarded(() => finishWorkout(db, workout.id))}
      />
      {confirmingCancel ? (
        <Card>
          <ThemedText type="subtitle">Cancel this workout?</ThemedText>
          <ThemedText themeColor="textSecondary">
            It will be kept as a cancelled record.
          </ThemedText>
          <AppButton
            label="Keep training"
            variant="secondary"
            disabled={busy}
            onPress={() => setConfirmingCancel(false)}
          />
          <AppButton
            label={busy ? 'Cancelling…' : 'Cancel workout'}
            variant="danger"
            disabled={busy}
            onPress={() =>
              void runGuarded(() =>
                cancelWorkout(db, workout.id).then(() => setConfirmingCancel(false)),
              )
            }
          />
        </Card>
      ) : (
        <AppButton
          label="Cancel workout"
          variant="danger"
          onPress={() => setConfirmingCancel(true)}
        />
      )}
    </View>
  );
}

function formatLastSets(sets: { weightKg: number | null; reps: number | null }[]) {
  return sets
    .map((set) => `${set.weightKg ?? '–'} × ${set.reps ?? '–'}`)
    .join(', ');
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString();
}

const styles = StyleSheet.create({
  session: {
    gap: Spacing.three,
  },
  entryHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  entryName: {
    fontWeight: 600,
  },
  setRow: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  setFields: {
    flex: 1,
    flexDirection: 'row',
    gap: Spacing.two,
  },
  numberField: {
    flex: 1,
  },
  tick: {
    alignItems: 'center',
    borderColor: Colors.dark.border,
    borderRadius: Spacing.two,
    borderWidth: 1,
    height: 56,
    justifyContent: 'center',
    marginBottom: 2,
    width: 56,
  },
  setInput: {
    fontSize: 20,
    fontWeight: '700',
  },
  tickDone: {
    backgroundColor: Colors.dark.accent,
    borderColor: Colors.dark.accent,
  },
  miniButton: {
    alignItems: 'center',
    height: 48,
    justifyContent: 'center',
    marginBottom: 2,
    width: 44,
  },
  entryActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  pressed: {
    opacity: 0.82,
  },
});
