# 12 Download screen mocks

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: none

Spec: Decisions 10–13.

## What to build

- Mocks (desktop and phone, light and dark) for: enrolment dialog with download size; waiting for Wi-Fi with "Download now"; downloading; needs a connection; needs space; update arriving (old screen still in use); graded activity on an old screen (practice only).
- Owner signs off before ticket 18 starts. HITL.

## Acceptance criteria

- [x] Mocks shown to the owner; sign-off noted here with any changes asked for.

## Pointers

Existing enrolment dialog and `PluginHost.vue` states.

## Notes

2026-12-03: owner signed off the mocks as drawn: enrolment dialog with per-activity and total size; mobile-data gate over 20 MB with "Enrol, download on Wi-Fi" (primary) and "Download now"; in-activity states downloading, waiting for Wi-Fi, connect to the internet, not enough space (exact extra bytes, "Try again"); quiet banner while an update downloads (no mobile-data prompt for updates); warning-coloured "Practice only" banner on a graded activity whose update has not finished. The Wi-Fi gate applies to the whole course download at enrolment and to each activity's own size inside the activity.
