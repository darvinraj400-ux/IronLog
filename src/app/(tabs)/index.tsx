import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Colors, Spacing } from '@/constants/theme';
import { listRoutines, type RoutineSummary } from '@/database/routine-repository';
import { listRecent, type WorkoutSummary } from '@/database/workout-repository';

export default function HomeScreen() {
  const db = useSQLiteContext();
  const [routines, setRoutines] = useState<RoutineSummary[] | null>(null);
  const [recent, setRecent] = useState<WorkoutSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadHome = useCallback(async () => {
    const request = ++requestId.current;
    setError(null);
    try {
      const [routineRows, recentRows] = await Promise.all([listRoutines(db), listRecent(db)]);
      if (request === requestId.current) {
        setRoutines(routineRows);
        setRecent(recentRows);
      }
    } catch (err: unknown) {
      if (request === requestId.current) {
        setError(err instanceof Error ? err.message : 'Could not load the home screen.');
      }
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void loadHome();
      return () => {
        requestId.current += 1;
      };
    }, [loadHome]),
  );

  return (
    <Screen title="IronLog" description="Your training log, ready between sets.">
      <AppButton label="Start Workout" onPress={() => router.push('/workout')} />

      <ThemedText type="subtitle">Routines</ThemedText>
      <AppButton label="New routine" onPress={() => router.push('/routines/new')} />
      {routines === null ? (
        error ? (
          <Card>
            <ThemedText themeColor="danger" accessibilityRole="alert">
              {error}
            </ThemedText>
            <AppButton
              label="Try again"
              variant="secondary"
              onPress={() => void loadHome()}
            />
          </Card>
        ) : (
          <View style={styles.centered}>
            <ActivityIndicator color={Colors.dark.accent} />
          </View>
        )
      ) : (
        <>
          {error ? (
            <Card>
              <ThemedText themeColor="danger" accessibilityRole="alert">
                {error}
              </ThemedText>
              <AppButton
                label="Try again"
                variant="secondary"
                onPress={() => void loadHome()}
              />
            </Card>
          ) : null}
          {routines.length === 0 ? (
            <Card>
              <ThemedText>No routines saved yet.</ThemedText>
            </Card>
          ) : (
            routines.map((routine) => (
              <Pressable
                key={routine.id}
                accessibilityRole="button"
                accessibilityLabel={`${routine.name}, ${countText(routine.exerciseCount, 'exercise')}, ${countText(routine.totalSets, 'set')}`}
                onPress={() =>
                  router.push({ pathname: '/routines/[id]', params: { id: routine.id } })
                }
                style={({ pressed }) => pressed && styles.pressed}>
                <Card>
                  <ThemedText style={styles.rowName}>{routine.name}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {countText(routine.exerciseCount, 'exercise')} ·{' '}
                    {countText(routine.totalSets, 'set')}
                  </ThemedText>
                </Card>
              </Pressable>
            ))
          )}
        </>
      )}

      <ThemedText type="subtitle">Recent training</ThemedText>
      {recent === null ? (
        <View style={styles.centered}>
          <ActivityIndicator color={Colors.dark.accent} />
        </View>
      ) : recent.length === 0 ? (
        <Card>
          <ThemedText>No completed workouts yet.</ThemedText>
        </Card>
      ) : (
        recent.map((workout) => (
          <Pressable
            key={workout.id}
            accessibilityRole="button"
            accessibilityLabel={`${workout.name}, ${formatDate(workout.completedAt)}, ${workout.completedSets} of ${workout.totalSets} sets`}
            onPress={() =>
              router.push({ pathname: '/workout/[id]', params: { id: workout.id } })
            }
            style={({ pressed }) => pressed && styles.pressed}>
            <Card>
              <ThemedText style={styles.rowName}>{workout.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {formatDate(workout.completedAt)} · {workout.completedSets}/{workout.totalSets}{' '}
                sets
              </ThemedText>
            </Card>
          </Pressable>
        ))
      )}
    </Screen>
  );
}

function countText(count: number, unit: string) {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

function formatDate(value: string | null) {
  if (!value) return '';
  return new Date(value).toLocaleDateString();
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
