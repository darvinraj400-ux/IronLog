# IronLog Exercise Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Exercises tab into a complete offline library: searchable and filterable built-ins, exercise details, and create/edit/archive for custom exercises.

**Architecture:** A nested Expo Router stack lives under `src/app/exercises/`. Screens read through `useSQLiteContext()` and the typed exercise repository, reloading on focus after writes. Shared dark UI primitives gain only the back action, button variants, and text input the library needs.

**Tech Stack:** Expo SDK 58, Expo Router 58, React Native 0.88, React 19, `expo-sqlite`, TypeScript, Node 24 `node:test` + `node:sqlite`.

**Spec:** `docs/superpowers/specs/2026-12-03-exercise-library-design.md`

## Global Constraints

- Never reset, delete, or overwrite the user's database during development.
- No schema or migration change and no new dependency.
- Use bound parameters; the repository remains the only SQL boundary.
- Built-in exercises stay read-only; only custom exercises can be edited or archived.
- Preserve the existing dark theme, Android-first layout, and working web target.
- Keep all user-facing copy offline/local; do not imply cloud sync.
- Run `npx tsc --noEmit` and `npx expo lint` before declaring any task done.
- Do not claim physical-device correctness without device evidence.

## Review Focus

- A search query with surrounding spaces or different case still matches names — Task 2 browser check.
- A direct URL to a missing exercise or to a built-in edit shows a safe read-only state instead of crashing — Tasks 3 and 4 browser checks.
- Double-tapping Save or Archive does not create, update, or archive twice — Task 4 browser check and disabled states in Task 3.
- A duplicate name differing only by case or spaces shows the inline error and leaves the form usable — Task 4 browser check.
- A long exercise name or description wraps without clipping on a narrow screen — Task 5 narrow-viewport check.

## File Structure

- `src/app/exercises/_layout.tsx` — nested stack, headers hidden.
- `src/app/exercises/index.tsx` — searchable/filterable list.
- `src/app/exercises/[id]/index.tsx` — detail and archive flow.
- `src/app/exercises/new.tsx` — create screen.
- `src/app/exercises/[id]/edit.tsx` — edit screen.
- `src/components/exercise-form.tsx` — shared controlled form.
- `src/components/ui/text-input.tsx` — dark labeled input.
- `src/components/ui/screen.tsx` — add `onBack` and keyboard persistence.
- `src/components/ui/button.tsx` — add `secondary` and `danger` variants.
- `src/constants/theme.ts` — add `danger`.
- `src/database/exercise-repository.ts` — add detail lookup, protect built-ins from archive.
- `tests/database.test.ts` — repository coverage.
- Delete `src/app/exercises.tsx` after creating the folder route.

---

### Task 1: Exercise Detail Lookup and Safe Archiving

**Files:**
- Modify: `src/database/exercise-repository.ts`
- Test: `tests/database.test.ts`

**Interfaces:**
- Consumes: existing `Exercise`, `ExerciseRow`, `EXERCISE_COLUMNS`, `mapExercise`, `createCustomExercise`, `listActiveExercises`.
- Produces: `getExerciseById(db: SQLiteDatabase, id: string): Promise<Exercise | null>`; `archiveExercise` rejects built-ins with `Custom exercise not found or already archived.`

- [ ] **Step 1: Add the failing repository tests**

Add `getExerciseById` to the repository import block in `tests/database.test.ts`, update the existing archive rejection expectation to `/Custom exercise not found or already archived/`, and append:

