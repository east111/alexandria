//! Compare-and-set prevents an indexer finishing late from reviving an old
//! passage. The caller supplies the open profile connection at both boundaries.
use super::{cosine, Vector, WIDTH};
use crate::keyword_search::KeywordHit;
use rusqlite::{params, Connection};

pub struct Document {
    pub row: i64,
    pub hit: KeywordHit,
    pub passage: String,
}

pub fn pending(conn: &Connection, revision: &str) -> rusqlite::Result<Option<Document>> {
    // A description can change while the joined keyword fields happen to
    // concatenate to the same text. Check the actual E5 input as well.
    let mut statement = conn.prepare_cached(
        "SELECT d.document_id, d.kind, d.entry_id, d.title, d.passage, v.input_hash
         FROM meaning_documents d LEFT JOIN meaning_vectors v
           ON v.document_id = d.document_id AND v.revision = ?1 ORDER BY d.document_id",
    )?;
    let mut rows = statement.query([revision])?;
    while let Some(r) = rows.next()? {
        let passage = r.get_ref(4)?.as_str()?;
        if r.get_ref(5)?.as_blob_or_null()? != Some(blake3::hash(passage.as_bytes()).as_bytes()) {
            return Ok(Some(Document {
                row: r.get(0)?,
                hit: KeywordHit {
                    kind: r.get(1)?,
                    id: r.get(2)?,
                    title: r.get(3)?,
                },
                passage: passage.to_owned(),
            }));
        }
    }
    Ok(None)
}

pub fn save(
    conn: &Connection,
    doc: &Document,
    revision: &str,
    vector: &Vector,
) -> rusqlite::Result<()> {
    let bytes: Vec<u8> = vector.iter().flat_map(|v| v.to_le_bytes()).collect();
    conn.execute(
        "INSERT OR REPLACE INTO meaning_vectors (document_id, input_hash, revision, vector)
        SELECT document_id, ?1, ?2, ?3 FROM meaning_documents
        WHERE document_id = ?4 AND kind = ?5 AND entry_id = ?6 AND passage = ?7",
        params![
            blake3::hash(doc.passage.as_bytes()).as_bytes(),
            revision,
            bytes,
            doc.row,
            doc.hit.kind,
            doc.hit.id,
            doc.passage
        ],
    )?;
    Ok(())
}

/// Only rank a complete, current visible catalogue. Joining the visibility
/// view also removes archived rooms or withdrawn memberships immediately.
pub fn nearest(
    conn: &Connection,
    revision: &str,
    query: &Vector,
) -> rusqlite::Result<Vec<KeywordHit>> {
    let mut stmt = conn.prepare_cached("SELECT d.kind, d.entry_id, d.title, d.passage, v.input_hash, v.vector
        FROM meaning_documents d LEFT JOIN meaning_vectors v ON v.document_id = d.document_id AND v.revision = ?1")?;
    let mut rows = stmt.query([revision])?;
    let mut ranked = Vec::new();
    while let Some(r) = rows.next()? {
        let Some(bytes) = r.get_ref(5)?.as_blob_or_null()? else {
            return Ok(Vec::new());
        };
        let passage = r.get_ref(3)?.as_str()?;
        if bytes.len() != WIDTH * 4
            || r.get_ref(4)?.as_blob()? != blake3::hash(passage.as_bytes()).as_bytes()
        {
            return Ok(Vec::new());
        }
        let mut vector = [0.; WIDTH];
        for (value, chunk) in vector.iter_mut().zip(bytes.chunks_exact(4)) {
            *value = f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
        }
        let score = cosine(query, &vector);
        if !score.is_finite() {
            return Ok(Vec::new());
        }
        ranked.push((
            score,
            KeywordHit {
                kind: r.get(0)?,
                id: r.get(1)?,
                title: r.get(2)?,
            },
        ));
    }
    ranked.sort_by(|(a, x), (b, y)| {
        b.total_cmp(a)
            .then(x.id.cmp(&y.id))
            .then(x.kind.cmp(&y.kind))
    });
    Ok(ranked.into_iter().take(10).map(|(_, hit)| hit).collect())
}
