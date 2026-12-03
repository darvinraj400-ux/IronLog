import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';

export default function ExercisesScreen() {
  return (
    <Screen title="Exercises" description="A local library for the movements you actually use.">
      <Card>
        <ThemedText type="subtitle">Exercise library</ThemedText>
        <ThemedText themeColor="textSecondary">
          Built-in and custom exercises arrive in Milestone 4. Search, filters, and exercise details
          will work offline.
        </ThemedText>
      </Card>
    </Screen>
  );
}
