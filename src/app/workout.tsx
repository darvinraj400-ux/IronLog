import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';

export default function WorkoutScreen() {
  return (
    <Screen title="Workout" description="Start empty or from a routine when logging is available.">
      <Card>
        <ThemedText type="subtitle">No active workout</ThemedText>
        <ThemedText themeColor="textSecondary">
          Workout logging arrives in Milestone 6. This preview does not create or save a session.
        </ThemedText>
      </Card>
    </Screen>
  );
}
