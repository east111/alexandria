# cmi5 author preview

Triage: done
Type: task
Repos: alexandria
Part of: docs/learning-standards-spec.md

Spec: User stories for instructors (preview a package element before publishing); ticket 07 built preview for SCORM, ticket 10 added SCORM 2004 sequencing to it. Recorded as a follow-up in tickets 25 and 26 and under "Not covered" in the conformance statement.

## What to build

An author who previews a cmi5 package element in the course editor sees a load error. `package_cmi5_launch` needs a stored attempt, and a preview stores nothing: it holds its run-time state in memory (`packages::preview`) so that a preview never writes an enrolment, a learning record or anything device sync or the guardian mirror would carry.

- A preview of a cmi5 element launches its units the way a learner's attempt does: the same loopback endpoint, the same checks, the same own-window rule on desktop and framed play with focus mode on mobile.
- The session's statements, documents and session row live in memory with the preview, through an in-memory session store behind the same interface the endpoint uses for a stored attempt. Nothing about the preview is written to the profile database.
- The session rules, moveOn evaluation and the launched, satisfied and abandoned statements behave as in a stored attempt, so the author sees what a learner will see.
- Nothing from a preview becomes a learning record, reaches the activity log or the outbox, or counts towards progress.
- Closing the preview, locking the profile or starting a fresh preview ends the session (abandoned if the unit did not terminate) and drops its state.

## Acceptance criteria

