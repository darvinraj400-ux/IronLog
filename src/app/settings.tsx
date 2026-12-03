import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';

export default function SettingsScreen() {
  return (
    <Screen title="Settings" description="Simple defaults for a local-first training log.">
      <Card>
        <ThemedText type="subtitle">Initial defaults</ThemedText>

        <ThemedText type="smallBold">Weight unit</ThemedText>
        <ThemedText themeColor="textSecondary">Kilograms</ThemedText>

        <ThemedText type="smallBold">Appearance</ThemedText>
        <ThemedText themeColor="textSecondary">Dark theme</ThemedText>

        <ThemedText type="smallBold">Workout data</ThemedText>
        <ThemedText themeColor="textSecondary">
          SQLite storage is active on this device. Your training data stays local and works offline.
        </ThemedText>
      </Card>
    </Screen>
  );
}
