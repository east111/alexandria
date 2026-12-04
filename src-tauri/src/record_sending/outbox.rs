//! The per-recipient outbox: learning records (`learning_record_outbox`)
//! and the statements cmi5 units wrote on their own
//! (`unit_statement_outbox`), which are not learning records.
//!
//! - [`queue`] adds every record and unit statement in a recipient's scope
//!   that is not queued for it yet, including those written before it was
//!   approved. Unit statements are interaction-level, and only those of a
//!   closed session are queued.
//! - [`due`] and [`due_units`] hand out the oldest waiting to be sent whose
//!   retry time has come.
//! - Both are named by local id: a record's id, or a unit statement's
//!   [`unit_records::local_id`]. [`mark_sent`], [`mark_unsent`] and
//!   [`drop_queued`] take either.
//! - [`mark_sent`] and [`mark_unsent`] record how a try went. A try that
//!   reached nobody (offline) leaves the records `queued`; a refusal makes
//!   them `failed`. Both are retried after [`backoff`] and keep the reason
//!   for the learner to read.
//! - [`mark_skipped`] sets aside a unit statement a record share does not
//!   take (its object is under no course): `skipped`, never tried again,
//!   and shown to the learner as not sent to that share.

use chrono::{DateTime, Duration, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

use super::{timestamp, RecipientEntry, SendError};
pub use crate::domain::record_sending::OutboxStatus;
use crate::learning_records::unit_records::{
    self, UnitStatement, LOCAL_PREFIX, SESSION_CLOSED, UNIT_WRITTEN,
};
use crate::learning_records::{self, LearningRecord};

/// The outbox table, its id column and the id in it for a local id.
fn row_of(local_id: &str) -> (&'static str, &'static str, &str) {
    match local_id.strip_prefix(LOCAL_PREFIX) {
        Some(statement_id) => ("unit_statement_outbox", "statement_id", statement_id),
        None => ("learning_record_outbox", "record_id", local_id),
    }
}

/// Both outbox tables as one, with the id each row names as `item_id`.
const BOTH: &str = "(SELECT recipient_id, record_id AS item_id, state, attempts, last_error, \
                            next_attempt_at, sent_at, updated_at FROM learning_record_outbox \
                     UNION ALL \
                     SELECT recipient_id, statement_id, state, attempts, last_error, \
                            next_attempt_at, sent_at, updated_at FROM unit_statement_outbox)";

/// First retry delay; doubled per failed try up to [`MAX_BACKOFF_SECS`].
pub const FIRST_BACKOFF_SECS: i64 = 30;
pub const MAX_BACKOFF_SECS: i64 = 6 * 60 * 60;

/// How long to wait after `attempts` failed tries.
pub fn backoff(attempts: u32) -> Duration {
    let doublings = attempts.saturating_sub(1).min(20);
    Duration::seconds((FIRST_BACKOFF_SECS << doublings).min(MAX_BACKOFF_SECS))
}

/// Queues every record and unit statement in `recipient`'s scope not yet
/// queued for it. Returns how many were added.
pub fn queue(
    conn: &Connection,
    recipient: &RecipientEntry,
    now: DateTime<Utc>,
) -> Result<usize, SendError> {
    let now = timestamp(now);
    let courses = serde_json::to_string(&recipient.scope.course_ids)?;
    let units = if recipient.scope.include_interactions {
        conn.execute(
            &format!(
                "INSERT OR IGNORE INTO unit_statement_outbox \
                   (recipient_id, statement_id, created_at, updated_at) \
                 SELECT ?1, cmi5_statements.id, ?2, ?2 FROM cmi5_statements \
                 JOIN package_attempts a ON a.id = cmi5_statements.attempt_id \
                 JOIN enrollments en ON en.id = a.enrollment_id \
                 WHERE {UNIT_WRITTEN} AND {SESSION_CLOSED} \
                   AND en.course_id IN (SELECT value FROM json_each(?3)) \
                 ORDER BY cmi5_statements.seq"
            ),
            params![recipient.id, now, courses],
        )?
    } else {
        0
    };
    Ok(units + conn.execute(
        "INSERT OR IGNORE INTO learning_record_outbox (recipient_id, record_id, created_at, updated_at) \
         SELECT ?1, id, ?2, ?2 FROM learning_records \
         WHERE course_id IN (SELECT value FROM json_each(?3)) \
           AND (kind = 'completion' OR ?4 = 1) \
         ORDER BY seq",
        params![
            recipient.id,
            now,
            courses,
            recipient.scope.include_interactions,
        ],
    )?)
}

/// Up to `limit` unit statements waiting for `recipient_id` whose retry
/// time has come, oldest first. Only statements [`unit_records::load`] can
/// build are picked, so one it cannot build never holds a batch place.
pub fn due_units(
    conn: &Connection,
    recipient_id: &str,
    now: DateTime<Utc>,
    limit: usize,
) -> Result<Vec<UnitStatement>, SendError> {
    let mut statement = conn.prepare(&format!(
        "SELECT o.statement_id FROM unit_statement_outbox o \
         JOIN cmi5_statements ON cmi5_statements.id = o.statement_id \
         JOIN package_attempts a ON a.id = cmi5_statements.attempt_id \
         JOIN enrollments en ON en.id = a.enrollment_id \
         WHERE o.recipient_id = ?1 AND o.state IN ('queued', 'failed') \
           AND (o.next_attempt_at IS NULL OR o.next_attempt_at <= ?2) \
           AND {} AND {} \
         ORDER BY cmi5_statements.seq LIMIT ?3",
        UNIT_WRITTEN, SESSION_CLOSED,
    ))?;
    let ids = statement
        .query_map(params![recipient_id, timestamp(now), limit as i64], |row| {
            row.get::<_, String>(0)
        })?
        .collect::<Result<Vec<_>, _>>()?;
    let mut units = Vec::with_capacity(ids.len());
    for id in ids {
        if let Some(unit) = unit_records::load(conn, &id)? {
            units.push(unit);
        }
    }
    Ok(units)
}

/// Up to `limit` records waiting for `recipient_id` whose retry time has
/// come, oldest first.
pub fn due(
    conn: &Connection,
    recipient_id: &str,
    now: DateTime<Utc>,
    limit: usize,
) -> Result<Vec<LearningRecord>, SendError> {
    let mut statement = conn.prepare(
        "SELECT o.record_id FROM learning_record_outbox o \
         JOIN learning_records r ON r.id = o.record_id \
         WHERE o.recipient_id = ?1 AND o.state <> 'sent' \
           AND (o.next_attempt_at IS NULL OR o.next_attempt_at <= ?2) \
         ORDER BY r.seq LIMIT ?3",
    )?;
    let ids = statement
        .query_map(params![recipient_id, timestamp(now), limit as i64], |row| {
            row.get::<_, String>(0)
        })?
        .collect::<Result<Vec<_>, _>>()?;
    let mut records = Vec::with_capacity(ids.len());
    for id in ids {
        if let Some(record) = learning_records::get(conn, &id)? {
            records.push(record);
        }
    }
    Ok(records)
}

/// Drops records or unit statements, by local id, from a recipient's queue
/// without sending them (they fell outside its scope).
pub fn drop_queued(conn: &Connection, recipient_id: &str, ids: &[String]) -> Result<(), SendError> {
    for id in ids {
        let (table, column, id) = row_of(id);
        conn.execute(
            &format!(
                "DELETE FROM {table} WHERE recipient_id = ?1 AND {column} = ?2 AND state <> 'sent'"
            ),
            params![recipient_id, id],
        )?;
    }
    Ok(())
}

pub fn mark_sent(
    conn: &Connection,
    recipient_id: &str,
    ids: &[String],
    now: DateTime<Utc>,
) -> Result<(), SendError> {
    let now = timestamp(now);
    for id in ids {
        let (table, column, id) = row_of(id);
        conn.execute(
            &format!(
                "UPDATE {table} SET state = 'sent', attempts = attempts + 1, \
                 last_error = NULL, next_attempt_at = NULL, sent_at = ?3, updated_at = ?3 \
                 WHERE recipient_id = ?1 AND {column} = ?2"
            ),
            params![recipient_id, id, now],
        )?;
    }
    Ok(())
}

/// Sets aside unit statements, by local id, that the record share
/// `recipient_id` does not take. They are not tried again.
pub fn mark_skipped(
    conn: &Connection,
    recipient_id: &str,
    ids: &[String],
    now: DateTime<Utc>,
) -> Result<(), SendError> {
    let now = timestamp(now);
    for id in ids {
        let (table, column, id) = row_of(id);
        conn.execute(
            &format!(
                "UPDATE {table} SET state = 'skipped', last_error = NULL, \
                 next_attempt_at = NULL, updated_at = ?3 \
                 WHERE recipient_id = ?1 AND {column} = ?2 AND state <> 'sent'"
            ),
            params![recipient_id, id, now],
        )?;
    }
    Ok(())
}

/// Records a try that did not get the records accepted. `failed` is false
/// when nothing reached the recipient (the records stay queued, waiting for
/// a connection) and true when it answered with a refusal.
pub fn mark_unsent(
    conn: &Connection,
    recipient_id: &str,
    ids: &[String],
    error: &str,
    failed: bool,
    now: DateTime<Utc>,
) -> Result<(), SendError> {
    let state = if failed { "failed" } else { "queued" };
    for id in ids {
        let (table, column, id) = row_of(id);
        let attempts: Option<u32> = conn
            .query_row(
                &format!("SELECT attempts FROM {table} WHERE recipient_id = ?1 AND {column} = ?2"),
                params![recipient_id, id],
                |row| row.get(0),
            )
            .optional()?;
        let Some(attempts) = attempts else { continue };
        let attempts = attempts.saturating_add(1);
        conn.execute(
            &format!(
                "UPDATE {table} SET state = ?3, attempts = ?4, last_error = ?5, \
                 next_attempt_at = ?6, updated_at = ?7 \
                 WHERE recipient_id = ?1 AND {column} = ?2"
            ),
            params![
                recipient_id,
                id,
                state,
                attempts,
                error,
                timestamp(now + backoff(attempts)),
                timestamp(now),
            ],
        )?;
    }
    Ok(())
}

pub fn status(conn: &Connection, recipient_id: &str) -> Result<OutboxStatus, SendError> {
    let (queued, failed, sent, next_attempt_at, last_sent_at) = conn.query_row(
        &format!(
            "SELECT \
           COALESCE(SUM(state = 'queued'), 0), COALESCE(SUM(state = 'failed'), 0), \
           COALESCE(SUM(state = 'sent'), 0), \
           MIN(CASE WHEN state <> 'sent' THEN next_attempt_at END), MAX(sent_at) \
         FROM {BOTH} WHERE recipient_id = ?1"
        ),
        params![recipient_id],
        |row| {
            Ok((
                row.get::<_, u32>(0)?,
                row.get::<_, u32>(1)?,
                row.get::<_, u32>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, Option<String>>(4)?,
            ))
        },
    )?;
    let last_error = conn
        .query_row(
            &format!(
                "SELECT last_error FROM {BOTH} \
                 WHERE recipient_id = ?1 AND state <> 'sent' AND last_error IS NOT NULL \
                 ORDER BY updated_at DESC LIMIT 1"
            ),
            params![recipient_id],
            |row| row.get(0),
        )
        .optional()?;
    Ok(OutboxStatus {
        queued,
        failed,
        sent,
        last_error,
        next_attempt_at,
        last_sent_at,
    })
}

/// A record a recipient refused, or a unit statement a record share does
/// not take, for the activity log to show beside it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SendFailure {
    pub recipient_id: String,
    /// The id the activity log lists it by: a record's id, or a unit
    /// statement's own id.
    pub record_id: String,
    pub attempts: u32,
    pub last_error: String,
    pub next_attempt_at: Option<String>,
    /// Not refused but not sent to that share: a unit statement whose
    /// object is under no course ([`mark_skipped`]). Not tried again.
    pub skipped: bool,
}

