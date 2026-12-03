import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { RoutineEditor } from '@/components/routine-editor';
import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Colors, Spacing } from '@/constants/theme';
import {
  getRoutineById,
  updateRoutine,
  type Routine,
  type RoutineInput,
} from '@/database/routine-repository';

export default function EditRoutineScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string | string[] }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const db = useSQLiteContext();
  const [routine, setRoutine] = useState<Routine | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const goToList = () => router.dismissTo('/');
  const goBack = () =>
    id ? router.dismissTo({ pathname: '/routines/[id]', params: { id } }) : goToList();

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

  if (routine === undefined) {
    return (
      <Screen title="Edit routine" onBack={goBack}>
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
      <Screen title="Edit routine" onBack={goBack}>
        <Card>
          <ThemedText>Routine not found.</ThemedText>
          <AppButton label="Back to home" variant="secondary" onPress={goToList} />
        </Card>
      </Screen>
    );
  }

  const initialValues: RoutineInput & {
    entryMeta: Map<string, { name: string; archived: boolean }>;
  } = {
    name: routine.name,
    description: routine.description,
    entries: routine.entries.map((entry) => ({
      exerciseId: entry.exerciseId,
      targetSets: entry.targetSets,
      targetRepsMin: entry.targetRepsMin,
      targetRepsMax: entry.targetRepsMax,
      targetWeightKg: entry.targetWeightKg,
      restSeconds: entry.restSeconds,
      notes: entry.notes,
    })),
    entryMeta: new Map(
      routine.entries.map((entry) => [
        entry.exerciseId,
        {
          name: entry.exerciseName ?? 'Unavailable exercise',
          archived: entry.exerciseArchived,
        },
      ]),
    ),
  };

  return (
    <Screen title="Edit routine" onBack={goBack}>
      <RoutineEditor
        key={`${routine.id}-${routine.updatedAt}`}
        initialValues={initialValues}
        submitLabel="Save changes"
        onCancel={goBack}
        onSubmit={async (input) => {
          await updateRoutine(db, routine.id, input);
          goBack();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
  },
});
