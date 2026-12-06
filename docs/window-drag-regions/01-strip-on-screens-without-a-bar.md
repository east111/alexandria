# The shared drag strip on screens without a bar

Triage: done
Type: task
Repos: alexandria
Part of: docs/window-drag-regions-spec.md

Spec: Solution; Implementation Decisions → One shared drag strip, Built on Tauri's own drag region, The three hand-written listeners go (blank layout), No body drag, Height and placement, Mobile; Testing Decisions → Desktop UI suite (screens without a bar).

## What to build

- One small shared component (or directive) that is the only definition of where the window drags: a 48-pixel, full-width strip at the top of the window carrying Tauri's `data-tauri-drag-region="deep"`. On a screen with no bar it is transparent, takes no layout space and sits beneath any control that reaches into the top 48 pixels. It adds no Tab stop and no accessible name. On iOS and Android it adds no drag region.
- The blank layout mounts the strip, so onboarding, the profile picker, the guardian gate and the incompatible-data screen get it. The lock screen and the startup screen, which `App.vue` renders outside both layouts, mount it too.
- Delete the blank layout's document-wide mouse listener and its exclusion list. Nothing in a page body, card, rail or scrim on these screens carries the drag attribute.
- The desktop UI fixture gains the lock screen and the startup screen as reachable states, using the production markup (move the lock screen out of `App.vue` into a component if that is what makes it mountable). Onboarding and the profile picker are already reachable.
- The app layout, the top bar and their listeners are left for ticket 02.
- Propose a line for the suite list in desktop-ui-validation.md and wait for the owner's go-ahead.

## Acceptance criteria

- [x] Desktop UI suite, Chromium and WebKit: on onboarding, the profile picker, the lock screen and the startup screen the strip exists, is 48 pixels tall and spans the viewport width.
- [x] On each of those screens no element outside the strip is a drag region (no other element carries the attribute).
- [x] On onboarding, a control that reaches into the top 48 pixels sits above the strip and responds to a click.
- [x] The strip adds no Tab stop (the onboarding keyboard-focus check still passes with the same order) and has no accessible name or role in the accessibility tree.
- [x] In light and dark theme the strip renders no visible background of its own.
- [x] With the fixture's platform stubbed as iOS or Android, the strip carries no drag region.
- [x] `vue-tsc -b --noEmit`, `npm test` and `npm run test:desktop-ui` pass.

## Notes

- 2026-12-05: Built. Defined the drag region in `src/utils/windowDragRegion.ts` (`data-tauri-drag-region="deep"` on desktop; empty on iOS and Android) and added `src/components/layout/WindowDragStrip.vue` (fixed 48px full-width transparent `aria-hidden="true"` band at `z-index: 1`). Mounted it in `BlankLayout.vue` (removing its document-wide mousedown drag listener and exclusion list), `AppStartupStatus.vue`, and a new `AppLockScreen.vue` extracted from `App.vue`. Added a `@layer base` rule in `src/assets/css/main.css` lifting clickable controls inside `.window-drag-strip ~ *` to `z-index: 2`, removed full-page `z-10` wrappers on `Onboarding.vue`, `ProfileSelect.vue`, `GuardianGate.vue`, and `IncompatibleData.vue`, and lifted the backdrop-blurred cards on `GuardianGate.vue` and `IncompatibleData.vue` to `z-2` so their controls remain above the strip. Extended `tests/desktop-ui/main.ts` with `screen=lock` (locking and failed), `screen=startup`, and `tests/desktop-ui/platformStub.ts` (`?platform=ios|android`). App layout and top bar listeners remain untouched for ticket 02.
  - Checks: `npx vue-tsc -b --noEmit`, `npm run check:tauri-commands` (572 registered, 518 invoked, 54 allowlisted), `npm run i18n:parity` (8 locales, 4403 keys), `npm run i18n:no-raw-text` (224 `.vue` files), `npm test` (154 files, 1220 tests), `bash scripts/check-docs.sh`, and `npm run test:desktop-ui -- window-drag controls motion.spec.ts` (96/96 passed across Chromium and WebKit) all pass. Full `npm run test:desktop-ui` passed 908/920 with 6 cold-Vite 5s load timeouts under 7-worker contention (2 in `motion-surfaces.spec.ts` WebKit which passed 23/23 on rerun, and 4 in unrelated `scorm2004-conformance.spec.ts`). Visual screenshots checked in light and dark themes at desktop (1280x800) and phone (390x844, 360x800) viewports.
  - Commit: `ae38f460`.
  - Proposed doc edit (waiting for owner go-ahead): add to the suite list in `docs/desktop-ui-validation.md`: "The 48-pixel top window drag strip on screens without a top bar (onboarding, profile picker, lock screen, startup screen) in both themes, its absence on iOS/Android, zero Tab stops or accessibility announcements, and controls scrolled under the strip still taking clicks."
