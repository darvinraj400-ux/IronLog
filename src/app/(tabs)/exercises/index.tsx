import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { RowIcon } from '@/components/ui/row-icon';
import { Screen } from '@/components/ui/screen';
import { AppTextInput } from '@/components/ui/text-input';
import { Colors, Spacing } from '@/constants/theme';
import { listActiveExercises, type Exercise } from '@/database/exercise-repository';

export default function ExercisesScreen() {
  const db = useSQLiteContext();
  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [muscleGroup, setMuscleGroup] = useState<string | null>(null);
  const [equipment, setEquipment] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadExercises = useCallback(async () => {
    const request = ++requestId.current;
    setError(null);
    try {
      const rows = await listActiveExercises(db);
      if (request === requestId.current) {
        setExercises(rows);
      }
    } catch (err: unknown) {
      if (request === requestId.current) {
        setError(err instanceof Error ? err.message : 'Could not load exercises.');
      }
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void loadExercises();
      return () => {
        requestId.current += 1;
      };
    }, [loadExercises]),
  );

  const muscleGroups = useMemo(
    () => [...new Set((exercises ?? []).map((exercise) => exercise.muscleGroup))].sort(),
    [exercises],
  );
  const equipmentOptions = useMemo(
    () => [...new Set((exercises ?? []).map((exercise) => exercise.equipment))].sort(),
    [exercises],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (exercises ?? []).filter(
      (exercise) =>
        (!needle || exercise.name.toLowerCase().includes(needle)) &&
        (!muscleGroup || exercise.muscleGroup === muscleGroup) &&
        (!equipment || exercise.equipment === equipment),
    );
  }, [exercises, query, muscleGroup, equipment]);

  const hasFilters = query.trim().length > 0 || muscleGroup !== null || equipment !== null;

  function clearFilters() {
    setQuery('');
    setMuscleGroup(null);
    setEquipment(null);
  }

  return (
    <Screen title="Exercises" description="Search, filter, and manage your local exercise library.">
      <AppTextInput
        accessibilityLabel="Search exercises"
        placeholder="Search exercises"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />

      <FilterRow
        label="Muscle group"
        options={muscleGroups}
        value={muscleGroup}
        onChange={setMuscleGroup}
      />
      <FilterRow
        label="Equipment"
        options={equipmentOptions}
        value={equipment}
        onChange={setEquipment}
      />

      <AppButton label="New exercise" onPress={() => router.push('/exercises/new')} />

      {exercises === null ? (
        error ? (
          <Card>
            <ThemedText themeColor="danger" accessibilityRole="alert">
              {error}
            </ThemedText>
            <AppButton
              label="Try again"
              variant="secondary"
              onPress={() => void loadExercises()}
            />
          </Card>
        ) : (
          <View style={styles.centered}>
            <ActivityIndicator color={Colors.dark.accent} />
          </View>
        )
      ) : (
        <>
          {error ? (
            <Card>
              <ThemedText themeColor="danger" accessibilityRole="alert">
                {error}
              </ThemedText>
              <AppButton
                label="Try again"
                variant="secondary"
                onPress={() => void loadExercises()}
              />
            </Card>
          ) : null}
          {filtered.length === 0 ? (
            <Card>
              <ThemedText>
                {hasFilters ? 'No exercises match your search.' : 'No exercises yet.'}
              </ThemedText>
              {hasFilters ? (
                <AppButton label="Clear filters" variant="secondary" onPress={clearFilters} />
              ) : null}
            </Card>
          ) : (
            filtered.map((exercise) => (
              <Pressable
                key={exercise.id}
                accessibilityRole="button"
                accessibilityLabel={`${exercise.name}, ${exercise.muscleGroup}, ${exercise.equipment}${exercise.isCustom ? ', custom' : ''}`}
                onPress={() =>
                  router.push({ pathname: '/exercises/[id]', params: { id: exercise.id } })
                }
                style={({ pressed }) => pressed && styles.pressed}>
                <Card style={styles.row}>
                  <RowIcon name="fitness-center" tone="primary" />
                  <View style={styles.rowText}>
                    <ThemedText style={styles.rowName}>{exercise.name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {exercise.muscleGroup} · {exercise.equipment}
                    </ThemedText>
                  </View>
                  {exercise.isCustom ? (
                    <ThemedText type="small" themeColor="accentSecondary">
                      Custom
                    </ThemedText>
                  ) : null}
                </Card>
              </Pressable>
            ))
          )}
        </>
      )}
    </Screen>
  );
}

type FilterRowProps = {
  label: string;
  options: string[];
  value: string | null;
  onChange: (value: string | null) => void;
};

function FilterRow({ label, options, value, onChange }: FilterRowProps) {
  return (
    <View style={styles.filterRow}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}>
        <FilterChip label="All" selected={value === null} onPress={() => onChange(null)} />
        {options.map((option) => (
          <FilterChip
            key={option}
            label={option}
            selected={value === option}
            onPress={() => onChange(option)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

type FilterChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

function FilterChip({ label, selected, onPress }: FilterChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}>
      <ThemedText type="small" themeColor={selected ? 'accentText' : 'textSecondary'}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
  },
  chip: {
    borderColor: Colors.dark.border,
    borderRadius: Spacing.two,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: Spacing.three,
  },
  chipSelected: {
    backgroundColor: Colors.dark.accent,
    borderColor: Colors.dark.accent,
  },
  chips: {
    gap: Spacing.two,
  },
  filterRow: {
    gap: Spacing.one,
  },
  pressed: {
    opacity: 0.82,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
    justifyContent: 'space-between',
    minHeight: 44,
  },
  rowName: {
    fontWeight: 600,
  },
  rowText: {
    flex: 1,
    gap: Spacing.half,
  },
});
