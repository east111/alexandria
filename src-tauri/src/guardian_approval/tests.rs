//! The queue's own rules on each side, with no link in between. The
//! two-profile exchange over `handle_guardian_request` is tested in
//! `crate::p2p::guardian`.

use chrono::{Duration, Utc};
use rusqlite::Connection;

use super::*;
use crate::db::Database;

fn db() -> Database {
    let db = Database::open_in_memory().unwrap();
    db.run_migrations().unwrap();
    db
}

/// Guardian side: a linked ward on `link_id`, seen as `name`.
fn ward_link(conn: &Connection, link_id: &str, name: &str) {
    conn.execute(
        "INSERT INTO guardian_links (id, side, peer_did, peer_display_name, shared_key, status)
         VALUES (?1, 'guardian', 'did:key:zWard', ?2, zeroblob(32), 'active')",
        [link_id, name],
    )
    .unwrap();
}

fn guardian_link(conn: &Connection, link_id: &str) {
    conn.execute(
        "INSERT INTO guardian_links (id, side, peer_did, peer_display_name, shared_key, status)
         VALUES (?1, 'ward', 'did:key:zGuardian', 'Priya', zeroblob(32), 'active')",
        [link_id],
    )
    .unwrap();
}

fn ai() -> ApprovalPayload {
    ApprovalPayload::AiConnection {
        connection_name: "Work OpenAI".into(),
        endpoint: "https://api.openai.com/v1".into(),
        model: "gpt-5.1-mini".into(),
    }
}

fn request(id: &str, payload: ApprovalPayload, expires_at: Option<String>) -> ApprovalRequest {
    ApprovalRequest {
        request_id: id.into(),
        binding: binding_of(&payload).unwrap(),
        requested_at: "2026-12-04T10:00:00Z".into(),
        expires_at,
        payload,
    }
}

#[test]
fn a_guardian_receives_answers_and_delivers_a_wards_request() {
    let db = db();
    let conn = db.conn();
    ward_link(conn, "link", "Arjun");
    let now = Utc::now();
    // The ward re-sends until the link acknowledges; a repeat is one
    // request and one notification.
    assert!(receive_request(conn, "link", &request("req", ai(), None))
        .unwrap()
        .is_some());
    assert!(receive_request(conn, "link", &request("req", ai(), None))
        .unwrap()
        .is_none());
    let listed = ward_requests(conn).unwrap();
    assert_eq!(listed.len(), 1, "{listed:?}");
    let first = &listed[0];
    assert_eq!(
        (
            first.id.as_str(),
            first.link_id.as_str(),
            first.ward_name.as_deref(),
            first.kind,
            first.status
        ),
        (
            "req",
            "link",
            Some("Arjun"),
            GuardianRequestKind::AiConnection,
            GuardianRequestStatus::Pending
        )
    );
    assert!(undelivered(conn, "link").unwrap().is_empty());

    assert!(answer(conn, "link", "req", GuardianAnswer::Allow, now).unwrap());
    let allow = ApprovalAnswer {
        request_id: "req".into(),
        binding: "https://api.openai.com/v1".into(),
        answer: GuardianAnswer::Allow,
    };
    assert_eq!(undelivered(conn, "link").unwrap(), vec![allow.clone()]);
    assert_eq!(
        ward_requests(conn).unwrap()[0].status,
        GuardianRequestStatus::Approved
    );

    // Withdrawn while the Allow is in flight: its acknowledgement must not
    // mark the withdrawal delivered.
    assert!(answer(conn, "link", "req", GuardianAnswer::Withdraw, now).unwrap());
    assert!(!mark_delivered(conn, "link", &allow).unwrap());
    let withdraw = ApprovalAnswer {
        answer: GuardianAnswer::Withdraw,
        ..allow
    };
    assert_eq!(undelivered(conn, "link").unwrap(), vec![withdraw.clone()]);
    assert!(mark_delivered(conn, "link", &withdraw).unwrap());
    assert!(undelivered(conn, "link").unwrap().is_empty());
    assert!(ward_requests(conn).unwrap()[0].delivered);
    // Withdrawn is final, as is a declined request: the ward asks again.
    assert!(!answer(conn, "link", "req", GuardianAnswer::Allow, now).unwrap());
    receive_request(conn, "link", &request("second", ai(), None)).unwrap();
    assert!(answer(conn, "link", "second", GuardianAnswer::Decline, now).unwrap());
    assert!(!answer(conn, "link", "second", GuardianAnswer::Allow, now).unwrap());
    assert!(!answer(conn, "link", "second", GuardianAnswer::Withdraw, now).unwrap());
    // An unknown request is not found.
    assert!(!answer(conn, "link", "nope", GuardianAnswer::Allow, now).unwrap());
}

