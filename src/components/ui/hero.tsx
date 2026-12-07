import { LinearGradient } from 'expo-linear-gradient';
import type { PropsWithChildren } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';

type GradientHeroProps = PropsWithChildren<{
  title: string;
  description?: string;
  style?: StyleProp<ViewStyle>;
}>;

export function GradientHero({ title, description, children, style }: GradientHeroProps) {
  return (
    <View style={[styles.fallback, style]}>
      <LinearGradient
        colors={[Colors.dark.heroFrom, Colors.dark.heroTo]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradient}>
        <ThemedText type="title">{title}</ThemedText>
        {description ? <ThemedText themeColor="textSecondary">{description}</ThemedText> : null}
        {children}
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    backgroundColor: Colors.dark.backgroundElement,
    borderRadius: Spacing.three,
    overflow: 'hidden',
  },
  gradient: {
    gap: Spacing.two,
    padding: Spacing.four,
  },
});
