//! Sharing stored plugin screen files with peers.
//!
//! A device that holds a built-in plugin's screen files in its
//! [`DeviceStore`] offers them to peers the way it offers course content:
//! each file is added to the profile's blob store (by reference to the
//! stored copy, so nothing is duplicated) and its hash is announced on the
//! content-discovery topic. Peers fetching a plugin file then try these
//! devices before the release origins.
//!
//! The content node asks [`may_serve`] about every requested hash. A plugin
//! file is served only while it is still in the device store and while
//! [`serving_allowed`]: a phone on a metered connection serves none. Every
//! other blob is unaffected.

use std::collections::HashMap;
use std::sync::{LazyLock, RwLock};

use iroh_blobs::api::blobs::{AddPathOptions, ImportMode};
use iroh_blobs::{BlobFormat, Hash};

use crate::content_store::node::ContentNode;
use crate::plugins::files::DeviceStore;
use crate::plugins::screen_index::{self, ScreenFile};

/// Tag prefix for plugin files in the profile's blob store, apart from the
/// content tags that eviction manages.
const TAG_PREFIX: &str = "plugin-file/";

/// This device's plugin file store, once a profile has opened it.
static DEVICE_STORE: RwLock<Option<DeviceStore>> = RwLock::new(None);

/// Every indexed plugin screen file, by hash.
static BY_HASH: LazyLock<HashMap<Hash, &'static ScreenFile>> = LazyLock::new(|| {
    screen_index::all()
        .iter()
        .filter_map(|file| Some((parse(&file.blake3)?, file)))
        .collect()
});

/// Record the device store that [`may_serve`] checks.
pub fn set_device_store(store: DeviceStore) {
    *DEVICE_STORE.write().unwrap_or_else(|e| e.into_inner()) = Some(store);
}

/// Whether this device serves plugin files right now: always on desktop,
/// only on an unmetered connection on a phone.
pub fn serving_allowed() -> bool {
    policy(crate::net::is_phone(), crate::net::is_metered())
}

fn policy(phone: bool, metered: bool) -> bool {
    !phone || !metered
}

/// The content node's serving decision for one requested hash.
pub fn may_serve(hash: &Hash) -> bool {
    let guard = DEVICE_STORE.read().unwrap_or_else(|e| e.into_inner());
    decide(
        BY_HASH.get(hash).copied(),
        |file| guard.as_ref().is_some_and(|store| store.has(file)),
        serving_allowed,
    )
}

/// A blob that is not a plugin file is always served. A plugin file is
/// served while it is stored and sharing is allowed.
fn decide(
    file: Option<&ScreenFile>,
    stored: impl Fn(&ScreenFile) -> bool,
    allowed: impl Fn() -> bool,
) -> bool {
    match file {
        None => true,
        Some(file) => stored(file) && allowed(),
    }
}

/// Add each stored one of `files` to the profile's blob store and return
/// the hashes now offered, for the caller to announce. Returns nothing while
/// sharing is not allowed. Files already in the blob store are offered
/// again without a second import.
pub async fn offer(node: &ContentNode, store: &DeviceStore, files: &[&ScreenFile]) -> Vec<Hash> {
    if !serving_allowed() {
        return Vec::new();
    }
    offer_files(node, store, files).await
}

/// [`offer`] `files`, then announce what was offered under this node's
/// address. Best effort: failures are logged.
pub async fn offer_and_announce(
    node: &ContentNode,
    discovery: &crate::content_store::discovery::ContentDiscovery,
    store: &DeviceStore,
    files: &[&ScreenFile],
) {
    let offered = offer(node, store, files).await;
    if offered.is_empty() {
        return;
    }
    let Some(endpoint) = node.endpoint().await else {
        return;
    };
    let count = offered.len();
    match discovery.announce(offered, endpoint.addr()).await {
        Ok(()) => log::debug!("announced {count} plugin files"),
        Err(e) => log::debug!("plugin file announce failed: {e}"),
    }
}

/// Offer every plugin file this device stores (all profiles' plugins).
pub async fn offer_all_stored(
    node: &ContentNode,
    discovery: &crate::content_store::discovery::ContentDiscovery,
    store: &DeviceStore,
) {
    let files: Vec<&ScreenFile> = screen_index::all().iter().collect();
    offer_and_announce(node, discovery, store, &files).await;
}

async fn offer_files(node: &ContentNode, store: &DeviceStore, files: &[&ScreenFile]) -> Vec<Hash> {
    let Ok(blobs) = node.store().await else {
        return Vec::new();
    };
    let mut offered = Vec::new();
    for file in files.iter().filter(|file| store.has(file)) {
        let Some(hash) = parse(&file.blake3) else {
            continue;
        };
        if !blobs.has(hash).await.unwrap_or(false) {
            let added = blobs
                .add_path_with_opts(AddPathOptions {
                    path: store.path_of(&file.blake3),
                    format: BlobFormat::Raw,
                    mode: ImportMode::TryReference,
                })
                .with_named_tag(format!("{TAG_PREFIX}{}", file.blake3))
                .await;
            match added {
                Ok(haf) if haf.hash == hash => {}
                Ok(haf) => {
                    log::warn!("plugin file {} imported as {}", file.blake3, haf.hash);
                    continue;
                }
                Err(e) => {
                    log::warn!("plugin file {} not offered: {e}", file.blake3);
                    continue;
                }
            }
        }
        offered.push(hash);
    }
    offered
}

