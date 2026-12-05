# The top bar is the strip in the main app

Triage: done
Type: task
Repos: alexandria
Part of: docs/window-drag-regions-spec.md
Blocked by: docs/window-drag-regions/01-strip-on-screens-without-a-bar.md

Spec: Solution; Implementation Decisions → One shared drag strip (top bar), The three hand-written listeners go (app layout, top bar), No body drag, Height and placement, Surfaces opened from the strip opt out, Child components in the bar are covered, Windows, Linux, macOS, No frameless title bar, Integrity sessions, Dialogs; Testing Decisions → Desktop UI suite (main app).

## What to build

- `AppTopBar` uses the shared strip from ticket 01, so the whole 48-pixel bar is the drag region in its `deep` form. Empty space, the title and badges drag; Tauri stops at the bar's controls.
- Delete the app layout's document-wide mouse listener and the top bar's mouse listener, with their exclusion lists. Remove markers that only those listeners or nothing read (such as `data-no-drag`); keep any that another part of the app reads (`data-selectable` is styled in `main.css`).
- Menus, popovers and panels opened from the bar (theme menu, user menu, notifications, search results) are marked `data-tauri-drag-region="false"`, so the gaps between their rows never drag. Controls rendered by child components in the bar, such as `ModeSwitcher`, are excluded as well.
- Windows: the bar's `app-region: drag` applies on Windows only (today it applies everywhere), with a no-drag rule not scoped to one component that covers every control inside the strip. Native decorations stay on every platform; the macOS overlay title bar, traffic-light position and the bar's macOS padding stay as configured; accept-first-mouse stays off.
- Leave alone: the integrity session's display re-check on window move, the cmi5 unit window, and the dialog scrims (they cover the strip and do not drag).
- The desktop UI fixture gains a main-app state that mounts the production app layout with its top bar over the stubbed unlocked profile, with an ordinary route, a full-height route (the lesson player), a lesson body with text and code, and a dialog.
- Propose the doc edits and wait for the owner's go-ahead: the native checklist additions listed in the spec's Testing Decisions and a suite-list line in desktop-ui-validation.md, plus the frontend agent notes if they mention the drag listeners.

## Acceptance criteria

- [x] Desktop UI suite, Chromium and WebKit: in the main app the strip is the top bar, 48 pixels tall and full width, on an ordinary route and on the lesson player.
- [x] On both routes no element outside the strip is a drag region: no page body, sidebar, chat panel, scrim or dialog carries the attribute.
- [x] Every control in the bar, including the mode switch, resolves as excluded from the region under Tauri's rule and responds to a click; every surface opened from the bar is marked out of the region and its rows respond to a click.
- [x] Text in a lesson body, including part of a code block, can be selected with the pointer.
- [x] A press on a dialog's scrim dismisses the dialog.
- [x] In a 420-pixel tiled window some non-control part of the strip remains.
- [x] The bar's drag strip adds no Tab stop and no accessible name; the bar's controls keep their Tab order.
- [x] With the fixture's platform stubbed as Windows the bar carries the `app-region` drag rule and its controls the no-drag rule; with any other platform it does not.
- [x] Checks where the strip is visible run in light and dark.
- [x] `vue-tsc -b --noEmit`, `npm test`, `npm run test:desktop-ui` and `npm run check:tauri-commands` pass.

## Notes

- 2026-12-05 — Implementation `16ae34cb` binds the shared desktop region to the production top bar. Both mouse drag listeners are gone. Windows caption hit testing excludes controls rendered by children, disabled navigation buttons, and the spaces between menu rows.
- Browser evidence: the tests first failed on the missing deep region, unmarked menus, the mode switch inheriting the Windows drag rule, and disabled history buttons passing presses through to the bar. All 24 new cases passed in targeted Chromium and WebKit runs. The fixture uses a real Home page and lesson player, an unlocked profile, and browser history for Back and Forward. It checks pointer selection of prose and code, clicks on menu and result rows, scrim dismissal, keyboard order, and the tiled bar. Light and dark screenshots were inspected at 1280×800, 390×844 and 360×800.
- The notification bell opens the inbox page and search opens a teleported dialog. Their result lists explicitly opt out, as do the two dropdowns inside the bar.
- Verification: `npx vue-tsc -b --noEmit`, `npm run check:tauri-commands`, `npm run i18n:parity`, `npm run i18n:no-raw-text` and `bash scripts/check-docs.sh` passed. The initial `npm test` failed in the skill-atlas tests under machine load. All 1,220 unit tests passed with `npm test -- --maxWorkers=2 --testTimeout=30000`.
- The full `npm run test:desktop-ui -- --workers=3 --retries=1 --output=test-results/full` exited successfully. Of 944 cases, 937 passed on the first attempt, three existing cases passed on retry (RTL lesson motion, fresh package attempt and SCORM CM-07f), and four were skipped by the suite. All 24 main-app drag cases passed on the first attempt.
- Proposed validation-guide edit, pending approval: list the automated main-app drag coverage and add the per-OS native checklist from the spec. The frontend agent notes have no drag-listener guidance to revise. Packaged native validation belongs to ticket 03.
- 2026-12-05 — Review fixes. `ca0c9c0c`: a field drawn as a `relative` box with an `absolute` prefix or suffix is lifted above the strip as one box, so the "@" before the onboarding username and `AppInput` suffixes paint over their control; in `BlankLayout` the strip sticks inside the scroll container's content box, beside its scrollbar instead of over it. `b92e7bc4`: the `data-tauri-drag-region="false"` markers on the inbox list and search results are removed (no drag region contains them, so they did nothing); this supersedes the "notifications, search results" part of What to build, and the validation guide no longer says those rows depend on markers. `88905591`: layers teleported out of the app and modal layers, with their contents, carry `app-region: no-drag`, so on Windows a scrim, the search field or a dialog close button over the top bar is not title bar; the native Windows checklist gains a matching item.
- Review-fix evidence: the "@" test and the scrollbar test failed first in Chromium and WebKit (the field painted over the "@"; a press on the scrollbar at the top landed on the strip), as did the Windows dialog test in Chromium (the bar's drag rule was the topmost caption region under the open search dialog). WebKit skips that test because it does not compute `app-region`. The drag specs now draw scrollbars in Chromium too. `window-drag.spec.ts`, `top-bar-drag.spec.ts`, `controls.spec.ts` and `motion.spec.ts`: 126 passed, 2 skipped. Light and dark screenshots of the account step were checked at 900×500 and 390×844.
