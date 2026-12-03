# 17 Updates swap when verified

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 15

Spec: Decision 11.

## What to build

- When a new app version ships a new screen for an installed plugin, the old screen keeps working while the new files download. The swap happens at once after every file verifies.
- A graded activity on an old screen runs as practice: grading works, no credential is issued, and the learner is told why.

## Acceptance criteria

- [ ] Test: during a partial update the old screen is served; after verification the new one is.
- [ ] Test: a grade on an old screen issues no credential.
- [ ] fmt, clippy pass.

## Pointers

Ticket 14 store, credential issue path in `src-tauri/src/commands/plugins.rs`.
