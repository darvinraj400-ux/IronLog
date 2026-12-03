# IronLog Application Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Expo starter type/lint clean and ship a dark-first five-section IronLog shell that is ready for physical Android verification.

**Architecture:** Retain Expo Router's existing native/web tab split and routes under `src/app/`. Add only three shared presentational primitives, keep all future data sections explicitly static, and leave persistence for the next milestone.

**Tech Stack:** Expo SDK 58, React Native 0.88, React 19, TypeScript 6, Expo Router Native Tabs, `react-native-safe-area-context`, ESLint.

**Spec:** `docs/superpowers/specs/2026-12-03-application-foundation-design.md`

## Global Constraints

- Do not upgrade Expo or replace the existing navigation solution.
- Add no runtime dependency or test framework in this milestone.
- Core screens must not imply that placeholder routines, workouts, statistics, or settings are saved user data.
- Use kilograms as the stated future default; do not add a unit preference control yet.
- Keep all essential future functionality local-first; add no backend, authentication, cloud service, or AI code.
- Do not delete the starter screens/components or generate native directories in this milestone.
- Preserve the approved ESLint setup and existing `.serena/` user/tooling directory.

## Review Focus

- **Small Android widths:** five labels and screen content must remain readable without clipped primary actions; Task 3 includes a narrow-screen check.
- **System bars and native tab insets:** content must not sit under the status bar or bottom tabs; Task 2 defines safe-area ownership and Task 4 verifies it on Android.
- **Dead or misleading controls:** only Start Workout is actionable, and it navigates rather than pretending to create a session; Task 3 checks every visible control.
- **Splash lifecycle:** removing the animated overlay must not leave `preventAutoHideAsync` unmatched; Task 1 removes both and Task 4 verifies startup.
- **Contrast and touch accessibility:** dark surfaces need readable secondary text and large controls; Task 2 pins colours, roles, and the 52-pixel button target, and Task 4 checks them visually.

---

### Task 1: Repair the starter and simplify startup

**Files:**
- Modify: `src/components/app-tabs.web.tsx`
- Modify: `src/hooks/use-color-scheme.web.ts`
- Modify: `src/app/_layout.tsx`
- Modify: `package.json` and `package-lock.json` (retain the approved generated ESLint dependencies; no manual version changes)
- Create: `eslint.config.js` (retain the approved generated Expo configuration)
- Create: `docs/superpowers/specs/2026-12-03-application-foundation-design.md`
- Create: `docs/superpowers/plans/2026-12-03-application-foundation.md`

**Interfaces:**
- Consumes: Expo Router SDK 58 `TabTriggerSlotProps` and React 19 `Ref<View>`.
- Produces: `TabButtonProps = TabTriggerSlotProps & { ref: Ref<View> }`; `useColorScheme(): ColorSchemeName` with no effect-driven hydration state; root layout with normal automatic splash completion.

- [ ] **Step 1: Reproduce the two existing failures**

Run: `npx tsc --noEmit`
Expected: FAIL only at `src/components/app-tabs.web.tsx:38` with the `Pressable` ref incompatibility.

Run: `npx expo lint`
Expected: FAIL only at `src/hooks/use-color-scheme.web.ts:11` with `react-hooks/set-state-in-effect`.

- [ ] **Step 2: Fix the web tab-button ref contract**

In `app-tabs.web.tsx`, import `Ref` from React and `View` from React Native, then use the documented SDK 58 `TabButtonProps` intersection above. Continue forwarding `ref` through `...props` to `Pressable`; do not add `forwardRef` or suppress the error.

- [ ] **Step 3: Replace the effect-based hydration flag**

In `use-color-scheme.web.ts`, use `useSyncExternalStore` with a stable no-op subscription, client snapshot `true`, and server snapshot `false` to detect hydration. Return React Native's colour scheme after hydration and the dark fallback before it; preserve `ColorSchemeName` as the return type.

- [ ] **Step 4: Remove the Expo animation from the startup path**

