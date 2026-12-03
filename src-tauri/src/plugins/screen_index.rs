//! The screen files of this release's built-in plugins, by hash.
//!
//! `build.rs` indexes every screen file of every course-scoped built-in
//! (plugin id, version, path, BLAKE3, size; see `alexandria-plugin-screens`)
//! and this module embeds that index. A device fetches each file by its hash:
//! from its own store, from peers, then from the network profile's
//! `plugin_file_origins`, where the release workflow publishes every file as
//! an asset named by its hash under [`release_tag`]. MCQ (the one global
//! plugin) and every grader stay in the binary and are not indexed.

use std::sync::LazyLock;

pub use alexandria_plugin_screens::ScreenFile;

const INDEX_JSON: &str = include_str!(concat!(env!("OUT_DIR"), "/plugin-screen-index.json"));

static INDEX: LazyLock<Vec<ScreenFile>> = LazyLock::new(|| {
    serde_json::from_str(INDEX_JSON).expect("build.rs writes a valid screen index")
});

/// Every indexed screen file, sorted by plugin id then path.
pub fn all() -> &'static [ScreenFile] {
    &INDEX
}

/// The screen files of one plugin version.
pub fn files_of<'a>(
    plugin_id: &'a str,
    version: &'a str,
) -> impl Iterator<Item = &'static ScreenFile> + 'a {
    all()
        .iter()
        .filter(move |f| f.plugin_id == plugin_id && f.version == version)
}

/// The release tag this binary's screen files are published under.
pub fn release_tag() -> String {
    format!("v{}", env!("CARGO_PKG_VERSION"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::plugin::PluginScope;
    use crate::plugins::builtins::BUILTIN_PLUGINS;
    use crate::plugins::manifest;
    use std::collections::BTreeMap;
    use std::path::Path;

    fn hex(bytes: &[u8]) -> String {
        blake3::hash(bytes).to_hex().to_string()
    }

    /// The index is exactly what the binary embeds for course-scoped
    /// built-ins: same files, same hashes, same sizes. MCQ is not in it.
    #[test]
    fn the_index_matches_every_embedded_course_screen_file() {
        let mut embedded = BTreeMap::new();
        for bundle in BUILTIN_PLUGINS {
            let m = manifest::parse_and_validate(bundle.manifest_json).unwrap();
            if m.scope != PluginScope::Course {
                assert_eq!(files_of(&m.id, &m.version).count(), 0, "{}", bundle.slug);
                continue;
            }
            for (path, bytes) in bundle.ui_files {
                embedded.insert(
                    (m.id.clone(), path.to_string()),
                    (m.version.clone(), hex(bytes), bytes.len() as u64),
                );
            }
        }
        let indexed: BTreeMap<_, _> = all()
            .iter()
            .map(|f| {
                (
                    (f.plugin_id.clone(), f.path.clone()),
                    (f.version.clone(), f.blake3.clone(), f.size),
                )
            })
            .collect();
        assert!(!indexed.is_empty());
        assert_eq!(indexed, embedded);
    }

    /// Every indexed file hashes and sizes the same on disk in
    /// `plugins/builtin/`.
    #[test]
    fn the_index_matches_the_files_in_plugins_builtin() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../plugins/builtin");
        for file in all() {
            let bytes = std::fs::read(root.join(&file.slug).join(&file.path))
                .unwrap_or_else(|e| panic!("{}/{}: {e}", file.slug, file.path));
            assert_eq!(hex(&bytes), file.blake3, "{}/{}", file.slug, file.path);
            assert_eq!(bytes.len() as u64, file.size, "{}/{}", file.slug, file.path);
        }
    }

    #[test]
    fn the_release_tag_is_the_app_version() {
        assert_eq!(release_tag(), concat!("v", env!("CARGO_PKG_VERSION")));
    }
}
