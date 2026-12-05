# One pack registry for speech and search, and the search pack

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/03-search-model-spike.md

Spec: (a) On-device search → Pack; Testing Decisions → Rust tests in the app (pack registry).

## What to build

- Generalise the speech-pack registry so a pack is "a named set of files at a pinned revision with exact sizes and hashes", used by speech and search alike. Speech packs keep their ids, files and on-disk layout.
- Add the search pack from the spike report (checkpoint, revision, files, sizes, hashes).
- Download: a file with the wrong size or hash is rejected, and a failed or cancelled download leaves nothing behind. On a metered connection the download does not start without the person's choice. The pack is not in the installer.
- Commands to report the search pack's state (absent, downloading, ready, damaged, wrong revision) and size, download it and remove it. Settings lists it with its size and a Remove action, beside the speech packs. New strings go into all nine locale catalogues.

## Acceptance criteria

- [ ] Registry tests at the command boundary: missing, truncated, wrong-hash and wrong-revision packs report a non-ready state; a failed download leaves no files; every registry address is pinned to an immutable revision.
- [ ] The existing speech pack tests pass unchanged (size or digest mismatch fails closed, failed download leaves nothing, pinned revisions).
- [ ] Removing the pack in Settings deletes its files and the state reads absent.
- [ ] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit`, `npm run check:tauri-commands`, and `cargo check` for iOS with `--features tutoring-video-ios` pass.

## Pointers

- `src-tauri/src/speech/registry.rs`, `src-tauri/src/speech/mod.rs`, `src-tauri/src/commands/speech.rs`; `src-tauri/src/net.rs` (metered detection).

## Notes

- 2026-12-05: ticket written with the spec.
