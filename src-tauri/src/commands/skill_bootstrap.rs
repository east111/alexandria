//! Bootstrap a learner's current skill graph from uploaded documents.
//!
//! A new user uploads a resume / academic transcript / credential; the text is
//! matched on-device against the taxonomy (reusing the JD parser) and the user
//! confirms which skills to claim. Each confirmed skill becomes a *self-issued*
//! `SelfAssertion` VC carrying a provenance tier — a bare resume yields
//! `DocumentBacked`, an accredited-institution document yields
//! `AccreditedDocument` — so the aggregation confidence (Phase A) ranks
//! accredited evidence above self-made resumes. The uploaded file's content
//! hash is stored in `evidence_refs`.
//!
//! These are low-confidence starting points; dynamic assessments (Phase D)
//! raise them by issuing higher-weight `AssessmentCredential`s.

use crate::credentials::Issuer;
use crate::profile::scope::ProfileState as State;
use rusqlite::Connection;
use serde::Deserialize;
use std::time::Duration;

use crate::commands::goal_templates::SkillSuggestion;
use crate::db::executor::DatabaseWorkload;
use crate::domain::vc::{Claim, CredentialType, ProvenanceTier, SkillClaim};
use crate::goals::jd_parser::{extract_skills, SkillEntry};
use crate::AppState;

/// What kind of document the skills were extracted from — sets the provenance
/// tier of the resulting claims.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DocType {
    /// Self-authored resume/CV — a document, but self-made.
    Resume,
    /// Academic transcript from an accredited school/university.
    Transcript,
    /// Other accredited-institution credential document.
    AccreditedCredential,
}

impl DocType {
    fn provenance(self) -> ProvenanceTier {
        match self {
            DocType::Resume => ProvenanceTier::DocumentBacked,
            DocType::Transcript | DocType::AccreditedCredential => {
                ProvenanceTier::AccreditedDocument
            }
        }
    }
}

/// Self-asserted claims from an uploaded document start at a modest,
/// explicitly-unverified score. The provenance tier + SelfAssertion type
/// weight keep the aggregated confidence low until an assessment verifies it.
const BOOTSTRAP_SCORE: f64 = 0.5;
const BOOTSTRAP_LEVEL: u8 = 2;

fn load_skill_entries(conn: &Connection) -> Result<Vec<SkillEntry>, String> {
    let mut stmt = conn
        .prepare("SELECT id, name, synonyms FROM skills")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
            ))
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        let (id, name, syn) = row.map_err(|e| e.to_string())?;
        let synonyms = syn
            .unwrap_or_default()
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        out.push(SkillEntry { id, name, synonyms });
    }
    Ok(out)
}

/// Pure: match document text against the taxonomy, returning suggestions with
/// display names. Shared shape with the JD resolver's suggestions.
fn suggest_from_text(conn: &Connection, text: &str) -> Result<Vec<SkillSuggestion>, String> {
    let entries = load_skill_entries(conn)?;
    let names: std::collections::HashMap<&str, &str> = entries
        .iter()
        .map(|e| (e.id.as_str(), e.name.as_str()))
        .collect();
    Ok(extract_skills(text, &entries)
        .into_iter()
        .map(|c| SkillSuggestion {
            name: names
                .get(c.skill_id.as_str())
                .copied()
                .unwrap_or("")
                .to_string(),
            skill_id: c.skill_id,
            score: c.score,
            matched: c.matched,
        })
        .collect())
}

// ---- Text extraction ----------------------------------------------------

/// Largest uploaded document whose text is extracted (20 MiB). The upload
/// screen checks the same limit before it reads the file.
pub(crate) const MAX_DOCUMENT_BYTES: usize = 20 * 1024 * 1024;

/// How long text extraction may run before the screen falls back to pasted
/// text. Extraction runs on a blocking thread, off the request path.
const EXTRACT_TIME_LIMIT: Duration = Duration::from_secs(15);

