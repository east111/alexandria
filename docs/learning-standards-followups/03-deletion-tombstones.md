# 03 Deletion tombstones in the activity log

Triage: done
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

- [x] Test: delete a launch record, launch the element again: no record, nothing in the outbox.
- [x] Test: delete a package session's records, fold the session again on terminate: nothing comes back.
- [x] Test: delete all, repeat every writer: the log stays empty, and unit statements stay deleted.
- [x] Test: remove the registration, reopen the profile: its tombstones are gone; one with no registration remains.
- [x] Test: a record pruned by the size limit and reported again is written again.
- [x] fmt, clippy pass.

## Pointers

`src-tauri/src/learning_records/` (`write.rs` `insert`, `activity_log.rs` `delete` and `delete_all`, `unit_records.rs`, `limit.rs`), `src-tauri/src/db/learning_records.sql`, `scripts/db/generate-schema-doc.py`. Parent spec ticket 15's Notes describe the gap.

## Notes

### 2026-12-04: done

Built. Deleting activity log records (one or all) writes a tombstone per record and per cmi5 unit statement: a BLAKE3 hash of the local id, the registration, the time, in the same transaction. Every writer and the unit statement path check it and write nothing on a match, so a tombstoned record is never queued, sent or exported. Tombstones whose registration no longer exists are swept at profile open; those with no registration stay. The size limit's pruning writes none.

Deviations: the table is added as a new migration (51), since migrations here are append-only, rather than folded into a baseline.

Tests: `a_deleted_launch_record_is_not_written_again_or_queued`, `a_deleted_package_session_does_not_come_back_when_it_is_folded_again` and `after_deleting_everything_no_writer_brings_a_record_back` failed before the change and pass after it. `tombstones_go_when_their_registration_does_not_exist_any_more`, `a_record_pruned_by_the_size_limit_is_written_again` and `a_unit_statement_the_learner_deleted_stays_deleted_when_sent_again` were added with it.

Commits: alexandria `655ac387`, `31f33e71`.
