# Known flaky tests

Triage: needs-info
Type: task
Repos: alexandria, alexandria-cloud
Part of: docs/learning-standards-spec.md

Not a spec section. These tests failed intermittently while the learning standards work was built and merged, in local full runs or in CI, and passed when run alone or on a rerun. None was caused by that work. Reruns hide them and cost CI time; a hang costs a whole job.

## What to build

For each test: reproduce it, find the cause, and fix the test or the code under it. A test that cannot be made reliable is marked ignored with a dated reason in its own file and listed in this ticket's Notes. Retries are not a fix. A failure that turns out to be a real bug is fixed in the code, not the test.

| Test | Where | Seen |
|---|---|---|
| `timed_out_batch_is_reconciled_without_rebuild_or_resubmission` | `src-tauri/src/cardano/username_anchor.rs` (tests module, fake chain with a stalled submit) | Failed once in a full `--lib` run, passes alone |
| `content_store::fetch::tests::bounded_unretained_fetch_stops_oversized_peer_blob` and `retained_fetch_stops_oversized_peer_blob_and_retains_nothing` (named 2026-12-04) | `src-tauri/src/content_store/fetch.rs` (two local iroh nodes, peer fetch over loopback) | Failed intermittently in a full `--lib` run, passes alone; named: both failed together with `Err(Timeout)` in a loaded full run |
| `credentials::collect::tests::fetching_the_same_credential_twice_stores_it_once` (named 2026-12-04) | `src-tauri/src/credentials/collect.rs` (the fake Cloud) | Failed intermittently in a full `--lib` run, passes alone; named: "error sending request" to the fake Cloud in a loaded full run |
| `a 1,500-skill atlas pans without a main-thread task over 50 ms` and `a 1,500-skill Web view pans and zooms without a main-thread task over 50 ms` | `tests/desktop-ui/atlas-performance.spec.ts` (`performance` project) | Desktop UI job: failed with its retry on the learning standards and assessment hardening pull requests and on two others the same week (longest task 70 to 77 ms against the 50 ms budget) |
| `a_pushed_list_is_served_at_the_url_the_credential_names` | `alexandria-cloud` `tests/status_lists.rs` | Fails when the test database is reused from an earlier run |
| `a_slow_leave_never_ends_the_media_of_the_call_that_follows` | `src-tauri/src/tutoring/manager_tests.rs` | About 2% of runs under parallel load, with "media session is closing"; can hang until the job's timeout |

- **Unnamed tests first.** Run the full `cargo test -p alexandria-node --lib` repeatedly (at least 20 runs, default thread count) and record the exact names of the content fetch and status list failures here before changing anything.
- **Local addresses.** A test that needs "nothing listens here" binds a port, reads its number and closes it, or uses an address that cannot route, instead of assuming a fixed port is free.
- **Atlas budget.** The budget already measures main-thread CPU time from a Chromium trace. Find what produces the long task on a loaded runner (first paint of the scale scenario, a garbage collection, trace start-up) and either remove that work from the measured gesture or measure only the gesture's own tasks. Do not raise the budget without the owner's agreement.
- **Cloud on a reused database.** The test must own its data: a fresh issuer key per run, or cleanup of its rows before it starts, so a second run against the same database passes.
- **Tutoring hang.** Find why a leave that finishes after the next call starts can close the next call's media session. The fix belongs in the call manager if the race is real; the test must also fail within a bounded time instead of hanging (a timeout around each await on the media session).

## Acceptance criteria

- [x] The two unnamed app tests are named in the table above.
- [ ] Each app test in the table passes 50 consecutive full-suite runs locally (`--lib` for Rust; `--repeat-each=20` for the atlas checks in the `performance` project), or is ignored with a dated reason and listed in Notes.
- [ ] The Cloud test passes twice in a row against the same database.
- [x] The tutoring test can no longer hang a CI job: it fails within a bounded time if the race recurs.
- [ ] fmt, clippy and the full suites pass.

## Pointers

