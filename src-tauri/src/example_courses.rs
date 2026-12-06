//! Example courses imported from the bundled corpus, and whether anyone has
//! edited one since. An import records a snapshot hash of the course's
//! authored rows in `app_settings`; a course whose rows still hash to it is
//! untouched.

/// Whether `course_id` is an example course nobody has edited since it was
/// imported: its recorded import snapshot still matches its rows. A course
/// with no recorded snapshot is not one.
pub fn is_untouched_example(conn: &rusqlite::Connection, course_id: &str) -> Result<bool, String> {
    let recorded: Option<String> = conn
        .query_row(
            "SELECT value FROM app_settings WHERE key=?1",
            [snapshot_key(course_id)],
            |r| r.get(0),
        )
        .ok();
    match recorded {
        Some(recorded) => Ok(recorded == db_snapshot(conn, course_id)?),
        None => Ok(false),
    }
}

pub fn snapshot_key(course_id: &str) -> String {
    format!("example_course_snapshot:{course_id}")
}

/// Hash of an example course's authored rows. Plugin CIDs and versions are
/// left out because they follow the bundled plugin bytes, not the author.
pub fn db_snapshot(conn: &rusqlite::Connection, course_id: &str) -> Result<String, String> {
    let mut lines: Vec<String> = Vec::new();
    let course: (String, Option<String>) = conn
        .query_row(
            "SELECT title,description FROM courses WHERE id=?1",
            [course_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|e| e.to_string())?;
    lines.push(serde_json::json!(["course", course.0, course.1]).to_string());
    let mut chapters = conn
        .prepare("SELECT id,title,description,position FROM course_chapters WHERE course_id=?1")
        .map_err(|e| e.to_string())?;
    for row in chapters
        .query_map([course_id], |r| {
            Ok(serde_json::json!([
                "chapter",
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, i64>(3)?
            ]))
        })
        .map_err(|e| e.to_string())?
    {
        lines.push(row.map_err(|e| e.to_string())?.to_string());
    }
    let mut elements = conn
        .prepare("SELECT e.id,e.chapter_id,e.title,e.element_type,e.content_inline,e.content_cid,e.duration_seconds,e.position FROM course_elements e JOIN course_chapters c ON c.id=e.chapter_id WHERE c.course_id=?1")
        .map_err(|e| e.to_string())?;
    for row in elements
        .query_map([course_id], |r| {
            Ok(serde_json::json!([
                "element",
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, Option<i64>>(6)?,
                r.get::<_, i64>(7)?
            ]))
        })
        .map_err(|e| e.to_string())?
    {
        lines.push(row.map_err(|e| e.to_string())?.to_string());
    }
    Ok(hash_lines(lines))
}

/// BLAKE3 of the sorted lines, one per row.
pub fn hash_lines(mut lines: Vec<String>) -> String {
    lines.sort();
    blake3::hash(lines.join("\n").as_bytes())
        .to_hex()
        .to_string()
}
