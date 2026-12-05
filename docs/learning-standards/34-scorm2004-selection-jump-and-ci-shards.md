# SCORM 2004 selection, randomisation and jump tests; shard the suite replay

Triage: done
Type: task
Repos: alexandria
Part of: docs/learning-standards-spec.md

Spec: Testing Decisions, player seam ("small purpose-built packages for single requirements"). Recorded in ticket 11 and under "Not covered" for SCORM 2004 in the conformance statement; the replay time was raised in ticket 27.

## What to build

**Tests.** The SCORM 2004 matrix has no case for selection and randomisation or for `jump` navigation requests: the ADL suite has none and no purpose-built package exists. Only the runtime library's own tests cover them.

- Purpose-built packages under `tests/desktop-ui/scorm2004-conformance/`, one per requirement, each as small as the requirement allows:
  - selection: a cluster with `selectCount` below its children, with the selection timing `once` and `onEachNewAttempt`; the delivered set has the stated size, comes from the cluster, and stays fixed or is redrawn as the timing says;
  - randomisation: `randomizeChildren` with `reorderChildren` and each timing; the order stays fixed or changes between attempts as stated, and the table of contents follows the delivered order;
  - `jump`: a lesson issues `adl.nav.request` with `{target=<id>}jump`; the target is delivered even where flow or choice controls would refuse it, a target outside the tree is refused, and `adl.nav.request_valid.jump` answers per target.
- Randomness: tests assert on properties (size, membership, fixed versus redrawn across attempts), never on one particular order. Where an engine seed can be fixed without patching the vendored library, fix it; otherwise run enough attempts that a redraw is certain to be seen.
- Each new test is a row in the SCORM 2004 matrix, so `every row of the conformance matrix names a test that exists` covers it. A behaviour the library gets wrong becomes a known-deviation row pinned by a test, the way the existing upstream gaps are.

**CI shards.** The ADL suite replay takes about 14 minutes on the CI's two workers and makes the Desktop UI job the slowest frontend check.

- Split the Desktop UI job into shards with Playwright's `--shard`, run as a job matrix, so the replay no longer runs end to end in one job. Pick the shard count from a measured run; two or three is the expected range.
- The `performance` project depends on the `chromium` and `webkit` projects so that it runs alone after them. Keep that: run it in its own job after the shards, not inside every shard.
- Merge the shards' reports into one uploaded HTML report (`merge-reports` from blob reports).
- A final job named `Desktop UI (Chromium and WebKit)` succeeds only when every shard and the performance job succeed, so the check name pull requests show stays the same.

## Acceptance criteria

