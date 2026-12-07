import type { ViewProps } from 'react-native';
import { StyleSheet } from 'react-native';

import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';

export function Card({ style, ...props }: ViewProps) {
  return <ThemedView type="backgroundElement" style={[styles.card, style]} {...props} />;
}

const styles = StyleSheet.create({
  card: {
    borderColor: Colors.dark.border,
    borderRadius: Spacing.three,
    borderWidth: 1,
    elevation: 3,
    gap: Spacing.two,
    padding: Spacing.three,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
  },
});
