import { router } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';

export default function HomeScreen() {
  return (
    <Screen title="IronLog" description="Your training log, ready between sets.">
      <AppButton label="Start Workout" onPress={() => router.push('/workout')} />

      <ThemedText type="subtitle">Routines</ThemedText>
      <Card>
        <ThemedText>No routines saved yet.</ThemedText>
        <ThemedText themeColor="textSecondary">
          Routine creation arrives in Milestone 5. Your saved shortcuts will appear here.
        </ThemedText>
      </Card>

      <ThemedText type="subtitle">Recent training</ThemedText>
      <Card>
        <ThemedText>No completed workouts to review.</ThemedText>
        <ThemedText themeColor="textSecondary">
          Workout logging arrives in Milestone 6. Real sessions and training summaries will appear
          here after they are saved on your device.
        </ThemedText>
      </Card>
    </Screen>
  );
}