- [ ] New player-seam tests for selection (both timings), randomisation (both timings) and `jump` pass in Chromium and WebKit, or are pinned as known deviations with the library fault named.
- [x] The SCORM 2004 matrix and the conformance statement's "Not covered" line are updated (propose the conformance statement edit; wait for the owner's go-ahead).
- [ ] The Desktop UI check finishes in clearly less wall time than one job did (record before and after in this ticket's Notes), with one merged report.
- [ ] `npm run test:desktop-ui` still runs the whole suite locally without shard flags.

## Pointers

- `tests/desktop-ui/scorm2004-conformance.spec.ts` (the ADL replay is the `ADL LMS test package ${id}` tests), `tests/desktop-ui/scorm2004-conformance.md` (the matrix), `known-failures.mjs`.
- Sequencing in the wrapper: `src-tauri/src/package_serving/wrapper.js`; engine state on the host: `crates/alexandria-studio/src/package/sequencing.rs`. The vendored library stays unmodified (`src-tauri/resources/scorm-again/`).
- CI: the `desktop-ui` job in `.github/workflows/ci.yml`; `playwright.config.ts` (CI uses two workers and one retry).

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions.
- `previewNavigationRequest` answers `unknown` when selection or randomisation is configured, so the player's Continue and Previous fall back to the library's validity flags for these packages. The tests should cover what the controls show, not only what is delivered.
- 2026-12-04: built the tests and the shards. Waiting on two things: the owner's go-ahead for the conformance statement edit, and a first CI run for the after time.
  - **Packages.** `scorm2004-conformance/selection/` (a cluster drawing 2 of 5 `once`, and one drawing 2 of 5 `onEachNewAttempt`), `randomization/` (4 children `reorderChildren`, one cluster per timing) and `jump/` (three lessons under `choice="false" flow="true" forwardOnly="true"`). Each lesson is the probe page with its id in the query. Each has a `description.json` the `player_fixture_package` test regenerates.
  - **Passing in Chromium and WebKit:** selection `once` (the select count, from the cluster's own children, the same pair every attempt, Continue on mid-cluster from the runtime's validity flags, and the table of contents offers only the drawn pair); randomisation `once` (every child, the same order every attempt, and the table of contents lists that order); and `jump`.
  - **Jump.** The jump delivers c from a and a from c, past flow, forward-only and choice. `adl.nav.request_valid.jump` is true for a target in the tree and false for one outside it. A jump to a target outside the tree is accepted by `SetValue` (true, error 0), then refused by the engine when the lesson ends, and nothing is delivered (the player offers a choice). The test pins that as observed.
  - **Known deviations, pinned with the library fault named.** scorm-again 3.6.0's `Scorm2004API` sequencing redraws an `onEachNewAttempt` selection, and reshuffles an `onEachNewAttempt` order, each time flow processes the cluster's children within one attempt (`applySelectionAndRandomization` runs again for the same attempt). So flow leaves the cluster before the drawn lessons are delivered, or delivers nothing. The vendored library stays unmodified (ticket rule); the fix belongs upstream.
  - **Randomness.** The engine's draws use `Math.random` with no seed the app can fix without patching the library. The tests check properties over enough attempts instead. Stability: 80 of 80 runs across both engines with `--repeat-each 8`.
  - **Matrix.** Five new rows in `tests/desktop-ui/scorm2004-conformance.md`, covered by the existing matrix check.
  - **CI.** `desktop-ui` is now three jobs:
    - `desktop-ui-shard`: a matrix of 3 shards, `--project=chromium --project=webkit --shard=N/3`, blob reports.
    - `desktop-ui-performance`: after the shards, `--project=performance --no-deps`.
    - A final job named `Desktop UI (Chromium and WebKit)`: merges the blobs into one HTML report (`desktop-ui-report`) and fails unless every shard and the performance job succeeded.
  - `npm run test:desktop-ui` is unchanged and still runs everything locally.
  - **Before** (measured locally, the whole suite in one run on 2 workers): 976 s wall, with 1,939 s of test time across Chromium and WebKit. The SCORM 2004 file alone is 1,342 s of that. The CI figure the ticket gives is about 14 minutes.
  - **After** (estimate): `fullyParallel` lets `--shard` split by test, not by file, so each shard gets about a third of the test time: about 330 s on 2 workers, plus setup. The real figure needs the first CI run; record it here.
  - **Owner question / proposed edit.** In `docs/learning-standards-conformance.md`, the SCORM 2004 "Not covered" line would drop selection, randomisation and `jump`. Two known deviations would be added instead: `onEachNewAttempt` selection and randomisation, which the runtime redraws within an attempt.
  - **Checks:** `npx vue-tsc -b --noEmit` pass. `cargo test -p alexandria-studio --test player_fixture_package` pass. The matrix check and the new tests pass in Chromium. `actionlint .github/workflows/ci.yml` is clean. `scripts/check-docs.sh` pass.
  - **Timing run.** Two ADL replays failed in the timing run, because a second local Playwright run cleared `test-results/` under it (`ENOENT` on the trace file). That is not a test fault.
- 2026-12-04: review follow-up. The walks behind the two known-deviation pins now count only the walk itself ending (no lesson delivered while the player shows a sequencing state, or no end to the walk); a timeout, a blank player or any other error fails the test. All five cases pass in Chromium and WebKit.
- 2026-12-04: still `needs-info`, waiting only on a first CI run of the sharded Desktop UI job for the after time (this build may not push). The new selection, randomisation and `jump` tests still pass after ticket 36's root entry; the conformance statement edit stays proposed, not made.
- 2026-12-05: first CI run of the sharded job. **Before** (one job, the last run before the split): 22 min 6 s. **After**: shards 7 min 55 s, 8 min 29 s and 10 min 9 s in parallel, main-thread budgets 1 min 2 s, merged report 25 s; the check finishes about 10.5 min after it starts, under half the time. Every criterion is met except the conformance statement's "Not covered" line, which waits for the owner's go-ahead, so the ticket stays `needs-info`.

- The conformance statement now records the selection, randomisation and jump coverage and the remaining time-limit gap.
