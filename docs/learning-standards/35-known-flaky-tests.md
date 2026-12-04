# Known flaky tests

Triage: ready-for-agent
Type: task
Repos: alexandria, alexandria-cloud
Part of: docs/learning-standards-spec.md

Not a spec section. These tests failed intermittently while the learning standards work was built and merged, in local full runs or in CI, and passed when run alone or on a rerun. None was caused by that work. Reruns hide them and cost CI time; a hang costs a whole job.

## What to build

For each test: reproduce it, find the cause, and fix the test or the code under it. A test that cannot be made reliable is marked ignored with a dated reason in its own file and listed in this ticket's Notes. Retries are not a fix. A failure that turns out to be a real bug is fixed in the code, not the test.

| Test | Where | Seen |
|---|---|---|
| `timed_out_batch_is_reconciled_without_rebuild_or_resubmission` | `src-tauri/src/cardano/username_anchor.rs` (tests module, fake chain with a stalled submit) | Failed once in a full `--lib` run, passes alone |
| Content fetch test (name not recorded) | Likely `src-tauri/src/content_store/http.rs` (one-shot local server tests) or `content_store/fetch.rs` | Failed intermittently in a full `--lib` run, passes alone |
| Status list test against a local address (name not recorded) | Likely `src-tauri/src/credentials/status_list.rs` (`pending_lists_are_put_to_their_host_as_signed_credentials` binds `127.0.0.1:0`; `a_host_that_refuses_leaves_the_list_pending` assumes nothing listens on `127.0.0.1:9`) or the fake Cloud in `credentials/collect.rs` | Failed intermittently in a full `--lib` run, passes alone |
| `a 1,500-skill atlas pans without a main-thread task over 50 ms` and `a 1,500-skill Web view pans and zooms without a main-thread task over 50 ms` | `tests/desktop-ui/atlas-performance.spec.ts` (`performance` project) | Desktop UI job: failed with its retry on the learning standards and assessment hardening pull requests and on two others the same week (longest task 70 to 77 ms against the 50 ms budget) |
| `a_pushed_list_is_served_at_the_url_the_credential_names` | `alexandria-cloud` `tests/status_lists.rs` | Fails when the test database is reused from an earlier run |
| `a_slow_leave_never_ends_the_media_of_the_call_that_follows` | `src-tauri/src/tutoring/manager_tests.rs` | About 2% of runs under parallel load, with "media session is closing"; can hang until the job's timeout |

- **Unnamed tests first.** Run the full `cargo test -p alexandria-node --lib` repeatedly (at least 20 runs, default thread count) and record the exact names of the content fetch and status list failures here before changing anything.
- **Local addresses.** A test that needs "nothing listens here" binds a port, reads its number and closes it, or uses an address that cannot route, instead of assuming a fixed port is free.
- **Atlas budget.** The budget already measures main-thread CPU time from a Chromium trace. Find what produces the long task on a loaded runner (first paint of the scale scenario, a garbage collection, trace start-up) and either remove that work from the measured gesture or measure only the gesture's own tasks. Do not raise the budget without the owner's agreement.
- **Cloud on a reused database.** The test must own its data: a fresh issuer key per run, or cleanup of its rows before it starts, so a second run against the same database passes.
- **Tutoring hang.** Find why a leave that finishes after the next call starts can close the next call's media session. The fix belongs in the call manager if the race is real; the test must also fail within a bounded time instead of hanging (a timeout around each await on the media session).

## Acceptance criteria

- [ ] The two unnamed app tests are named in the table above.
- [ ] Each app test in the table passes 50 consecutive full-suite runs locally (`--lib` for Rust; `--repeat-each=20` for the atlas checks in the `performance` project), or is ignored with a dated reason and listed in Notes.
- [ ] The Cloud test passes twice in a row against the same database.
- [ ] The tutoring test can no longer hang a CI job: it fails within a bounded time if the race recurs.
- [ ] fmt, clippy and the full suites pass.

## Pointers

- CI: the `check` (Lint & Test) and `desktop-ui` jobs in `.github/workflows/ci.yml`; `playwright.config.ts` (CI uses two workers and one retry; the `performance` project runs alone after the browser projects).
- Cloud tests run against Postgres: `tests/common/` builds the state, and its `require_db!` skips a test with no database outside CI.

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions. The names of the content fetch and status list tests were not recorded when they failed; the "Likely" locations are guesses from the modules that start local servers.
- Also seen, not asked for here: `alexandria-cloud` `tests/idempotency.rs` `concurrent_writes_of_a_secret_do_not_collide` failed once under load and passed on rerun. Add it if it shows up again.
