import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Colors, Spacing } from '@/constants/theme';
import {
  getExerciseBests,
  getExerciseVolumeTrend,
  listExerciseHistory,
  type ExerciseBests,
  type ExerciseSetRecord,
  type ExerciseVolumePoint,
} from '@/database/workout-repository';

export function ExerciseProgress({ exerciseId }: { exerciseId: string }) {
  const db = useSQLiteContext();
  const [bests, setBests] = useState<ExerciseBests | null>(null);
  const [trend, setTrend] = useState<ExerciseVolumePoint[] | null>(null);
  const [history, setHistory] = useState<ExerciseSetRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadProgress = useCallback(async () => {
    const request = ++requestId.current;
    setError(null);
    try {
      const [fetchedBests, fetchedTrend, fetchedHistory] = await Promise.all([
        getExerciseBests(db, exerciseId),
        getExerciseVolumeTrend(db, exerciseId, 8),
        listExerciseHistory(db, exerciseId, 8),
      ]);
      if (request === requestId.current) {
        setBests(fetchedBests);
        setTrend(fetchedTrend);
        setHistory(fetchedHistory);
      }
    } catch (err: unknown) {
      if (request === requestId.current) {
        setError(err instanceof Error ? err.message : 'Could not load progress.');
      }
    }
  }, [db, exerciseId]);

  useFocusEffect(
    useCallback(() => {
      void loadProgress();
      return () => {
        requestId.current += 1;
      };
    }, [loadProgress]),
  );

  if (bests === null || trend === null || history === null) {
    return error ? (
      <ThemedText themeColor="danger" accessibilityRole="alert">
        {error}
      </ThemedText>
    ) : (
      <View style={styles.centered}>
        <ActivityIndicator color={Colors.dark.accent} />
      </View>
    );
  }

  const hasHistory =
    bests.bestWeight != null || bests.bestEst1RM != null || bests.bestBodyweightReps != null;
  if (!hasHistory) {
    return (
      <Card>
        <ThemedText>No completed sets yet.</ThemedText>
      </Card>
    );
  }

  const bestParts: string[] = [];
  if (bests.bestWeight != null && bests.bestWeight > 0) {
    bestParts.push(`Best: ${formatNumber(bests.bestWeight)} kg`);
  }
  if (bests.bestEst1RM != null) {
    bestParts.push(`est 1RM ${formatNumber(bests.bestEst1RM)} kg`);
  }
  if (bests.bestWeight == null && bests.bestBodyweightReps != null) {
    bestParts.push(`Best: ${bests.bestBodyweightReps} reps`);
  }
  const maxVolume = Math.max(1, ...trend.map((point) => point.volume));

  return (
    <Card>
      <ThemedText type="subtitle">Progress</ThemedText>
      {bestParts.length > 0 ? (
        <ThemedText>{bestParts.join(' · ')}</ThemedText>
      ) : null}
      {trend.length > 0 ? (
        <View style={styles.bars}>
          {trend.map((point) => (
            <View key={point.workoutId} style={styles.barRow}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.barLabel}>
                {formatDate(point.label)}
              </ThemedText>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    {
                      flexGrow: point.volume / maxVolume,
                    },
                  ]}
                />
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {formatNumber(point.volume)}
              </ThemedText>
            </View>
          ))}
        </View>
      ) : null}
      {history.map((record) => (
        <ThemedText key={record.id} type="small" themeColor="textSecondary">
          {formatDate(record.completedAt)} — {formatWeight(record.weightKg)} ×{' '}
          {record.reps ?? '–'}
        </ThemedText>
      ))}
      {error ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}
    </Card>
  );
}

function formatNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatWeight(value: number | null) {
  return value == null ? '–' : `${formatNumber(value)} kg`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString();
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
  },
  bars: {
    gap: Spacing.one,
  },
  barRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
    minHeight: 44,
  },
  barLabel: {
    minWidth: 72,
  },
  barTrack: {
    backgroundColor: Colors.dark.backgroundSelected,
    borderRadius: Spacing.one,
    flex: 1,
    flexDirection: 'row',
    height: 12,
  },
  barFill: {
    backgroundColor: Colors.dark.accent,
    borderRadius: Spacing.one,
    flexBasis: 4,
    minWidth: 4,
  },
});
