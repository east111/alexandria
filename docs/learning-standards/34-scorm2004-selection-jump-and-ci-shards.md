# SCORM 2004 selection, randomisation and jump tests; shard the suite replay

Triage: ready-for-agent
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
- [ ] The SCORM 2004 matrix and the conformance statement's "Not covered" line are updated (propose the conformance statement edit; wait for the owner's go-ahead).
- [ ] The Desktop UI check finishes in clearly less wall time than one job did (record before and after in this ticket's Notes), with one merged report.
- [ ] `npm run test:desktop-ui` still runs the whole suite locally without shard flags.

## Pointers

- `tests/desktop-ui/scorm2004-conformance.spec.ts` (the ADL replay is the `ADL LMS test package ${id}` tests), `tests/desktop-ui/scorm2004-conformance.md` (the matrix), `known-failures.mjs`.
- Sequencing in the wrapper: `src-tauri/src/package_serving/wrapper.js`; engine state on the host: `crates/alexandria-studio/src/package/sequencing.rs`. The vendored library stays unmodified (`src-tauri/resources/scorm-again/`).
- CI: the `desktop-ui` job in `.github/workflows/ci.yml`; `playwright.config.ts` (CI uses two workers and one retry).

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions.
- `previewNavigationRequest` answers `unknown` when selection or randomisation is configured, so the player's Continue and Previous fall back to the library's validity flags for these packages. The tests should cover what the controls show, not only what is delivered.