- CI: the `check` (Lint & Test) and `desktop-ui` jobs in `.github/workflows/ci.yml`; `playwright.config.ts` (CI uses two workers and one retry; the `performance` project runs alone after the browser projects).
- Cloud tests run against Postgres: `tests/common/` builds the state, and its `require_db!` skips a test with no database outside CI.

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions. The names of the content fetch and status list tests were not recorded when they failed; the "Likely" locations are guesses from the modules that start local servers.
- Also seen, not asked for here: `alexandria-cloud` `tests/idempotency.rs` `concurrent_writes_of_a_secret_do_not_collide` failed once under load and passed on rerun. Add it if it shows up again.
- 2026-12-04: built (app only; the Cloud row is open, see below). Triage `needs-info`: three criteria stay open (50 full runs per test, the Cloud test, and the Rust full suite with the video features, which builds only in CI).
  - **Tutoring (`a_slow_leave_never_ends_the_media_of_the_call_that_follows`): a real race, fixed in the call manager.** A leave's cleanup task called `SessionTasks::shutdown()` (close, then wait for every task). Started late on a busy runtime, it ran after the next call had opened, closed that call's task set and so its media session ("media session is closing"). `SessionTasks` now counts sessions: `close()` returns the session it closed, and the cleanup runs `drain(closed)`, which stops waiting as soon as another session opens and never closes it. The hang was in the test: the leave future was created and not polled while the next join ran, and it held its place in the call's lock queue, so the join waited forever. The test now drives the leave until the call has stopped admitting work, and bounds every await on the media session with a 20 s timeout. Red: `a_late_drain_never_closes_or_waits_on_the_session_opened_after_it` fails against the old close-then-wait cleanup, and `a_drain_still_waiting_when_the_next_session_opens_returns_and_leaves_it_open` times out when opening a session does not wake a waiting drain; `a_drain_finishes_once_the_slow_task_of_its_session_has` covers the ordinary path. Green: the test passed 100 of 100 runs under parallel load after the fix (it hung about 1 in 50 before).
  - **Status list (`a_host_that_refuses_leaves_the_list_pending`):** assumed nothing listens on `127.0.0.1:9`; it now binds a port, reads its number and closes it. The full `--lib` failure was not reproduced (100 serial and 120 parallel runs of the module, no failure), so the name in the table stays a guess.
  - **Content fetch (`content_store::http` tests):** the "nothing listens" addresses on port 1 are replaced the same way, and the one-shot server now reads the whole request head before answering (closing with request bytes unread can reset the connection before the client reads the response). Not reproduced; forcing a partial read did not fail it on macOS, so this is a likely cause, not a confirmed one.
  - **Username anchor (`timed_out_batch_is_reconciled_without_rebuild_or_resubmission`):** the fake chain's `SHORT_LIMITS` total deadline was 300 ms, close to an ordinary request's time on a loaded machine, so a request the test expects to succeed could time out. Raised to 1,500 ms; the stalled submit still times out. Not reproduced locally.
  - **Atlas budget:** the budget is unchanged at 50 ms. Tasks that run a script with no source address (the test driver evaluating in the page, about 50 per gesture) no longer count; their longest CPU time is reported as an annotation beside the app's. Locally the app's longest task is 3 to 5 ms and the driver's up to 10 ms; whether the 70 to 77 ms task in CI was the driver's needs a CI run, and the new annotation answers it. 40 of 40 (`--repeat-each=20`) and then 10 of 10 passed.
  - **Unnamed tests:** the full `cargo test -p alexandria-node --lib` (default threads) ran repeatedly from a binary built before these changes: no failure in the runs completed (each takes 10 to 14 minutes here, so 50 consecutive full runs per test is not feasible locally). The two names stay unrecorded.
  - **Cloud row (open):** `a_pushed_list_is_served_at_the_url_the_credential_names` signs with a fixed issuer key (`[101; 32]`), so a second run against the same database meets the rows of the first. `uploads_past_the_burst_are_refused_while_reads_continue` in the same file fails the same way (fixed key `[106; 32]`). Fix: a fresh random issuer key per run in each test. Not built: this build had no Cloud worktree for this ticket.
  - **Checks** (commit 20008d1c and the review follow-up): `cargo fmt --all -- --check`; `cargo clippy --workspace --exclude moq-media --exclude live --all-targets -- -D warnings`, and again with `--features personhood-lab,dev-seeding` (the video crates need the CI's static ffmpeg); `npx vue-tsc -b --noEmit`; the `performance` project: all pass. `cargo test --workspace` (without the video crates) under heavy load: all pass but the four tests named below. The repeated full `--lib` runs (default threads, from a binary built before these changes) passed every run completed.
  - **Names (later the same day).** A full workspace run under heavy load (beside the repeated `--lib` runs and the desktop UI suite) failed four tests, which names the two rows above. `credentials::collect` `fetching_the_same_credential_twice_stores_it_once`: "error sending request" to the fake Cloud, which read the request once and closed; the fake Cloud now reads the whole request head before answering and keeps accepting after a failed accept (the same likely cause as the content fetch one-shot server; not confirmed). `content_store::fetch` `bounded_unretained_fetch_stops_oversized_peer_blob` and `retained_fetch_stops_oversized_peer_blob_and_retains_nothing`: `Err(Timeout)`, the 30 s fetch deadline, between two iroh nodes on loopback; and `plugins::sharing` `a_stored_plugin_file_is_offered_and_served_unless_refused` (not in the table; the same peer fetch, `NotFound` when it fails). Cause not found: the peer fetch is real QUIC between two endpoints built with the n0 preset (relays and DNS discovery on), and the earlier "Likely" guess at `content_store/http.rs` was not where these failed. Not fixed and not ignored; the next step is a run with iroh's connection logs on, or test endpoints without relays.

