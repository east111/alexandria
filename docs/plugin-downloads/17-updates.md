# 17 Updates swap when verified

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 15

Spec: Decision 11.

## What to build

- When a new app version ships a new screen for an installed plugin, the old screen keeps working while the new files download. The swap happens at once after every file verifies.
- A graded activity on an old screen runs as practice: grading works, no credential is issued, and the learner is told why.

## Acceptance criteria

- [x] Test: during a partial update the old screen is served; after verification the new one is.
- [x] Test: a grade on an old screen issues no credential.
- [x] fmt, clippy pass.

## Pointers

Ticket 14 store, credential issue path in `src-tauri/src/commands/plugins.rs`.

## Notes

### 2026-12-03

Built:

- Each downloaded built-in screen gets a `.screen` marker holding the digest of the files it was installed from. `registry::screen_state` reports Current, Old (a whole earlier build's screen, or an install under an earlier build's manifest) or Missing.
- Startup no longer drops an earlier version whose update is not downloaded: it stays installed and keeps serving, with no install failure recorded. A screen with the same manifest keeps its files until this build's are all in the store (ticket 15).
- Opening an activity (`plugin_ensure_installed`) on an Old screen starts a background download of this build's screen. `registry::apply_screen_update` swaps only after every file has verified: it installs or refreshes the current version and removes earlier versions in one step. One download per plugin runs at a time.
- Grading on an Old screen runs this build's embedded grader (an earlier manifest's grader is no longer in the binary), stores the submission and issues no credential. The result carries `practice: "screen_updating"`; `PluginHost` shows why and announces no credential change. Strings in all nine locales.
- Tests: partial update keeps the earlier screen and the last verified file swaps it; an earlier version survives a new build's startup with nothing downloaded and is replaced once downloaded; a grade on an Old screen is practice and blocked from issuing; `PluginHost` shows the practice notice.

Deviations:

- The swap writes the verified files into the plugin's directory one after another rather than renaming a directory; every file is already local, so the window is milliseconds.
- Updates start when an activity using the plugin opens, not at startup: the startup install pass is synchronous and downloads nothing.
- Installs from before this ticket have no marker and count as Old once, which downloads (or links from the store) this build's screen the next time they open.
