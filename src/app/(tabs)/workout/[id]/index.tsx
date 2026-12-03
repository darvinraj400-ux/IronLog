import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Colors, Spacing } from '@/constants/theme';
import { getWorkoutById, type Workout } from '@/database/workout-repository';

export default function WorkoutSummaryScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string | string[] }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const db = useSQLiteContext();
  const [workout, setWorkout] = useState<Workout | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const goHome = () => router.dismissTo('/');

  const loadWorkout = useCallback(async () => {
    const request = ++requestId.current;
    setError(null);
    try {
      const row = id ? await getWorkoutById(db, id) : null;
      if (request === requestId.current) {
        setWorkout(row);
      }
    } catch (err: unknown) {
      if (request === requestId.current) {
        setError(err instanceof Error ? err.message : 'Could not load the workout.');
      }
    }
  }, [db, id]);

  useFocusEffect(
    useCallback(() => {
      void loadWorkout();
      return () => {
        requestId.current += 1;
      };
    }, [loadWorkout]),
  );

  if (workout === undefined) {
    return (
      <Screen title="Workout" onBack={goHome}>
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
      <Screen title="Workout" onBack={goHome}>
        <Card>
          <ThemedText>Workout not found.</ThemedText>
          <AppButton label="Back to home" variant="secondary" onPress={goHome} />
        </Card>
      </Screen>
    );
  }

  const completedSets = workout.exercises.reduce(
    (sum, entry) => sum + entry.sets.filter((set) => set.isCompleted).length,
    0,
  );
  const totalSets = workout.exercises.reduce((sum, entry) => sum + entry.sets.length, 0);

  return (
    <Screen
      title={workout.name}
      description={`${formatDate(workout.completedAt ?? workout.startedAt)} · ${workout.status} · ${completedSets}/${totalSets} sets`}
      onBack={goHome}>
      {workout.exercises.map((entry) => (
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
          {entry.sets.map((set, index) => (
            <ThemedText key={set.id} type="small" themeColor="textSecondary">
              Set {index + 1}: {formatWeight(set.weightKg)} × {formatReps(set.reps)}
              {set.isCompleted ? ' — done' : ' — not done'}
            </ThemedText>
          ))}
        </Card>
      ))}
    </Screen>
  );
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString();
}

function formatWeight(value: number | null) {
  return value == null ? '–' : `${value} kg`;
}

function formatReps(value: number | null) {
  return value == null ? '–' : `${value}`;
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
  },
  entryHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  entryName: {
    fontWeight: 600,
  },
});
