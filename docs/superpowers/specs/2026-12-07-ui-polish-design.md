# UI Polish — calm teal (short design, approved 2026-12-07)

## Intent and why
Make IronLog feel calm and finished before AI integration config: a teal-forward
dark identity, one quiet gradient per key screen, icons where rows are currently
text-only. The app works well but reads flat and single-note.

## Goals
- Calm teal-forward dark identity across Home, Workout, Exercises, History, Settings.
- One hero per key screen state (Home, Workout idle, Workout active — only one visible at a time).
- Content icons on routine rows, history rows, workout states, settings sections,
  empty states, and the text-only web tab bar.
- Minimalist cleanup: less border noise, slightly more spacing, flatter cards.

## Non-goals
No light-mode activation (app stays dark-only); no navigation or flow changes;
no new screens; no animation library; no rebrand.

## Anti-goals
Neon/energetic look; gradients as decoration scattered across cards; icon for
every label; any change to data logic, validation copy, or offline behavior.

## Constraints
- Offline-first; dark theme; `tsc --noEmit` + `npx expo lint` clean.
- Existing 105 repo tests stay green (no logic changes; verification is the
  suite plus browser screenshots, no physical-device claims).
- Deps only via `npx expo install`; prefer recommended Expo modules.

## Approaches
- A (picked): `expo-linear-gradient` + `@expo/vector-icons` (Material), theme
  token ramp, shared hero/row components. Consistent on Android, iOS, web.
- B (rejected): zero new deps, hand-drawn glyphs + web-only CSS gradients —
  inconsistent on native, weaker result.
- Mood (picked by user): calm teal-forward, not ember-led. Teal primary
  (`#5BC8B0` family, dark text on top); ember orange kept only as a secondary
  for records and "start" energy; teal-tinted hairlines; light tokens mirrored
  for consistency.

## Decided
Teal primary / ember secondary / violet dropped; one hero per key screen state
(Home, Workout idle, Workout active); Material icons incl. web tab bar; no `expo-symbols`
in content (iOS-only); dark-only.

## Left to the builder
Exact icon per row, final hex ramp values, hero copy, spacing numbers — settle
while implementing, keep the one-hero-per-screen / two-accent ceiling.
