# Send cmi5 unit-written statements to record destinations and record shares

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/learning-standards-spec.md

Spec: cmi5 ("Records the unit writes are rewritten to the recipient identifier when they are sent anywhere"), Sending records; user stories 24, 28, 29 and 30. Known gap recorded in ticket 25's review and in the cmi5 conformance matrix (row 4.2.0.0-2).

## What to build

A unit's statements with the cmi5 defined verbs already have a learning record each and are sent. The statements a unit writes beyond those ("cmi5 allowed" statements, stored in `cmi5_statements` with no verb) already reach the activity log as interaction-level entries, its export, delete-all and the size limit. They never leave the device: the outbox is keyed by learning record, and these statements are not learning records.

- The outbox gets rows for unit-written statements beside rows for learning records. Each pass queues the unit-written statements newly in the scope of every approved recipient, record destinations and record shares alike, the same way it queues learning records.
- Scope: unit-written statements are the interaction record kind, as the activity log already lists them. The default completion-level scope never sends them; a destination or share whose scope includes interactions does. Only statements from a closed session are queued (the endpoint may still read an open one).
- At send time each unit statement is rewritten for the recipient with `unit_records::for_recipient` (actor, statement id and registration become the recipient's), so the pseudonymous identifier the unit was given never leaves.
- Record shares: unit statements go into the same signed batches as the share's other records. The hosted ingest places every statement under a course in the share's scope by its activity ids (DID URLs under the course's creator). A unit is free to name its own activities, so a unit statement may name none under the course. When it does not, add the unit's package activity as a grouping context activity at send time, so the ingest's scope check accepts it. Do not loosen the hosted service's check.
- A record the learner deleted locally is dropped from the outbox, as for learning records. Removing a destination voids accepted unit statements along with the rest, using the ids in the access log. Revoking or narrowing a share removes them at the hosted service with the share's other records.
- Access log rows count unit statements with the other records of the batch.
- Statements from a private course follow ticket 29's naming rule once it lands.

## Acceptance criteria

- [ ] Host-seam test against the in-process xAPI stub: with interactions in scope, a unit-written statement from a closed session reaches the destination with the recipient's actor, statement id and registration, and nothing in it carries the unit's pseudonymous identifier.
- [ ] Host-seam test: a record share with interactions in scope sends unit-written statements in its signed batch, each naming an activity under the course; with the default completion-level scope it sends none.
- [ ] Host-seam test: a statement from a session still open is not queued for any recipient.
- [ ] Host-seam test: deleting a unit statement locally before it is sent drops it from every outbox; removing the destination voids the unit statements it accepted.
- [ ] A batch with unit-written statements, built by the app, is accepted by the hosted ingest: add it to the shared fixtures the hosted service's tests read (`tests/fixtures/xapi/app-builder/` there), or record the run in this ticket's Notes.
- [ ] The cmi5 conformance matrix row 4.2.0.0-2 and the conformance statement drop the gap (propose the edit; wait for the owner's go-ahead).
- [ ] fmt, clippy and the existing `record_sending` and cmi5 tests pass.

## Pointers

- `src-tauri/src/record_sending/outbox.rs` (`queue`, `due`, `drop_queued`), `send.rs`, `destinations.rs`, `shares.rs` (batch building).
- `src-tauri/src/learning_records/unit_records.rs` (`for_recipient`), `src-tauri/src/packages/attempts/cmi5/store.rs` (the session's statement table).
- Tests: `src-tauri/src/record_sending/tests.rs` with `xapi_stub.rs`, `share_tests.rs`; the matrix is `src-tauri/src/packages/attempts/cmi5/conformance.md`.
- The ingest scope check is described in ticket 18's notes.

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions. The owner decided unit-written statements go to record destinations and record shares.