```ts
test('getExerciseById returns only active exercises', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);
  const created = await createCustomExercise(db, customInput());

  const found = await getExerciseById(db, created.id);
  assert.equal(found?.id, created.id);
  assert.equal(found?.name, 'Custom Test Press');
  assert.equal(await getExerciseById(db, 'missing'), null);

  await archiveExercise(db, created.id);
  assert.equal(await getExerciseById(db, created.id), null);
});

test('archiving built-in exercises is rejected', async (t) => {
  const { db, sqlite } = createTestDatabase();
  t.after(() => sqlite.close());
  await migrateDatabase(db);
  await seedExercises(db);

  await assert.rejects(
    archiveExercise(db, 'ex_bench_press'),
    /Custom exercise not found or already archived/,
  );

  const row = sqlite
    .prepare('SELECT archived_at FROM exercises WHERE id = ?')
    .get('ex_bench_press') as { archived_at: string | null };
  assert.equal(row.archived_at, null);
  const active = await listActiveExercises(db);
  assert.ok(active.some((exercise) => exercise.id === 'ex_bench_press'));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL — `getExerciseById` is not exported, and archiving `ex_bench_press` does not reject.

- [ ] **Step 3: Implement the lookup and archive guard**

In `src/database/exercise-repository.ts`, add:

```ts
export async function getExerciseById(
  db: SQLiteDatabase,
  id: string,
): Promise<Exercise | null> {
  const row = await db.getFirstAsync<ExerciseRow>(
    `SELECT ${EXERCISE_COLUMNS} FROM exercises
     WHERE id = ? AND archived_at IS NULL`,
    [id],
  );
  return row ? mapExercise(row) : null;
}
```

In `archiveExercise`, add `AND is_custom = 1` to the `WHERE` clause and change the error to `Custom exercise not found or already archived.` Keep the `updated_at` write.

- [ ] **Step 4: Run the tests and static checks**

Run: `npm test`
Expected: PASS — 16 tests.

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/database/exercise-repository.ts tests/database.test.ts
git commit -m "feat: add exercise detail lookup and guard archiving"
```

---

### Task 2: Searchable and Filterable Exercise List

**Files:**
- Create: `src/app/exercises/_layout.tsx`
- Create: `src/app/exercises/index.tsx`
- Create: `src/components/ui/text-input.tsx`
- Modify: `src/components/ui/screen.tsx`
- Delete: `src/app/exercises.tsx`

**Interfaces:**
- Consumes: `listActiveExercises(db)`, `Exercise`, `useSQLiteContext()`, `useFocusEffect`.
- Produces: route `/exercises`; `AppTextInput` with props `TextInputProps & { label?: string }`; `Screen` now passes `keyboardShouldPersistTaps="handled"` to its `ScrollView`.

- [ ] **Step 1: Create the dark text input**

Create `src/components/ui/text-input.tsx`. Export `AppTextInput({ label, style, ...props }: TextInputProps & { label?: string })`. Render an optional `ThemedText type="smallBold"` label above a `TextInput` with `placeholderTextColor={Colors.dark.textSecondary}`, background `Colors.dark.backgroundElement`, border `Colors.dark.border`, radius `Spacing.two`, `minHeight: 48`, `fontSize: 16`, horizontal padding `Spacing.three`, and vertical padding `Spacing.two`. Merge the caller's `style` after the base input style so multiline callers can override height.

- [ ] **Step 2: Let the screen scroll keep taps alive**

In `src/components/ui/screen.tsx`, add `keyboardShouldPersistTaps="handled"` to the existing `ScrollView`. Do not add `onBack` yet; Task 3 owns it.

- [ ] **Step 3: Replace the placeholder route with a nested stack**

Delete `src/app/exercises.tsx` and create `src/app/exercises/_layout.tsx`:

```tsx
import { Stack } from 'expo-router';

export default function ExercisesLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
```

- [ ] **Step 4: Build the list screen**

Create `src/app/exercises/index.tsx`. Use `Screen` with title `Exercises` and description `Search, filter, and manage your local exercise library.`

State: `exercises: Exercise[] | null`, `error: string | null`, `query`, `muscleGroup: string | null`, `equipment: string | null`, and `reloadKey`. Load on focus with a cancellation flag:

```tsx
useFocusEffect(
  useCallback(() => {
    let active = true;
    setError(null);
    listActiveExercises(db)
      .then((rows) => {
        if (active) setExercises(rows);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not load exercises.');
        }
      });
    return () => {
      active = false;
    };
  }, [db, reloadKey]),
);
```

Derive sorted distinct `muscleGroups` and `equipmentOptions` from `exercises` with `useMemo`. Derive `filtered` with a trimmed, lowercased name match combined with exact muscle-group and equipment matches.

