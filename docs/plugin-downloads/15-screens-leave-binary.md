# 15 Screens leave the binary

Triage: done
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

- [x] Test: installing an editor on a fresh profile fetches its screen files and grades.
- [x] grep: no `include_bytes!` of a non-MCQ `ui/` file.
- [x] Binary size before/after in the notes.
- [x] fmt, clippy, full `cargo test --lib` pass.

## Pointers

`src-tauri/src/plugins/builtins.rs`, callers listed in `src-tauri/src/commands/plugins.rs`, `assessment/hosted/mod.rs`, `commands/hosted_attempt.rs`, `commands/catalog.rs`.

## Notes

### 2026-12-03

Built:

- `builtins.rs` embeds MCQ whole and, for every other built-in, only the manifest and grader. A test reads the source and fails on any `include_bytes!` of a non-MCQ `ui/` file.
- Installing a course plugin (enrolment, opening an activity, hosted attempts, dev seeds) fetches its screen files into the device store (ticket 14), then links them into the profile's plugin folder.
- At startup a new build's screen replaces the installed one only after every file is in the store; until then the old screen keeps working.
- Enrolment and catalog download sizes count screen bytes only, each distinct file once; manifests and graders ship in the binary.
- Test: a fresh profile downloads the JavaScript editor's screen, installs it and grades 1.0.

Release binary (`cargo build --release --bin alexandria-node`, macOS arm64, empty `dist/`): 136,444,032 bytes before, 96,022,832 after (−40,421,200 bytes, −29.6%).

Deviations:

- Stored files are read-only on Unix. Profiles hold hard links to them, so a write through one profile's copy would change every profile's file. Tests that fake a stale file replace it instead of writing into it.
- The binary size was measured without Tauri bundling (no `.app`), so it is the executable alone.
