# Send cmi5 unit-written statements to record destinations and record shares

Triage: needs-info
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
- 2026-12-04: built. A migration adds `unit_statement_outbox` beside `learning_record_outbox`, keyed by recipient and unit statement, its statement a foreign key that cascades, so deleting a statement locally drops it from every queue. Each pass queues, for a recipient whose scope names interactions, the unit-written statements of closed sessions in its courses, and sends them in the same batches as learning records, oldest first across both. A unit statement's local id is `cmi5-unit|<id>`, the key `for_recipient` already used, so the access log counts it with the batch and removing a destination voids it with the rest, unchanged. Narrowing a scope and stopping a share clear its unit queue too; the size limit no longer trims a unit statement still waiting to be sent. At send, `UnitStatement::build` rewrites the statement for the recipient (`for_recipient`), adds the unit's package activity as a grouping context activity when neither the object nor the context names an activity under the course, and cuts it to the statement every record goes out as.
- 2026-12-04: deviations. (1) The outgoing statement type carries only the subset valid in both xAPI versions, so a unit statement loses its context extensions (the cmi5 session id among them), instructor, team, revision, context statement, attachments, version and activity extensions and `moreInfo`; its timestamp is put in UTC (the stored time when the unit gave none), a duration is cut to 0.01 s, and a verb with no display gets its id's last segment under `und`. A statement about anything but an activity cannot be sent and fails visibly. (2) A built statement that still contains the unit's actor name or registration anywhere (a unit may echo them in an extension) is refused rather than sent. (3) The grouping is added for record destinations as well as shares: one build for every recipient.
- 2026-12-04: tests. Red: the five new host-seam tests (`record_sending::tests::a_unit_statement_*`, `share_tests::a_share_sends_unit_statements_in_its_signed_batch_only_when_interactions_are_in_scope`) failed before the change; green after, with unit tests for the cut. The `record_sending`, `learning_records`, cmi5 and `db` test groups, fmt and clippy (`--all-targets -D warnings`) pass; the schema pins moved by one table, one index and one migration.
- 2026-12-04: hosted ingest run (recorded here, not added to the shared fixtures, since the hosted repository is outside this ticket's branch): a share batch built by the app with four learning records and one unit statement whose object is the unit's own activity (`https://example.org/...`), grouped under the package activity, passed the hosted service's signature check; its `admit` accepted the four records and refused the unit statement with "a statement's activity is not under a course". The ingest places a statement by its object's id only; the grouping is read only to check that every course it names is in scope. A unit statement whose object is the activity the unit was given at launch, or one under it, is accepted.
- 2026-12-04: question for the owner (blocks closing). Adding the unit's package activity as a grouping does not get a statement whose object names no activity under the course past the hosted scope check without changing that check, which the decision rules out. Until decided, such statements go to a share and fail visibly there as strays (retried with backoff), and reach record destinations normally. Options: (a) the hosted check also places a statement by a grouping or parent activity under a course when its object is under none; (b) shares skip unit statements whose object is under no course, and the learner sees them as not sent to that share; (c) the app sends such statements with the unit's package activity as the object and the unit's own object kept elsewhere, which changes what the statement says. The matrix row 4.2.0.0-2 and conformance statement edits are proposed, not made.
- 2026-12-04: review follow-up. A queued unit statement that can no longer be built (its session reads as open, or its attempt is gone) no longer holds a batch place for ever: `due_units` picks only statements it can build (`a_queued_unit_statement_that_cannot_be_built_never_holds_up_the_ones_behind_it`: red, then green). The share test now claims only what the in-process service shows (the grouping names an activity under the course), and says the hosted ingest's answer is the open question above. A unit statement waiting in an outbox is kept by the size limit, as a learning record waiting in an outbox already is (`learning_records/limit.rs`); with option (b) or (c) above, shares stop retrying strays and the limit applies again.
