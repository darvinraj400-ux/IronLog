import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Colors, Spacing } from '@/constants/theme';
import {
  deleteRoutine,
  getRoutineById,
  type Routine,
  type RoutineEntry,
} from '@/database/routine-repository';

export default function RoutineDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string | string[] }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const db = useSQLiteContext();
  const [routine, setRoutine] = useState<Routine | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const requestId = useRef(0);
  const deletingRef = useRef(false);

  const goBack = () => router.dismissTo('/');

  const loadRoutine = useCallback(async () => {
    const request = ++requestId.current;
    setError(null);
    try {
      const row = id ? await getRoutineById(db, id) : null;
      if (request === requestId.current) {
        setRoutine(row);
      }
    } catch (err: unknown) {
      if (request === requestId.current) {
        setError(err instanceof Error ? err.message : 'Could not load the routine.');
      }
    }
  }, [db, id]);

  useFocusEffect(
    useCallback(() => {
      void loadRoutine();
      return () => {
        requestId.current += 1;
      };
    }, [loadRoutine]),
  );

  async function handleDelete() {
    if (!routine || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setError(null);
    try {
      await deleteRoutine(db, routine.id);
      goBack();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete the routine.');
      deletingRef.current = false;
      setDeleting(false);
    }
  }

  if (routine === undefined) {
    return (
      <Screen title="Routine" onBack={goBack}>
        {error ? (
          <Card>
            <ThemedText themeColor="danger" accessibilityRole="alert">
              {error}
            </ThemedText>
            <AppButton
              label="Try again"
              variant="secondary"
              onPress={() => void loadRoutine()}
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

  if (routine === null) {
    return (
      <Screen title="Routine" onBack={goBack}>
        <Card>
          <ThemedText>Routine not found.</ThemedText>
          <AppButton label="Back to home" variant="secondary" onPress={goBack} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      title={routine.name}
      description={`${countText(routine.entries.length, 'exercise')} · ${countText(totalSets(routine), 'set')}`}
      onBack={goBack}>
      {routine.description ? (
        <ThemedText themeColor="textSecondary">{routine.description}</ThemedText>
      ) : null}

      {routine.entries.map((entry) => (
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
          <ThemedText type="small" themeColor="textSecondary">
            {targetSummary(entry)}
          </ThemedText>
          {entry.notes ? <ThemedText>{entry.notes}</ThemedText> : null}
        </Card>
      ))}

      {error ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}

      <AppButton
        label="Edit routine"
        onPress={() =>
          router.push({ pathname: '/routines/[id]/edit', params: { id: routine.id } })
        }
      />
      {confirmingDelete ? (
        <Card>
          <ThemedText type="subtitle">Delete this routine?</ThemedText>
          <ThemedText themeColor="textSecondary">
            It will be removed from your library. Past workouts are kept.
          </ThemedText>
          <AppButton
            label="Cancel"
            variant="secondary"
            disabled={deleting}
            onPress={() => setConfirmingDelete(false)}
          />
          <AppButton
            label={deleting ? 'Deleting…' : 'Delete routine'}
            variant="danger"
            disabled={deleting}
            onPress={() => void handleDelete()}
          />
        </Card>
      ) : (
        <AppButton
          label="Delete routine"
          variant="danger"
          onPress={() => setConfirmingDelete(true)}
        />
      )}
    </Screen>
  );
}

function totalSets(routine: Routine) {
  return routine.entries.reduce((sum, entry) => sum + entry.targetSets, 0);
}

function countText(count: number, unit: string) {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

function targetSummary(entry: RoutineEntry) {
  let main = `${entry.targetSets} ×`;
  if (entry.targetRepsMin != null && entry.targetRepsMax != null) {
    main +=
      entry.targetRepsMin === entry.targetRepsMax
        ? ` ${entry.targetRepsMin}`
        : ` ${entry.targetRepsMin}–${entry.targetRepsMax}`;
  } else if (entry.targetRepsMin != null) {
    main += ` ${entry.targetRepsMin}+`;
  } else if (entry.targetRepsMax != null) {
    main += ` up to ${entry.targetRepsMax}`;
  }
  if (entry.targetWeightKg != null) {
    main += ` @ ${entry.targetWeightKg} kg`;
  }
  if (entry.restSeconds != null) {
    return `${main} · ${entry.restSeconds} s rest`;
  }
  return main;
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
