import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { buildCoachContext, type CoachContext } from '@/ai/coach-context';
import { getEndpointConfig, readEndpointKey, type EndpointConfig } from '@/ai/endpoint-config';
import { sendCoachMessage } from '@/ai/coach-client';
import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { RowIcon } from '@/components/ui/row-icon';
import { Screen } from '@/components/ui/screen';
import { AppTextInput } from '@/components/ui/text-input';
import { Colors, Spacing } from '@/constants/theme';
import { addGoal, listGoals, removeGoal, type Goal } from '@/database/goals-repository';

type ChatMessage = { role: 'user' | 'assistant'; content: string };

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
    try {
      const [context, key] = await Promise.all([buildCoachContext(db), readEndpointKey()]);
      const reply = await sendCoachMessage({
        url: config.baseUrl,
        model: config.model,
        key: key ?? '',
        system: `${SYSTEM_PROMPT}\n\nUser training data snapshot:\n${formatSnapshot(context)}`,
        messages: [...messages, { role: 'user', content: text }],
      });
      setMessages((current) => [...current, { role: 'user', content: text }, { role: 'assistant', content: reply }]);
      // Input clears only on success so a failed send keeps the typed text.
      setInput('');
    } catch (err: unknown) {
      setSendError(err instanceof Error ? err.message : 'The coach reply failed.');
    } finally {
      sendBusyRef.current = false;
      setPending(false);
    }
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
                  <ThemedText type="small" themeColor="textSecondary">
                    via {config.model}
                  </ThemedText>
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
});