#[test]
fn an_answer_through_one_guardian_link_never_touches_another_links_request() {
    let db = db();
    let conn = db.conn();
    ward_link(conn, "sam", "Sam");
    ward_link(conn, "alex", "Alex");
    let now = Utc::now();
    // Two wards whose requests share an id.
    receive_request(conn, "sam", &request("req", ai(), None)).unwrap();
    receive_request(conn, "alex", &request("req", ai(), None)).unwrap();
    assert!(answer(conn, "sam", "req", GuardianAnswer::Allow, now).unwrap());
    let status = |link: &str| {
        ward_requests(conn)
            .unwrap()
            .into_iter()
            .find(|r| r.link_id == link)
            .unwrap()
            .status
    };
    assert_eq!(status("sam"), GuardianRequestStatus::Approved);
    assert_eq!(status("alex"), GuardianRequestStatus::Pending);
    assert!(undelivered(conn, "alex").unwrap().is_empty());
    let sent = undelivered(conn, "sam").unwrap().remove(0);
    assert!(!mark_delivered(conn, "alex", &sent).unwrap());
    assert!(mark_delivered(conn, "sam", &sent).unwrap());
    // A link this profile is the ward on, or a revoked link, answers nothing.
    guardian_link(conn, "link");
    conn.execute(
        "INSERT INTO guardian_ward_requests (id, link_id, kind, payload_json, binding, requested_at, status, received_at)
         VALUES ('req', 'link', 'ai_connection', '{}', 'x', '2026-12-04T00:00:00Z', 'pending', '2026-12-04T00:00:00Z')",
        [],
    )
    .unwrap();
    assert!(!answer(conn, "link", "req", GuardianAnswer::Allow, now).unwrap());
    conn.execute(
        "UPDATE guardian_links SET status = 'revoked' WHERE id = 'alex'",
        [],
    )
    .unwrap();
    assert!(!answer(conn, "alex", "req", GuardianAnswer::Allow, now).unwrap());
    // The overview lists active guardian links only.
    let listed: Vec<String> = ward_requests(conn)
        .unwrap()
        .into_iter()
        .map(|r| r.link_id)
        .collect();
    assert_eq!(listed, vec!["sam".to_string()]);
}

#[test]
fn a_pending_request_past_its_expiry_reads_as_expired_and_cannot_be_allowed() {
    let db = db();
    let conn = db.conn();
    ward_link(conn, "link", "Arjun");
    let now = Utc::now();
    let past = (now - Duration::minutes(1)).to_rfc3339();
    receive_request(conn, "link", &request("req", ai(), Some(past))).unwrap();
    assert_eq!(
        ward_requests(conn).unwrap()[0].status,
        GuardianRequestStatus::Expired
    );
    assert!(!answer(conn, "link", "req", GuardianAnswer::Allow, now).unwrap());
}

#[test]
fn a_ward_needs_a_guardian_and_asks_only_within_bounds() {
    let db = db();
    let conn = db.conn();
    let now = Utc::now();
    assert!(matches!(
        ask(conn, "c1", ai(), None, now),
        Err(ApprovalError::NoGuardian)
    ));
    guardian_link(conn, "link");
    let many = ApprovalPayload::RecordDestination(DestinationAsk {
        endpoint: "https://lrs.example.org/xapi/".into(),
        location: "remote".into(),
        course_titles: (0..65).map(|i| format!("Course {i}")).collect(),
        include_interactions: false,
        identifier: "pairwise".into(),
        actor_name: "a7f3".into(),
    });
    assert!(matches!(
        ask(conn, "d1", many, None, now),
        Err(ApprovalError::Invalid(_))
    ));
    let long_title = ApprovalPayload::OrgGrant(GrantAsk {
        organisation: "Northwind".into(),
        domain: "northwind.example".into(),
        purpose: "Admissions".into(),
        skills: vec![GrantSkillAsk {
            name: "x".repeat(201),
            bloom_level: "apply".into(),
        }],
        keep_in_sync: false,
        records: None,
    });
    assert!(matches!(
        ask(conn, "r1", long_title, None, now),
        Err(ApprovalError::Invalid(_))
    ));
    let asked = ask(conn, "c1", ai(), None, now).unwrap();
    assert_eq!(asked.status, GuardianRequestStatus::Pending);
    assert_eq!(
        latest(conn, GuardianRequestKind::AiConnection, "c1", None)
            .unwrap()
            .unwrap()
            .id,
        asked.id
    );
    // Dismissing applies to an outcome, not to a pending request.
    assert!(dismiss(conn, &asked.id).is_err());
    cancel(conn, &asked.id, now).unwrap();
    dismiss(conn, &asked.id).unwrap();
    assert!(request_by_id(conn, &asked.id).unwrap().unwrap().dismissed);
}

#[test]
fn the_supervised_predicate_covers_minors_and_wards() {
    let db = db();
    let conn = db.conn();
    conn.execute(
        "INSERT INTO local_identity (id, stake_address, payment_address, birthdate) \
         VALUES (1, 'stake', 'addr', '1990-01-01')",
        [],
    )
    .unwrap();
    assert!(!supervised(conn).unwrap());
    guardian_link(conn, "link");
    assert!(
        supervised(conn).unwrap(),
        "an adult with an active guardian link"
    );
    conn.execute("UPDATE guardian_links SET status = 'revoked'", [])
        .unwrap();
    assert!(!supervised(conn).unwrap());
    let minor = (Utc::now() - Duration::days(365 * 15))
        .format("%Y-%m-%d")
        .to_string();
    conn.execute("UPDATE local_identity SET birthdate = ?1", [minor])
        .unwrap();
    assert!(supervised(conn).unwrap(), "a minor by birthdate");
}
