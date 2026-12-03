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

export default function HomeScreen() {
  const db = useSQLiteContext();
  const [routines, setRoutines] = useState<RoutineSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadRoutines = useCallback(async () => {
    const request = ++requestId.current;
    setError(null);
    try {
      const rows = await listRoutines(db);
      if (request === requestId.current) {
        setRoutines(rows);
      }
    } catch (err: unknown) {
      if (request === requestId.current) {
        setError(err instanceof Error ? err.message : 'Could not load routines.');
      }
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void loadRoutines();
      return () => {
        requestId.current += 1;
      };
    }, [loadRoutines]),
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
              onPress={() => void loadRoutines()}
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
                onPress={() => void loadRoutines()}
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
      <Card>
        <ThemedText>No completed workouts to review.</ThemedText>
        <ThemedText themeColor="textSecondary">
          Workout logging arrives in Milestone 6. Real sessions and training summaries will appear
          here after they are saved on your device.
        </ThemedText>
      </Card>
    </Screen>
  );
}

function countText(count: number, unit: string) {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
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