Render in this order:

1. `AppTextInput` with `accessibilityLabel="Search exercises"`, placeholder `Search exercises`, `autoCapitalize="none"`, `autoCorrect={false}`, `returnKeyType="search"`.
2. `AppButton label="New exercise"` pushing `{ pathname: '/exercises/new' }`.
3. Two local `FilterRow`s, each rendering an `All` chip plus one chip per distinct value. A selected chip uses accent background and `accentText`; unselected uses `backgroundElement`, `border`, and `textSecondary`. Chips are `Pressable` with `accessibilityRole="button"`, `accessibilityState={{ selected }}`, `minHeight: 44`, horizontal padding, radius, and a border.
4. State area:
   - `exercises === null` and no error: centered `ActivityIndicator color={Colors.dark.accent}`.
   - Error: `Card` with the message and a `Try again` button that increments `reloadKey`.
   - No filtered rows and any query/filter active: `Card` saying `No exercises match your search.` with a secondary `Clear filters` button resetting query and both filters.
   - No filtered rows and no filters: `Card` saying `No exercises yet.`
5. Rows: `Pressable` wrapping `Card`, with `accessibilityRole="button"`, a label including name, muscle group, equipment, and custom status, and `onPress={() => router.push({ pathname: '/exercises/[id]', params: { id: exercise.id } })}`. Show name, `muscleGroup · equipment`, and a `Custom` marker for custom rows. Apply pressed opacity.

- [ ] **Step 5: Regenerate typed routes and run static checks**

Start `npx expo start --offline --port 8081` in the background and wait for `packager-status:running`. Keep it running through Task 4 so typed routes regenerate as files are added.

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 6: Browser smoke check**

Open `http://localhost:8081/exercises` and wait for `Bench Press`. Confirm `Plank` and the other seeded built-ins are visible.

Enter `  PRESS  ` in the search field; confirm `Bench Press` remains and `Plank` disappears. Clear the search, select the `Chest` muscle-group chip, confirm `Bench Press` remains and `Squat` disappears. Select the `Barbell` equipment chip, confirm `Bench Press` remains and `Dumbbell Bench Press` disappears. Clear filters.

Confirm the browser console has no errors or warnings.

- [ ] **Step 7: Commit**

```bash
git add src/app/exercises src/components/ui/text-input.tsx src/components/ui/screen.tsx
git rm src/app/exercises.tsx
git commit -m "feat: build searchable exercise library"
```

---

### Task 3: Exercise Detail and Archive Flow

**Files:**
- Create: `src/app/exercises/[id]/index.tsx`
- Modify: `src/components/ui/screen.tsx`
- Modify: `src/components/ui/button.tsx`
- Modify: `src/constants/theme.ts`

**Interfaces:**
- Consumes: `getExerciseById`, `archiveExercise`, `Exercise`, `useSQLiteContext()`, `useFocusEffect`.
- Produces: route `/exercises/[id]`; `Screen` prop `onBack?: () => void`; `AppButton` prop `variant?: 'primary' | 'secondary' | 'danger'`; theme color `danger`.

- [ ] **Step 1: Add the danger color**

In `src/constants/theme.ts`, add `danger: '#B3261E'` to `light` and `danger: '#FF8A8A'` to `dark`.

- [ ] **Step 2: Add the back action to Screen**

Extend `ScreenProps` with `onBack?: () => void`. When provided, render a `Pressable` above the title with `accessibilityRole="button"`, `accessibilityLabel="Go back"`, `minHeight: 44`, `alignSelf: 'flex-start'`, and `ThemedText type="smallBold" themeColor="accent"` reading `‹ Back`. Apply pressed opacity.

- [ ] **Step 3: Add button variants**

Extend `AppButtonProps` with `variant?: 'primary' | 'secondary' | 'danger'`, defaulting to `primary`. Keep the existing accent fill for `primary`. `secondary` uses a transparent background, `Colors.dark.border` border, and `text` label. `danger` uses a transparent background, `Colors.dark.danger` border, and `danger` label. Keep the shared min-height, radius, padding, disabled opacity, and pressed opacity. Type the label color as `ThemeColor`.