In `_layout.tsx`, remove `AnimatedSplashOverlay`, `SplashScreen.preventAutoHideAsync()`, and their imports. Render the existing theme provider and `AppTabs` without adding another splash abstraction.

- [ ] **Step 5: Verify the repairs**

Run: `npx tsc --noEmit`
Expected: PASS with no output.

Run: `npx expo lint`
Expected: PASS with no errors or warnings.

- [ ] **Step 6: Commit the repair and approved planning documents**

```bash
git add src/components/app-tabs.web.tsx src/hooks/use-color-scheme.web.ts src/app/_layout.tsx package.json package-lock.json eslint.config.js docs/superpowers/specs/2026-12-03-application-foundation-design.md docs/superpowers/plans/2026-12-03-application-foundation.md
git commit -m "fix: repair starter checks and startup"
```

### Task 2: Establish the dark theme and shared UI primitives

**Files:**
- Modify: `app.json`
- Modify: `src/constants/theme.ts`
- Modify: `src/hooks/use-theme.ts`
- Modify: `src/components/themed-text.tsx`
- Modify: `src/app/_layout.tsx`
- Create: `src/components/ui/screen.tsx`
- Create: `src/components/ui/card.tsx`
- Create: `src/components/ui/button.tsx`

**Interfaces:**
- Consumes: existing `Colors`, `Spacing`, `ThemedText`, `ThemedView`, and `useTheme` conventions.
- Produces: `Screen({ title, description?, children })`, `Card(ViewProps)`, and `AppButton({ label, ...props }: Omit<PressableProps, 'children'> & { label: string })`; dark palette fields `accent`, `accentText`, and `border` alongside existing colour keys.

- [ ] **Step 1: Pin the dark application palette and native appearance**

Set `app.json` `userInterfaceStyle` to `dark` and splash background to `#101112`. Add the spec's dark colours and matching light-palette keys to `Colors`; make `useTheme()` return `Colors.dark` for this milestone. Reduce the themed title style to 32/40 pixels and subtitle to 24/32 pixels.

- [ ] **Step 2: Apply the dark navigation theme and status bar**

In `_layout.tsx`, derive the Expo Router navigation theme from `DarkTheme`, overriding primary/background/card/text/border with `Colors.dark`. Render `StatusBar` with `style="light"`.

- [ ] **Step 3: Implement the safe-area screen wrapper**

Create `Screen` with `PropsWithChildren<{ title: string; description?: string }>`. Use `SafeAreaView` from `react-native-safe-area-context` with top/left/right edges, a `ScrollView`, themed title/optional description, 24-pixel horizontal padding, 16-pixel content gaps, and 32-pixel bottom padding. Native tabs retain ownership of their documented automatic Android bottom inset.

- [ ] **Step 4: Implement the card and primary button**

Create `Card` as a themed view with the element background, one-pixel border, 16-pixel radius/padding, and child gaps. Create `AppButton` with a required `label`, forwarded `PressableProps`, `accessibilityRole="button"`, 52-pixel minimum height, centred label, accent background/text, disabled opacity, and pressed opacity. Do not add variants that no screen uses.

- [ ] **Step 5: Verify static component contracts**

Run: `npx tsc --noEmit && npx expo lint`
Expected: both commands PASS; no `any`, missing prop types, or unhandled safe-area imports.

- [ ] **Step 6: Commit the theme and primitives**

```bash
git add app.json src/constants/theme.ts src/hooks/use-theme.ts src/components/themed-text.tsx src/app/_layout.tsx src/components/ui/screen.tsx src/components/ui/card.tsx src/components/ui/button.tsx
git commit -m "feat: add dark application foundation"
```

### Task 3: Add the five sections and navigation

**Files:**
- Modify: `src/components/app-tabs.tsx`
- Modify: `src/components/app-tabs.web.tsx`
- Modify: `src/app/index.tsx`
- Create: `src/app/workout.tsx`
- Create: `src/app/exercises.tsx`
- Create: `src/app/history.tsx`
- Create: `src/app/settings.tsx`