fn parse(hex_hash: &str) -> Option<Hash> {
    let bytes: [u8; 32] = hex::decode(hex_hash).ok()?.try_into().ok()?;
    Some(Hash::from_bytes(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};

    fn file() -> &'static ScreenFile {
        screen_index::all().first().expect("an indexed screen file")
    }

    #[test]
    fn a_phone_serves_plugin_files_only_off_metered_connections() {
        assert!(policy(false, false));
        assert!(policy(false, true), "desktop ignores metering");
        assert!(policy(true, false));
        assert!(!policy(true, true));
    }

    #[test]
    fn only_plugin_files_are_gated() {
        let asked = AtomicBool::new(false);
        let deny = || {
            asked.store(true, Ordering::Relaxed);
            false
        };
        assert!(decide(None, |_| false, deny), "other blobs always serve");
        assert!(!asked.load(Ordering::Relaxed));
        assert!(!decide(Some(file()), |_| true, || false), "metered phone");
        assert!(
            !decide(Some(file()), |_| false, || true),
            "no longer stored"
        );
        assert!(decide(Some(file()), |_| true, || true));
    }

    #[test]
    fn every_indexed_file_is_known_by_hash() {
        // Plugins share identical files (the editors' vendored runtimes), so
        // the map holds one entry per distinct hash.
        let distinct: std::collections::HashSet<&str> = screen_index::all()
            .iter()
            .map(|f| f.blake3.as_str())
            .collect();
        assert_eq!(BY_HASH.len(), distinct.len());
        assert!(BY_HASH.contains_key(&parse(&file().blake3).unwrap()));
    }

    /// A device that stored a plugin file offers it, and a peer that learns
    /// of it from discovery fetches it. With serving refused (a metered
    /// phone), the same fetch fails.
    #[tokio::test]
    async fn a_stored_plugin_file_is_offered_and_served_unless_refused() {
        use crate::content_store::discovery::ContentDiscovery;
        use crate::content_store::resolver::ContentResolver;
        use std::sync::Arc;

        let file = file();
        let app_dir = tempfile::TempDir::new().unwrap();
        let store = DeviceStore::open(app_dir.path()).unwrap();
        store.fill_from_source(&[file]);
        assert!(store.has(file));

        for refuse in [false, true] {
            let provider_dir = tempfile::TempDir::new().unwrap();
            let provider = ContentNode::new(provider_dir.path());
            let gate_store = DeviceStore::open(app_dir.path()).unwrap();
            provider.set_serve_gate(Arc::new(move |hash: &Hash| {
                decide(
                    BY_HASH.get(hash).copied(),
                    |f| gate_store.has(f),
                    || !refuse,
                )
            }));
            provider.start(None).await.unwrap();
            let offered = offer_files(&provider, &store, &[file]).await;
            let hash = parse(&file.blake3).unwrap();
            assert_eq!(offered, vec![hash], "the stored file is offered");

            let endpoint = provider.endpoint().await.unwrap();
            let port = endpoint
                .bound_sockets()
                .iter()
                .find(|addr| addr.is_ipv4())
                .unwrap()
                .port();
            let addr = iroh::EndpointAddr::new(endpoint.id())
                .with_ip_addr((std::net::Ipv4Addr::LOCALHOST, port).into());

            let peer_dir = tempfile::TempDir::new().unwrap();
            let peer = Arc::new(ContentNode::new(peer_dir.path()));
            peer.start(None).await.unwrap();
            let discovery = Arc::new(ContentDiscovery::new());
            discovery.seed(hash, addr).await;
            let db = crate::db::Database::open_in_memory().unwrap();
            db.run_migrations().unwrap();
            let resolver = ContentResolver::with_discovery(
                peer.clone(),
                crate::content_store::http::HttpClient::with_defaults().unwrap(),
                Arc::new(std::sync::Mutex::new(Some(db))),
                discovery,
            );
            let max = usize::try_from(file.size).unwrap();
            let fetched = resolver.resolve_preview_bounded(&file.blake3, max).await;
            if refuse {
                assert!(fetched.is_err(), "a refusing device serves nothing");
            } else {
                assert_eq!(
                    blake3::hash(&fetched.unwrap().bytes).to_hex().as_str(),
                    file.blake3
                );
            }
            peer.shutdown().await.unwrap();
            provider.shutdown().await.unwrap();
        }
    }
}
