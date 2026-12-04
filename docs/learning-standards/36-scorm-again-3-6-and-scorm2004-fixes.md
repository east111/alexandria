# Runtime library 3.6.0 and the app's own SCORM 2004 fixes

Triage: done
Type: task
Repos: alexandria
Part of: docs/learning-standards-spec.md

Spec: Further Notes → Runtime library ("if it falls short on sequencing, the gap is fixed upstream or in a vendored patch, not by a rewrite"); What conformance means here, SCORM 2004 row. Follows ticket 11, whose replay of the SCORM 2004 4th Edition suite pins 47 failing cases in `adl-known-failures.json`.

## What to build

A replay of the suite against `scorm-again` 3.6.0, and a review of the 47 pinned cases, found that several are not the library's fault. In order:

1. **Upgrade the vendored library from 3.5.0 to 3.6.0** by the steps in `src-tauri/resources/scorm-again/README.md` (tarball from the npm registry, integrity checked, the three files replaced, the version table and `SHA256SUMS` updated). 3.6.0 passes 18 of the 47 pinned cases.
2. **Keep a primary objective that has no identifier.** `scorm2004Sequencing.ts` drops it ("has no slot in the runtime"), so measure-based satisfaction never reaches the engine. Pass it to the engine instead. With it kept, MS-05a and MS-06 pass on 3.6.0. This corrects ticket 11's reading that such an objective has nowhere to go.
3. **Pass `flow` explicitly for every activity.** The library defaults `flow` to true when an activity has no control mode; the standard's default is false. When building the activity tree, always set `flow` (and the other control mode fields) from the manifest, using the standard's defaults where the manifest is silent, so the library's default is never used.
4. **Model the tester's button press in the replay.** CM-09aa, CM-09ba and CM-09ca fail because the replay ends the lesson before the press the suite's tester makes. Perform the press first, then end the lesson. This is a harness fix; the player is not at fault.
5. **Count the by-design cases as by design.** CO-07b, OB-03c, OB-09b, SX-11c and DDM rely on objectives or shared data that cross packages. The app keeps each package's objectives and data to itself on purpose (`objectivesGlobalToSystem` and `sharedDataGlobalToSystem` are not read). Classify them as deviations by design in the known-failures file and in the conformance statement, not as library failures.
6. **The table-of-contents root (SX-04b, CM-04b, CM-07d).** These need an entry for the root of the activity tree in the table of contents. Show the root as an entry, unless doing so offers a choice the root's own controls forbid; in that case record the three cases as deviations by design and say why in this ticket's Notes.

Then record a run in both engines and regenerate `adl-known-failures.json` with `known-failures.mjs`, updating its `WHY` and `ROW` classes (a by-design class for step 5). Each remaining pinned case still fails exactly as recorded, so a later fix or regression shows.

## Acceptance criteria

- [x] The vendored files are 3.6.0, `SHA256SUMS` checks, and the README's version table names 3.6.0 with its tag, commit and tarball integrity. No vendored file is edited.
- [x] MS-05a and MS-06 pass; a player-seam test covers a primary objective without an identifier reaching the engine.
- [x] A test shows an activity with no control mode in the manifest does not flow, whatever the library's default.
- [x] CM-09aa, CM-09ba and CM-09ca pass with the press modelled.
- [x] SX-04b, CM-04b and CM-07d pass, or are pinned as by design with the reason recorded.
- [x] `adl-known-failures.json` is regenerated from runs in Chromium and WebKit; every remaining case is pinned.
- [x] The conformance statement's SCORM 2004 counts and failure table match the new file, with the cross-package cases counted as by design, and the matrix rows in `tests/desktop-ui/scorm2004-conformance.md` agree (propose the conformance statement edit; wait for the owner's go-ahead).
- [x] `npm run test:desktop-ui`, `vue-tsc` and the Rust import tests pass.

## Pointers

- `src-tauri/resources/scorm-again/` (README: updating steps and the no-edit rule).
- `src/components/course/package/scorm2004Sequencing.ts` (`sequencingFields` builds control mode; the primary objective is dropped where `objectives.primary.id` is empty).
- `tests/desktop-ui/scorm2004-conformance.spec.ts` (the `ADL LMS test package ${id}` replay and its visit actions), `tests/desktop-ui/scorm2004-conformance/known-failures.mjs` (how to record and regenerate), `adl-known-failures.json`.
- `docs/learning-standards-conformance.md`, SCORM 2004 section (the 141 of 188 count and the failure table).