- [ ] **Step 4: Build the detail screen**

Create `src/app/exercises/[id]/index.tsx`. Read `id` with `useLocalSearchParams<{ id: string }>()` and the database with `useSQLiteContext()`.

State: `exercise: Exercise | null | undefined`, `error: string | null`, `reloadKey`, `confirmingArchive`, `archiving`. Load on focus with the same cancellation pattern as the list, calling `getExerciseById(db, id)`. Define `goBack = () => (router.canGoBack() ? router.back() : router.replace('/exercises'))`.

Render:

- `exercise === undefined` and no error: `Screen title="Exercise" onBack={goBack}` with a centered spinner.
- Load error while still undefined: `Screen` with a `Card` containing the message and a `Try again` button incrementing `reloadKey`.
- `exercise === null`: `Screen` with `Card` saying `Exercise not found.` and a `Back to exercises` button calling `goBack`.
- Loaded exercise: `Screen title={exercise.name}` with description `Custom exercise` or `Built-in exercise`, and `onBack={goBack}`.
  - `Card` with local `DetailRow` entries for Muscle group, Equipment, Movement pattern, and Description (`exercise.description ?? 'No description.'`).
  - Inline `ThemedText themeColor="danger"` when `error` is set.
  - Custom only: primary `Edit exercise` button pushing `{ pathname: '/exercises/[id]/edit', params: { id: exercise.id } }`, plus archive controls.
  - Archive controls: a `danger` `Archive exercise` button toggles `confirmingArchive`. When confirming, show a `Card` with `Archive this exercise?`, `It will be hidden from your library. Past workout records are kept.`, a secondary `Cancel`, and a danger confirm button labeled `Archiving…` while `archiving`, otherwise `Archive exercise`.
  - On confirm, set `archiving`, call `archiveExercise(db, exercise.id)`, then `goBack()`. On failure, show the message inline and close the confirmation. Keep both buttons disabled while archiving to prevent double submits.
  - Built-ins show no edit or archive controls.

- [ ] **Step 5: Run static checks**

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 6: Browser smoke check**

Open `http://localhost:8081/exercises`, press `Bench Press`, and confirm the detail shows Chest, Barbell, Horizontal Push, and no Edit or Archive actions. Press `‹ Back` and confirm the list returns.

Navigate directly to `http://localhost:8081/exercises/missing` and confirm `Exercise not found.` appears. Confirm the browser console has no errors or warnings.

- [ ] **Step 7: Commit**

```bash
git add src/app/exercises src/components/ui/screen.tsx src/components/ui/button.tsx src/constants/theme.ts
git commit -m "feat: add exercise detail and archive flow"
```

---

### Task 4: Create and Edit Custom Exercises

**Files:**
- Create: `src/components/exercise-form.tsx`
- Create: `src/app/exercises/new.tsx`
- Create: `src/app/exercises/[id]/edit.tsx`

**Interfaces:**
- Consumes: `CustomExerciseInput`, `createCustomExercise`, `updateCustomExercise`, `getExerciseById`, `AppTextInput`, `AppButton` variants, `Screen onBack`.
- Produces: route `/exercises/new` and `/exercises/[id]/edit`; `ExerciseForm` with props `{ initialValues?: CustomExerciseInput; submitLabel: string; onCancel: () => void; onSubmit: (input: CustomExerciseInput) => Promise<void> }`.

- [ ] **Step 1: Build the shared form**

Create `src/components/exercise-form.tsx`. Keep a `CustomExerciseInput`-shaped constant empty value outside the component. Hold string state for name, muscle group, equipment, movement pattern, and description (`initialValues.description ?? ''`), plus `error` and `saving`.

Render labeled `AppTextInput`s in this order with these labels and placeholders:

1. `Name` — `e.g. Incline Dumbbell Press`
2. `Muscle group` — `e.g. Chest`
3. `Equipment` — `e.g. Dumbbell`
4. `Movement pattern` — `e.g. Horizontal Push`
5. `Description (optional)` — `Setup cues or notes`, `multiline`, `minHeight: 96`, `textAlignVertical: 'top'`