- [x] Host-seam test: a preview of the built-in cmi5 fixture package launches a unit, accepts its statements over real HTTP and reaches satisfied, and afterwards no row exists in the cmi5 session tables, the learning records or the outbox.
- [x] Host-seam test: closing a preview whose unit did not terminate writes abandoned to the preview's in-memory statements only, and a fresh preview starts clean.
- [x] Interface test in the course-editor harness: previewing a cmi5 element plays it instead of showing the load error.
- [x] The "Not covered" line in the conformance statement drops the preview gap (propose the edit; wait for the owner's go-ahead).
- [x] fmt, clippy, `vue-tsc`, `npm run check:tauri-commands` pass.

## Pointers

- `src-tauri/src/packages/preview/mod.rs` (the `Previews` registry; cleared on lock beside the open launches).
- `src-tauri/src/packages/attempts/cmi5/` (`mod.rs` launch and end, `endpoint.rs`, `store.rs`, `listener.rs`).
- Frontend: `packagePreview.ts` (`previewInvoke` maps attempt commands to `package_preview_*`; it passes `package_cmi5_launch` through today, which is why the host refuses).
- Harness: `tests/desktop-ui/course-editor-package.spec.ts`, `tests/desktop-ui/package-player/cmi5/package/`.

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions.
- A scratch stored attempt deleted on close was the other option recorded in ticket 26. It is not chosen: a crash between write and delete would leave a preview behind in the profile database.
- 2026-12-04: the host side is built. The course-editor interface test is open (question below).
  - **How it works.** A cmi5 preview launches its units through the same `attempts::cmi5::launch` and `end` as an attempt: the same loopback endpoint, checks, session rules, moveOn, and `launched`, `satisfied` and `abandoned` statements. Its session store is a database of the preview's own, held in memory (`packages/preview/cmi5.rs`).
  - **The preview's database.** When a cmi5 preview opens, it is migrated and seeded from the profile with the course, the element, the identity, the local DID, the package record, a stand-in enrolment and the preview attempt. Each preview also has its own session registry.
  - **Deviation from the wording.** The ticket asks for "an in-memory session store behind the same interface". The interface is `PackageDb`, and the store is an in-memory SQLite database rather than a hand-written store. So the store code that runs is the very code a stored attempt uses, not a second copy of the rules.
  - **Commands.** `package_cmi5_launch` sends a preview attempt id (`preview-…`) to the preview's units. `package_cmi5_end` and `package_cmi5_focus` find a preview's session in its own registry. On desktop, the own-window close handler ends the session against the right store. Revival after resume (mobile) also revives preview sessions against their own databases.
  - **Lifecycle.** `preview::activities` for a cmi5 preview reads its units' sessions. Fresh, replace and terminate end any unit still running (abandoned in the preview's own statements), then drop it. Locking the profile (`Previews::clear`) stops the endpoints and drops the state.
  - The frontend needed no change: `previewInvoke` already passes the cmi5 commands through. There is no new screen; a preview plays in the existing player instead of showing the load error.
  - **Tests (host seam, `packages/attempts/cmi5/tests.rs`).**
    - `a_preview_plays_a_unit_to_satisfied_and_writes_nothing_to_the_profile`: both units over real HTTP; block and course satisfied in the preview's statements. Row counts of `cmi5_sessions`, `cmi5_statements`, `xapi_documents`, `learning_records`, both outboxes, `record_access_log`, attempts, activity state, element progress, guardian activity rows and `sync_log` are unchanged.
    - `closing_a_preview_abandons_its_unit_in_memory_and_a_fresh_preview_starts_clean`.
    - `locking_the_profile_stops_a_preview_unit_and_drops_it`.
    - The existing preview tests are updated for the launches argument.
  - **Red evidence.** Before this change, `launch` with a preview attempt id failed with `not_found`, because no stored attempt existed.
  - **Owner question (interface test).** The course-editor harness's fake host (`cmi5Backend.ts`) ignores attempt ids, so it can't model the host refusal this ticket fixes. A harness test of a cmi5 preview would pass before and after the change. Options:
    - (a) Accept the host-seam tests as the proof.
    - (b) Make the fake cmi5 host refuse attempt ids it did not open, and add the harness test on top.
  - **Checks:** `cargo fmt --check` pass. `cargo clippy --all-targets --features personhood-lab,dev-seeding -- -D warnings` pass. `cargo test --lib preview`: 16 passed. No new commands, so `npm run check:tauri-commands` is unaffected.
  - **Proposed doc edit (owner's go-ahead).** The cmi5 "Not covered" line in `docs/learning-standards-conformance.md` would drop the cmi5 preview gap.
- 2026-12-04: review follow-up. Ending a preview unit's session a second time (its own window closing after the player ended it, or the other way round) now answers from the preview's own database instead of falling through to the profile's and failing (`a_preview_unit_ended_twice_is_answered_from_the_preview`: red, then green). The preview's database is migrated on a blocking thread. `npx vue-tsc -b --noEmit` and `npm run check:tauri-commands` pass. The command layer (`package_cmi5_launch`/`end` routing a preview attempt) still has no test of its own: it needs a Tauri app handle, which the harness question above decides.
- 2026-12-04: owner chose option (b), built. The fake cmi5 host (`tests/desktop-ui/cmi5Backend.ts`) now launches a unit only for an attempt it opened, a learner's (`package_attempt_open`) or a preview's (`package_preview_open`, which opens `preview-1` and so on, as the host's in-memory preview does), and refuses any other attempt id with `not_found`, as the host does. The course-editor harness can hold the cmi5 fixture (`?screen=course-editor&package=cmi5`), with the preview commands answered by that host and its session endpoint routed as in the player's cmi5 checks. The interface test «the course editor previews a cmi5 element: its unit plays instead of a load error» (in `cmi5-player.spec.ts`, which serves the cmi5 package origin and endpoint) previews the element, sees the unit fetch its token and run, launches it for the preview attempt, shows no error, and calls none of the learner's attempt commands. Red: with the fake host made to behave as the host did before this ticket (a preview opens no attempt units can launch for), the test fails on "The package could not be opened: Error: not_found: package attempt preview-1"; green on the current fake host. The cmi5 player and course-editor specs pass in Chromium and WebKit; `vue-tsc` passes. The conformance statement edit stays proposed, not made.