## Notes

- 2026-12-04: ticket written from the owner's answers and from a replay of the suite against 3.6.0. Ticket 34's sequencing tests and shards can land before or after this one; if after, rerun them on 3.6.0.
- 2026-12-04: steps 1 to 5 built. The vendored files are the 3.6.0 tarball's, integrity checked against the registry, `SHA256SUMS` checks and the README names the tag, commit and integrity; no vendored file is edited. `scorm2004Sequencing.ts` now gives every activity a control mode, the standard's defaults where the manifest is silent (choice and choiceExit on, flow and forwardOnly off), and keeps a primary objective without an identifier, under a blank identifier the runtime keeps in the engine but never seeds into `cmi.objectives` (so the run-time data model is unchanged). The replay presses the tester's button while the lesson is still open where the case says the press is manual (`TT` is `manualTT`), then ends the lesson. `known-failures.mjs` has a by-design class for the five cross-package cases.
- 2026-12-04: deviation: with flow off by default, a package of one lesson whose root names no control mode delivers nothing on start (CM-11, SX-08a, SX-08b regressed), and the player hides its table of contents when there is one lesson, so the learner had nothing to press. The wrapper now chooses the sole lesson when start delivers nothing and the tree has exactly one lesson; the choice still goes through the engine, which refuses it where the root forbids choice.
- 2026-12-04: tests and results. Red: on the old builder, the two new player-seam tests («a primary objective without an identifier reaches the sequencing engine, which judges the lesson by its measure», «an activity whose manifest gives no control mode does not flow, whatever the runtime's own default») and MS-05a fail; green after. The full `desktop-ui` suite in Chromium and WebKit: 829 passed, 4 skipped, the one failure the matrix check (rows not yet updated), which passes after the matrix edit. 163 of 188 suite cases pass in both engines (was 141); `adl-known-failures.json` regenerated from that run pins 25 (five by design); 22 cases newly pass, among them MS-05a, MS-06, CM-09aa, CM-09ba and CM-09ca. `vue-tsc`, the package vitest files and the Rust import tests (`player_fixture_package`, `scorm2004_conformance_packages`, `scorm2004_import`, `package_import`) pass.
- 2026-12-04: awaiting mock sign-off. Step 6 (SX-04b, CM-04b, CM-07d) needs an entry for the root of the activity tree in the player's table of contents, which is visible UI; showing it does not offer a choice the root's controls forbid (the entry follows the engine's own choice validity, as clusters do), so the cases are not deviations by design. Its before/after mock went to the owner with the build report; until it is built the three cases stay pinned under the `root` class. T-01b still fails with no documented cause in the runtime. Observation for a later upgrade: the wrapper's attempt-duration workaround (`measureAttemptDurations`) may be unneeded on 3.6.0; it was kept unchanged. The conformance statement edit (counts and failure table) is proposed, not made.
- 2026-12-04: step 6 built from the signed-off mock. The root of the activity tree heads the SCORM 2004 table of contents with the lessons and clusters one step in: an entry with its status mark while the engine accepts a choice of it, a plain heading (like a section heading) while it does not; a package of one lesson still shows no list. The replay chooses the root from that entry and answers the suite's questions about the root from it. Results, recorded in Chromium and WebKit and regenerated with `known-failures.mjs`: CM-04b and CM-07d pass, and the `root` class is gone. SX-04b now reaches the root and fails one step later, on delivery: choosing the root, the runtime applies the first lesson's skip rule as the choice flows into the root, where the standard's choice flow evaluates no rules, and delivers activity 2 instead of 1; it is pinned in the `delivery` class. CM-07b, which passed only because there was no root to answer for, now fails one question: the engine accepts a choice of the root at Act3V1 where the suite expects none (both the runtime's look-ahead and its own `validateNavigationRequest` say valid); it is pinned in the `choice` class, whose reason now names it. 164 of 188 pass in both engines (was 163); 24 are pinned, five by design. The matrix rows in `tests/desktop-ui/scorm2004-conformance.md` agree. The conformance statement edit (counts and failure table) stays proposed, not made.
- 2026-12-04: tests. Red on the old player, green after: «the root of the activity tree heads the table of contents as an entry while the engine accepts a choice of it» and «a root the engine will not take as a choice is a heading, not an entry» (the harness's new `?choice-exit=off` forbids leaving the first lesson by a choice, so the engine refuses a choice of the root until it is done). `scorm2004-conformance`, `package-player-2004` and `package-player` in Chromium and WebKit pass.
