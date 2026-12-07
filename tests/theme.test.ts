import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
