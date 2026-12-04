# cmi5 author preview

Triage: ready-for-agent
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

- [ ] Host-seam test: a preview of the built-in cmi5 fixture package launches a unit, accepts its statements over real HTTP and reaches satisfied, and afterwards no row exists in the cmi5 session tables, the learning records or the outbox.
- [ ] Host-seam test: closing a preview whose unit did not terminate writes abandoned to the preview's in-memory statements only, and a fresh preview starts clean.
- [ ] Interface test in the course-editor harness: previewing a cmi5 element plays it instead of showing the load error.
- [ ] The "Not covered" line in the conformance statement drops the preview gap (propose the edit; wait for the owner's go-ahead).
- [ ] fmt, clippy, `vue-tsc`, `npm run check:tauri-commands` pass.

## Pointers

- `src-tauri/src/packages/preview/mod.rs` (the `Previews` registry; cleared on lock beside the open launches).
- `src-tauri/src/packages/attempts/cmi5/` (`mod.rs` launch and end, `endpoint.rs`, `store.rs`, `listener.rs`).
- Frontend: `packagePreview.ts` (`previewInvoke` maps attempt commands to `package_preview_*`; it passes `package_cmi5_launch` through today, which is why the host refuses).
- Harness: `tests/desktop-ui/course-editor-package.spec.ts`, `tests/desktop-ui/package-player/cmi5/package/`.

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions.
- A scratch stored attempt deleted on close was the other option recorded in ticket 26. It is not chosen: a crash between write and delete would leave a preview behind in the profile database.