**Interfaces:**
- Consumes: `Screen`, `Card`, `AppButton`, `ThemedText`, and Expo Router `router`.
- Produces: routes `/`, `/workout`, `/exercises`, `/history`, and `/settings`; Start Workout calls `router.push('/workout')`.

- [ ] **Step 1: Replace native starter tabs**

Configure native triggers in this order: index/Home, workout/Workout, exercises/Exercises, history/History, settings/Settings. Use SDK 58 `md` icon props with valid Material names (`home`, `fitness-center`, `library-books`, `history`, `settings`) and dark accent/background colours. Omit Explore from visible navigation without deleting its file.

- [ ] **Step 2: Mirror the five routes in web navigation**

Replace the two web triggers with the same five names and hrefs, rename the visible brand to `IronLog`, remove the Expo Docs link, and retain the Task 1 ref-safe `TabButton`. Omit Explore rather than deleting it.

- [ ] **Step 3: Build the Home screen**

Use `Screen` with title `IronLog` and a short training-focused description. Add the primary `Start Workout` button that pushes `/workout`. Add Cards titled `Routines` and `Recent training` whose copy explicitly says their real content arrives in later milestones; show no fake counts or workout records.

- [ ] **Step 4: Build the four static section screens**

Use `Screen` and `Card` only. Workout says no active workout exists and logging arrives in Milestone 6. Exercises says the local library arrives in Milestone 4. History says completed workouts will appear after local persistence/logging exists. Settings displays static text for kilograms, dark appearance, and planned local-only storage. Add no inert buttons, switches, inputs, or sample records.

- [ ] **Step 5: Check route, control, and wording contracts**

Run: `npx tsc --noEmit && npx expo lint && npx expo-doctor`
Expected: TypeScript and ESLint PASS; Expo Doctor reports 20/20 checks passed.

Manually inspect the changed screens: every visible action has behaviour, all future content is labelled as unavailable/preview, and no saved-data claims are made.

- [ ] **Step 6: Commit the application shell**

```bash
git add src/components/app-tabs.tsx src/components/app-tabs.web.tsx src/app/index.tsx src/app/workout.tsx src/app/exercises.tsx src/app/history.tsx src/app/settings.tsx
git commit -m "feat: add five-section application shell"
```

### Task 4: Verify Android bundling and hand off device checks

**Files:**
- Modify only if a verification failure identifies a root cause in Tasks 1–3.

**Interfaces:**
- Consumes: the completed application shell and local Expo CLI.
- Produces: recorded check results and a concise physical-device checklist; no claim of device success without device evidence.

- [ ] **Step 1: Start Expo without network access**

Run: `npx expo start --offline`
Expected: Metro reports `Waiting on http://localhost:8081` and the `/status` endpoint reports `packager-status:running`.

- [ ] **Step 2: Request the Android application bundle**

Request `http://127.0.0.1:8081/node_modules/expo-router/entry.bundle?platform=android&dev=true&hot=false&lazy=true` and discard the response body after recording status/size.

Expected: HTTP 200 with no Metro compilation error. Stop only the Expo process started for this check.

- [ ] **Step 3: Run final static checks**

Run: `npx tsc --noEmit && npx expo lint && npx expo-doctor`
Expected: TypeScript/ESLint PASS and Doctor 20/20 PASS.

- [ ] **Step 4: Verify repository scope**

Run: `git status --short` and `git diff --stat HEAD~3..HEAD` if all three task commits were created.
Expected: no unintended source changes, no generated native folders, no deletion of user/tooling files, and no new runtime dependencies.

- [ ] **Step 5: Complete physical Android verification or report it as pending**

On the developer's phone, verify all five tabs, Start Workout navigation, Android back behaviour, top/bottom safe areas, readable text at a narrow width, 52-pixel primary button, and the absence of Expo's animated overlay. Record any failure by route and screen size; do not mark device testing complete from bundling alone.
