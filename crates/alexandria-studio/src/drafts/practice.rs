//! Learner-facing questions in a course release. Keeping a quiz approves its
//! questions; keeping a ladder on an existing quiz approves only that item.
use std::collections::{HashMap, HashSet};

use rusqlite::Connection;
use serde::Deserialize;
use serde_json::{json, Value};

use super::Quiz;
use crate::Result;

pub fn reviewed_practice_items(
    conn: &Connection,
    course_id: &str,
) -> Result<HashMap<String, HashSet<String>>> {
    let mut items = HashMap::<String, HashSet<String>>::new();
    let mut stmt = conn.prepare(
        "SELECT json_extract(value,'$.draft.kept_element_id'), json_extract(value,'$.element_id'),
                json_extract(value,'$.draft.item'),
                coalesce(json_extract(value,'$.draft.reviewed_output'), json_extract(value,'$.steps[0].output'))
           FROM studio_documents WHERE kind='run' AND json_extract(value,'$.course_id')=?1
            AND json_extract(value,'$.status')='applied' AND json_extract(value,'$.draft.reviewed')=1
            AND json_extract(value,'$.draft.kind') IN ('quiz','hint_ladder')",
    )?;
    let mut rows = stmt.query([course_id])?;
    while let Some(row) = rows.next()? {
        if let Some(quiz_id) = row.get::<_, Option<String>>(0)? {
            let quiz: Quiz = serde_json::from_str(&row.get::<_, String>(3)?)?;
            items
                .entry(quiz_id)
                .or_default()
                .extend((1..=quiz.questions.len()).map(|number| format!("q{number}")));
        } else if let Some(question_id) = row.get::<_, Option<String>>(2)? {
            items.entry(row.get(1)?).or_default().insert(question_id);
        }
    }
    Ok(items)
}

#[derive(Deserialize)]
struct PracticeQuestion {
    id: String,
    prompt: Option<String>,
    question: Option<String>,
    options: Vec<String>,
    correct_index: Option<usize>,
    correct_indices: Option<Vec<usize>>,
    points: Option<f64>,
    #[serde(default)]
    hints: Vec<String>,
    #[serde(rename = "type")]
    kind: Option<String>,
}

/// A serialized quiz containing only the self-check fields of reviewed practice items.
pub struct PracticeRelease(String);

impl PracticeRelease {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// Projects only the fields the practice player uses. Author notes, other
/// items, and grading configuration cannot enter the public blob.
pub fn practice_release(body: &str, approved: &HashSet<String>) -> Result<Option<PracticeRelease>> {
    let source: Value = serde_json::from_str(body)?;
    let mut questions = Vec::new();
    for question in source["questions"].as_array().into_iter().flatten() {
        if !question["id"]
            .as_str()
            .is_some_and(|id| approved.contains(id))
        {
            continue;
        }
        let q: PracticeQuestion = serde_json::from_value(question.clone())?;
        let indices = q
            .correct_indices
            .unwrap_or_else(|| q.correct_index.into_iter().collect());
        let kind = q.kind.as_deref().unwrap_or("single_choice");
        let prompt = q.prompt.or(q.question).unwrap_or_default();
        if !matches!(kind, "single_choice" | "multiple_choice" | "true_false")
            || prompt.trim().is_empty()
            || indices.is_empty()
            || indices.iter().any(|&i| i >= q.options.len())
        {
            return Err(crate::Error::Invalid(
                "Review the practice question before publishing".into(),
            ));
        }
        questions.push(
            json!({"id":q.id, "prompt":prompt, "type":kind, "options":q.options,
            "correct_indices":indices, "points":q.points.unwrap_or(1.0), "hints":q.hints}),
        );
    }
    if questions.is_empty() {
        return Ok(None);
    }
    let mut result = json!({"questions":questions});
    if let Some(threshold) = source["pass_threshold"].as_f64() {
        result["pass_threshold"] = json!(threshold);
    }
    Ok(Some(PracticeRelease(result.to_string())))
}
