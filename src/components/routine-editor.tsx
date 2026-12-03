import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppTextInput } from '@/components/ui/text-input';
import { Colors, Spacing } from '@/constants/theme';
import { listActiveExercises, type Exercise } from '@/database/exercise-repository';
import type { RoutineEntryInput, RoutineInput } from '@/database/routine-repository';

export type RoutineEntryDraft = {
  key: string;
  exerciseId: string;
  exerciseName: string;
  exerciseArchived: boolean;
  targetSets: string;
  repsMin: string;
  repsMax: string;
  weight: string;
  rest: string;
  notes: string;
};

type EntryMeta = {
  name: string;
  archived: boolean;
};

type RoutineEditorProps = {
  initialValues?: RoutineInput & { entryMeta?: Map<string, EntryMeta> };
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (input: RoutineInput) => Promise<void>;
};

let draftKey = 0;
function nextKey() {
  draftKey += 1;
  return `draft-${draftKey}`;
}

function toDraft(entry: RoutineEntryInput, name: string, archived: boolean): RoutineEntryDraft {
  return {
    key: nextKey(),
    exerciseId: entry.exerciseId,
    exerciseName: name,
    exerciseArchived: archived,
    targetSets: String(entry.targetSets),
    repsMin: entry.targetRepsMin?.toString() ?? '',
    repsMax: entry.targetRepsMax?.toString() ?? '',
    weight: entry.targetWeightKg?.toString() ?? '',
    rest: entry.restSeconds?.toString() ?? '',
    notes: entry.notes ?? '',
  };
}

