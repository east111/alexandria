//! Ranked keyword search over local palette metadata in one profile.
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

pub const SCHEMA: &str = include_str!("keyword_search_schema.sql");

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct KeywordHit {
    pub kind: String,
    pub id: String,
    pub title: String,
}

pub fn search(conn: &Connection, query: &str) -> rusqlite::Result<Vec<KeywordHit>> {
    let indexed: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'keyword_search_fts')",
        [],
        |row| row.get(0),
    )?;
    if !indexed {
        return Ok(Vec::new());
    }

    // Match the spike's unicode61 token boundaries, including combining marks.
    // Only the tokenizer's output enters MATCH; the typed text is always data.
    let end = query
        .char_indices()
        .nth(512)
        .map_or(query.len(), |(i, _)| i);
    // This table-valued function needs an input and has no stored rows. Keep
    // it on the connection so every persistent table remains scannable.
    conn.execute_batch(
        "CREATE VIRTUAL TABLE IF NOT EXISTS temp.keyword_tokens USING fts3tokenize(unicode61, 'remove_diacritics=2')",
    )?;
    let mut tokenizer = conn.prepare_cached(
        "SELECT token FROM temp.keyword_tokens WHERE input = ?1 ORDER BY position LIMIT 32",
    )?;
    let tokens = tokenizer
        .query_map([&query[..end]], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if tokens.is_empty() {
        return Ok(Vec::new());
    }
    let prefixes = tokens
        .into_iter()
        .map(|token| format!("\"{token}\"*"))
        .collect::<Vec<_>>()
        .join(" OR ");
    let mut stmt = conn.prepare_cached(include_str!("keyword_search_query.sql"))?;
    let rows = stmt.query_map(params![prefixes], |row| {
        Ok(KeywordHit {
            kind: row.get(0)?,
            id: row.get(1)?,
            title: row.get(2)?,
        })
    })?;
    rows.collect()
}
