import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Colors, Spacing } from '@/constants/theme';
import { listRoutines, type RoutineSummary } from '@/database/routine-repository';
import {
  cancelWorkout,
  finishWorkout,
  getActiveWorkout,
  startEmptyWorkout,
  startWorkoutFromRoutine,
  type Workout,
} from '@/database/workout-repository';

export default function WorkoutScreen() {
  const db = useSQLiteContext();
  const [workout, setWorkout] = useState<Workout | null | undefined>(undefined);
  const [routines, setRoutines] = useState<RoutineSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);
  const busyRef = useRef(false);

  const loadWorkout = useCallback(async () => {
    const request = ++requestId.current;
    setError(null);
    try {
      const [active, routineRows] = await Promise.all([getActiveWorkout(db), listRoutines(db)]);
      if (request === requestId.current) {
        setWorkout(active);
        setRoutines(routineRows);
      }
    } catch (err: unknown) {
      if (request === requestId.current) {
        setError(err instanceof Error ? err.message : 'Could not load the workout.');
      }
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void loadWorkout();
      return () => {
        requestId.current += 1;
      };
    }, [loadWorkout]),
  );

  async function runGuarded(operation: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await operation();
      await loadWorkout();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update the workout.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (workout === undefined) {
    return (
      <Screen title="Workout" description="Start empty or from a routine when logging is available.">
        {error ? (
          <Card>
            <ThemedText themeColor="danger" accessibilityRole="alert">
              {error}
            </ThemedText>
            <AppButton
              label="Try again"
              variant="secondary"
              onPress={() => void loadWorkout()}
            />
          </Card>
        ) : (
          <View style={styles.centered}>
            <ActivityIndicator color={Colors.dark.accent} />
          </View>
        )}
      </Screen>
    );
  }

  if (workout === null) {
    return (
      <Screen title="Workout" description="Start empty or from a routine.">
        {error ? (
          <ThemedText themeColor="danger" accessibilityRole="alert">
            {error}
          </ThemedText>
        ) : null}
        <AppButton
          label={busy ? 'Starting…' : 'Start empty workout'}
          disabled={busy}
          onPress={() => void runGuarded(() => startEmptyWorkout(db).then(() => undefined))}
        />
        {(routines?.length ?? 0) > 0 ? (
          <>
            <ThemedText type="subtitle">Or start from a routine</ThemedText>
            {(routines ?? []).map((routine) => (
              <Pressable
                key={routine.id}
                accessibilityRole="button"
                accessibilityLabel={`Start ${routine.name}`}
                disabled={busy}
                onPress={() =>
                  void runGuarded(() => startWorkoutFromRoutine(db, routine.id).then(() => undefined))
                }
                style={({ pressed }) => pressed && styles.pressed}>
                <Card>
                  <ThemedText style={styles.rowName}>{routine.name}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {routine.exerciseCount} {routine.exerciseCount === 1 ? 'exercise' : 'exercises'} ·{' '}
                    {routine.totalSets} {routine.totalSets === 1 ? 'set' : 'sets'}
                  </ThemedText>
                </Card>
              </Pressable>
            ))}
          </>
        ) : null}
      </Screen>
    );
  }

  const totalSets = workout.exercises.reduce((sum, entry) => sum + entry.sets.length, 0);
  const completedSets = workout.exercises.reduce(
    (sum, entry) => sum + entry.sets.filter((set) => set.isCompleted).length,
    0,
  );

  return (
    <Screen title={workout.name} description="Workout in progress.">
      <Card>
        <ThemedText>
          {workout.exercises.length} {workout.exercises.length === 1 ? 'exercise' : 'exercises'} ·{' '}
          {completedSets}/{totalSets} sets
        </ThemedText>
        <ThemedText themeColor="textSecondary">
          The full session screen arrives in the next task.
        </ThemedText>
      </Card>

      {error ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}

      <AppButton
        label="Finish workout"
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
  },
  pressed: {
    opacity: 0.82,
  },
  rowName: {
    fontWeight: 600,
  },
});
