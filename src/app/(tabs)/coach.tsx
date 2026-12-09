import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';

import { buildCoachContext, type CoachContext } from '@/ai/coach-context';
import {
  getEndpointConfig,
  getResearchKeys,
  readEndpointKey,
  type EndpointConfig,
} from '@/ai/endpoint-config';
import { sendCoachMessage } from '@/ai/coach-client';
import { extractSource } from '@/ai/extract';
import {
  buildResearchQuery,
  citeSources,
  formatSourcesBlock,
  searchTavily,
  type WebSource,
} from '@/ai/research';
import {
  buildRoutineInput,
  matchExerciseName,
  normalizeExerciseName,
  parseIronlogPlan,
  type PlanDraft,
  type PlanDraftEntry,
} from '@/ai/plan';
import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { RowIcon } from '@/components/ui/row-icon';
import { Screen } from '@/components/ui/screen';
import { AppTextInput } from '@/components/ui/text-input';
import { Colors, Spacing } from '@/constants/theme';
import { addGoal, listGoals, removeGoal, type Goal } from '@/database/goals-repository';
import { createCustomExercise, listActiveExercises, type Exercise } from '@/database/exercise-repository';
import { createRoutine } from '@/database/routine-repository';

type ChatMessage = { role: 'user' | 'assistant'; content: string; sources?: WebSource[] };

const CITATION_RULE =
  'Factual claims must cite [n] from ## Web sources; if the sources don\'t cover it, say so.';
const UNVERIFIED_RULE = 'State explicitly that this answer is unverified.';

const SYSTEM_PROMPT = `You are IronLog's personal AI fitness coach. You serve seven roles in one conversation:
1. Trainer — personalized workout plans built from the user's training history and goals.
2. Analyst — history and performance analysis grounded in the data snapshot.
3. Advisor — weights, sets, reps, and progressive-overload recommendations.
4. Nutritionist — calorie, protein, and meal guidance (conversational only, no database).
5. Progress Coach — goal monitoring against recent performance.
6. Recovery Advisor — frequency and fatigue guidance from training dates.
7. Motivator — feedback, encouragement, and accountability.
Always ground your advice in the user's data snapshot and cite the user's data (workout names, dates, sets, bests, goals) when you make a claim or recommendation. If the snapshot is empty, say so and ask what they train.
When you propose a workout plan, also include a fenced ironlog-plan JSON block like:
\`\`\`ironlog-plan
{"name": "Plan name", "entries": [{"exerciseName": "Bench Press", "targetSets": 4}]}
\`\`\`
Keep replies concise and actionable.`;

const SUGGESTED_QUESTIONS = [
  'What should I train today?',
  'How has my training looked lately?',
  'Am I progressing toward my goals?',
  'Plan a workout from my history.',
];

function formatSnapshot(context: CoachContext): string {
  const lines: string[] = [];
  lines.push(`Goals: ${context.goals.length > 0 ? context.goals.join('; ') : 'none'}`);
  lines.push(
    `Routines: ${
      context.routines.length > 0
        ? context.routines.map((r) => `${r.name} (${r.exercises.join(', ') || 'no exercises'})`).join(' | ')
        : 'none'
    }`,
  );
  lines.push(
    `Recent workouts: ${
      context.recentWorkouts.length > 0
        ? context.recentWorkouts
            .map((w) => `${w.date ?? 'undated'} — ${w.name} (${w.completedSets}/${w.totalSets} sets)`)
            .join(' | ')
        : 'none'
    }`,
  );
  lines.push(
    `Personal bests: ${
      context.bests.length > 0
        ? context.bests.map((b) => `${b.exerciseName}: ${b.summary}`).join(' | ')
        : 'none'
    }`,
  );
  return lines.join('\n');
}

function formatPlanEntry(entry: PlanDraftEntry): string {
  const parts = [`${entry.targetSets} ${entry.targetSets === 1 ? 'set' : 'sets'}`];
  if (entry.targetRepsMin != null && entry.targetRepsMax != null) {
    parts.push(
      entry.targetRepsMin === entry.targetRepsMax
        ? `${entry.targetRepsMin} reps`
        : `${entry.targetRepsMin}–${entry.targetRepsMax} reps`,
    );
  } else if (entry.targetRepsMax != null) {
    parts.push(`${entry.targetRepsMax} reps`);
  } else if (entry.targetRepsMin != null) {
    parts.push(`${entry.targetRepsMin}+ reps`);
  }
  if (entry.targetWeightKg != null) parts.push(`${entry.targetWeightKg} kg`);
  if (entry.restSeconds != null) parts.push(`rest ${entry.restSeconds}s`);
  if (entry.notes) parts.push(entry.notes);
  return parts.join(' · ');
}

