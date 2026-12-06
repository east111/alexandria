-- Deleted records stay deleted. Deleting a record from the activity log
-- leaves a tombstone keyed by a hash of the record's local id, so a writer
-- that reports the same event again writes nothing. Device-local like the
-- records; swept at profile open once its registration is gone. See
-- `crate::learning_records::tombstones`.
CREATE TABLE learning_record_tombstones (
    id_hash TEXT PRIMARY KEY,                                                       -- BLAKE3 of the deleted record's local id (or unit statement id), hex
    registration TEXT,                                                              -- the enrolment or package attempt the record belonged to; NULL: kept for the profile's life
    deleted_at TEXT NOT NULL                                                        -- when the learner deleted it, RFC 3339 UTC
) WITHOUT ROWID;

CREATE INDEX idx_learning_record_tombstones_registration ON learning_record_tombstones(registration);
