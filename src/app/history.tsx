import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';

export default function HistoryScreen() {
  return (
    <Screen title="History" description="Review the training you have completed.">
      <Card>
        <ThemedText type="subtitle">No workout history yet</ThemedText>
        <ThemedText themeColor="textSecondary">
          Completed sessions will be stored on this device after local persistence and workout
          logging are implemented.
        </ThemedText>
      </Card>
    </Screen>
  );
}