/// Extracted text is cut to this many bytes (1 MiB), well past any resume.
const MAX_EXTRACTED_TEXT_BYTES: usize = 1024 * 1024;

/// Why no text came back from an uploaded document. The screen shows one
/// sentence for all of them; the variants keep the logs and tests precise.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub(crate) enum ExtractError {
    #[error("this file is larger than 20 MiB")]
    TooLarge,
    #[error("reading text from this file took too long")]
    TimedOut,
    #[error("couldn't read text from this file")]
    Unreadable,
}

/// Text of an uploaded document, for skill matching.
pub(crate) async fn extract_document_text(data: Vec<u8>) -> Result<String, ExtractError> {
    extract_with(data, EXTRACT_TIME_LIMIT, pdf_or_plain_text).await
}

/// Size check, then `extractor` on a blocking thread under `time_limit`.
async fn extract_with<F>(
    data: Vec<u8>,
    time_limit: Duration,
    extractor: F,
) -> Result<String, ExtractError>
where
    F: FnOnce(&[u8]) -> Result<String, ExtractError> + Send + 'static,
{
    if data.len() > MAX_DOCUMENT_BYTES {
        log::debug!(
            "bootstrap: document of {} bytes is over the size limit",
            data.len()
        );
        return Err(ExtractError::TooLarge);
    }
    let task = tokio::task::spawn_blocking(move || extractor(&data));
    match tokio::time::timeout(time_limit, task).await {
        Err(_) => {
            // A blocking thread cannot be cancelled; its result is dropped.
            log::debug!("bootstrap: text extraction passed the time limit");
            Err(ExtractError::TimedOut)
        }
        Ok(Err(join_error)) => {
            // A parser panic (in unwinding builds) surfaces here as a join error.
            log::debug!(
                "bootstrap: text extraction stopped (panicked: {})",
                join_error.is_panic()
            );
            Err(ExtractError::Unreadable)
        }
        Ok(Ok(result)) => result.map(|text| cut_to_limit(text, MAX_EXTRACTED_TEXT_BYTES)),
    }
}

/// `text` cut to at most `limit` bytes, at a character boundary.
fn cut_to_limit(mut text: String, limit: usize) -> String {
    if text.len() > limit {
        log::debug!("bootstrap: extracted text cut to {limit} bytes");
        let mut end = limit;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        text.truncate(end);
    }
    text
}

/// PDFs are parsed on-device; other bytes must be UTF-8 text.
fn pdf_or_plain_text(data: &[u8]) -> Result<String, ExtractError> {
    if data.starts_with(b"%PDF") {
        // The parser's error can quote the file, so only the fact is logged.
        pdf_extract::extract_text_from_mem(data).map_err(|_| {
            log::debug!("bootstrap: PDF text could not be read");
            ExtractError::Unreadable
        })
    } else {
        String::from_utf8(data.to_vec()).map_err(|_| {
            log::debug!("bootstrap: document is neither PDF nor UTF-8 text");
            ExtractError::Unreadable
        })
    }
}

// ---- Tauri commands -----------------------------------------------------

/// Extract plain text from an uploaded document's bytes for skill matching.
/// PDFs are parsed on-device; other bytes must be UTF-8 text. A document over
/// [`MAX_DOCUMENT_BYTES`], or one whose parse fails or passes the time limit,
/// returns an error; a scanned PDF returns empty text. Either way the screen
/// asks the user to paste the text. Operates only on bytes the caller already
/// holds — it is not a file-read primitive.
#[tauri::command]
pub async fn bootstrap_extract_text(
    _profile: crate::profile::scope::ProfileLease,
    data: Vec<u8>,
) -> Result<String, String> {
    extract_document_text(data).await.map_err(|e| e.to_string())
}

