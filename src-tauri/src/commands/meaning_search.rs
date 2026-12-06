use crate::profile::scope::ProfileState as State;
use crate::{db::executor::DatabaseWorkload, model_packs::SearchPackStore, AppState};
use alexandria_studio::{
    keyword_search::KeywordHit,
    meaning_search::{search, Results},
};
use std::sync::Arc;

/// The caller supplies the existing substring results in their display order.
/// No search text, candidates, correction or vectors enter a transport.
#[tauri::command]
pub async fn meaning_search(
    state: State<'_, AppState>,
    store: tauri::State<'_, SearchPackStore>,
    query: String,
    substrings: Vec<KeywordHit>,
) -> Result<Results, String> {
    run(
        &state.db_executor,
        state.profile_lease(),
        &store,
        query,
        substrings,
        cfg!(feature = "meaning-search-preview"),
    )
    .await
}

async fn run(
    executor: &crate::db::executor::DatabaseExecutor,
    lease: crate::profile::scope::ProfileLease,
    store: &SearchPackStore,
    query: String,
    substrings: Vec<KeywordHit>,
    enabled: bool,
) -> Result<Results, String> {
    store.record_query();
    let mut embedding = None;
    if enabled && !query.trim().is_empty() {
        if let Some(model) = store.ready_encoder() {
            let worker = model.clone();
            let text = query.clone();
            let result = tokio::task::spawn_blocking(move || worker.query(&text)).await;
            if store
                .ready_encoder()
                .is_some_and(|current| Arc::ptr_eq(&current, &model))
            {
                embedding = result
                    .ok()
                    .flatten()
                    .map(|vector| (model.revision.clone(), vector));
            }
        }
    }
    executor
        .execute(
            DatabaseWorkload::Learner,
            lease,
            "palette.meaning_search",
            move |db| {
                Ok(search(
                    db.conn(),
                    &query,
                    embedding.as_ref().map(|(r, v)| (r.as_str(), v)),
                    substrings,
                ))
            },
        )
        .await
}

#[cfg(test)]
mod tests;
