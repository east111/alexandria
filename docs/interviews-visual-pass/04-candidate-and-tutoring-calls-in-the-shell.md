# The candidate's and the tutoring call in the shell

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/interviews-visual-pass-spec.md
Blocked by: docs/interviews-visual-pass/03-call-shell-on-phones.md

Spec: Implementation Decisions → Call shell (candidate and tutoring seats, diagnostics, mini call window), Shared → Dialog elevation (moving the hand-built dialogs); Further Notes (build order steps 2, 8 for the closing card, 10 for the dialogs); Testing Decisions → Desktop UI suite, Vitest.

## What to build

The tutoring call screen (`pages/tutoring/Session.vue`, which also serves `interview-call`) drops its own layout and its duplicated phone and desktop templates and renders through the call shell, using the role-to-panels rule for the candidate and tutoring seats.

- **Candidate.** Panels Chat and People. Desktop bar: Microphone, Camera, Share, Captions, Chat, Leave; phone bar: Microphone, Camera, Captions, Chat, Leave. Strip title "{role} at {organisation}". One "Checks on" chip in place of the separate check chips, opening a plain explanation of what is running. Connection details and Sentinel state are not offered to a candidate in release builds. None of the panel's surfaces (Guide, Transcript, Notes, coverage, scorecard, the candidate's evidence) exist for this seat.
- **Interview wording.** A candidate never sees tutoring wording: no invite hint, no "Session Ended", no "You are not in this session".
- **Closing card.** When an interview ends the candidate sees a card in place of the stage: the interview has ended, what they shared, and where the answer will appear. It does not return them to the waiting room.
- **Tutoring.** Panels Chat and People plus the invite open tutoring has today; its bar is today's set in the shell's bar. Invite, chat and captions stay where a tutor finds them.
- **One Leave**, in the bar, with the existing confirmation. Captions live in the bar.
- **Dialogs.** The screen's six hand-built dialogs move to the shared modal, so they gain the dialog role, focus containment, Escape and the standard transition.
- **Mini call window.** Its title and labels come from the call kind (never "Tutoring" for an interview); its buttons are 44 pixels on a phone.
- New strings into the English catalogs; targets 44 pixels (48 in the phone bar).

## Acceptance criteria

- [ ] Desktop UI (call fixture), candidate and tutoring, light and dark, at 390×844, 360×800, 1100×800 and 1440×900: stage non-zero, control bar inside the viewport, panels and buttons match the rule, exactly one Leave, chat header "Everyone in this call", chat a bottom sheet on phones and never over the stage on desktop.
- [ ] Desktop UI, candidate: no Guide, Transcript, Notes, scorecard or diagnostics entry; the strip reads "{role} at {organisation}"; the "Checks on" chip opens its explanation; no tutoring wording appears anywhere in the call or the mini window.
- [ ] Desktop UI, candidate: ending the interview shows the closing card in place of the stage.
- [ ] Desktop UI, tutoring: the invite control is present for open tutoring and absent for every interview seat.
- [ ] Desktop UI: each moved dialog has the dialog role, keeps focus inside, closes on Escape and returns focus (extend the existing dialog checks).
- [ ] Desktop UI: the mini call window shows interview wording for an interview call, and its buttons are at least 44 pixels at 390×844.
- [ ] Vitest: the wording the mini window takes from the call kind has a table test beside `callKinds.test.ts`; the role-to-panels table test stays green.
- [ ] `vue-tsc -b --noEmit`, `npm test` and `npm run test:desktop-ui` pass.
