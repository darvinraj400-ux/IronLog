import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppButton } from '@/components/ui/button';
import { AppTextInput } from '@/components/ui/text-input';
import { Spacing } from '@/constants/theme';
import type { CustomExerciseInput } from '@/database/exercise-repository';

const EMPTY_VALUES: CustomExerciseInput = {
  name: '',
  muscleGroup: '',
  equipment: '',
  movementPattern: '',
  description: '',
};

type ExerciseFormProps = {
  initialValues?: CustomExerciseInput;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (input: CustomExerciseInput) => Promise<void>;
};

export function ExerciseForm({
  initialValues = EMPTY_VALUES,
  submitLabel,
  onCancel,
  onSubmit,
}: ExerciseFormProps) {
  const [name, setName] = useState(initialValues.name);
  const [muscleGroup, setMuscleGroup] = useState(initialValues.muscleGroup);
  const [equipment, setEquipment] = useState(initialValues.equipment);
  const [movementPattern, setMovementPattern] = useState(initialValues.movementPattern);
  const [description, setDescription] = useState(initialValues.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busyRef = useRef(false);

  async function handleSubmit() {
    if (busyRef.current) return;
    if (!name.trim() || !muscleGroup.trim() || !equipment.trim() || !movementPattern.trim()) {
      setError('Exercise name, muscle group, equipment, and movement pattern are required.');
      return;
    }

    busyRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        name,
        muscleGroup,
        equipment,
        movementPattern,
        description: description.trim() || null,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save the exercise.');
      busyRef.current = false;
      setSaving(false);
    }
  }

  return (
    <View style={styles.form}>
      <AppTextInput
        label="Name"
        placeholder="e.g. Incline Dumbbell Press"
        value={name}
        onChangeText={setName}
      />
      <AppTextInput
        label="Muscle group"
        placeholder="e.g. Chest"
        value={muscleGroup}
        onChangeText={setMuscleGroup}
      />
      <AppTextInput
        label="Equipment"
        placeholder="e.g. Dumbbell"
        value={equipment}
        onChangeText={setEquipment}
      />
      <AppTextInput
        label="Movement pattern"
        placeholder="e.g. Horizontal Push"
        value={movementPattern}
        onChangeText={setMovementPattern}
      />
      <AppTextInput
        label="Description (optional)"
        placeholder="Setup cues or notes"
        value={description}
        onChangeText={setDescription}
        multiline
        style={styles.description}
      />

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

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  description: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
});
