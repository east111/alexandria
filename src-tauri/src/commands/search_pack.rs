//! Device-wide search pack settings. Downloads may outlive the active profile.
use crate::model_packs::{self, InstallOutcome, PackStatus, SearchPackStore};
use tauri::State;

#[tauri::command]
pub async fn search_pack_status(store: State<'_, SearchPackStore>) -> Result<PackStatus, String> {
    store.status().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn search_pack_install(
    store: State<'_, SearchPackStore>,
    allow_metered: bool,
) -> Result<InstallOutcome, String> {
    let client = model_packs::download::download_client().map_err(|e| e.to_string())?;
    store
        .install(&client, allow_metered, crate::net::search_pack_metered)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn search_pack_cancel(store: State<'_, SearchPackStore>) -> Result<(), String> {
    store.cancel().await;
    Ok(())
}

#[tauri::command]
pub async fn search_pack_remove(store: State<'_, SearchPackStore>) -> Result<(), String> {
    store.remove().await.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model_packs::{tests::FIXTURE, PackState};
    use tauri::Manager;
    #[tokio::test]
    async fn ready_requires_current_revision_and_every_pinned_byte() {
        let root = tempfile::tempdir().unwrap();
        let store = SearchPackStore::new(root.path().into(), FIXTURE);
        let app = tauri::test::mock_builder()
            .manage(store)
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let status = || search_pack_status(app.state());
        assert_eq!(status().await.unwrap().state, PackState::Absent);
        assert!(search_pack_install(app.state(), true).await.is_err());
        assert_eq!(root.path().read_dir().unwrap().count(), 0);
        let dir = root.path().join("test-pack");
        std::fs::create_dir(&dir).unwrap();
        for file in ["graph", "tokenizer"] {
            std::fs::write(dir.join(file), b"abc").unwrap();
        }
        std::fs::write(dir.join("revision"), "previous").unwrap();
        assert_eq!(status().await.unwrap().state, PackState::WrongRevision);
        std::fs::write(dir.join("revision"), "test-revision").unwrap();
        assert_eq!(status().await.unwrap().state, PackState::Ready);
        for invalid in ["ab", "xyz"] {
            std::fs::write(dir.join("tokenizer"), invalid).unwrap();
            assert_eq!(status().await.unwrap().state, PackState::Damaged);
        }
        std::fs::remove_file(dir.join("tokenizer")).unwrap();
        assert_eq!(status().await.unwrap().state, PackState::Damaged);
        std::fs::write(dir.join("tokenizer"), b"abc").unwrap();
        assert_eq!(
            search_pack_install(app.state(), false).await.unwrap(),
            InstallOutcome::Installed
        );
        search_pack_remove(app.state()).await.unwrap();
        assert_eq!(status().await.unwrap().state, PackState::Absent);
        assert!(!dir.exists());
    }
}
