import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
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
import {
  clearEndpointConfig,
  getEndpointConfig,
  getResearchKeys,
  readEndpointKey,
  saveEndpointConfig,
  saveResearchKeys,
} from '@/ai/endpoint-config';

const CHAT_COMPLETIONS_SUFFIX = '/chat/completions';

function toModelsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  const origin = trimmed.endsWith(CHAT_COMPLETIONS_SUFFIX)
    ? trimmed.slice(0, -CHAT_COMPLETIONS_SUFFIX.length)
    : trimmed;
  return `${origin.replace(/\/+$/, '')}/models`;
}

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
  const [aiModel, setAiModel] = useState('');
  const [aiKeyInput, setAiKeyInput] = useState('');
  const [aiSavedKeyLast4, setAiSavedKeyLast4] = useState<string | null>(null);
  const [aiPersisted, setAiPersisted] = useState<boolean | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const aiBusyRef = useRef(false);

  const [tavilyInput, setTavilyInput] = useState('');
  const [firecrawlInput, setFirecrawlInput] = useState('');
  const [tavilyLast4, setTavilyLast4] = useState<string | null>(null);
  const [firecrawlLast4, setFirecrawlLast4] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const config = await getEndpointConfig();
        if (cancelled) return;
        setAiBaseUrl(config.baseUrl);
        setAiModel(config.model);
        setAiPersisted(config.persisted);
        if (config.hasKey) {
          const key = await readEndpointKey();
          if (!cancelled) setAiSavedKeyLast4(key ? key.slice(-4) : null);
        }
      } catch {
        // The section stays usable with empty fields.
      }
      try {
        const researchKeys = await getResearchKeys();
        if (cancelled) return;
        setTavilyLast4(researchKeys.tavilyKey ? researchKeys.tavilyKey.slice(-4) : null);
        setFirecrawlLast4(researchKeys.firecrawlKey ? researchKeys.firecrawlKey.slice(-4) : null);
      } catch {
        // Research fields stay usable with empty values.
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
    const key = await readEndpointKey();
    setAiSavedKeyLast4(key ? key.slice(-4) : null);
  }

  async function refreshResearchLast4() {
    const researchKeys = await getResearchKeys();
    setTavilyLast4(researchKeys.tavilyKey ? researchKeys.tavilyKey.slice(-4) : null);
    setFirecrawlLast4(researchKeys.firecrawlKey ? researchKeys.firecrawlKey.slice(-4) : null);
  }

  async function handleResearchSave() {
    await runAiGuarded(async () => {
      // A blank field keeps its stored key (same rule as the model key), so
      // updating one key never wipes the other. Use Clear to remove keys.
      const stored = await getResearchKeys();
      await saveResearchKeys({
        tavilyKey: tavilyInput.trim().length > 0 ? tavilyInput : (stored.tavilyKey ?? ''),
        firecrawlKey: firecrawlInput.trim().length > 0 ? firecrawlInput : (stored.firecrawlKey ?? ''),
      });
      setTavilyInput('');
      setFirecrawlInput('');
      await refreshResearchLast4();
      setAiStatus('Saved.');
    });
  }

  async function handleResearchClear() {
    await runAiGuarded(async () => {
      await saveResearchKeys({ tavilyKey: '', firecrawlKey: '' });
      setTavilyInput('');
      setFirecrawlInput('');
      setTavilyLast4(null);
      setFirecrawlLast4(null);
      setAiStatus('Cleared.');
    });
  }

  async function handleAiSave() {
    await runAiGuarded(async () => {
      // Keep the stored key when the field is left blank so editing the
      // URL or model does not force re-typing it. The full key is never rendered.
      const key = aiKeyInput.trim().length > 0 ? aiKeyInput : ((await readEndpointKey()) ?? '');
      await saveEndpointConfig({ baseUrl: aiBaseUrl, model: aiModel, key });
      const config = await getEndpointConfig();
      setAiBaseUrl(config.baseUrl);
      setAiModel(config.model);
      setAiPersisted(config.persisted);
      setAiKeyInput('');
      await refreshAiSavedKey();
      setAiStatus('Saved.');
    });
  }

  async function handleAiClear() {
    await runAiGuarded(async () => {
      await clearEndpointConfig();
      setAiBaseUrl('');
      setAiModel('');
      setAiKeyInput('');
      setAiSavedKeyLast4(null);
      setAiStatus('Cleared.');
    });
  }

  async function handleAiTest() {
    await runAiGuarded(async () => {
      const baseUrl = aiBaseUrl.trim();
      const key = aiKeyInput.trim().length > 0 ? aiKeyInput : ((await readEndpointKey()) ?? '');
      if (!baseUrl || !key) {
        throw new Error('Save the endpoint details first, then test the connection.');
      }
      let modelsUrl: string;
      try {
        modelsUrl = toModelsUrl(baseUrl);
        // Throws on malformed URLs before any request is made.
        new URL(modelsUrl);
      } catch {
        throw new Error("That base URL doesn't look valid. Check it and try again.");
      }
      let response: Response;
      try {
        response = await fetch(modelsUrl, { headers: { Authorization: `Bearer ${key}` } });
      } catch {
        throw new Error('Could not reach the endpoint. Check the base URL and try again.');
      }
      if (response.ok) {
        setAiStatus('Connected.');
        return;
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error('The endpoint rejected the API key. Check the key and try again.');
      }
      throw new Error(
        `The endpoint returned status ${response.status}. Check the base URL and try again.`,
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
        Your training data only ever goes to this endpoint. Research queries — and only what&apos;s needed — also go to Tavily/Firecrawl.
      </ThemedText>
      {aiPersisted === false ? (
        <ThemedText themeColor="textSecondary">
          Secure storage isn&apos;t available here, so the key is kept for this session only.
        </ThemedText>
      ) : null}
      <Card>
        <AppTextInput
          label="Base URL"
          accessibilityLabel="AI base URL"
          placeholder="https://api.openai.com/v1"
          value={aiBaseUrl}
          onChangeText={setAiBaseUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <AppTextInput
          label="Model"
          accessibilityLabel="AI model"
          placeholder="gpt-4o-mini"
          value={aiModel}
          onChangeText={setAiModel}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {aiSavedKeyLast4 ? (
          <ThemedText themeColor="textSecondary">Saved ····{aiSavedKeyLast4}</ThemedText>
        ) : null}
        <AppTextInput
          label="API key"
          accessibilityLabel="AI API key"
          placeholder={aiSavedKeyLast4 ? 'Enter a new key to replace it' : 'API key'}
          value={aiKeyInput}
          onChangeText={setAiKeyInput}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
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
      <Card>
        <ThemedText themeColor="textSecondary">
          Optional. A blank field keeps its stored key. Clear removes both keys.
        </ThemedText>
        {tavilyLast4 ? (
          <ThemedText themeColor="textSecondary">Tavily saved ····{tavilyLast4}</ThemedText>
        ) : null}
        <AppTextInput
          label="Tavily API key (optional)"
          accessibilityLabel="Tavily API key"
          placeholder={tavilyLast4 ? 'Enter a new key to replace it' : 'Tavily API key'}
          value={tavilyInput}
          onChangeText={setTavilyInput}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        {firecrawlLast4 ? (
          <ThemedText themeColor="textSecondary">Firecrawl saved ····{firecrawlLast4}</ThemedText>
        ) : null}
        <AppTextInput
          label="Firecrawl API key (optional)"
          accessibilityLabel="Firecrawl API key"
          placeholder={firecrawlLast4 ? 'Enter a new key to replace it' : 'Firecrawl API key'}
          value={firecrawlInput}
          onChangeText={setFirecrawlInput}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        <AppButton
          label={aiBusy ? 'Working…' : 'Save research keys'}
          disabled={aiBusy}
          onPress={() => void handleResearchSave()}
        />
        <AppButton
          label="Clear research keys"
          variant="danger"
          disabled={aiBusy}
          onPress={() => void handleResearchClear()}
        />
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
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
});
