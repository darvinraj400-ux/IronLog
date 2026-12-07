import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const themeSource = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'constants', 'theme.ts'),
  'utf8',
);

function luminance(hex: string): number {
  const channels = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map((part) => {
    const value = parseInt(part, 16) / 255;
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrastRatio(first: string, second: string): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test('theme defines the calm-teal token ramp', () => {
  for (const token of [
    'accentSecondary',
    'accentSecondaryText',
    'heroFrom',
    'heroTo',
  ]) {
    assert.match(themeSource, new RegExp(`${token}: '[^']+'`), `${token} is missing`);
  }
  assert.match(themeSource, /accent: '#5BC8B0'/, 'dark accent must be calm teal');
});

test('teal pairs meet the 4.5:1 legibility floor', () => {
  // Dark: teal accent against element background and dark label text.
  assert.ok(contrastRatio('#5BC8B0', '#1B1D20') >= 4.5, 'accent on element');
  assert.ok(contrastRatio('#5BC8B0', '#17130E') >= 4.5, 'accentText on accent');
  // Light mirror: deep teal against white.
  assert.ok(contrastRatio('#0E7C66', '#FFFFFF') >= 4.5, 'light accent on background');
});

test('polish primitives wire the token ramp with safe fallbacks', () => {
  const uiDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'components', 'ui');
  assert.ok(existsSync(join(uiDir, 'hero.tsx')), 'hero.tsx exists');
  assert.ok(existsSync(join(uiDir, 'row-icon.tsx')), 'row-icon.tsx exists');
  const hero = readFileSync(join(uiDir, 'hero.tsx'), 'utf8');
  assert.match(hero, /LinearGradient/, 'hero renders a real gradient');
  assert.match(hero, /heroFrom/, 'hero starts from the token');
  assert.match(hero, /heroTo/, 'hero ends at the token');
  assert.match(hero, /backgroundColor/, 'hero keeps a solid fallback under the gradient');
  const rowIcon = readFileSync(join(uiDir, 'row-icon.tsx'), 'utf8');
  assert.match(rowIcon, /MaterialIcons/, 'row icon uses the cross-platform set');
  assert.match(rowIcon, /width: 40/, 'row icon box has a fixed size');
  assert.match(rowIcon, /height: 40/, 'row icon box has a fixed size');
});

test('background has ambient depth tokens and card shadow', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const theme = readFileSync(join(root, 'src', 'constants', 'theme.ts'), 'utf8');
  assert.match(theme, /ambientFrom: '[^']+'/, 'ambient gradient start is missing');
  assert.match(theme, /ambientTo: '[^']+'/, 'ambient gradient end is missing');
  assert.match(theme, /background: '#14181B'/, 'dark background stays lifted');
  assert.match(theme, /backgroundElement: '#20262B'/, 'dark surface stays lifted');
  const card = readFileSync(join(root, 'src', 'components', 'ui', 'card.tsx'), 'utf8');
  assert.match(card, /shadowOpacity/, 'card casts a shadow on iOS/web');
  assert.match(card, /elevation/, 'card casts a shadow on Android');
  const screen = readFileSync(join(root, 'src', 'components', 'ui', 'screen.tsx'), 'utf8');
  assert.match(screen, /LinearGradient/, 'screens render the ambient glow');
  assert.match(screen, /pointerEvents="none"|pointerEvents=\{"none"\}/, 'glow never steals touches');
});

test('decorative icons hide from assistive tech and hold their size', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const rowIcon = readFileSync(join(root, 'src', 'components', 'ui', 'row-icon.tsx'), 'utf8');
  assert.match(rowIcon, /aria-hidden/, 'row icon hides its glyph from screen readers');
  assert.match(rowIcon, /flexShrink: 0/, 'row icon box never shrinks inside rows');
  const webTabs = readFileSync(join(root, 'src', 'components', 'app-tabs.web.tsx'), 'utf8');
  assert.match(webTabs, /aria-hidden/, 'web tab icons hide from screen readers');
  const exercises = readFileSync(join(root, 'src', 'app', '(tabs)', 'exercises', 'index.tsx'), 'utf8');
  assert.match(exercises, /gap: Spacing\.two/, 'exercise rows keep breathing room around the icon');
});
