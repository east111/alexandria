# Start the first lesson before the whole package is extracted

Triage: done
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

- [x] Host-seam test: with a fixture archive whose launch file comes last in archive order, the launch opens before the last file is written.
- [x] Host-seam test: a request for a file not yet written waits and is answered once it lands; a request for a path outside the archive is 404 without waiting; a file that never lands is 404 after the limit.
- [x] Host-seam test: stopping during extraction leaves the package not extracted, and the next launch extracts it again and plays.
- [x] Host-seam test: two simultaneous launches of one package run one extraction.
- [x] The known-deviation lines in `docs/learning-standards-conformance.md` and tickets 03 and 04 are updated (propose the edit; wait for the owner's go-ahead per AGENTS.md).
- [x] fmt, clippy and the existing package and serving tests pass.

## Pointers

- `src-tauri/src/packages/mod.rs` (`ensure_extracted`), `src-tauri/src/packages/cache.rs` (scratch directory and rename into place).
- `crates/alexandria-studio/src/package/archive.rs` (`extract_package`; it writes files in archive order today and checks every name before the first write).
- `src-tauri/src/package_serving/handler.rs` (the scheme handler) and `launches.rs` (open launch prefixes).
- Tests: `src-tauri/src/packages/tests.rs`, `src-tauri/src/package_serving/tests.rs`.

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions.
- A manifest's `<file>` lists are not used to choose what comes first: real packages list them unreliably. The launch file's directory is the heuristic.
- 2026-12-04: the backend is built. The player's view of "the rest is still unpacking" is awaiting mock sign-off (UI rule), so the ticket stays open.
  - **Extraction order.** A new `Extractor` in the shared crate reads the whole central directory and checks every name before writing. Then it writes in an order the caller can set (`put_first`): the launch file, then its folder and below, then the rest, each group in archive order. Each file goes to a scratch name `.alexandria-<n>.part` beside it and is renamed into place, and a stop flag is checked between chunks. `extract_package` is the same thing in one call.
  - **Shared extraction.** The host keeps one extraction per package directory (`packages/extraction.rs`). It runs on a blocking thread and outlives the caller. Every caller joins it and gets its progress.
  - `ensure_launchable` returns once the first lesson's launch file has landed. `open_launch` uses it, and the launch keeps a handle to the extraction. `ensure_extracted` still waits for the whole package.
  - **Waiting for files.** While a package is extracting, the scheme handler waits for a file the archive holds but has not written yet, up to `ServeLimits::extraction_wait` (30 s), then answers 404. A path the archive does not hold is 404 at once. Case is ignored, as the archive's own name check ignores it.
  - **Completion mark.** A package counts as extracted only once a sibling mark `.complete-<hash>` is written after the last file. Dropping removes the mark first.
  - **Stopping and crashes.** At profile start, a package directory without its mark is cleared, and so is a mark without its directory. Profile stop now calls `packages::stop_extractions()`, which stops every extraction between chunks, removes what it wrote and waits for it to finish. `drop_unless_open` leaves a package alone while it is still extracting.
  - Range requests, the whole-file cap, isolation and the idle drop are unchanged.
  - **Deviation.** The file put first is the launch file of the package's first lesson, from the stored description. A resumed attempt that starts elsewhere still opens at once, and the handler waits for that lesson's files as extraction reaches them. The command takes no lesson argument, because the player does not know the delivered lesson until sequencing runs.
  - **Mock.** A before/after mock (desktop and phone, light and dark) went to the owner with this build. The progress channel already keeps reporting after the launch opens; the player just does not show it yet. Owner choices are listed in the mock.
  - **Tests (host seam, `package_serving/tests.rs`).**
    - `a_launch_opens_once_its_lesson_has_landed_and_the_rest_keeps_landing` uses a fixture whose launch file is last in archive order; a test-only pace holds the extraction after its first file.
    - `a_file_not_yet_written_is_waited_for_and_a_path_outside_the_archive_is_not`.
    - `a_file_that_never_lands_is_refused_after_the_wait_limit`.
    - `stopping_during_extraction_leaves_the_package_not_extracted_and_the_next_launch_extracts_it_again`.
    - `two_launches_of_one_package_share_one_extraction` replaces the old `two_launches_opened_at_once_extract_the_package_once`.
    - In `packages/tests.rs`: `a_package_left_half_extracted_is_not_extracted_and_extracts_again`, and the profile-start test now covers the new leftovers.
    - In the crate: `an_extractor_writes_the_named_file_first_then_its_folder_then_the_rest`, `an_extractor_ignores_a_first_file_the_archive_does_not_hold`, `a_stopped_extractor_leaves_no_partly_written_file_at_its_own_path`.
  - **Red evidence.** With the handler's wait disabled, both wait tests fail (404 at once). The crate tests were written with the implementation.
  - **Checks:**
    - `cargo fmt --check` pass.
    - `cargo clippy --all-targets -- -D warnings` pass in `src-tauri`, plain and with `--features personhood-lab,dev-seeding`.
    - `cargo clippy` for `alexandria-studio` pass.
    - `cargo test --lib package` in `src-tauri`: 125 passed.
    - `cargo test -p alexandria-studio --test package_import extraction`: 11 passed.
  - **Proposed doc edits (owner's go-ahead per AGENTS.md).** The known-deviation lines in `docs/learning-standards-conformance.md` and tickets 03 and 04 would say the first lesson starts once its own files have landed, not after the whole archive.
- 2026-12-04: review follow-up. A panic while writing (or in a progress subscriber) now ends the extraction as failed and clears what it wrote, instead of leaving it registered as running, which held every later launch of the package and the profile's stop (`an_extraction_that_panics_ends_and_the_next_launch_extracts_again`: red, timed out at 20 s; green). An archive that itself holds a file named like a scratch file (`.alexandria-<n>.part`) now extracts whole: the scratch name moves on to `.alexandria-<n>-<k>.part` (`an_archive_holding_a_scratch_name_still_extracts_whole`: red, then green). For the mock: when an extraction fails after the lesson has opened, the player is not told yet; its files then answer 404. The player's failure state belongs with the progress row awaiting sign-off. The stop test drives `Extraction::stop` directly: `stop_extractions` stops every extraction in the process, which would reach other tests running in parallel.
- 2026-12-04: mock signed off; the player part is built as drawn. While the rest of the package unpacks behind an open lesson, one quiet row under the controls shows a short bar and the existing "Unpacking {done} of {total} files…" (72 px bar on a phone, 120 px from the `md` breakpoint), and goes when the last file lands. The owner also asked for a failure state: an extraction that fails after the lesson opened now sends a last progress report carrying the reason (`PackageExtractProgress.failed`, Rust and TypeScript), and the player stops the lesson with its existing error card and a new string, `learn.package.unpackFailed` ("The rest of this package could not be unpacked, so the lesson stopped: {error}"), translated in all nine locales. A stop (the profile closing) sends no failure. Tests: `an_extraction_that_fails_after_the_launch_opened_says_why_in_its_last_report` (host seam; before the change no report could carry a failure), and two player checks in `package-player.spec.ts` (the row appears, then goes; a failure shows the error and removes the lesson frame), Chromium and WebKit. The conformance and ticket 03/04 edits stay proposals awaiting the owner's go-ahead.

