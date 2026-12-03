# IronLog Exercise Library Design

## Intent

Turn the Exercises tab from a placeholder into the full local exercise library promised by the application shell: browse and search built-in exercises, filter by muscle group and equipment, inspect details, and create, edit, and archive custom exercises. Everything stays on the existing SQLite foundation, offline, with no new dependency and no schema change.

## Goals

- Make the Exercises tab a nested stack: list, detail, create, and edit screens.
- Show the 21 seeded built-ins plus active custom exercises, newest changes reflected on focus.
- Search by name and filter by muscle group and equipment without leaving the device.
- Show every exercise field on a detail screen, clearly marking built-in versus custom.
- Create and edit custom exercises with required-field validation and duplicate-name feedback.
- Archive custom exercises with an inline confirmation that states historical records are kept.
- Keep built-in exercises read-only, including at the repository boundary.
- Preserve the existing dark, Android-first visual language and the working web target.

## Non-goals

- No schema or migration change, no new package, no ORM or query-state library.
- No routine or workout integration, history, progress, backup, AI, or settings persistence.
- No archived-exercise browser or restore action; archiving hides an exercise from the library.
- No bulk actions, sorting controls, pagination, or curated pickers for free-text fields.
- No editing of built-in exercise names, categories, or descriptions.

## Approaches

### Nested stack inside the Exercises tab — selected

`src/app/exercises/_layout.tsx` hosts a `Stack` with native headers hidden. Screens keep the existing `Screen` wrapper and gain a small back affordance. URLs are `/exercises`, `/exercises/new`, `/exercises/[id]`, and `/exercises/[id]/edit`. The native-tab trigger name and the web tab href stay `exercises` / `/exercises`, so the tab shell is unchanged.

### Single screen with modals — rejected

It would keep routes flat but concentrate list, detail, and form state in one file and produce worse deep links and back behaviour.

### Top-level routes outside the tab — rejected

It would lose the tab context and make the library feel detached from the rest of the app.

## Routes and screens

- `_layout.tsx`: `Stack` with `headerShown: false`; native back gesture and Android hardware back still work.
- `index.tsx`: search field, muscle-group chips, equipment chips, New exercise action, and list rows. Rows show name, muscle group, equipment, and a Custom badge. Loading, error, empty, and no-match states are handled.
- `[id]/index.tsx`: detail fields, back action, and Edit/Archive actions only for custom exercises. Built-ins show a read-only badge and no mutation actions.
- `new.tsx`: shared form with empty values; creates the exercise, then returns to the list.
- `[id]/edit.tsx`: loads the active exercise, prefills the shared form, updates, then returns to the detail screen. Built-in or archived exercises show a read-only explanation instead of a form.
- `src/components/exercise-form.tsx`: controlled form for name, muscle group, equipment, movement pattern, and optional multiline description. It owns client validation, inline errors, and the saving state.

## Data and refresh

- Screens call `useSQLiteContext()`; the typed repository remains the only SQL boundary.
- `useFocusEffect(useCallback(...))` reloads the list and detail when they regain focus, so a create, edit, or archive is visible on return. A cancellation flag ignores stale async results.
- Add `getExerciseById(db, id)` returning an active exercise or `null`.
- Tighten `archiveExercise` with `is_custom = 1` so built-ins cannot be archived even outside the UI.
- No global cache: the library is small, and focus reloads keep state honest.

## UI decisions

- Reuse `Screen`, `Card`, `AppButton`, and `ThemedText`.
- Extend `Screen` with an optional `onBack` action and `keyboardShouldPersistTaps="handled"`.
- Extend `AppButton` with `secondary` and `danger` variants for Cancel, Edit, and Archive.
- Add a `danger` theme color for validation and failure text.
- Add a small `AppTextInput` for consistent dark inputs; the form supplies visible labels and the list supplies a search placeholder with an accessibility label.
- Search is a case-insensitive substring match on name, applied client-side to the loaded active list.
- Filter chips are derived from loaded values: All plus each distinct muscle group and equipment, combined with the search. A Clear filters action appears when nothing matches.
- Archive uses an inline confirmation card rather than native `Alert`, so Android and web behave the same. Copy states that past workout records are kept.
- Muscle group, equipment, and movement pattern remain free text to match the schema; placeholders show examples from the built-ins.
- Touch targets are at least 44 px; rows and chips expose accessibility roles and selected state.

## Error, empty, and loading states

- List: spinner on first load; inline error with Try Again; empty-library copy only when the database has no active exercises; no-match copy with Clear filters otherwise.
- Detail: spinner; not-found message with back; error with Try Again.
- Form: required fields are checked before saving; repository errors such as a duplicate name appear inline; Save is disabled while submitting, preventing double submits.
- Archive: failure appears inline on the detail screen and does not navigate.

## Testing and verification

- Extend `tests/database.test.ts`: get-by-id returns an active exercise and `null` for missing or archived rows; archiving a built-in is rejected; existing custom archive behaviour stays.
- Run `npm test`, `npx tsc --noEmit`, `npx expo lint`, and `npx expo-doctor`.
- Verify the Android entry bundle returns 200 without Metro errors.
- Browser flow: 21 built-ins load, search and both filters narrow the list, create a custom exercise, open its detail, edit it, hit the duplicate-name error, archive it, and confirm it leaves the list and stays gone after reload.
- Never reset or modify the user's on-device database. Browser checks use the development browser's own OPFS database.

## Risks

- Moving the Exercises tab into a folder changes its route shape; verify both native tabs and the web tab trigger still resolve.
- Client-side search and filtering suit a single-user library; move filtering into SQL only if the library grows large.
- Archived exercises cannot be restored in this milestone; the confirmation copy makes that clear. Archived names stay reserved by the table-wide `UNIQUE` constraint, so a new exercise cannot reuse an archived name.
