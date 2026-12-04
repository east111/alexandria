//! What cmi5 units write on their own: the statements a unit sends beyond
//! the cmi5 defined verbs (stored in `cmi5_statements` with no verb), and
//! the xAPI documents it keeps (`xapi_documents`). The defined-verb
//! statements already have a learning record each; these do not, so the
//! activity log reaches them here.
//!
//! - **Listed** in the log as interaction-level entries, by the unit's
//!   statement id.
//! - **Counted** against the log's size limit, and the first to go past it
//!   (oldest first, never from a session still open, nor one still waiting
//!   in an outbox).
//! - **Exported** with the log, rewritten for the learner: the learner's DID
//!   as the actor, statement and registration identifiers keyed for the
//!   activity log like every other record.
//! - **Deleted** with the log: deleting everything removes them, and the
//!   documents of every package with no session open. A deleted one leaves
//!   a tombstone like a record, and the unit sending it again is ignored.
//!
//! - **Sent** to record destinations and record shares whose scope names
//!   interaction-level records, once their session has closed, through the
//!   per-recipient outbox (`unit_statement_outbox`). Each is built for its
//!   recipient by [`UnitStatement::build`]. A record share takes only those
//!   whose object is under the course ([`UnitStatement::about_the_course`]);
//!   the others are set aside for it, never retried, and the learner sees
//!   them as not sent to that share.

use alexandria_studio::xapi::{Agent, Recipient, Statement, StatementError};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{Map, Value};

use super::RecordError;
use crate::domain::learning_record::LearningRecordEntry;

/// The rows of `cmi5_statements` a unit wrote on its own.
pub(crate) const UNIT_WRITTEN: &str = "verb IS NULL";

/// Not from a session still open: the endpoint may still read it. Names the
/// table `cmi5_statements` unaliased.
pub(crate) const SESSION_CLOSED: &str = "NOT EXISTS (SELECT 1 FROM cmi5_sessions x \
                              WHERE x.id = cmi5_statements.session_id AND x.status = 'open')";

/// Not waiting in any recipient's outbox (one a share does not take is not
/// waiting). Names the table `cmi5_statements` unaliased.
const NOT_WAITING: &str = "NOT EXISTS (SELECT 1 FROM unit_statement_outbox o \
                           WHERE o.statement_id = cmi5_statements.id \
                             AND o.state IN ('queued', 'failed'))";

/// What a unit statement's local id starts with: the key of every
/// identifier a recipient sees for it, and how the outbox and the access
/// log tell it from a learning record.
pub const LOCAL_PREFIX: &str = "cmi5-unit|";

/// The local id of the unit statement `id`.
pub fn local_id(id: &str) -> String {
    format!("{LOCAL_PREFIX}{id}")
}

/// The log's combined listing: learning records and unit statements, newest
/// first, as the columns [`entry`] reads. Bound: `?1` limit, `?2` offset.
pub(super) const LOG_PAGE: &str = "SELECT * FROM ( \
       SELECT r.id AS id, r.kind AS kind, r.verb AS verb, r.course_id AS course_id, \
              c.title AS course_title, r.element_id AS element_id, e.title AS element_title, \
              r.activity_id AS activity_id, r.summary AS summary, r.bytes AS bytes, \
              r.recorded_at AS recorded_at, r.event_json AS body, 0 AS unit, r.seq AS seq \
       FROM learning_records r \
       LEFT JOIN courses c ON c.id = r.course_id \
       LEFT JOIN course_elements e ON e.id = r.element_id \
     UNION ALL \
       SELECT s.id, 'interaction', '', en.course_id, c.title, a.element_id, e.title, \
              s.activity_id, 0, length(s.statement_json), s.stored_at, s.statement_json, 1, s.seq \
       FROM cmi5_statements s \
       JOIN package_attempts a ON a.id = s.attempt_id \
       JOIN enrollments en ON en.id = a.enrollment_id \
       LEFT JOIN courses c ON c.id = en.course_id \
       LEFT JOIN course_elements e ON e.id = a.element_id \
       WHERE s.verb IS NULL \
   ) ORDER BY recorded_at DESC, unit DESC, seq DESC LIMIT ?1 OFFSET ?2";

