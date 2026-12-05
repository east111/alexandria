# Device check for on-device search

Triage: ready-for-human
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/07-palette-meaning-results.md

Spec: Testing Decisions → Not automated (pack load, speed and heat on real devices).

## What to build

Needs a person with the devices. On a build of the integration branch, on macOS, Windows, Linux, an iPhone and a low-end Android phone:

- Download the pack on Wi-Fi and on a metered connection (the size is shown first; a metered download waits for a choice), then remove it in Settings.
- Search with the pack: a misspelling, a synonym, and a Hindi query for an English-named course. The "On this device" marker and the corrected-query line appear.
- Search while the pack loads and while a large catalogue indexes: typing stays instant. Note load time, indexing time, battery use and heat on the phones against the spike's figures.
- Airplane mode: search still works with the pack; without it, today's search works with no spinner or error.

## Acceptance criteria

- [ ] Each step above is recorded in Notes per device with pass or fail, and the measured figures sit beside ticket 03's.
- [ ] Any failure has its own follow-up ticket before this one is set to done.

## Notes

- 2026-12-05: ticket written with the spec.
