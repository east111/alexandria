# Start the first lesson before the whole package is extracted

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/learning-standards-spec.md

Spec: Serving performance, third bullet ("the first lesson can start once its own files are extracted"). Recorded as a known deviation in tickets 03 and 04 and in the conformance statement.

## What to build

Today a launch waits until `ensure_extracted` has written every file of the archive. A large package with video keeps the learner on the loading state for the whole extraction, even though the lesson they open needs a few files.

- Extraction writes the launching lesson's launch file first, then the other files in the launch file's directory and below it, then the rest of the archive in archive order. The archive's central directory is read before anything is written, so the full file list is known from the start.
- The launch opens as soon as the launch file has landed. The player keeps showing extraction progress until the whole archive is done.
- While a package is still extracting, the scheme handler waits for a requested file that is in the archive but not yet written, up to a fixed limit (start at 30 s), then answers 404. A path that is not in the archive answers 404 at once, as today.
- Each file lands under a scratch name and is renamed into place, so the handler never serves a partly written file. The whole package is marked complete only when the last file lands; a package left half extracted when the app stops is treated as not extracted and starts again from the archive.
- Two launches of one package share one extraction (today both run and one result is kept).
- Range requests, the whole-file cap, the isolation rules and the 14-day idle drop are unchanged.

## Acceptance criteria

- [ ] Host-seam test: with a fixture archive whose launch file comes last in archive order, the launch opens before the last file is written.
- [ ] Host-seam test: a request for a file not yet written waits and is answered once it lands; a request for a path outside the archive is 404 without waiting; a file that never lands is 404 after the limit.
- [ ] Host-seam test: stopping during extraction leaves the package not extracted, and the next launch extracts it again and plays.
- [ ] Host-seam test: two simultaneous launches of one package run one extraction.
- [ ] The known-deviation lines in `docs/learning-standards-conformance.md` and tickets 03 and 04 are updated (propose the edit; wait for the owner's go-ahead per AGENTS.md).
- [ ] fmt, clippy and the existing package and serving tests pass.

## Pointers

- `src-tauri/src/packages/mod.rs` (`ensure_extracted`), `src-tauri/src/packages/cache.rs` (scratch directory and rename into place).
- `crates/alexandria-studio/src/package/archive.rs` (`extract_package`; it writes files in archive order today and checks every name before the first write).
- `src-tauri/src/package_serving/handler.rs` (the scheme handler) and `launches.rs` (open launch prefixes).
- Tests: `src-tauri/src/packages/tests.rs`, `src-tauri/src/package_serving/tests.rs`.

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions.
- A manifest's `<file>` lists are not used to choose what comes first: real packages list them unreliably. The launch file's directory is the heuristic.
