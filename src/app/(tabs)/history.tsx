import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { RowIcon } from '@/components/ui/row-icon';
import { Screen } from '@/components/ui/screen';
import { Colors, Spacing } from '@/constants/theme';
import { listRecent, type WorkoutSummary } from '@/database/workout-repository';

export default function HistoryScreen() {
  const db = useSQLiteContext();
  const [recent, setRecent] = useState<WorkoutSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadRecent = useCallback(async () => {
    const request = ++requestId.current;
    setError(null);
    try {
      const rows = await listRecent(db, 100);
      if (request === requestId.current) {
        setRecent(rows);
      }
    } catch (err: unknown) {
      if (request === requestId.current) {
        setError(err instanceof Error ? err.message : 'Could not load history.');
      }
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void loadRecent();
      return () => {
        requestId.current += 1;
      };
    }, [loadRecent]),
  );

  return (
    <Screen title="History" description="Review the training you have completed.">
      {recent === null ? (
        error ? (
          <Card>
            <ThemedText themeColor="danger" accessibilityRole="alert">
              {error}
            </ThemedText>
            <AppButton
              label="Try again"
              variant="secondary"
              onPress={() => void loadRecent()}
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
                onPress={() => void loadRecent()}
              />
            </Card>
          ) : null}
          {recent.length === 0 ? (
            <Card>
              <View style={styles.messageRow}>
                <RowIcon name="history" tone="primary" />
                <ThemedText style={styles.messageText}>No completed workouts yet.</ThemedText>
              </View>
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
                <Card style={styles.row}>
                  <RowIcon name="history" tone="primary" />
                  <View style={styles.rowText}>
                    <ThemedText style={styles.rowName}>{workout.name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {formatDate(workout.completedAt)} · {workout.completedSets}/
                      {workout.totalSets} sets
                    </ThemedText>
                  </View>
                </Card>
              </Pressable>
            ))
          )}
        </>
      )}
    </Screen>
  );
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
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  rowText: {
    flex: 1,
    gap: Spacing.half,
  },
  messageRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  messageText: {
    flex: 1,
  },
  rowName: {
    fontWeight: 600,
  },
});
