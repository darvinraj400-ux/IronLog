import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ExerciseForm } from '@/components/exercise-form';
import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Colors, Spacing } from '@/constants/theme';
import {
  getExerciseById,
  updateCustomExercise,
  type Exercise,
} from '@/database/exercise-repository';

export default function EditExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const [exercise, setExercise] = useState<Exercise | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const goBack = () => router.dismissTo({ pathname: '/exercises/[id]', params: { id } });
  const goToList = () => router.dismissTo('/exercises');

  const loadExercise = useCallback(async () => {
    const request = ++requestId.current;
    setError(null);
    try {
      const row = await getExerciseById(db, id);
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

  if (exercise === undefined) {
    return (
      <Screen title="Edit exercise" onBack={goBack}>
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
      <Screen title="Edit exercise" onBack={goBack}>
        <Card>
          <ThemedText>Exercise not found.</ThemedText>
          <AppButton label="Back to exercises" variant="secondary" onPress={goToList} />
        </Card>
      </Screen>
    );
  }

  if (!exercise.isCustom) {
    return (
      <Screen title="Edit exercise" onBack={goBack}>
        <Card>
          <ThemedText>Built-in exercises can&apos;t be edited.</ThemedText>
          <AppButton label="Back to exercise" variant="secondary" onPress={goBack} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen title="Edit exercise" onBack={goBack}>
      <ExerciseForm
        initialValues={exercise}
        submitLabel="Save changes"
        onCancel={goBack}
        onSubmit={async (input) => {
          await updateCustomExercise(db, exercise.id, input);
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