/// Every record whose last try was refused, and every unit statement a
/// share does not take, across recipients.
pub fn failures(conn: &Connection) -> Result<Vec<SendFailure>, SendError> {
    let mut statement = conn.prepare(&format!(
        "SELECT recipient_id, item_id, attempts, COALESCE(last_error, ''), next_attempt_at, \
                state = 'skipped' \
         FROM {BOTH} WHERE state IN ('failed', 'skipped') ORDER BY updated_at DESC"
    ))?;
    let rows = statement.query_map([], |row| {
        Ok(SendFailure {
            recipient_id: row.get(0)?,
            record_id: row.get(1)?,
            attempts: row.get(2)?,
            last_error: row.get(3)?,
            next_attempt_at: row.get(4)?,
            skipped: row.get(5)?,
        })
    })?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}

/// The earliest time any waiting record is due again, if one is waiting
/// for a retry.
pub fn next_retry(conn: &Connection) -> Result<Option<DateTime<Utc>>, SendError> {
    let next: Option<String> = conn.query_row(
        &format!(
            "SELECT MIN(next_attempt_at) FROM {BOTH} \
             WHERE state <> 'sent' AND next_attempt_at IS NOT NULL"
        ),
        [],
        |row| row.get(0),
    )?;
    Ok(next
        .and_then(|at| DateTime::parse_from_rfc3339(&at).ok())
        .map(|at| at.with_timezone(&Utc)))
}
