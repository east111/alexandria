# 08 Platform test record and PR 1 docs

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 01, 02, 03, 04, 05, 06, 07

Spec: Decisions 1, 2.

## What to build

- Add a platform test record to `docs/plugins.md`: one row per built-in, one column per platform, each cell the date and kind of test (device, emulator, browser engine) or "not tested". Record what exists now honestly.
- Run Music Reviews and Music Instrument Trainer on the iOS Simulator and Android Emulator (permission prompt, layout, recording start). Record the results.
- Doc edits approved by the owner: `docs/plugins.md` (scope, install on use, built-ins table, 3D Model Explorer and Workout Assist rows, remove "profile setup installs the editors"), `demo-world/content/README.md`, plugin READMEs, the stale `music-reviews/screenshots/timeline.svg`, the `PluginScope` doc comment in `domain/plugin.rs`, and `src-tauri/src/AGENTS.md` (release builds no longer install plugins).

## Acceptance criteria

- [ ] `scripts/check-docs.sh` passes.
- [ ] Platform record present; no cell claims a test that did not happen.
- [ ] Emulator results for both Music plugins in the ticket notes.

## Pointers

`docs/plugins.md`, `demo-world/content/README.md`, `plugins/builtin/*/README.md`, `src-tauri/src/domain/plugin.rs`, `src-tauri/src/AGENTS.md`.

## Notes

2026-12-03: from the port onto main, also fix: `docs/plugins.md:76` (only MCQ installs at startup; every built-in is announced to the catalog; others install on enrolment or first use), rows for `model-explorer` and `language-lab` in the built-ins table, and the demo-world README sentence saying profile setup imports the bundled plugins. Language Lab's settings (speech-pack download) appear only once it is installed; say so in its README.