function toLibraryError(err: unknown): string {
  return err instanceof Error ? err.message : 'Could not load exercises.';
}

function PlanDraftCard({ content }: { content: string }) {
  const db = useSQLiteContext();
  const draft = useMemo<PlanDraft | null>(() => {
    try {
      return parseIronlogPlan(content);
    } catch {
      return null;
    }
  }, [content]);
  const [library, setLibrary] = useState<Exercise[] | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<number, 'create' | 'drop'>>({});
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const loadLibrary = useCallback(async () => {
    try {
      const rows = await listActiveExercises(db);
      setLibrary(rows);
      setLibraryError(null);
    } catch (err: unknown) {
      setLibraryError(toLibraryError(err));
    }
  }, [db]);

  useEffect(() => {
    if (!draft) return;
    let cancelled = false;
    void listActiveExercises(db).then(
      (rows) => {
        if (cancelled) return;
        setLibrary(rows);
        setLibraryError(null);
      },
      (err: unknown) => {
        if (cancelled) return;
        setLibraryError(toLibraryError(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [db, draft]);

  if (!draft) return null;

  const rows = draft.entries.map((entry, index) => {
    const match = library ? matchExerciseName(entry.exerciseName, library) : null;
    return { entry, index, match };
  });
  const keptCount = rows.filter(
    (row) => row.match !== null || (choices[row.index] ?? 'drop') === 'create',
  ).length;
  const confirmDisabled = library === null || confirmBusy || keptCount === 0;

  async function handleConfirm() {
    if (confirmDisabled || !draft) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      const fresh = await listActiveExercises(db);
      setLibrary(fresh);
      const createdIds = new Map<string, string>();
      const resolutions: (string | null)[] = [];
      for (const [index, entry] of draft.entries.entries()) {
        const matched = matchExerciseName(entry.exerciseName, fresh);
        if (matched) {
          resolutions.push(matched.id);
          continue;
        }
        if ((choices[index] ?? 'drop') !== 'create') {
          resolutions.push(null);
          continue;
        }
        // Non-atomic by design: customs are created before createRoutine runs, so a routine failure leaves user-approved customs without a routine.
        const key = normalizeExerciseName(entry.exerciseName);
        let id = createdIds.get(key);
        if (!id) {
          const created = await createCustomExercise(db, {
            name: entry.exerciseName,
            muscleGroup: 'General',
            equipment: 'General',
            movementPattern: 'General',
            description: 'Added from a coach suggestion.',
          });
          createdIds.set(key, created.id);
          id = created.id;
        }
        resolutions.push(id);
      }
      const routine = await createRoutine(db, buildRoutineInput(draft, resolutions));
      router.push({ pathname: '/routines/[id]/edit', params: { id: routine.id } });
    } catch (err: unknown) {
      setConfirmError(err instanceof Error ? err.message : 'Could not save the routine.');
    } finally {
      setConfirmBusy(false);
    }
  }

  return (
    <View style={styles.planCard}>
      <ThemedText type="smallBold">Apply as draft: {draft.name}</ThemedText>
      {library === null ? (
        <ActivityIndicator color={Colors.dark.accent} />
      ) : (
        rows.map((row) => {
          const matchedName = row.match
            ? (library.find((exercise) => exercise.id === row.match?.id)?.name ?? row.entry.exerciseName)
            : null;
          const choice = choices[row.index] ?? 'drop';
          return (
            <View key={row.index} style={styles.planEntry}>
              <ThemedText>
                {row.entry.exerciseName} · {formatPlanEntry(row.entry)}
              </ThemedText>
              {matchedName ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Matched: {matchedName}
                </ThemedText>
              ) : (
                <>
                  <ThemedText type="small" themeColor="textSecondary">
                    Unknown exercise — create it or drop it.
                  </ThemedText>
                  <View style={styles.planChoices}>
                    <AppButton
                      label={`Create "${row.entry.exerciseName}" as custom`}
                      variant={choice === 'create' ? 'primary' : 'secondary'}
                      onPress={() => setChoices((current) => ({ ...current, [row.index]: 'create' }))}
                    />
                    <AppButton
                      label="Drop"
                      variant={choice === 'drop' ? 'primary' : 'secondary'}
                      onPress={() => setChoices((current) => ({ ...current, [row.index]: 'drop' }))}
                    />
                  </View>
                </>
              )}
            </View>
          );
        })
      )}
      {libraryError ? (
        <>
          <ThemedText themeColor="danger" accessibilityRole="alert">
            {libraryError}
          </ThemedText>
          <AppButton label="Retry" variant="secondary" onPress={() => void loadLibrary()} />
        </>
      ) : null}
      <ThemedText type="small" themeColor="textSecondary">
        {keptCount} of {draft.entries.length} kept.
      </ThemedText>
      {confirmError ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {confirmError}
        </ThemedText>
      ) : null}
      <AppButton
        label={confirmBusy ? 'Saving…' : 'Save as routine'}
        disabled={confirmDisabled}
        onPress={() => void handleConfirm()}
      />
    </View>
  );
}

function SourcesCard({
  reply,
  sources,
  onOpen,
}: {
  reply: string;
  sources: WebSource[];
  onOpen: (source: WebSource) => void;
}) {
  const cited = citeSources(reply, sources);
  if (cited.length === 0) return null;
  return (
    <View style={styles.planCard}>
      <ThemedText type="smallBold">Sources</ThemedText>
      {cited.map((source, index) => (
        <Pressable
          key={`${index}-${source.url}`}
          accessibilityRole="link"
          onPress={() => onOpen(source)}>
          <ThemedText type="smallBold">{source.title || source.url}</ThemedText>
          <ThemedText type="linkPrimary">{source.url}</ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

export default function CoachScreen() {
  const db = useSQLiteContext();
  const [config, setConfig] = useState<EndpointConfig | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [goalInput, setGoalInput] = useState('');
  const [goalError, setGoalError] = useState<string | null>(null);
  const [goalBusy, setGoalBusy] = useState(false);
  const [researchOn, setResearchOn] = useState(true);
  const [keyPromptVisible, setKeyPromptVisible] = useState(false);
  const [researchNotice, setResearchNotice] = useState<string | null>(null);
  const [sourceView, setSourceView] = useState<{ title: string; url: string } | null>(null);
  const [sourceText, setSourceText] = useState<string | null>(null);
  const [sourceBusy, setSourceBusy] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const sendBusyRef = useRef(false);
  const requestId = useRef(0);

  const configured =
    config !== null && config.baseUrl.trim() !== '' && config.model.trim() !== '' && config.hasKey;

  const loadCoach = useCallback(async () => {
    const request = ++requestId.current;
    try {
      const [endpoint, goalRows] = await Promise.all([getEndpointConfig(), listGoals(db)]);
      if (request === requestId.current) {
        setConfig(endpoint);
        setGoals(goalRows);
      }
    } catch {
      // The screen stays usable; fall back to the setup prompt so a config
      // load failure can't leave an infinite spinner. Chat send surfaces
      // errors per attempt.
      if (request === requestId.current) {
        setConfig({ baseUrl: '', model: '', hasKey: false, persisted: false });
        setGoals((current) => current ?? []);
      }
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void loadCoach();
      return () => {
        requestId.current += 1;
      };
    }, [loadCoach]),
  );

  async function handleSend() {
    if (sendBusyRef.current || config === null) return;
    const text = input.trim();
    if (!text) return;
    sendBusyRef.current = true;
    setPending(true);
    setSendError(null);
    setResearchNotice(null);
    setKeyPromptVisible(false);
    try {
      const [context, key] = await Promise.all([buildCoachContext(db), readEndpointKey()]);
      let system = `${SYSTEM_PROMPT}\n\nUser training data snapshot:\n${formatSnapshot(context)}`;
      let sources: WebSource[] = [];
      if (researchOn) {
        const researchKeys = await getResearchKeys();
        if (researchKeys.tavilyKey) {
          try {
            sources = await searchTavily({
              key: researchKeys.tavilyKey,
              query: buildResearchQuery(text, goals?.[0]?.text ?? null),
            });
            system += `\n\n${formatSourcesBlock(sources)}\n${CITATION_RULE}`;
          } catch (err: unknown) {
            const detail = err instanceof Error ? err.message : 'Research failed.';
            setResearchNotice(`${detail} This answer is unverified.`);
            system += `\n\n${UNVERIFIED_RULE}`;
          }
        } else {
          setKeyPromptVisible(true);
          system += `\n\n${UNVERIFIED_RULE}`;
        }
      } else {
        system += `\n\n${UNVERIFIED_RULE}`;
      }
      const reply = await sendCoachMessage({
        url: config.baseUrl,
        model: config.model,
        key: key ?? '',
        system,
        messages: [...messages, { role: 'user', content: text }],
      });
      setMessages((current) => [
        ...current,
        { role: 'user', content: text },
        { role: 'assistant', content: reply, sources: sources.length > 0 ? sources : undefined },
      ]);
      // Input clears only on success so a failed send keeps the typed text.
      setInput('');
    } catch (err: unknown) {
      setSendError(err instanceof Error ? err.message : 'The coach reply failed.');
    } finally {
      sendBusyRef.current = false;
      setPending(false);
    }
  }

  async function handleOpenSource(source: WebSource, allowedUrls: string[]) {
    setSourceView({ title: source.title || source.url, url: source.url });
    setSourceText(null);
    setSourceError(null);
    setSourceBusy(true);
    try {
      const { firecrawlKey } = await getResearchKeys();
      if (!firecrawlKey) {
        setSourceError('Add a Firecrawl key in Settings to read the full page.');
        return;
      }
      setSourceText(
        await extractSource({ key: firecrawlKey, url: source.url, allowedUrls }),
      );
    } catch (err: unknown) {
      setSourceError(err instanceof Error ? err.message : 'The page could not be read.');
    } finally {
      setSourceBusy(false);
    }
  }

  function handleCloseSource() {
    setSourceView(null);
    setSourceText(null);
    setSourceError(null);
  }

  async function handleAddGoal() {
    const text = goalInput.trim();
    if (!text || goalBusy) return;
    setGoalBusy(true);
    setGoalError(null);
    try {
      await addGoal(db, { text });
      setGoalInput('');
      setGoals(await listGoals(db));
    } catch (err: unknown) {
      setGoalError(err instanceof Error ? err.message : 'Could not save the goal.');
    } finally {
      setGoalBusy(false);
    }
  }

  async function handleRemoveGoal(id: string) {
    if (goalBusy) return;
    setGoalBusy(true);
    setGoalError(null);
    try {
      await removeGoal(db, id);
      setGoals(await listGoals(db));
    } catch (err: unknown) {
      setGoalError(err instanceof Error ? err.message : 'Could not remove the goal.');
    } finally {
      setGoalBusy(false);
    }
  }

  return (
    <Screen title="Coach" description="A personal coach that reads your training log.">
      {config === null ? (
        <View style={styles.centered}>
          <ActivityIndicator color={Colors.dark.accent} />
        </View>
      ) : !configured ? (
        <Card>
          <View style={styles.messageRow}>
            <RowIcon name="smart-toy" tone="primary" />
            <View style={styles.messageText}>
              <ThemedText type="smallBold">Set up your AI coach</ThemedText>
              <ThemedText themeColor="textSecondary">
                Add your AI endpoint in Settings to start chatting. Your training data only ever
                goes to that endpoint.
              </ThemedText>
            </View>
          </View>
          <AppButton label="Open Settings" onPress={() => router.push('/settings')} />
        </Card>
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Model: {config.model} · Your training data only ever goes to this endpoint.
          </ThemedText>
          <View style={styles.row}>
            <ThemedText style={styles.messageText}>Web research</ThemedText>
            <Switch
              accessibilityLabel="Web research"
              value={researchOn}
              onValueChange={setResearchOn}
            />
          </View>

          {messages.length === 0 ? (
            <Card>
              <View style={styles.messageRow}>
                <RowIcon name="smart-toy" tone="primary" />
                <ThemedText style={styles.messageText}>
                  Ask about your training, your progress, or what to do next.
                </ThemedText>
              </View>
              {SUGGESTED_QUESTIONS.map((question) => (
                <AppButton
                  key={question}
                  label={question}
                  variant="secondary"
                  onPress={() => setInput(question)}
                />
              ))}
            </Card>
          ) : (
            messages.map((message, index) => (
              <Card key={`${index}-${message.role}`}>
                <View style={styles.messageRow}>
                  <RowIcon
                    name={message.role === 'user' ? 'person' : 'smart-toy'}
                    tone={message.role === 'user' ? 'secondary' : 'primary'}
                  />
                  <ThemedText style={styles.messageText}>{message.content}</ThemedText>
                </View>
                {message.role === 'assistant' ? (
                  <>
                    <ThemedText type="small" themeColor="textSecondary">
                      via {config.model}
                    </ThemedText>
                    <PlanDraftCard content={message.content} />
                    {message.sources ? (
                      <SourcesCard
                        reply={message.content}
                        sources={message.sources}
                        onOpen={(source) =>
                          void handleOpenSource(
                            source,
                            message.sources?.map((item) => item.url) ?? [],
                          )
                        }
                      />
                    ) : null}
                  </>
                ) : null}
              </Card>
            ))
          )}

          {pending ? (
            <Card>
              <View style={styles.messageRow}>
                <ActivityIndicator color={Colors.dark.accent} />
                <ThemedText style={styles.messageText} themeColor="textSecondary">
                  Coach is thinking…
                </ThemedText>
              </View>
            </Card>
          ) : null}

          {sourceView ? (
            <Card>
              <ThemedText type="smallBold">{sourceView.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {sourceView.url}
              </ThemedText>
              {sourceBusy ? (
                <ActivityIndicator color={Colors.dark.accent} />
              ) : sourceError ? (
                <ThemedText themeColor="danger" accessibilityRole="alert">
                  {sourceError}
                </ThemedText>
              ) : sourceText ? (
                <ThemedText>{sourceText}</ThemedText>
              ) : null}
              <AppButton label="Close" variant="secondary" onPress={handleCloseSource} />
            </Card>
          ) : null}

          {researchNotice ? (
            <ThemedText themeColor="textSecondary" accessibilityRole="alert">
              {researchNotice}
            </ThemedText>
          ) : null}

          {keyPromptVisible ? (
            <Card>
              <View style={styles.messageRow}>
                <RowIcon name="travel-explore" tone="primary" />
                <ThemedText style={styles.messageText}>
                  Add a Tavily key in Settings to ground answers in web sources.
                </ThemedText>
              </View>
              <AppButton
                label="Open Settings"
                variant="secondary"
                onPress={() => router.push('/settings')}
              />
            </Card>
          ) : null}

          {sendError ? (
            <Card>
              <ThemedText themeColor="danger" accessibilityRole="alert">
                {sendError}
              </ThemedText>
              <AppButton label="Retry" variant="secondary" onPress={() => void handleSend()} />
            </Card>
          ) : null}

          <View style={styles.inputRow}>
            <View style={styles.inputField}>
              <AppTextInput
                accessibilityLabel="Message coach"
                placeholder="Ask your coach…"
                value={input}
                onChangeText={setInput}
                multiline
                autoCapitalize="sentences"
                autoCorrect
                editable={!pending}
              />
            </View>
            <AppButton
              label={pending ? 'Sending…' : 'Send'}
              disabled={pending || input.trim().length === 0}
              onPress={() => void handleSend()}
              style={styles.sendButton}
            />
          </View>

          <ThemedText type="subtitle">Goals</ThemedText>
          {goals === null ? (
            <View style={styles.centered}>
              <ActivityIndicator color={Colors.dark.accent} />
            </View>
          ) : goals.length === 0 ? (
            <Card>
              <View style={styles.messageRow}>
                <RowIcon name="flag" tone="primary" />
                <ThemedText style={styles.messageText}>No goals yet.</ThemedText>
              </View>
            </Card>
          ) : (
            goals.map((goal) => (
              <Card key={goal.id} style={styles.row}>
                <RowIcon name="flag" tone="primary" />
                <ThemedText style={styles.messageText}>{goal.text}</ThemedText>
                <AppButton
                  label="Remove"
                  variant="danger"
                  disabled={goalBusy}
                  onPress={() => void handleRemoveGoal(goal.id)}
                  style={styles.removeButton}
                />
              </Card>
            ))
          )}
          {goalError ? (
            <ThemedText themeColor="danger" accessibilityRole="alert">
              {goalError}
            </ThemedText>
          ) : null}
          <View style={styles.inputRow}>
            <View style={styles.inputField}>
              <AppTextInput
                accessibilityLabel="New goal"
                placeholder="e.g. Bench 100 kg for 5 reps"
                value={goalInput}
                onChangeText={setGoalInput}
                autoCapitalize="sentences"
                autoCorrect
                editable={!goalBusy}
              />
            </View>
            <AppButton
              label={goalBusy ? 'Adding…' : 'Add'}
              disabled={goalBusy || goalInput.trim().length === 0}
              onPress={() => void handleAddGoal()}
              style={styles.sendButton}
            />
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
  },
  messageRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  messageText: {
    flex: 1,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  inputRow: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  inputField: {
    flex: 1,
  },
  sendButton: {
    minHeight: 48,
  },
  removeButton: {
    minHeight: 44,
  },
  planCard: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  planEntry: {
    gap: Spacing.one,
  },
  planChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});
