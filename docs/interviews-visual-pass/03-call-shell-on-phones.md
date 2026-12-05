# The call shell on phones: bottom sheet, pinned bar and no app chrome

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/interviews-visual-pass-spec.md
Blocked by: docs/interviews-visual-pass/02-call-shell-interviewer-and-panel.md

Spec: Implementation Decisions → Call shell (panel host on a phone and in landscape, the phone control bar, app shell around a call); Testing Decisions → Desktop UI suite.

## What to build

- **Bottom sheet.** Below 1024 pixels in portrait the panel host is a bottom sheet with three rests: a peek showing the Guide's current criterion with previous and next, half height (tabs), and full height (typing). It replaces ticket 02's stacked fallback. With the on-screen keyboard up the sheet goes to full height and the notes or chat field follows the visual viewport (reuse `keyboardViewport`). Sheets animate from their logical edge.
- **Phone control bar.** Pinned above the bottom inset, five 48-pixel controls taken from the role-to-panels rule (interviewer: Microphone, Camera, Guide, Chat, End); the rest move to More. Share is not offered.
- **Landscape phones and tablets.** A 60/40 split of stage and side panel.
- **App shell around a call.** On phones the app top bar and tab bar are hidden on the lobby and call routes (`interview-session`, `panel-session`, `interview-room`, `interview-call`, `tutoring-session`), and the call owns the safe-area insets once. Use the same full-screen-route rule as phone-chrome-spec.md; if that rule has already landed, extend it rather than adding a second one.
- New strings into the English catalogs; targets 48 pixels in the bar and 44 elsewhere.

## Acceptance criteria

- [ ] Desktop UI (call fixture), interviewer and panel seat, light and dark, at 390×844 and 360×800: the panel is a bottom sheet; its peek shows the current criterion with previous and next; half and full rests can be reached by keyboard and by pointer; the stage keeps non-zero height at the peek and half rests.
- [ ] Same sizes: the control bar holds exactly the five controls the rule gives, each at least 48 pixels, its box inside the viewport and above the bottom inset; More holds the rest; no Share control.
- [ ] Same sizes: no app top bar and no tab bar on the call route or the lobby route; the page has one safe-area allowance, not two (the stage starts at the top inset).
- [ ] With a simulated visual-viewport shrink (the keyboard), the sheet is at full height and the focused field's box lies inside the visual viewport.
- [ ] At a landscape phone size (844×390) the stage and panel sit side by side at roughly 60/40.
- [ ] Ticket 02's desktop checks still pass at 1100×800 and 1440×900.
- [ ] `vue-tsc -b --noEmit`, `npm test` and `npm run test:desktop-ui` pass.
