import {
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, type ThemeColor } from '@/constants/theme';

type AppButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'danger';
  style?: StyleProp<ViewStyle>;
};

export function AppButton({
  label,
  variant = 'primary',
  disabled,
  style,
  ...props
}: AppButtonProps) {
  const labelColor: ThemeColor =
    variant === 'primary' ? 'accentText' : variant === 'danger' ? 'danger' : 'text';

  return (
    <Pressable
      {...props}
      accessibilityRole="button"
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        style,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <ThemedText themeColor={labelColor} style={styles.label}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: Spacing.three,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  primary: {
    backgroundColor: Colors.dark.accent,
  },
  secondary: {
    borderColor: Colors.dark.border,
    borderWidth: 1,
  },
  danger: {
    borderColor: Colors.dark.danger,
    borderWidth: 1,
  },
  disabled: {
    opacity: 0.45,
  },
  label: {
    fontWeight: 700,
  },
  pressed: {
    opacity: 0.82,
  },
});