/// Fills in what a unit statement's entry reads from the statement itself:
/// the verb's short name, the activity and the scaled score.
pub(super) fn complete_entry(entry: &mut LearningRecordEntry, statement: &Value) {
    let verb_id = statement["verb"]["id"].as_str().unwrap_or_default();
    entry.verb = verb_id
        .rsplit(['/', '#'])
        .next()
        .unwrap_or(verb_id)
        .to_string();
    if let Some(object) = statement["object"]["id"].as_str() {
        entry.activity_id = object.to_string();
    }
    entry.score = statement["result"]["score"]["scaled"].as_f64();
}

/// Total size and count of the unit statements.
pub(super) fn usage(conn: &Connection) -> Result<(u64, u64), RecordError> {
    let (bytes, count): (i64, i64) = conn.query_row(
        &format!(
            "SELECT COALESCE(SUM(length(statement_json)), 0), COUNT(*) \
             FROM cmi5_statements WHERE {UNIT_WRITTEN}"
        ),
        [],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    Ok((
        u64::try_from(bytes).unwrap_or(0),
        u64::try_from(count).unwrap_or(0),
    ))
}

/// Removes the oldest unit statements of closed sessions until `total` is
/// within `limit_bytes`; returns the new total and how many went.
pub(super) fn trim(
    conn: &Connection,
    mut total: u64,
    limit_bytes: u64,
) -> Result<(u64, usize), RecordError> {
    let oldest: Vec<(i64, i64)> = {
        let mut statement = conn.prepare(&format!(
            "SELECT seq, length(statement_json) FROM cmi5_statements \
             WHERE {UNIT_WRITTEN} AND {SESSION_CLOSED} AND {NOT_WAITING} ORDER BY seq"
        ))?;
        let rows = statement.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
        rows.collect::<Result<_, _>>()?
    };
    let mut removed = 0;
    for (seq, bytes) in oldest {
        if total <= limit_bytes {
            break;
        }
        conn.execute("DELETE FROM cmi5_statements WHERE seq = ?1", params![seq])?;
        total = total.saturating_sub(u64::try_from(bytes).unwrap_or(0));
        removed += 1;
    }
    Ok((total, removed))
}

/// Deletes the unit statement with this id, if it is one. Returns 0 or 1.
pub(super) fn delete(conn: &Connection, id: &str) -> Result<usize, RecordError> {
    Ok(conn.execute(
        &format!("DELETE FROM cmi5_statements WHERE id = ?1 AND {UNIT_WRITTEN}"),
        params![id],
    )?)
}

/// Deletes every unit statement of a closed session, and the documents of
/// every package with no session open. Returns how many statements went.
pub(super) fn delete_all(conn: &Connection) -> Result<usize, RecordError> {
    let removed = conn.execute(
        &format!("DELETE FROM cmi5_statements WHERE {UNIT_WRITTEN} AND {SESSION_CLOSED}"),
        [],
    )?;
    conn.execute(
        "DELETE FROM xapi_documents WHERE package_hash NOT IN ( \
           SELECT a.package_hash FROM cmi5_sessions x \
           JOIN package_attempts a ON a.id = x.attempt_id WHERE x.status = 'open')",
        [],
    )?;
    Ok(removed)
}

/// Every unit statement, oldest first, rewritten for `recipient`.
pub(super) fn export(conn: &Connection, recipient: &Recipient) -> Result<Vec<Value>, RecordError> {
    let rows: Vec<(String, String)> = {
        let mut statement = conn.prepare(&format!(
            "SELECT attempt_id, statement_json FROM cmi5_statements \
             WHERE {UNIT_WRITTEN} ORDER BY seq"
        ))?;
        let rows = statement.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
        rows.collect::<Result<_, _>>()?
    };
    rows.into_iter()
        .map(|(attempt_id, json)| {
            let mut statement: Value = serde_json::from_str(&json)?;
            for_recipient(&mut statement, recipient, &attempt_id)?;
            Ok(statement)
        })
        .collect()
}

/// Rewrites a unit statement for a recipient: its actor, its id and its
/// registration become the recipient's, as every built record's are. The
/// pseudonymous identifier the unit was given does not leave in it.
pub(super) fn for_recipient(
    statement: &mut Value,
    recipient: &Recipient,
    attempt_id: &str,
) -> Result<(), RecordError> {
    statement["actor"] = serde_json::to_value(Agent::Agent {
        account: recipient.account().clone(),
    })?;
    if let Some(id) = statement["id"].as_str() {
        let id = recipient.statement_id(&local_id(id));
        statement["id"] = Value::String(id);
    }
    if let Some(context) = statement.get_mut("context").and_then(Value::as_object_mut) {
        if context.contains_key("registration") {
            context.insert(
                "registration".into(),
                Value::String(recipient.registration(attempt_id)),
            );
        }
    }
    if let Some(object) = statement.as_object_mut() {
        // Set by the endpoint for the unit; meaningless to anyone else.
        object.remove("authority");
        object.remove("stored");
    }
    Ok(())
}

/// A unit statement as sending reads it: the statement and what building
/// it for a recipient needs.
#[derive(Debug, Clone)]
pub struct UnitStatement {
    /// The statement id the unit gave it.
    pub id: String,
    pub course_id: String,
    /// When the endpoint stored it, RFC 3339 UTC.
    pub stored_at: String,
    attempt_id: String,
    statement: Value,
    /// The activity the unit was given at launch, a package activity under
    /// the course, and the course's own activity; `None` when the course's
    /// creator is not known.
    activities: Option<(String, String)>,
}

/// The unit statement `id` of a closed session, if it is one.
pub fn load(conn: &Connection, id: &str) -> Result<Option<UnitStatement>, RecordError> {
    struct Found {
        course_id: String,
        stored_at: String,
        attempt_id: String,
        json: String,
        enrollment_id: String,
        element_id: String,
        package_hash: String,
        unit_id: String,
    }
    let found = conn
        .query_row(
            &format!(
                "SELECT en.course_id, cmi5_statements.stored_at, cmi5_statements.attempt_id, \
                        cmi5_statements.statement_json, a.enrollment_id, a.element_id, \
                        a.package_hash, COALESCE(x.activity_id, cmi5_statements.activity_id) \
                 FROM cmi5_statements \
                 JOIN package_attempts a ON a.id = cmi5_statements.attempt_id \
                 JOIN enrollments en ON en.id = a.enrollment_id \
                 LEFT JOIN cmi5_sessions x ON x.id = cmi5_statements.session_id \
                 WHERE cmi5_statements.id = ?1 AND {UNIT_WRITTEN} AND {SESSION_CLOSED}"
            ),
            params![id],
            |row| {
                Ok(Found {
                    course_id: row.get(0)?,
                    stored_at: row.get(1)?,
                    attempt_id: row.get(2)?,
                    json: row.get(3)?,
                    enrollment_id: row.get(4)?,
                    element_id: row.get(5)?,
                    package_hash: row.get(6)?,
                    unit_id: row.get(7)?,
                })
            },
        )
        .optional()?;
    let Some(found) = found else {
        return Ok(None);
    };
    let activities = super::write::package_activity_at(
        conn,
        &found.enrollment_id,
        &found.element_id,
        &found.package_hash,
        &found.unit_id,
    )
    .ok()
    .and_then(|activity| Some((activity.iri().ok()?, activity.course_ref().iri().ok()?)));
    Ok(Some(UnitStatement {
        id: id.to_string(),
        course_id: found.course_id,
        stored_at: found.stored_at,
        attempt_id: found.attempt_id,
        statement: serde_json::from_str(&found.json)?,
        activities,
    }))
}

impl UnitStatement {
    /// The local id its recipients' identifiers are keyed by.
    pub fn local_id(&self) -> String {
        local_id(&self.id)
    }

    /// Whether a record share can take it: its object is the course's
    /// activity or one under it. A unit may name its own activities, and a
    /// share places every statement under a course by its object. True when
    /// the course's activity is not known, so [`Self::build`] says why.
    pub fn about_the_course(&self) -> bool {
        self.activities
            .as_ref()
            .is_none_or(|(_, course)| is_under(self.statement["object"]["id"].as_str(), course))
    }

    /// The statement as `recipient` receives it:
    ///
    /// - rewritten for the recipient ([`for_recipient`]): its actor, id and
    ///   registration are the recipient's;
    /// - named under the course: when neither its object nor its context
    ///   names an activity under the course, the unit's package activity is
    ///   added as a grouping context activity, so a record share's scope
    ///   check finds the course;
    /// - cut to the statement every record goes out as (valid in xAPI 1.0.3
    ///   and 2.0): context extensions, instructor, team, revision and
    ///   statement, attachments, the version and activity extensions and
    ///   `moreInfo` are left out; the timestamp is in UTC (the stored time
    ///   when the unit gave none), a duration at 0.01 s, a verb with no
    ///   display shows its id's last segment. An object that is not an
    ///   activity cannot be sent.
    ///
    /// Refused when the result still carries an identifier the unit was
    /// given (its actor's name or its registration).
    pub fn build(&self, recipient: &Recipient) -> Result<Statement, RecordError> {
        let Some((unit_activity, course_activity)) = &self.activities else {
            return Err(RecordError::Unnamed(format!(
                "course {} has no known creator",
                self.course_id
            )));
        };
        let mut value = self.statement.clone();
        let given: Vec<String> = [
            &value["actor"]["account"]["name"],
            &value["actor"]["mbox"],
            &value["actor"]["mbox_sha1sum"],
            &value["actor"]["openid"],
            &value["context"]["registration"],
        ]
        .into_iter()
        .filter_map(|v| v.as_str().filter(|s| !s.is_empty()).map(str::to_string))
        .collect();
        for_recipient(&mut value, recipient, &self.attempt_id)?;
        if !names_activity_under(&value, course_activity) {
            add_grouping(&mut value, unit_activity);
        }
        let statement = wire(value, &self.stored_at)?;
        let text = serde_json::to_string(&statement)?;
        if given.iter().any(|id| text.contains(id.as_str())) {
            return Err(invalid(
                "the statement repeats an identifier the unit was given",
            ));
        }
        Ok(statement)
    }
}

fn invalid(message: &str) -> RecordError {
    RecordError::Invalid(StatementError::InvalidStatement(message.into()))
}

/// The activities a statement's context names, under any kind, each a list
/// or (xAPI 1.0) a lone activity.
fn context_activities(statement: &Value) -> Vec<&Value> {
    let Some(kinds) = statement["context"]["contextActivities"].as_object() else {
        return Vec::new();
    };
    kinds
        .values()
        .flat_map(|v| match v {
            Value::Array(list) => list.iter().collect::<Vec<_>>(),
            Value::Object(_) => vec![v],
            _ => Vec::new(),
        })
        .collect()
}

/// Whether the object or any context activity is the course's activity or
/// one under it.
fn names_activity_under(statement: &Value, course: &str) -> bool {
    std::iter::once(&statement["object"])
        .chain(context_activities(statement))
        .any(|activity| is_under(activity["id"].as_str(), course))
}

/// Whether `id` is the course's activity or one under it.
fn is_under(id: Option<&str>, course: &str) -> bool {
    id.is_some_and(|id| {
        id == course
            || id
                .strip_prefix(course)
                .is_some_and(|rest| rest.starts_with('/'))
    })
}

fn add_grouping(statement: &mut Value, activity: &str) {
    let entry = serde_json::json!({ "objectType": "Activity", "id": activity });
    let Some(object) = statement.as_object_mut() else {
        return;
    };
    let context = object
        .entry("context")
        .or_insert_with(|| Value::Object(Map::new()));
    if !context.is_object() {
        *context = Value::Object(Map::new());
    }
    let activities = context
        .as_object_mut()
        .expect("an object")
        .entry("contextActivities")
        .or_insert_with(|| Value::Object(Map::new()));
    if !activities.is_object() {
        *activities = Value::Object(Map::new());
    }
    let grouping = activities
        .as_object_mut()
        .expect("an object")
        .entry("grouping")
        .or_insert_with(|| Value::Array(Vec::new()));
    match grouping {
        Value::Array(list) => list.push(entry),
        lone => *lone = Value::Array(vec![lone.take(), entry]),
    }
}

/// Cuts a rewritten unit statement to [`Statement`] and checks it.
fn wire(mut value: Value, stored_at: &str) -> Result<Statement, RecordError> {
    let object = value
        .as_object_mut()
        .ok_or_else(|| invalid("a statement is a JSON object"))?;
    object.retain(|key, _| {
        matches!(
            key.as_str(),
            "id" | "actor" | "verb" | "object" | "timestamp" | "result" | "context"
        )
    });

    let timestamp = object
        .get("timestamp")
        .and_then(Value::as_str)
        .unwrap_or(stored_at);
    let timestamp = chrono::DateTime::parse_from_rfc3339(timestamp)
        .map_err(|_| invalid("the statement's timestamp is not an RFC 3339 time"))?
        .with_timezone(&chrono::Utc)
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    object.insert("timestamp".into(), Value::String(timestamp));

    if let Some(verb) = object.get_mut("verb").and_then(Value::as_object_mut) {
        verb.retain(|key, _| key == "id" || key == "display");
        let named = verb
            .get("display")
            .and_then(Value::as_object)
            .is_some_and(|map| !map.is_empty());
        if !named {
            let id = verb.get("id").and_then(Value::as_str).unwrap_or_default();
            let short = id.rsplit(['/', '#']).next().unwrap_or(id).to_string();
            verb.insert("display".into(), serde_json::json!({ "und": short }));
        }
    }

    match object.get_mut("object") {
        Some(activity) if matches!(activity["objectType"].as_str(), None | Some("Activity")) => {
            wire_activity(activity)
        }
        _ => return Err(invalid("only a statement about an activity can be sent")),
    }

    if let Some(duration) = object
        .get_mut("result")
        .and_then(|result| result.get_mut("duration"))
    {
        if let Some(text) = duration.as_str() {
            *duration = Value::String(truncate_duration(text));
        }
    }

    if let Some(context) = object.get_mut("context").and_then(Value::as_object_mut) {
        context.retain(|key, _| {
            matches!(
                key.as_str(),
                "registration" | "platform" | "language" | "contextActivities"
            )
        });
        if let Some(kinds) = context
            .get_mut("contextActivities")
            .and_then(Value::as_object_mut)
        {
            kinds.retain(|key, _| matches!(key.as_str(), "parent" | "grouping" | "category"));
            for list in kinds.values_mut() {
                if list.is_object() {
                    *list = Value::Array(vec![list.take()]);
                }
                for activity in list.as_array_mut().into_iter().flatten() {
                    wire_activity(activity);
                }
            }
            kinds.retain(|_, list| list.as_array().is_some_and(|l| !l.is_empty()));
            if kinds.is_empty() {
                context.remove("contextActivities");
            }
        }
        if context.is_empty() {
            object.remove("context");
        }
    }

    let statement: Statement = serde_json::from_value(value)
        .map_err(|e| invalid(&format!("the statement cannot be sent as is: {e}")))?;
    statement.validate()?;
    Ok(statement)
}

/// An activity as [`Statement`] carries it: its id and the definition
/// fields valid in both xAPI versions.
fn wire_activity(activity: &mut Value) {
    let Some(object) = activity.as_object_mut() else {
        return;
    };
    object.retain(|key, _| matches!(key.as_str(), "id" | "definition"));
    object.insert("objectType".into(), Value::String("Activity".into()));
    if let Some(definition) = object.get_mut("definition").and_then(Value::as_object_mut) {
        definition.retain(|key, _| {
            matches!(
                key.as_str(),
                "type"
                    | "name"
                    | "description"
                    | "interactionType"
                    | "correctResponsesPattern"
                    | "choices"
                    | "scale"
                    | "source"
                    | "target"
                    | "steps"
            )
        });
        for key in ["choices", "scale", "source", "target", "steps"] {
            for component in definition
                .get_mut(key)
                .and_then(Value::as_array_mut)
                .into_iter()
                .flatten()
            {
                if let Some(component) = component.as_object_mut() {
                    component.retain(|key, _| key == "id" || key == "description");
                }
            }
        }
    }
}

/// A duration's seconds at 0.01 s, as xAPI lets a store keep them.
fn truncate_duration(duration: &str) -> String {
    let Some(at) = duration.find('.') else {
        return duration.to_string();
    };
    let (head, tail) = duration.split_at(at + 1);
    let digits = tail.bytes().take_while(u8::is_ascii_digit).count();
    if digits <= 2 {
        return duration.to_string();
    }
    format!("{head}{}{}", &tail[..2], &tail[digits..])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_duration_keeps_hundredths_of_a_second() {
        assert_eq!(truncate_duration("PT2.125S"), "PT2.12S");
        assert_eq!(truncate_duration("PT1M2.5S"), "PT1M2.5S");
        assert_eq!(truncate_duration("PT3S"), "PT3S");
    }

    #[test]
    fn what_cannot_go_out_is_left_out_and_the_rest_checks() {
        let statement = wire(
            serde_json::json!({
                "id": "8b1e0e5e-7c1a-4d55-9d3c-2a4f9c0b1e11",
                "actor": { "objectType": "Agent", "account": { "homePage": "urn:uuid:044eac38-2871-47c7-a8d8-5c25a8a9479c", "name": "x" } },
                "verb": { "id": "http://adlnet.gov/expapi/verbs/answered" },
                "object": { "id": "https://example.org/q1", "definition": { "moreInfo": "https://example.org" } },
                "context": { "extensions": { "https://example.org/e": 1 }, "contextActivities": { "parent": { "id": "https://example.org/p" } } },
                "version": "1.0.3"
            }),
            "2026-11-20T09:00:00.000Z",
        )
        .expect("sendable");
        let value = serde_json::to_value(&statement).unwrap();
        assert_eq!(value["timestamp"], "2026-11-20T09:00:00.000Z");
        assert_eq!(value["verb"]["display"]["und"], "answered");
        assert!(value["object"]["definition"].get("moreInfo").is_none());
        assert!(value["context"].get("extensions").is_none());
        assert_eq!(
            value["context"]["contextActivities"]["parent"][0]["id"],
            "https://example.org/p"
        );
    }

    #[test]
    fn a_statement_about_anything_but_an_activity_is_not_sent() {
        let refused = wire(
            serde_json::json!({
                "id": "8b1e0e5e-7c1a-4d55-9d3c-2a4f9c0b1e11",
                "actor": { "objectType": "Agent", "account": { "homePage": "urn:uuid:044eac38-2871-47c7-a8d8-5c25a8a9479c", "name": "x" } },
                "verb": { "id": "http://adlnet.gov/expapi/verbs/answered", "display": { "en-US": "answered" } },
                "object": { "objectType": "Agent", "mbox": "mailto:someone@example.org" }
            }),
            "2026-11-20T09:00:00.000Z",
        );
        assert!(refused.is_err());
    }
}
