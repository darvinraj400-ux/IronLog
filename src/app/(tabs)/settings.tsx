import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Share, StyleSheet, View } from 'react-native';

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
import { BackendError, callBackend } from '@/ai/backend-client';
import {
  clearBackendConfig,
  getBackendConfig,
  readBackendKey,
  saveBackendConfig,
} from '@/ai/endpoint-config';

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

  const [aiBaseUrl, setAiBaseUrl] = useState('');
  const [aiProvider, setAiProvider] = useState('');
  const [aiModel, setAiModel] = useState('');
  const [aiKeyInput, setAiKeyInput] = useState('');
  const [aiSavedKeyLast4, setAiSavedKeyLast4] = useState<string | null>(null);
  const [aiPersisted, setAiPersisted] = useState<boolean | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const aiBusyRef = useRef(false);

  const [providers, setProviders] = useState<string[] | null>(null);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [providersBusy, setProvidersBusy] = useState(false);
  const [providerOpen, setProviderOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const config = await getBackendConfig();
        if (cancelled) return;
        setAiBaseUrl(config.baseUrl);
        setAiProvider(config.provider);
        setAiModel(config.model);
        setAiPersisted(config.persisted);
        if (config.hasBackendKey) {
          const key = await readBackendKey();
          if (!cancelled) setAiSavedKeyLast4(key ? key.slice(-4) : null);
        }
      } catch {
        // The section stays usable with empty fields.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function runAiGuarded(operation: () => Promise<void>) {
    if (aiBusyRef.current) return;
    aiBusyRef.current = true;
    setAiBusy(true);
    setAiError(null);
    try {
      await operation();
    } catch (err: unknown) {
      setAiStatus(null);
      setAiError(err instanceof Error ? err.message : 'The AI endpoint could not be saved.');
    } finally {
      aiBusyRef.current = false;
      setAiBusy(false);
    }
  }

  async function refreshAiSavedKey() {
    const key = await readBackendKey();
    setAiSavedKeyLast4(key ? key.slice(-4) : null);
  }

  async function loadProviders(): Promise<string[]> {
    setProvidersBusy(true);
    setProvidersError(null);
    try {
      const baseUrl = aiBaseUrl.trim();
      const key = aiKeyInput.trim().length > 0 ? aiKeyInput : ((await readBackendKey()) ?? '');
      if (!baseUrl || !key) {
        throw new Error('Save the backend details first, then test the connection.');
      }
      const data = await callBackend({ baseUrl, backendKey: key, path: '/api/providers' });
      const list = (data as { providers?: unknown } | null)?.providers;
      if (!Array.isArray(list) || !list.every((item) => typeof item === 'string')) {
        throw new BackendError('The backend reply was not usable.');
      }
      setProviders(list);
      return list;
    } catch (err: unknown) {
      setProviders(null);
      const message = err instanceof Error ? err.message : 'Could not load providers.';
      setProvidersError(message);
      throw err instanceof Error ? err : new Error(message);
    } finally {
      setProvidersBusy(false);
    }
  }

  function handleToggleProviders() {
    const next = !providerOpen;
    setProviderOpen(next);
    if (next && providers === null && !providersBusy) {
      void loadProviders().catch(() => {
        // The dropdown shows the error with a manual Retry button.
      });
    }
  }

  async function handleAiSave() {
    await runAiGuarded(async () => {
      // Keep the stored key when the field is left blank so editing the
      // URL, provider, or model does not force re-typing it. The full key is never rendered.
      const key = aiKeyInput.trim().length > 0 ? aiKeyInput : ((await readBackendKey()) ?? '');
      await saveBackendConfig({
        baseUrl: aiBaseUrl,
        backendKey: key,
        provider: aiProvider,
        model: aiModel,
      });
      const config = await getBackendConfig();
      setAiBaseUrl(config.baseUrl);
      setAiProvider(config.provider);
      setAiModel(config.model);
      setAiPersisted(config.persisted);
      setAiKeyInput('');
      await refreshAiSavedKey();
      setAiStatus('Saved.');
    });
  }

  async function handleAiClear() {
    await runAiGuarded(async () => {
      await clearBackendConfig();
      setAiBaseUrl('');
      setAiProvider('');
      setAiModel('');
      setAiKeyInput('');
      setAiSavedKeyLast4(null);
      setProviders(null);
      setProvidersError(null);
      setProviderOpen(false);
      setAiStatus('Cleared.');
    });
  }

  async function handleAiTest() {
    await runAiGuarded(async () => {
      const list = await loadProviders();
      setAiStatus(
        list.length > 0
          ? `Connected. Found ${list.length} provider${list.length === 1 ? '' : 's'}.`
          : 'Connected. No providers are configured on the backend.',
      );
    });
  }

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

      <View style={styles.sectionHeader}>
        <RowIcon name="smart-toy" tone="primary" />
        <ThemedText type="subtitle">AI coach</ThemedText>
      </View>
      <ThemedText themeColor="textSecondary">
        Your training data and research queries only ever go to this backend. Provider keys live
        on the backend, never on this device.
      </ThemedText>
      <ThemedText themeColor="textSecondary">
        Switched from direct provider keys? Your old provider and research keys stay on this
        device but are no longer read — everything now goes through the backend.
      </ThemedText>
      {aiPersisted === false ? (
        <ThemedText themeColor="textSecondary">
          Secure storage isn&apos;t available here, so the key is kept for this session only.
        </ThemedText>
      ) : null}
      <Card>
        <AppTextInput
          label="Backend URL"
          accessibilityLabel="Backend URL"
          placeholder="https://your-backend.vercel.app"
          value={aiBaseUrl}
          onChangeText={setAiBaseUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        {aiSavedKeyLast4 ? (
          <ThemedText themeColor="textSecondary">Saved ····{aiSavedKeyLast4}</ThemedText>
        ) : null}
        <AppTextInput
          label="Backend key"
          accessibilityLabel="Backend key"
          placeholder={aiSavedKeyLast4 ? 'Enter a new key to replace it' : 'Backend key'}
          value={aiKeyInput}
          onChangeText={setAiKeyInput}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        <ThemedText type="smallBold">Provider</ThemedText>
        <AppButton
          label={aiProvider ? `Provider: ${aiProvider}` : 'Choose provider…'}
          variant="secondary"
          disabled={aiBusy || providersBusy}
          onPress={handleToggleProviders}
        />
        {providerOpen ? (
          <View style={styles.providerList}>
            {providersBusy ? <ActivityIndicator /> : null}
            {providersError && !providersBusy ? (
              <>
                <ThemedText themeColor="danger" accessibilityRole="alert">
                  {providersError}
                </ThemedText>
                <AppButton
                  label="Retry"
                  variant="secondary"
                  disabled={providersBusy}
                  onPress={() => void loadProviders().catch(() => {})}
                />
              </>
            ) : null}
            {(providers ?? []).map((name) => (
              <AppButton
                key={name}
                label={name}
                variant={name === aiProvider ? 'primary' : 'secondary'}
                disabled={aiBusy || providersBusy}
                onPress={() => {
                  setAiProvider(name);
                  setProviderOpen(false);
                }}
              />
            ))}
            {providers && !providersBusy && !providersError ? (
              <AppButton
                label="Refresh"
                variant="secondary"
                disabled={providersBusy}
                onPress={() => void loadProviders().catch(() => {})}
              />
            ) : null}
          </View>
        ) : null}
        <AppTextInput
          label="Model"
          accessibilityLabel="AI model"
          placeholder="gpt-4o-mini"
          value={aiModel}
          onChangeText={setAiModel}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <AppButton
          label={aiBusy ? 'Working…' : 'Save'}
          disabled={aiBusy}
          onPress={() => void handleAiSave()}
        />
        <AppButton
          label="Test connection"
          variant="secondary"
          disabled={aiBusy}
          onPress={() => void handleAiTest()}
        />
        <AppButton label="Clear" variant="danger" disabled={aiBusy} onPress={() => void handleAiClear()} />
      </Card>

      {aiError ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {aiError}
        </ThemedText>
      ) : null}

      {aiStatus ? <ThemedText themeColor="textSecondary">{aiStatus}</ThemedText> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tallInput: {
    minHeight: 160,
    textAlignVertical: 'top',
  },
  providerList: {
    gap: Spacing.two,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
});