/// Extract candidate skills from document text (the frontend supplies the text
/// — pasted, or read from a `.txt`/`.md` file). Suggestions only; nothing is
/// claimed until `bootstrap_confirm`.
#[tauri::command]
pub async fn bootstrap_extract(
    state: State<'_, AppState>,
    text: String,
) -> Result<Vec<SkillSuggestion>, String> {
    state
        .db_executor
        .execute(
            DatabaseWorkload::Learner,
            state.profile_lease(),
            "skill_bootstrap.extract",
            move |db| suggest_from_text(db.conn(), &text),
        )
        .await
}

/// Issue self-asserted skill VCs for the confirmed skills, tagged with the
/// document's provenance tier and the uploaded file's content hash, then
/// recompute derived skill states. Returns the number of skills claimed.
#[tauri::command]
pub async fn bootstrap_confirm(
    state: State<'_, AppState>,
    skill_ids: Vec<String>,
    doc_type: DocType,
    content_hash: Option<String>,
) -> Result<u32, String> {
    if skill_ids.is_empty() {
        return Ok(0);
    }
    let issuer = Issuer::from_keystore(&state.keystore)
        .await
        .map_err(|e| e.to_string())?;
    let issuer_did = issuer.did().clone();
    let now = crate::clock::now_rfc3339();
    let provenance = doc_type.provenance();
    let evidence_refs: Vec<String> = content_hash.into_iter().collect();

    state
        .db_executor
        .execute(
            DatabaseWorkload::Learner,
            state.profile_lease(),
            "skill_bootstrap.confirm",
            move |db| {
                let conn = db.conn();
                let mut claimed = 0u32;
                for skill_id in skill_ids {
                    let claim = SkillClaim {
                        skill_id,
                        level: BOOTSTRAP_LEVEL,
                        score: BOOTSTRAP_SCORE,
                        evidence_refs: evidence_refs.clone(),
                        rubric_version: None,
                        assessment_method: Some("document_bootstrap".into()),
                        provenance: Some(provenance),
                    };
                    let req = crate::credentials::IssueCredentialRequest {
                        credential_type: CredentialType::SelfAssertion,
                        subject: issuer_did.clone(), // self-issued
                        claim: Claim::Skill(claim),
                        evidence_refs: evidence_refs.clone(),
                        expiration_date: None,
                        supersedes: None,
                        integrity_session_id: None,
                        integrity_policy: None,
                    };
                    match crate::credentials::issue(conn, &issuer, &req, &now) {
                        Ok(_) => claimed += 1,
                        Err(error) => log::warn!("bootstrap: skipping skill claim: {error}"),
                    }
                }

                // Refresh derived confidence so the new (low-tier) skills appear.
                let _ = crate::aggregation::store::recompute_all_impl(conn, &now);
                Ok(claimed)
            },
        )
        .await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE skills (id TEXT PRIMARY KEY, name TEXT, synonyms TEXT);
             INSERT INTO skills VALUES ('skill_js','JavaScript','js,node.js');
             INSERT INTO skills VALUES ('skill_sql','SQL','postgres');",
        )
        .unwrap();
        conn
    }

    /// A minimal one-page PDF whose page shows `text` in Helvetica.
    fn pdf_with_text(text: &str) -> Vec<u8> {
        let content = format!("BT /F1 18 Tf 72 712 Td ({text}) Tj ET");
        let objects = [
            "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_string(),
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] \
             /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>"
                .to_string(),
            format!(
                "<< /Length {} >>\nstream\n{content}\nendstream",
                content.len()
            ),
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string(),
        ];
        let mut out = b"%PDF-1.4\n".to_vec();
        let mut offsets = Vec::new();
        for (i, body) in objects.iter().enumerate() {
            offsets.push(out.len());
            out.extend_from_slice(format!("{} 0 obj\n{body}\nendobj\n", i + 1).as_bytes());
        }
        let xref = out.len();
        out.extend_from_slice(format!("xref\n0 {}\n", objects.len() + 1).as_bytes());
        out.extend_from_slice(b"0000000000 65535 f \n");
        for offset in offsets {
            out.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
        }
        out.extend_from_slice(
            format!(
                "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
                objects.len() + 1
            )
            .as_bytes(),
        );
        out
    }

    #[tokio::test]
    async fn reads_text_from_a_pdf() {
        let text = extract_document_text(pdf_with_text("Rust and Postgres"))
            .await
            .unwrap();
        assert!(text.contains("Rust and Postgres"), "got {text:?}");
    }

    #[tokio::test]
    async fn refuses_a_document_over_the_size_limit() {
        let mut data = pdf_with_text("Rust");
        data.resize(MAX_DOCUMENT_BYTES + 1, b' ');
        assert_eq!(
            extract_document_text(data).await,
            Err(ExtractError::TooLarge)
        );
    }

    #[tokio::test]
    async fn reads_a_document_at_the_size_limit() {
        let mut data = b"SQL".to_vec();
        data.resize(MAX_DOCUMENT_BYTES, b' ');
        assert!(extract_document_text(data)
            .await
            .unwrap()
            .starts_with("SQL"));
    }

    #[tokio::test]
    async fn passes_plain_text_through() {
        let text = extract_document_text("Wrote SQL — daily".as_bytes().to_vec())
            .await
            .unwrap();
        assert_eq!(text, "Wrote SQL — daily");
    }

    #[tokio::test]
    async fn refuses_bytes_that_are_neither_pdf_nor_text() {
        let png = vec![
            0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0x00, 0xfe,
        ];
        assert_eq!(
            extract_document_text(png).await,
            Err(ExtractError::Unreadable)
        );
    }

    #[tokio::test]
    async fn refuses_a_truncated_pdf() {
        let pdf = pdf_with_text("Rust and Postgres");
        let cut = pdf[..pdf.len() / 2].to_vec();
        assert_eq!(
            extract_document_text(cut).await,
            Err(ExtractError::Unreadable)
        );
    }

    #[tokio::test]
    async fn gives_up_on_an_extractor_that_runs_past_the_time_limit() {
        let (release, wait) = std::sync::mpsc::channel::<()>();
        let result = extract_with(b"text".to_vec(), Duration::from_millis(50), move |_| {
            let _ = wait.recv();
            Ok("late".into())
        })
        .await;
        assert_eq!(result, Err(ExtractError::TimedOut));
        drop(release);
    }

    #[tokio::test]
    async fn a_panicking_extractor_returns_an_error() {
        let result = extract_with(b"text".to_vec(), Duration::from_secs(5), |_| {
            panic!("parser bug")
        })
        .await;
        assert_eq!(result, Err(ExtractError::Unreadable));
    }

    #[tokio::test]
    async fn cuts_extracted_text_at_the_output_limit() {
        // Three-byte characters, so the cut lands inside one.
        let long = "€".repeat(MAX_EXTRACTED_TEXT_BYTES / 3 + 10);
        let text = extract_with(b"x".to_vec(), Duration::from_secs(5), move |_| Ok(long))
            .await
            .unwrap();
        assert!(text.len() <= MAX_EXTRACTED_TEXT_BYTES);
        assert!(text.len() > MAX_EXTRACTED_TEXT_BYTES - 3);
        assert!(text.chars().all(|c| c == '€'));
    }

    #[test]
    fn doc_type_maps_to_provenance_tier() {
        assert_eq!(DocType::Resume.provenance(), ProvenanceTier::DocumentBacked);
        assert_eq!(
            DocType::Transcript.provenance(),
            ProvenanceTier::AccreditedDocument
        );
        assert!(DocType::Transcript.provenance() > DocType::Resume.provenance());
    }

    #[test]
    fn suggests_skills_from_document_text() {
        let conn = setup();
        let s = suggest_from_text(&conn, "Built services in JavaScript and Postgres.").unwrap();
        let ids: Vec<_> = s.iter().map(|x| x.skill_id.as_str()).collect();
        assert!(ids.contains(&"skill_js") && ids.contains(&"skill_sql"));
        assert!(s.iter().any(|x| x.name == "JavaScript"));
    }
}