On submit, trim-check the four required fields. If any is blank, show `Exercise name, muscle group, equipment, and movement pattern are required.` and do not call `onSubmit`. Otherwise set `saving`, clear the error, and await `onSubmit` with the five string fields. On rejection, show `error.message` or `Could not save the exercise.` and set `saving` false. On success, leave `saving` true while the screen navigates away.

Render the inline error in `danger`, a primary submit button labeled `submitLabel` or `Saving…`, and a secondary `Cancel` button calling `onCancel`. Disable both while saving.

- [ ] **Step 2: Build the create screen**

Create `src/app/exercises/new.tsx` with `Screen title="New exercise"`, description `Add a movement to your local library.`, and `onBack` using the same `canGoBack` fallback to `/exercises`. Render `ExerciseForm` with `submitLabel="Create exercise"`, `onCancel` going back, and `onSubmit` calling `createCustomExercise(db, input)` then going back.

- [ ] **Step 3: Build the edit screen**

Create `src/app/exercises/[id]/edit.tsx`. Read `id` and the database. Load with `getExerciseById` using the same focus/cancellation/reload pattern as the detail screen.

Render:

- Loading: spinner.
- Error: `Card` with message and `Try again`.
- `null`: `Card` saying `Exercise not found.` with a back button.
- Built-in (`!exercise.isCustom`): `Card` saying `Built-in exercises can't be edited.` with a back button.
- Custom: `Screen title="Edit exercise"` with `ExerciseForm` prefilled from the exercise, `submitLabel="Save changes"`, `onCancel` going back, and `onSubmit` calling `updateCustomExercise(db, exercise.id, input)` then going back.

Use `goBack = () => (router.canGoBack() ? router.back() : router.replace('/exercises'))` in both screens.

- [ ] **Step 4: Run static checks**

The dev server from Task 2 must still be running so typed routes include the new files. If it was stopped, restart it and wait for `packager-status:running`.

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

- [ ] **Step 5: Browser check for create, edit, and validation**

On `http://localhost:8081/exercises`, press `New exercise`. Submit with all fields blank and confirm the required-fields message. Fill Name `Review Test Press`, Muscle group `Chest`, Equipment `Cable`, Movement pattern `Horizontal Push`, Description `Temporary review row`, then press `Create exercise` twice quickly. Confirm the list shows exactly one `Review Test Press`.

Open it and confirm the detail fields and the Edit/Archive actions. Press Edit, change the name to `Review Test Press Updated`, and save. Confirm the detail shows the new name.

Press New exercise again and submit Name `  bench press  ` with the other fields filled. Confirm `An exercise with this name already exists.` appears, the form stays open, and the fields remain editable. Press Cancel to leave the form without creating another row.

Navigate directly to `http://localhost:8081/exercises/ex_bench_press/edit` and confirm the built-in read-only message. Confirm the browser console has no errors or warnings.

- [ ] **Step 6: Commit**

```bash
git add src/components/exercise-form.tsx src/app/exercises
git commit -m "feat: add custom exercise forms"
```

---

### Task 5: Full Verification and Record

**Files:**
- Modify: `docs/superpowers/plans/2026-12-03-exercise-library.md`
- Modify if behavior changed: `docs/superpowers/specs/2026-12-03-exercise-library-design.md`

**Interfaces:**
- Consumes: the complete feature from Tasks 1–4.
- Produces: a recorded verification result; no runtime code.

- [ ] **Step 1: Run the full automated suite**

Run: `npm test`
Expected: PASS — 16 tests.

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx expo lint`
Expected: PASS.

Run: `npx expo-doctor`
Expected: `20/20 checks passed. No issues detected!`

- [ ] **Step 2: Verify the Android entry bundle**

With the dev server running, request:

```
http://localhost:8081/node_modules/expo-router/entry.bundle?platform=android&dev=true&hot=false&lazy=true&transform.engine=hermes&transform.bytecode=1&transform.routerRoot=src%2Fapp&transform.reactCompiler=true&unstable_transformProfile=hermes-stable
```

Confirm HTTP 200 and no Metro errors in the server output. Record the module count.

- [ ] **Step 3: Complete the browser flow**

On `http://localhost:8081/exercises`:

