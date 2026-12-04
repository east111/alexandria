# 03 Deletion tombstones in the activity log

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/learning-standards-followups-spec.md
Blocked by: none

Spec: Decision 5; Implementation Decisions → 4; user story 4.

## What to build

- A per-profile table of tombstones: BLAKE3 hash of the record's local id (primary key), the record's registration (nullable), the deletion time. Add it to the baseline schema with no data migration; regenerate the schema document.
- `activity_log::delete` and `delete_all` write a tombstone for every record and cmi5 unit statement they remove, in the same transaction.
- Every writer in `learning_records::write` and the unit statement path checks for a tombstone before inserting and writes nothing on a match. A tombstoned record is never queued, sent or exported.
- At profile open, delete tombstones whose registration no longer names an enrolment or package attempt on the device. Tombstones with no registration stay.
- The size limit's pruning writes no tombstone.

## Acceptance criteria

- [ ] Test: delete a launch record, launch the element again: no record, nothing in the outbox.
- [ ] Test: delete a package session's records, fold the session again on terminate: nothing comes back.
- [ ] Test: delete all, repeat every writer: the log stays empty, and unit statements stay deleted.
- [ ] Test: remove the registration, reopen the profile: its tombstones are gone; one with no registration remains.
- [ ] Test: a record pruned by the size limit and reported again is written again.
- [ ] fmt, clippy pass.

## Pointers

`src-tauri/src/learning_records/` (`write.rs` `insert`, `activity_log.rs` `delete` and `delete_all`, `unit_records.rs`, `limit.rs`), `src-tauri/src/db/learning_records.sql`, `scripts/db/generate-schema-doc.py`. Parent spec ticket 15's Notes describe the gap.
