import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ExerciseProgress } from '@/components/exercise-progress';
import { Screen } from '@/components/ui/screen';
import { Colors, Spacing } from '@/constants/theme';
import {
  archiveExercise,
  getExerciseById,
  type Exercise,
} from '@/database/exercise-repository';

export default function ExerciseDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string | string[] }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const db = useSQLiteContext();
  const [exercise, setExercise] = useState<Exercise | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [confirmingArchive, setConfirmingArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const requestId = useRef(0);
  const archivingRef = useRef(false);

  const goBack = () => router.dismissTo('/exercises');

  const loadExercise = useCallback(async () => {
    const request = ++requestId.current;
    setError(null);
    try {
      const row = id ? await getExerciseById(db, id) : null;
      if (request === requestId.current) {
        setExercise(row);
      }
    } catch (err: unknown) {
      if (request === requestId.current) {
        setError(err instanceof Error ? err.message : 'Could not load the exercise.');
      }
    }
  }, [db, id]);

  useFocusEffect(
    useCallback(() => {
      void loadExercise();
      return () => {
        requestId.current += 1;
      };
    }, [loadExercise]),
  );

  async function handleArchive() {
    if (!exercise || archivingRef.current) return;
    archivingRef.current = true;
    setArchiving(true);
    setError(null);
    try {
      await archiveExercise(db, exercise.id);
      goBack();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not archive the exercise.');
      archivingRef.current = false;
      setArchiving(false);
    }
  }

  if (exercise === undefined) {
    return (
      <Screen title="Exercise" onBack={goBack}>
        {error ? (
          <Card>
            <ThemedText themeColor="danger">{error}</ThemedText>
            <AppButton
              label="Try again"
              variant="secondary"
              onPress={() => void loadExercise()}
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

  if (exercise === null) {
    return (
      <Screen title="Exercise" onBack={goBack}>
        <Card>
          <ThemedText>Exercise not found.</ThemedText>
          <AppButton label="Back to exercises" variant="secondary" onPress={goBack} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      title={exercise.name}
      description={exercise.isCustom ? 'Custom exercise' : 'Built-in exercise'}
      onBack={goBack}>
      <Card>
        <DetailRow label="Muscle group" value={exercise.muscleGroup} />
        <DetailRow label="Equipment" value={exercise.equipment} />
        <DetailRow label="Movement pattern" value={exercise.movementPattern} />
        <DetailRow label="Description" value={exercise.description ?? 'No description.'} />
      </Card>

      <ExerciseProgress exerciseId={exercise.id} />

      {error ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}

      {exercise.isCustom ? (
        <>
          <AppButton
            label="Edit exercise"
            onPress={() =>
              router.push({ pathname: '/exercises/[id]/edit', params: { id: exercise.id } })
            }
          />
          {confirmingArchive ? (
            <Card>
              <ThemedText type="subtitle">Archive this exercise?</ThemedText>
              <ThemedText themeColor="textSecondary">
                It will be hidden from your library. Past workout records are kept.
              </ThemedText>
              <AppButton
                label="Cancel"
                variant="secondary"
                disabled={archiving}
                onPress={() => setConfirmingArchive(false)}
              />
              <AppButton
                label={archiving ? 'Archiving…' : 'Archive exercise'}
                variant="danger"
                disabled={archiving}
                onPress={() => void handleArchive()}
              />
            </Card>
          ) : (
            <AppButton
              label="Archive exercise"
              variant="danger"
              onPress={() => setConfirmingArchive(true)}
            />
          )}
        </>
      ) : null}
    </Screen>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText>{value}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
  },
  detailRow: {
    gap: Spacing.half,
  },
});
