import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { ExerciseForm } from '@/components/exercise-form';
import { Screen } from '@/components/ui/screen';
import { createCustomExercise } from '@/database/exercise-repository';

export default function NewExerciseScreen() {
  const db = useSQLiteContext();
  const goBack = () => router.dismissTo('/exercises');

  return (
    <Screen
      title="New exercise"
      description="Add a movement to your local library."
      onBack={goBack}>
      <ExerciseForm
        submitLabel="Create exercise"
        onCancel={goBack}
        onSubmit={async (input) => {
          await createCustomExercise(db, input);
          goBack();
        }}
      />
    </Screen>
  );
}
