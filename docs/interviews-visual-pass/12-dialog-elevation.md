# Every dialog stands off the page

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/interviews-visual-pass-spec.md

Spec: Implementation Decisions → Shared (dialog elevation); Further Notes (build order step 10, elevation half); Testing Decisions → Desktop UI suite (the shared dialog's shadow, border and scrim).

## What to build

- The shared modal (`components/ui/AppModal.vue`) and its tokens in `src/assets/css/main.css` change once: an overlay-level shadow, a visible border and a stronger scrim, each tuned separately for dark mode. Every dialog in the app inherits it; no per-dialog overrides.
- Moving the candidate call's hand-built dialogs onto the shared modal is ticket 04; this ticket touches only the shared modal and its tokens, so it runs in parallel with everything else.
- Motion stays as motion-design-spec.md sets it.

## Acceptance criteria

- [ ] Desktop UI, Chromium and WebKit, light and dark: extend the existing dialog checks (`controls.spec.ts`, `confirm-dialog.spec.ts` and the scrim, blur and margin check) so an open dialog has a non-empty box shadow, a border visibly distinct from both the card and the dimmed page (measured from rendered pixels, as the contrast checks do), and a scrim darker than today's.
- [ ] The existing focus, Escape, nested-dialog and long-dialog checks stay green.
- [ ] `vue-tsc -b --noEmit`, `npm test` (including `AppModal.motion.test.ts`) and `npm run test:desktop-ui` pass.
