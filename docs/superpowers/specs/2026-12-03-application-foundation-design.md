# IronLog Application Foundation Design

## Intent

Build the smallest reliable application shell for a single-user, Android-first gym tracker. This milestone makes the starter project type/lint clean and gives IronLog a dark, safe-area-aware five-section interface that can be tested on a physical phone before persistence work begins.

## Goals

- Keep the existing Expo SDK 58 and Expo Router setup.
- Fix the existing web tab-button TypeScript error and web color-scheme lint error.
- Use a dark charcoal interface with one amber accent and readable typography.
- Provide Home, Workout, Exercises, History, and Settings tabs.
- Make the Home Start Workout action navigate to the Workout section.
- Mark future functionality as preview content rather than presenting it as saved data.
- Reuse a screen wrapper, card, and button where they remove repetition.
- Verify TypeScript, ESLint, Expo Doctor, Android bundling, and physical-device behaviour.

## Non-goals and anti-goals

- No SQLite, exercise seeding, routines, workout logging, history, progress, backup, AI, authentication, or cloud service.
- No new runtime dependency, test framework, chart, animation, gradient, or decorative asset work.
- No fake workouts, routines, statistics, switches, or input controls.
- No Expo upgrade, native-directory generation, project reset, or wholesale folder restructure.
- No light/dark settings switch in this milestone; dark is the initial application theme.

## Approaches

### Foundation first — selected

Repair the starter, establish the visual shell, and verify Android before adding persistence. This exposes navigation, safe-area, and toolchain problems while they are still cheap to fix.

### SQLite first — rejected for this milestone

Persistence is the next major milestone, but starting it now would combine schema decisions with unresolved starter TypeScript/lint errors and no verified Android shell.

### Reset or replace the starter — rejected

The existing router, theme helpers, and native tabs are usable. Resetting would add churn and risk without solving a problem that targeted edits cannot solve.

## Application structure

Keep routes in `src/app/` and shared code outside it. Use the existing `AppTabs` platform split rather than adding a navigation library.

- `src/app/index.tsx`: Home with the primary Start Workout action and clearly labelled future routine/history summaries.
- `src/app/workout.tsx`: no-active-workout preview; no workout is actually created.
- `src/app/exercises.tsx`: future local-library preview.
- `src/app/history.tsx`: future completed-workout preview.
- `src/app/settings.tsx`: static initial defaults and local-storage direction.
- `src/components/ui/screen.tsx`: shared top/left/right safe area, scrolling, title, optional description, and content spacing.
- `src/components/ui/card.tsx`: shared bordered card surface.
- `src/components/ui/button.tsx`: shared primary pressable with a minimum 52-pixel touch target and accessibility role.
- `src/constants/theme.ts`: palette and existing spacing constants.
- `src/hooks/use-theme.ts`: returns the dark palette for this milestone.

The starter `explore.tsx` and demo-only components are not deleted in this milestone. Explore is omitted from the visible tabs; cleanup can be approved separately.

## Visual direction

Use flat surfaces, consistent spacing, no gradients, and minimal decoration.

Dark palette:

- Background: `#101112`
- Card/tab surface: `#1B1D20`
- Selected surface: `#2B2F33`
- Primary text: `#F4F4F2`
- Secondary text: `#ADB2B8`
- Accent amber: `#F2A65A`
- Text on accent: `#17130E`
- Border: `#303438`

Screen titles use the existing themed text component with a more practical 32-pixel title size. Cards and buttons use the existing spacing scale. Interactive controls expose labels and accessible roles.

## Starter repairs and startup

- Follow the SDK 58 custom-tab documentation by giving the web `TabButton` a `Ref<View>` prop compatible with `TabTriggerSlotProps`.
- Replace the effect-driven web hydration flag with `useSyncExternalStore`; retain the server fallback without a synchronous state update in an effect.
- Remove the Expo animated splash overlay from the root layout. Also remove its `preventAutoHideAsync` call so the normal Expo splash lifecycle can finish.
- Set `userInterfaceStyle` to `dark`, use a dark splash background, and show a light status bar.

## Verification and remaining choices

Automated verification is `npx tsc --noEmit`, `npx expo lint`, `npx expo-doctor`, and a successful Android bundle served by `npx expo start --offline`. There is no test runner in the repository, and this milestone does not add one for static presentational components.

A physical Android check remains required for all five tabs, Start Workout navigation, safe areas, small-screen layout, dark contrast, and clear placeholder wording. The builder may adjust icon names to valid SDK 58 Material/SF Symbol names and minor spacing to fit a narrow screen, but may not add features or dependencies.
