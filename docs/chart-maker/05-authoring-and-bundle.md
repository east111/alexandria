# 05 Authoring, manifest and showcase lesson

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/chart-maker-spec.md
Blocked by: 03, 04

## What to build

- `manifest.json`: `"scope": "course"`, all five platforms, kinds interactive + graded, authoring editor, the grader CID.
- Author editor: starting functions, axis ranges, challenge target (with live preview), mode lock.
- Register in `src-tauri/src/plugins/builtins.rs` like the other built-ins (the existing tests for scope and platforms must pass).
- Add an explorer lesson and a match-the-graph lesson to the showcase course in `demo-world/content`.

## Acceptance criteria

- [ ] Rust tests: the builtin tests pass with Chart Maker included; grading a correct and a wrong answer through the plugin grade path.
- [ ] Author editor vitest: settings round-trip into the element's config.
- [ ] fmt, clippy, vue-tsc, vitest pass.
