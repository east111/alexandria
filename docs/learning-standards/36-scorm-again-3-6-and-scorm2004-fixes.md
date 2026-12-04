# Runtime library 3.6.0 and the app's own SCORM 2004 fixes

Triage: ready-for-agent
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

- [ ] The vendored files are 3.6.0, `SHA256SUMS` checks, and the README's version table names 3.6.0 with its tag, commit and tarball integrity. No vendored file is edited.
- [ ] MS-05a and MS-06 pass; a player-seam test covers a primary objective without an identifier reaching the engine.
- [ ] A test shows an activity with no control mode in the manifest does not flow, whatever the library's default.
- [ ] CM-09aa, CM-09ba and CM-09ca pass with the press modelled.
- [ ] SX-04b, CM-04b and CM-07d pass, or are pinned as by design with the reason recorded.
- [ ] `adl-known-failures.json` is regenerated from runs in Chromium and WebKit; every remaining case is pinned.
- [ ] The conformance statement's SCORM 2004 counts and failure table match the new file, with the cross-package cases counted as by design, and the matrix rows in `tests/desktop-ui/scorm2004-conformance.md` agree (propose the conformance statement edit; wait for the owner's go-ahead).
- [ ] `npm run test:desktop-ui`, `vue-tsc` and the Rust import tests pass.

## Pointers

- `src-tauri/resources/scorm-again/` (README: updating steps and the no-edit rule).
- `src/components/course/package/scorm2004Sequencing.ts` (`sequencingFields` builds control mode; the primary objective is dropped where `objectives.primary.id` is empty).
- `tests/desktop-ui/scorm2004-conformance.spec.ts` (the `ADL LMS test package ${id}` replay and its visit actions), `tests/desktop-ui/scorm2004-conformance/known-failures.mjs` (how to record and regenerate), `adl-known-failures.json`.
- `docs/learning-standards-conformance.md`, SCORM 2004 section (the 141 of 188 count and the failure table).

## Notes

- 2026-12-04: ticket written from the owner's answers and from a replay of the suite against 3.6.0. Ticket 34's sequencing tests and shards can land before or after this one; if after, rerun them on 3.6.0.
