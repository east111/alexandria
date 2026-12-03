# 15 Screens leave the binary

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 14

Spec: Decisions 1, 3.

## What to build

- `builtins.rs` embeds only MCQ (whole) and the built-in graders and manifests. Installing a course plugin fetches its screen through ticket 14.
- Every caller of `find_bundle_by_cid` that assumed embedded screens is updated.
- Measure and record the release binary size before and after.

## Acceptance criteria

- [ ] Test: installing an editor on a fresh profile fetches its screen files and grades.
- [ ] grep: no `include_bytes!` of a non-MCQ `ui/` file.
- [ ] Binary size before/after in the notes.
- [ ] fmt, clippy, full `cargo test --lib` pass.

## Pointers

`src-tauri/src/plugins/builtins.rs`, callers listed in `src-tauri/src/commands/plugins.rs`, `assessment/hosted/mod.rs`, `commands/hosted_attempt.rs`, `commands/catalog.rs`.
