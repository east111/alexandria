//! Deleted records stay deleted.
//!
//! - **Written on delete.** Deleting records from the activity log (one, a
//!   selection or everything) leaves one tombstone per removed record and
//!   unit statement, in the same transaction: the BLAKE3 hash of its local
//!   id, its registration and the time. The hash keeps any part of the
//!   record (a verb inside a local id) out of the row.
//! - **Read by every writer.** [`super::write`]'s shared insert and the cmi5
//!   unit statement path check [`is_deleted`] first and write nothing on a
//!   match, so a tombstoned record is never queued, sent or exported.
//! - **Swept at profile open** ([`sweep`]) once the registration (the
//!   enrolment or package attempt) no longer exists: nothing can report an
//!   event under it any more. One with no registration stays.
//! - **Not for the size limit.** Records [`super::enforce_limit`] removes
//!   get none: the learner did not delete them.

use chrono::{SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension};

use super::RecordError;

fn id_hash(local_id: &str) -> String {
    blake3::hash(local_id.as_bytes()).to_hex().to_string()
}

/// Leaves a tombstone for the record or unit statement with this local id.
pub(super) fn bury(
    conn: &Connection,
    local_id: &str,
    registration: Option<&str>,
) -> Result<(), RecordError> {
    conn.execute(
        "INSERT OR REPLACE INTO learning_record_tombstones (id_hash, registration, deleted_at) \
         VALUES (?1, ?2, ?3)",
        params![
            id_hash(local_id),
            registration,
            Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
        ],
    )?;
    Ok(())
}

/// Whether the learner deleted the record or unit statement with this
/// local id.
pub fn is_deleted(conn: &Connection, local_id: &str) -> Result<bool, RecordError> {
    Ok(conn
        .query_row(
            "SELECT 1 FROM learning_record_tombstones WHERE id_hash = ?1",
            [id_hash(local_id)],
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}

/// Removes the tombstones whose registration names no enrolment or package
/// attempt on the device. Called at profile open. Returns how many went.
pub fn sweep(conn: &Connection) -> Result<usize, RecordError> {
    Ok(conn.execute(
        "DELETE FROM learning_record_tombstones \
         WHERE registration IS NOT NULL \
           AND registration NOT IN (SELECT id FROM enrollments) \
           AND registration NOT IN (SELECT id FROM package_attempts)",
        [],
    )?)
}
