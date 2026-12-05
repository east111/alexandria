# The interviewer and panel call fits the window

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/interviews-visual-pass-spec.md

Spec: Implementation Decisions → Order and slices (slice 1); Further Notes (build order step 1, the zero-height check); Testing Decisions → Desktop UI suite.

## What to build

Ships alone, before any other ticket in this set. The interviewer's call (`interview-session`) and the panel seat's call (`panel-session`) show video and keep their controls on screen at every width. No other change rides with it: same columns, same controls, same wording.

- Build the **call fixture** for the Desktop UI suite first, beside the existing backend stubs under `tests/desktop-ui/`: fake participants (name, placeholder video, microphone state, speaking state), a fake room channel, and a live interview session for both an own interview and a panel seat, mounted inside the app layout. It opens no camera, no microphone and no network, and never starts a live room. Later tickets extend it.
- Write the layout tests against today's page and see them fail (the zero-height stage below 1024 pixels, the control bar leaving the screen with a long transcript, the clipped third column at 1100 pixels).
- Then fix: both routes join the app layout's full-height (immersive) routes; the page drops its negative-margin and `min-h` sizing and takes the content area's fixed height; the video stage has a minimum height at every width; the transcript and assistant columns scroll inside themselves; between 1024 and 1279 pixels with the sidebar open no column is cut off.

## Acceptance criteria

- [ ] The call fixture renders the interviewer and the panel seat in a live call with two and four fake participants, and starts no camera, microphone, room or network request.
- [ ] Desktop UI, Chromium and WebKit, light and dark, at 390×844, 360×800, 1100×800 and 1440×900, for the interviewer and the panel seat: the stage's box has non-zero height and every tile has non-zero size.
- [ ] Same matrix, with a transcript long enough to overflow (for example 40 segments): the control bar's box lies fully inside the viewport, the page itself does not scroll, and the transcript region scrolls inside its column.
- [ ] At 1100×800 with the sidebar expanded, every column's box lies inside the content area (nothing clipped at the inline-end edge).
- [ ] The tests above were seen failing on the unchanged page before the fix (state it in the pull request).
- [ ] `Session.test.ts` keeps its existing cases green; `vue-tsc -b --noEmit`, `npm test` and `npm run test:desktop-ui` pass.
