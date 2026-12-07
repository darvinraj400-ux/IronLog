import { MaterialIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Colors } from '@/constants/theme';

type RowIconProps = {
  name: keyof typeof MaterialIcons.glyphMap;
  tone?: 'primary' | 'secondary';
};

export function RowIcon({ name, tone = 'primary' }: RowIconProps) {
  const glyph = tone === 'primary' ? Colors.dark.accent : Colors.dark.accentSecondary;
  return (
    <View
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, tone === 'primary' ? styles.primary : styles.secondary]}>
      <MaterialIcons name={name} size={22} color={glyph} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    borderRadius: 12,
    flexGrow: 0,
    flexShrink: 0,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  primary: {
    backgroundColor: 'rgba(91, 200, 176, 0.14)',
  },
  secondary: {
    backgroundColor: 'rgba(242, 166, 90, 0.14)',
  },
});
