//! Local-only catalogue retrieval. The existing optional relevance check
//! belongs to its own task and is never called by this pipeline.
pub mod cache;
mod encoder;
pub mod skills;
use crate::keyword_search::{self, KeywordHit};
use alexandria_learning_contracts::model_tasks::{KeyOwner, ModelTask, Tier};
pub use encoder::{cosine, Encoder, Vector, RUNTIME, WIDTH};
use rusqlite::Connection;
use serde::Serialize;
use std::collections::{BTreeMap, HashSet};

// Local retrieval has no request builder. Keep the implementation bound to
// the disclosure contract even in builds without the preview enabled.
const _: () = {
    let row = ModelTask::SemanticSearch.row();
    assert!(matches!(row.tier, Tier::Embedding));
    assert!(matches!(row.key_owner, KeyOwner::Nobody));
    assert!(row.fields.is_empty());
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Layer {
    Meaning,
    Keyword,
    Substring,
}

#[derive(Debug, Serialize)]
pub struct Hit {
    #[serde(flatten)]
    pub entry: KeywordHit,
    pub layer: Layer,
}

#[derive(Debug, Default, Serialize)]
pub struct Results {
    pub hits: Vec<Hit>,
    pub used_meaning: bool,
    pub corrected_query: Option<String>,
}

fn route(entry: &KeywordHit) -> (&str, &str) {
    let kind = if entry.kind == "catalog" {
        "course"
    } else {
        &entry.kind
    };
    (kind, &entry.id)
}

pub fn search(
    conn: &Connection,
    query: &str,
    embedding: Option<(&str, &Vector)>,
    substrings: Vec<KeywordHit>,
) -> Results {
    if query.trim().is_empty() {
        return Results::default();
    }
    let keywords = keyword_search::search(conn, query).unwrap_or_default();
    let dense = embedding
        .and_then(|(rev, v)| cache::nearest(conn, rev, v).ok())
        .unwrap_or_default();
    merge(query, dense, keywords, substrings)
}

fn merge(
    query: &str,
    dense: Vec<KeywordHit>,
    keywords: Vec<KeywordHit>,
    substrings: Vec<KeywordHit>,
) -> Results {
    let mut fused = BTreeMap::new();
    if !dense.is_empty() {
        for (list, layer) in [(&keywords, Layer::Keyword), (&dense, Layer::Meaning)] {
            let mut unique = HashSet::new();
            for (i, entry) in list
                .iter()
                .filter(|e| unique.insert(route(e)))
                .take(10)
                .enumerate()
            {
                let item = fused.entry(route(entry)).or_insert((0., entry, layer));
                item.0 += 1. / (61 + i) as f64;
            }
        }
    }
    let mut fused: Vec<_> = fused.into_values().collect();
    fused.sort_by(|(a, x, _), (b, y, _)| {
        b.total_cmp(a)
            .then(x.id.cmp(&y.id))
            .then(x.kind.cmp(&y.kind))
    });
    let mut hits = Vec::new();
    let mut seen = HashSet::new();
    for (entry, layer) in fused
        .into_iter()
        .map(|(_, e, l)| (e, l))
        .chain(keywords.iter().map(|e| (e, Layer::Keyword)))
        .chain(substrings.iter().map(|e| (e, Layer::Substring)))
    {
        if seen.insert(route(entry)) {
            hits.push(Hit {
                entry: entry.clone(),
                layer,
            });
        }
    }
    // E5 retrieves a title, it doesn't generate a spelling. Only report a
    // correction when the best dense title is one concrete edit away.
    let corrected_query = dense
        .first()
        .filter(|e| {
            hits.first().is_some_and(|h| route(e) == route(&h.entry)) && is_typo(query, &e.title)
        })
        .map(|e| e.title.clone());
    Results {
        used_meaning: !dense.is_empty(),
        hits,
        corrected_query,
    }
}

fn is_typo(query: &str, title: &str) -> bool {
    let query: Vec<_> = query.trim().to_lowercase().chars().collect();
    let title: Vec<_> = title.trim().to_lowercase().chars().collect();
    let (short, long) = if query.len() <= title.len() {
        (&query, &title)
    } else {
        (&title, &query)
    };
    if short.len() < 3 || long.len() - short.len() > 1 || short == long {
        return false;
    }
    let i = short.iter().zip(long).take_while(|(a, b)| a == b).count();
    if short.len() != long.len() {
        return short[i..] == long[i + 1..];
    }
    short[i + 1..] == long[i + 1..]
        || (i + 1 < short.len()
            && short[i] == long[i + 1]
            && short[i + 1] == long[i]
            && short[i + 2..] == long[i + 2..])
}
