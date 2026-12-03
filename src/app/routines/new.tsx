import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { RoutineEditor } from '@/components/routine-editor';
import { Screen } from '@/components/ui/screen';
import { createRoutine } from '@/database/routine-repository';

export default function NewRoutineScreen() {
  const db = useSQLiteContext();
  const goBack = () => router.dismissTo('/');

  return (
    <Screen
      title="New routine"
      description="Build a reusable training template."
      onBack={goBack}>
      <RoutineEditor
        submitLabel="Create routine"
        onCancel={goBack}
        onSubmit={async (input) => {
          await createRoutine(db, input);
          goBack();
        }}
      />
    </Screen>
  );
}