1. Confirm the list shows the 21 built-ins and the updated custom row from Task 4.
2. Open the custom row, archive it, and confirm it disappears from the list.
3. Reload the page and confirm it stays gone while the 21 built-ins remain.
4. Create a custom exercise with a long name and long description, open it at a narrow viewport, and confirm the text wraps without clipping or horizontal scrolling.
5. Confirm the browser console has zero errors and zero warnings.

- [ ] **Step 4: Hand off physical Android checks**

On the Android device, confirm the Exercises tab opens the list, search and both filters work, a custom exercise can be created, edited, and archived, and the keyboard does not cover the form fields. Record this as pending user device evidence; do not claim it until the user confirms.

- [ ] **Step 5: Stop the dev server and check repository scope**

Stop the listener on port 8081. Run `git status --short` and `git diff --check`; confirm only intended files changed and `.serena/` remains untracked and untouched.

- [ ] **Step 6: Record verification**

Append a `## Verification Record (2026-12-03)` section to this plan with the exact test count, typecheck/lint/doctor results, Android bundle status, browser outcomes, physical-device status, and any deviation. If implementation behavior differs from the spec, update the spec first.

- [ ] **Step 7: Commit**

```bash
git add docs/superpowers/plans/2026-12-03-exercise-library.md docs/superpowers/specs/2026-12-03-exercise-library-design.md
git commit -m "docs: record exercise library verification"
```

---

## Verification Record (2026-12-03)

- `npm test`: PASS — 16/16 tests in `tests/database.test.ts`.
- `npx tsc --noEmit`: PASS.
- `npx expo lint`: PASS (no output).
- `npx expo-doctor`: `20/20 checks passed. No issues detected!`
- Android entry bundle: HTTP 200, 8919418 bytes, `application/javascript; charset=UTF-8`; Metro `Android Bundled 28920ms node_modules/expo-router/entry.js (1833 modules)` with no Metro errors for the Android bundle.
- Browser flow (dev web target, browser OPFS database; user on-device database untouched):
  1. List showed the 21 seeded built-ins plus the Task 4 `Review Test Press Updated` custom row.
  2. Archived the custom row via the inline confirmation; it disappeared from the list.
  3. Reloaded `/exercises`; the archived row stayed gone and the 21 built-ins remained (0 custom rows).
  4. Created a long-name/long-description custom row, opened its detail at desktop width (1000px, no horizontal scrollbar, multi-line wrapping in screenshot) and with the root constrained to 390px (0 overflowing elements); archived it afterward and reloaded back to 21 built-ins / 0 custom.
  5. Browser console: zero errors and zero warnings at every checked step.
- Physical Android checks: PENDING user device evidence — Exercises tab list, search and both filters, custom create/edit/archive, and keyboard behavior on the form. Not claimed.
- Deviations from the plan text (behavior unchanged):
  - Used port 8082 because port 8081 was occupied by the user's existing Expo tunnel server; all plan URLs referencing 8081 were exercised on 8082.
  - Added `src/app/exercises/[id]/_layout.tsx` so typed routes emit the runtime-correct `/exercises/[id]` (without it, typed routes emitted `/exercises/[id]/index`, which 404s at runtime).
  - Back navigation uses `router.dismissTo(...)` instead of the plan's `canGoBack`/`back` fallback, because a deep-linked detail has Home behind it and `back()` would land on `/`.
  - `createCustomExercise`/`updateCustomExercise` pre-check the name with `assertNameAvailable` (excluding the edited id) because expo-sqlite web surfaces a generic `Error finalizing statement` instead of the native UNIQUE message; the native catch mapping stays for races. User-facing duplicate message is unchanged.
  - The built-in edit screen's back button reads `Back to exercise`; the not-found state reads `Back to exercises`.
- Spec update: none — the design doc already describes the shipped routes, copy, and behavior; the items above are internal implementation details.