export function RoutineEditor({
  initialValues,
  submitLabel,
  onCancel,
  onSubmit,
}: RoutineEditorProps) {
  const db = useSQLiteContext();
  const [name, setName] = useState(initialValues?.name ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');
  const [entries, setEntries] = useState<RoutineEntryDraft[]>(() => {
    const meta = initialValues?.entryMeta;
    return (initialValues?.entries ?? []).map((entry) => {
      const known = meta?.get(entry.exerciseId);
      return toDraft(
        entry,
        known?.name ?? 'Unavailable exercise',
        known?.archived ?? false,
      );
    });
  });
  const [query, setQuery] = useState('');
  const [library, setLibrary] = useState<Exercise[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busyRef = useRef(false);
  const requestId = useRef(0);

  const loadLibrary = useCallback(async () => {
    const request = ++requestId.current;
    try {
      const rows = await listActiveExercises(db);
      if (request === requestId.current) {
        setLibrary(rows);
      }
    } catch {
      if (request === requestId.current) {
        setLibrary([]);
      }
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void loadLibrary();
      return () => {
        requestId.current += 1;
      };
    }, [loadLibrary]),
  );

  const addedIds = useMemo(() => new Set(entries.map((entry) => entry.exerciseId)), [entries]);
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return (library ?? [])
      .filter(
        (exercise) =>
          !addedIds.has(exercise.id) && exercise.name.toLowerCase().includes(needle),
      )
      .slice(0, 8);
  }, [library, query, addedIds]);

  function updateEntry(key: string, patch: Partial<RoutineEntryDraft>) {
    setEntries((prev) => prev.map((entry) => (entry.key === key ? { ...entry, ...patch } : entry)));
  }

  function moveEntry(key: string, direction: -1 | 1) {
    setEntries((prev) => {
      const index = prev.findIndex((entry) => entry.key === key);
      const other = index + direction;
      if (index < 0 || other < 0 || other >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[other]] = [next[other], next[index]];
      return next;
    });
  }

  function duplicateEntry(key: string) {
    setEntries((prev) => {
      const index = prev.findIndex((entry) => entry.key === key);
      if (index < 0) return prev;
      const copy = { ...prev[index], key: nextKey() };
      return [...prev.slice(0, index + 1), copy, ...prev.slice(index + 1)];
    });
  }

  function removeEntry(key: string) {
    setEntries((prev) => prev.filter((entry) => entry.key !== key));
  }

  function addExercise(exercise: Exercise) {
    setEntries((prev) => [
      ...prev,
      {
        key: nextKey(),
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        exerciseArchived: false,
        targetSets: '3',
        repsMin: '',
        repsMax: '',
        weight: '',
        rest: '',
        notes: '',
      },
    ]);
    setQuery('');
  }

  async function handleSubmit() {
    if (busyRef.current) return;
    if (!name.trim()) {
      setError('Routine name is required.');
      return;
    }
    if (entries.length === 0) {
      setError('A routine needs at least one exercise.');
      return;
    }

    const parsed: RoutineEntryInput[] = [];
    for (const entry of entries) {
      const targetSets = Number(entry.targetSets);
      if (entry.targetSets.trim() === '' || !Number.isInteger(targetSets) || targetSets < 1) {
        setError('Target sets must be a whole number of at least 1.');
        return;
      }
      const repsMin = parseOptionalNumber(entry.repsMin);
      const repsMax = parseOptionalNumber(entry.repsMax);
      const weight = parseOptionalNumber(entry.weight);
      const rest = parseOptionalNumber(entry.rest);
      if (repsMin === undefined || repsMax === undefined || weight === undefined || rest === undefined) {
        setError('Enter valid numbers for sets, reps, weight, and rest.');
        return;
      }
      if (
        (repsMin != null && (!Number.isInteger(repsMin) || repsMin < 1)) ||
        (repsMax != null && (!Number.isInteger(repsMax) || repsMax < 1)) ||
        (weight != null && weight < 0) ||
        (rest != null && rest < 0)
      ) {
        setError('Enter valid numbers for sets, reps, weight, and rest.');
        return;
      }
      parsed.push({
        exerciseId: entry.exerciseId,
        targetSets,
        targetRepsMin: repsMin,
        targetRepsMax: repsMax,
        targetWeightKg: weight,
        restSeconds: rest,
        notes: entry.notes.trim() || null,
      });
    }
    for (const entry of parsed) {
      if (
        entry.targetRepsMin != null &&
        entry.targetRepsMax != null &&
        entry.targetRepsMin > entry.targetRepsMax
      ) {
        setError('Minimum reps cannot exceed maximum reps.');
        return;
      }
    }

    busyRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        name,
        description: description.trim() || null,
        entries: parsed,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save the routine.');
      busyRef.current = false;
      setSaving(false);
    }
  }

  return (
    <View style={styles.form}>
      <AppTextInput
        label="Name"
        placeholder="e.g. Push Day"
        value={name}
        onChangeText={setName}
      />
      <AppTextInput
        label="Description (optional)"
        placeholder="What is this routine for?"
        value={description}
        onChangeText={setDescription}
      />

      {entries.map((entry, index) => (
        <Card key={entry.key}>
          <View style={styles.entryHeader}>
            <ThemedText style={styles.entryName}>{entry.exerciseName}</ThemedText>
            {entry.exerciseArchived ? (
              <ThemedText type="small" themeColor="accent">
                Archived
              </ThemedText>
            ) : null}
          </View>
          <View style={styles.row}>
            <View style={styles.numberField}>
              <AppTextInput
                label="Sets"
                placeholder="3"
                value={entry.targetSets}
                onChangeText={(value) => updateEntry(entry.key, { targetSets: value })}
                keyboardType="numeric"
                editable={!entry.exerciseArchived}
              />
            </View>
            <View style={styles.numberField}>
              <AppTextInput
                label="Min reps"
                placeholder="8"
                value={entry.repsMin}
                onChangeText={(value) => updateEntry(entry.key, { repsMin: value })}
                keyboardType="numeric"
                editable={!entry.exerciseArchived}
              />
            </View>
            <View style={styles.numberField}>
              <AppTextInput
                label="Max reps"
                placeholder="12"
                value={entry.repsMax}
                onChangeText={(value) => updateEntry(entry.key, { repsMax: value })}
                keyboardType="numeric"
                editable={!entry.exerciseArchived}
              />
            </View>
          </View>
          <View style={styles.row}>
            <View style={styles.numberField}>
              <AppTextInput
                label="Weight (kg)"
                placeholder="80"
                value={entry.weight}
                onChangeText={(value) => updateEntry(entry.key, { weight: value })}
                keyboardType="numeric"
                editable={!entry.exerciseArchived}
              />
            </View>
            <View style={styles.numberField}>
              <AppTextInput
                label="Rest (s)"
                placeholder="180"
                value={entry.rest}
                onChangeText={(value) => updateEntry(entry.key, { rest: value })}
                keyboardType="numeric"
                editable={!entry.exerciseArchived}
              />
            </View>
          </View>
          <AppTextInput
            label="Notes (optional)"
            placeholder="Cues for this exercise"
            value={entry.notes}
            onChangeText={(value) => updateEntry(entry.key, { notes: value })}
            editable={!entry.exerciseArchived}
          />
          <View style={styles.rowButtons}>
            <RowButton
              label="Up"
              disabled={saving || entry.exerciseArchived || index === 0}
              onPress={() => moveEntry(entry.key, -1)}
            />
            <RowButton
              label="Down"
              disabled={saving || entry.exerciseArchived || index === entries.length - 1}
              onPress={() => moveEntry(entry.key, 1)}
            />
            <RowButton
              label="Duplicate"
              disabled={saving || entry.exerciseArchived}
              onPress={() => duplicateEntry(entry.key)}
            />
            <RowButton
              label="Remove"
              disabled={saving}
              onPress={() => removeEntry(entry.key)}
            />
          </View>
        </Card>
      ))}

      <ThemedText type="small" themeColor="textSecondary">
        Add exercises
      </ThemedText>
      <AppTextInput
        accessibilityLabel="Search exercises to add"
        placeholder="Search exercises"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {results.map((exercise) => (
        <Pressable
          key={exercise.id}
          accessibilityRole="button"
          accessibilityLabel={`Add ${exercise.name}`}
          onPress={() => addExercise(exercise)}
          style={({ pressed }) => pressed && styles.pressed}>
          <Card>
            <ThemedText>{exercise.name}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {exercise.muscleGroup} · {exercise.equipment}
            </ThemedText>
          </Card>
        </Pressable>
      ))}

      {error ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}

      <AppButton
        label={saving ? 'Saving…' : submitLabel}
        disabled={saving}
        onPress={() => void handleSubmit()}
      />
      <AppButton label="Cancel" variant="secondary" disabled={saving} onPress={onCancel} />
    </View>
  );
}

function parseOptionalNumber(value: string): number | null | undefined {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function RowButton({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.rowButton,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  entryHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  entryName: {
    fontWeight: 600,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  numberField: {
    flex: 1,
  },
  rowButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  rowButton: {
    alignItems: 'center',
    borderColor: Colors.dark.border,
    borderRadius: Spacing.two,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: Spacing.three,
  },
  pressed: {
    opacity: 0.82,
  },
  disabled: {
    opacity: 0.45,
  },
});
