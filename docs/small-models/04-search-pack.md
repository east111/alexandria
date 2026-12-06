# One pack registry for speech and search, and the search pack

Triage: done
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

- [x] Registry tests at the command boundary: missing, truncated, wrong-hash and wrong-revision packs report a non-ready state; a failed download leaves no files; every registry address is pinned to an immutable revision.
- [x] The existing speech pack tests pass unchanged (size or digest mismatch fails closed, failed download leaves nothing, pinned revisions).
- [x] Removing the pack in Settings deletes its files and the state reads absent.
- [x] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit`, `npm run check:tauri-commands`, and `cargo check` for iOS with `--features tutoring-video-ios` pass.

## Pointers

- `src-tauri/src/speech/registry.rs`, `src-tauri/src/speech/mod.rs`, `src-tauri/src/commands/speech.rs`; `src-tauri/src/net.rs` (metered detection).

## Notes

- 2026-12-05: ticket written with the spec.

### 2026-12-06 implementation and verification

- `5f4c6229` adds the two approved files from [the spike](03-search-model-spike.md) to the device-wide registry. The pack downloads 135,137,323 bytes and installs its MIT notice. Settings shows 135.1 MB, requests separate consent on metered data, and offers cancellation, repair and removal. System settings and the speech-pack settings view both expose these controls in all nine languages.
- `5f1d7c19` shares staged directory publication and cleanup with speech. Speech keeps its language IDs, model directories, file names and shared downloads. Search verifies the stored revision, exact sizes and SHA-256 before reporting ready.
- Tiny local fixtures cover a truncated and an incorrect second file, a stalled transfer interrupted by cancel or remove, concurrent install refusal, retry, recovery after interruption, and a refused metered request. The Tauri command test checks absent, damaged, wrong revision, ready and removal through managed application state. The speech failure fixture first reproduced an empty model directory left on disk, then passed with directory staging.
- Chromium and WebKit passed all six Settings tests at 360 × 800 and 1280 × 800 in light mode and 390 × 844 in dark mode. The tests declined metered data, consented on retry, removed the pack and checked that Download returned. The full Vitest suite passed 1,223 tests. Strict Vue typechecking, command registration, locale parity and raw-text checks passed.
- On macOS, `cargo test -p alexandria-node --features personhood-lab,dev-seeding --lib -- model_packs:: commands::search_pack:: speech:: --test-threads=2` passed 32 tests. Seven existing network, model and calibration tests retained their ignore markers. `cargo fmt --all --check`, `cargo clippy -p alexandria-node --all-targets --features personhood-lab,dev-seeding -- -D warnings` and `cargo check -p alexandria-node --target aarch64-apple-ios --features tutoring-video-ios` passed.
- Physical-phone performance, battery and thermal measurements remain a pre-rollout gate under ticket 08.
