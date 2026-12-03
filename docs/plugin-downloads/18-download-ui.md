# 18 Download states in the app

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 12, 16, 17

Spec: Decisions 10, 12, 13.

## What to build

- Build the mocked states: enrolment dialog shows download size; on mobile data over 20 MB waits for Wi-Fi with "Download now"; downloading progress; needs a connection; needs space; update arriving; practice-only on an old screen.
- Strings in all nine locales. Check light/dark, phone/desktop.

## Acceptance criteria

- [ ] vitest for each state's rendering and the Wi-Fi gate threshold.
- [ ] Screenshots against the signed-off mocks in the notes.
- [ ] vue-tsc, i18n parity pass.

## Pointers

Mocks from ticket 12, `PluginHost.vue`, enrolment dialog.
