# One lobby for the interviewer, the panel seat and the candidate

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/interviews-visual-pass-spec.md
Blocked by: docs/interviews-visual-pass/02-call-shell-interviewer-and-panel.md

Spec: Implementation Decisions → Lobby; Lists and the candidate's Interviews page (loading and not-found on the session page); Further Notes (build order step 3, lobby half); Testing Decisions → Desktop UI suite, Vitest.

## What to build

One **lobby** replaces the interviewer's and panel seat's preparation screen (`pages/interviews/Session.vue` before the call) and the candidate's waiting room (`pages/interviews/CandidateRoom.vue`). Who answers the consent choices does not change here; that is ticket 07.

- **Layout.** Desktop: two columns up to 1200 pixels: preview, microphone and camera toggles and device selects on one side; who, when, how long, status, choices and the primary button on the other. Phone: preview first, then heading, status and choices, with the primary button pinned above the bottom inset.
- **Preview and meter.** The camera preview and a live microphone meter start only after the person acts on the lobby, never on page load. Microphone and camera can be switched on or off on the preview, and the chosen devices and on/off state pass into the call.
- **Devices on every platform.** Desktop: Camera, Microphone and Speaker selects and "Test sound". Phone: a Devices row opening a sheet with the same choices, using the existing device picker's lists (phones get a device list too).
- **Permission states.** Refused (an explanation naming the setting, "Open settings", "Join with audio only"), no device found, device busy.
- **Interviewer and panel seat.** The heading says who, when and how long. Start says why it is waiting. A "Prepare" section under the lobby holds the criteria and follow-up editor, the candidate's shared skills and the integrity note; a panel seat also shows the organisation's brief. Consent becomes one row per participant with status chips.
- **Candidate.** One status line ("Waiting for the panel", "The panel is ready for you"). The integrity-check choice is a compact card where "Don't run it" is as easy as "Run it". **Auto-join**: a per-interview switch, off by default; when on, the lobby joins as soon as the panel opens the room, with the preview's current state, and only once the candidate's choices are answered.
- **States.** The session page gets a loading skeleton and a not-found state with a way back; a panel seat's back returns to the previous page.
- If the preview or meter needs new Tauri commands, register them and keep `npm run check:tauri-commands` green. New strings into the English catalogs; targets 44 pixels.
- Propose matching edits to interview-assistant.md (user flow, routes) and wait for the owner's go-ahead.

## Acceptance criteria

- [ ] Desktop UI (call fixture, with a fake preview and meter), interviewer and candidate, light and dark, at 390×844, 360×800 and 1440×900: the primary button's box lies inside the viewport on a phone without scrolling; on desktop the two columns sit side by side.
- [ ] Desktop UI: the refused, no-device and busy states each render their own message, and the refused state offers "Open settings" and "Join with audio only".
- [ ] Desktop UI: loading the lobby starts no preview until the person acts (the fixture records no preview request on load).
- [ ] Desktop UI: the session page's not-found state shows a way back.
- [ ] Vitest, `CandidateRoom.test.ts`: auto-join is off by default; with it on, the lobby joins when the room opens, using the toggles' current state; it does not join while the choices are unanswered. Existing cases stay green.
- [ ] Vitest, `Session.test.ts`: Start shows its waiting reason, and the Prepare section sits after the primary button; existing cases stay green.
- [ ] `vue-tsc -b --noEmit`, `npm test`, `npm run test:desktop-ui` and, if commands changed, `npm run check:tauri-commands`, `cargo fmt --check`, `cargo clippy -- -D warnings` and the iOS `cargo check` with `--features tutoring-video-ios` pass.
