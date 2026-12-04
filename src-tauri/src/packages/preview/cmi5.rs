//! cmi5 units in a preview.
//!
//! A preview of a cmi5 element launches its units exactly as a learner's
//! attempt does ([`crate::packages::attempts::cmi5`]): the same loopback
//! endpoint, session rules, moveOn evaluation and `launched`, `satisfied`
//! and `abandoned` statements. What the session stores goes to a database
//! of the preview's own, held in memory with the preview and built from the
//! profile's schema: the preview's course, element, a stand-in enrolment,
//! the package record and the preview attempt, copied in when the preview
//! opens. The same store code runs against it, so the author sees what a
//! learner will see, and nothing about the preview reaches the profile
//! database: no session row, statement, learning record, activity log entry
//! or outbox row, and so nothing syncs or reaches a guardian or recipient.
//!
//! Each preview also has its own session registry, so the profile's
//! sessions (and their revival after the app resumes) never see a preview's.

use std::sync::{Arc, Mutex};

use rusqlite::{params, Connection, OptionalExtension};

use super::super::attempts::cmi5::{self, Cmi5Sessions};
use super::super::attempts::AttemptError;
use crate::db::Database;
use crate::domain::package::Package;
use crate::domain::package_attempt::PackageAttempt;
use crate::package_serving::Launches;
use crate::settings::{registry::keys, SettingsStore};

/// A cmi5 preview's sessions and the in-memory database they write.
pub struct PreviewUnits {
    pub db: Arc<Mutex<Database>>,
    pub sessions: Arc<Cmi5Sessions>,
}

impl std::fmt::Debug for PreviewUnits {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("PreviewUnits").finish_non_exhaustive()
    }
}

/// The stand-in enrolment id in a preview's database.
const PREVIEW_ENROLMENT: &str = "preview";

/// What a preview's database is built from, read from the profile when the
/// preview opens.
#[derive(Debug, Clone)]
pub(super) struct Seed {
    course: Vec<rusqlite::types::Value>,
    chapter_id: String,
    element: Vec<rusqlite::types::Value>,
    identity: Option<(String, String, Option<String>)>,
    local_did: String,
}

const COURSE_COLUMNS: &str =
    "id, title, author_address, status, content_cid, course_document_version, creator_did";
const ELEMENT_COLUMNS: &str = "id, chapter_id, title, element_type, content_cid, position";

fn row_values(
    conn: &Connection,
    sql: &str,
    id: &str,
    columns: usize,
) -> Result<Vec<rusqlite::types::Value>, AttemptError> {
    Ok(conn.query_row(sql, [id], |row| {
        (0..columns).map(|at| row.get(at)).collect()
    })?)
}

impl Seed {
    /// Reads what the preview's database needs about `element_id`.
    pub(super) fn read(conn: &Connection, element_id: &str) -> Result<Self, AttemptError> {
        let element = row_values(
            conn,
            &format!("SELECT {ELEMENT_COLUMNS} FROM course_elements WHERE id = ?1"),
            element_id,
            6,
        )?;
        let chapter_id: String = conn.query_row(
            "SELECT chapter_id FROM course_elements WHERE id = ?1",
            [element_id],
            |row| row.get(0),
        )?;
        let course_id: String = conn.query_row(
            "SELECT course_id FROM course_chapters WHERE id = ?1",
            [&chapter_id],
            |row| row.get(0),
        )?;
        let course = row_values(
            conn,
            &format!("SELECT {COURSE_COLUMNS} FROM courses WHERE id = ?1"),
            &course_id,
            7,
        )?;
        let identity = conn
            .query_row(
                "SELECT stake_address, payment_address, display_name FROM local_identity WHERE id = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?;
        Ok(Self {
            course,
            chapter_id,
            element,
            identity,
            local_did: SettingsStore::get(conn, keys::IDENTITY_LOCAL_DID),
        })
    }

    /// The preview's own database: migrated, holding only what the preview
    /// attempt refers to.
    pub(super) fn build(
        &self,
        package: &Package,
        attempt: &PackageAttempt,
    ) -> Result<PreviewUnits, AttemptError> {
        let db = Database::open_in_memory().map_err(|e| AttemptError::Database(e.to_string()))?;
        db.run_migrations()
            .map_err(|e| AttemptError::Database(e.to_string()))?;
        {
            let conn = db.conn();
            if let Some((stake, payment, name)) = &self.identity {
                conn.execute(
                    "INSERT INTO local_identity (id, stake_address, payment_address, display_name) \
                     VALUES (1, ?1, ?2, ?3)",
                    params![stake, payment, name],
                )?;
            }
            if !self.local_did.is_empty() {
                SettingsStore::set(conn, keys::IDENTITY_LOCAL_DID, self.local_did.clone())
                    .map_err(|e| AttemptError::Database(e.to_string()))?;
            }
            conn.execute(
                &format!(
                    "INSERT INTO courses ({COURSE_COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"
                ),
                rusqlite::params_from_iter(&self.course),
            )?;
            conn.execute(
                "INSERT INTO course_chapters (id, course_id, title, position) VALUES (?1, ?2, '', 0)",
                params![self.chapter_id, self.course[0]],
            )?;
            conn.execute(
                &format!("INSERT INTO course_elements ({ELEMENT_COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"),
                rusqlite::params_from_iter(&self.element),
            )?;
            conn.execute(
                "INSERT INTO enrollments (id, course_id, status) VALUES (?1, ?2, 'active')",
                params![PREVIEW_ENROLMENT, self.course[0]],
            )?;
            super::super::rows::insert(conn, package)
                .map_err(|e| AttemptError::Database(format!("preview package record: {e}")))?;
            conn.execute(
                "INSERT INTO package_attempts (id, enrollment_id, element_id, package_hash, \
                 attempt_number, status, started_at, updated_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, 'in_progress', ?6, ?6)",
                params![
                    attempt.id,
                    PREVIEW_ENROLMENT,
                    attempt.element_id,
                    attempt.package_hash,
                    attempt.attempt_number,
                    attempt.started_at
                ],
            )?;
        }
        Ok(PreviewUnits {
            db: Arc::new(Mutex::new(db)),
            sessions: Arc::new(Cmi5Sessions::new()),
        })
    }
}

impl PreviewUnits {
    /// Whether the session is one of this preview's, open or already ended
    /// (ending it again then answers from the preview's own database, as a
    /// profile session's second end does from the profile's).
    pub fn holds(&self, session_id: &str) -> bool {
        self.sessions.is_open(session_id)
            || self
                .db
                .lock()
                .unwrap()
                .conn()
                .query_row(
                    "SELECT 1 FROM cmi5_sessions WHERE id = ?1",
                    [session_id],
                    |_| Ok(()),
                )
                .optional()
                .ok()
                .flatten()
                .is_some()
    }

    /// Ends every open session of the preview (`abandoned` where the unit
    /// did not terminate), in the preview's own database.
    pub async fn end_all(&self, launches: &Launches, attempt_id: &str) {
        if let Err(error) = cmi5::end_attempt(&*self.db, &self.sessions, launches, attempt_id).await
        {
            log::warn!("cmi5 preview session not ended: {error}");
        }
    }
}
