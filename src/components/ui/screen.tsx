import type { PropsWithChildren, ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';

import { ThemedText } from '@/components/themed-text';
import { Colors, MaxContentWidth, Spacing } from '@/constants/theme';

type ScreenProps = PropsWithChildren<{
  title: string;
  description?: string;
  onBack?: () => void;
  hero?: ReactNode;
}>;

export function Screen({ title, description, onBack, hero, children }: ScreenProps) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <View
        accessible={false}
        aria-hidden
        pointerEvents="none"
        style={styles.ambient}>
        <LinearGradient
          colors={[Colors.dark.ambientFrom, Colors.dark.ambientTo]}
          style={styles.ambientGradient}
        />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={styles.scrollView}
        contentContainerStyle={styles.content}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={onBack}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <ThemedText type="smallBold" themeColor="accent">
              ‹ Back
            </ThemedText>
          </Pressable>
        ) : null}
        {hero ?? (
          <>
            <ThemedText type="title">{title}</ThemedText>
            {description ? <ThemedText themeColor="textSecondary">{description}</ThemedText> : null}
          </>
        )}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.dark.background,
  },
  ambient: {
    ...StyleSheet.absoluteFill,
  },
  ambientGradient: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  back: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: 44,
  },
  pressed: {
    opacity: 0.7,
  },
  content: {
    alignSelf: 'center',
    flexGrow: 1,
    gap: Spacing.three,
    maxWidth: MaxContentWidth,
    paddingBottom: Spacing.five,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    width: '100%',
  },
});
