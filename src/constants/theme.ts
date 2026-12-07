/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#17181A',
    background: '#F7F7F5',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#E8E8E3',
    textSecondary: '#60656C',
    accent: '#0E7C66',
    accentText: '#FFFFFF',
    accentSecondary: '#8A4B00',
    accentSecondaryText: '#FFFFFF',
    heroFrom: '#0E7C66',
    heroTo: 'transparent',
    ambientFrom: 'rgba(14, 124, 102, 0.10)',
    ambientTo: 'rgba(14, 124, 102, 0)',
    border: '#D4DDD9',
    danger: '#B3261E',
  },
  dark: {
    text: '#F4F4F2',
    background: '#14181B',
    backgroundElement: '#20262B',
    backgroundSelected: '#31393F',
    textSecondary: '#ADB2B8',
    accent: '#5BC8B0',
    accentText: '#17130E',
    accentSecondary: '#F2A65A',
    accentSecondaryText: '#17130E',
    heroFrom: '#2A7A68',
    heroTo: 'transparent',
    ambientFrom: 'rgba(91, 200, 176, 0.12)',
    ambientTo: 'rgba(91, 200, 176, 0)',
    border: '#2C3835',
    danger: '#FF8A8A',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
