import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { RowIcon } from '@/components/ui/row-icon';
import { Screen } from '@/components/ui/screen';
import { AppTextInput } from '@/components/ui/text-input';
import { Spacing } from '@/constants/theme';
import {
  exportDatabase,
  importBackup,
  parseBackupDocument,
  previewBackup,
  type ImportSummary,
} from '@/database/backup';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const [exportedJson, setExportedJson] = useState<string | null>(null);
  const [sharedNote, setSharedNote] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [review, setReview] = useState<{ summary: ImportSummary } | null>(null);
  const [lastResult, setLastResult] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function runGuarded(operation: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await operation();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleExport() {
    await runGuarded(async () => {
      setSharedNote(false);
      setExportedJson(null);
      setLastResult(null);
      const json = JSON.stringify(await exportDatabase(db), null, 2);
      if (Platform.OS !== 'web') {
        try {
          await Share.share({ message: json, title: 'IronLog backup' });
          setSharedNote(true);
          return;
        } catch {
          // Fall through to the copy field below.
        }
      }
      setExportedJson(json);
    });
  }

  function handleReview() {
    setError(null);
    setReview(null);
    try {
      const doc = parseBackupDocument(pasteText);
      setReview({ summary: previewBackup(doc) });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'This is not an IronLog backup.');
    }
  }

  async function handleImport() {
    await runGuarded(async () => {
      const summary = await importBackup(db, pasteText);
      setReview(null);
      setPasteText('');
      setLastResult(summary);
    });
  }

  function cancelReview() {
    setReview(null);
    setError(null);
  }

  return (
    <Screen title="Settings" description="Simple defaults for a local-first training log.">
      <Card>
        <View style={styles.sectionHeader}>
          <RowIcon name="tune" tone="primary" />
          <ThemedText type="subtitle">Initial defaults</ThemedText>
        </View>

        <ThemedText type="smallBold">Weight unit</ThemedText>
        <ThemedText themeColor="textSecondary">Kilograms</ThemedText>

        <ThemedText type="smallBold">Appearance</ThemedText>
        <ThemedText themeColor="textSecondary">Dark theme</ThemedText>

        <ThemedText type="smallBold">Workout data</ThemedText>
        <ThemedText themeColor="textSecondary">
          SQLite storage is active on this device. Your training data stays local and works offline.
        </ThemedText>
      </Card>

      <View style={styles.sectionHeader}>
        <RowIcon name="cloud-upload" tone="primary" />
        <ThemedText type="subtitle">Backup</ThemedText>
      </View>
      <ThemedText themeColor="textSecondary">
        Your backup is a portable file that only you keep. There is no cloud account involved.
      </ThemedText>
      <AppButton label={busy ? 'Working…' : 'Export backup'} disabled={busy} onPress={() => void handleExport()} />

      {sharedNote ? (
        <Card>
          <ThemedText>Share sheet opened. Save the file somewhere safe.</ThemedText>
        </Card>
      ) : null}

      {exportedJson !== null ? (
        <Card>
          <ThemedText type="smallBold">Copy your backup</ThemedText>
          <AppTextInput
            aria-label="Backup JSON"
            value={exportedJson}
            editable={false}
            multiline
            numberOfLines={12}
            style={styles.tallInput}
          />
        </Card>
      ) : null}

      <AppButton
        label="Import backup"
        variant="secondary"
        disabled={busy}
        onPress={() => {
          setReview(null);
          setError(null);
          setLastResult(null);
          setShowImport((show) => !show);
        }}
      />

      {showImport ? (
        <Card>
          <View style={styles.sectionHeader}>
            <RowIcon name="cloud-download" tone="primary" />
            <ThemedText type="smallBold">Paste a backup file</ThemedText>
          </View>
          <AppTextInput
            accessibilityLabel="Paste backup JSON"
            placeholder='Paste the JSON of an IronLog backup here'
            value={pasteText}
            onChangeText={(value) => {
              setPasteText(value);
              setReview(null);
            }}
            multiline
            numberOfLines={8}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.tallInput}
          />
          <AppButton
            label="Review backup"
            variant="secondary"
            disabled={busy || pasteText.trim().length === 0}
            onPress={handleReview}
          />
        </Card>
      ) : null}

      {review ? (
        <Card>
          <ThemedText type="subtitle">Import this backup?</ThemedText>
          <ThemedText themeColor="textSecondary">
            {review.summary.exercises} exercises · {review.summary.routines} routines ·{' '}
            {review.summary.workouts} workouts ({review.summary.workoutSets} sets)
          </ThemedText>
          <ThemedText themeColor="textSecondary">
            It will replace your current library, routines, and workout history.
          </ThemedText>
          <AppButton label="Cancel" variant="secondary" disabled={busy} onPress={cancelReview} />
          <AppButton
            label={busy ? 'Importing…' : 'Import backup'}
            variant="danger"
            disabled={busy}
            onPress={() => void handleImport()}
          />
        </Card>
      ) : null}

      {error ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}

      {lastResult ? (
        <Card>
          <ThemedText type="subtitle">Backup restored</ThemedText>
          <ThemedText themeColor="textSecondary">
            {lastResult.exercises} exercises · {lastResult.routines} routines ·{' '}
            {lastResult.workouts} workouts ({lastResult.workoutSets} sets)
          </ThemedText>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tallInput: {
    minHeight: 160,
    textAlignVertical: 'top',
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
});
