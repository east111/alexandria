//! How stored data names a plugin.
//!
//! Lessons, assessment items, grants, saved state and review submissions
//! name a plugin by its manifest `id` (`did:key:<author>#<slug>`) and the
//! oldest version they accept, never by the manifest hash. A manifest edit
//! (a new description, a fixed screen) changes the hash but not the name, so
//! it no longer orphans what pointed at the old hash.
//!
//! A reference accepts any version at least its minimum that is compatible
//! with it under semver caret rules: the same major version from 1.0, the
//! same minor version for 0.y.z, and only the exact release for 0.0.z. Of the installed versions it accepts, the newest wins:
//! [`crate::plugins::registry::resolve`] is the one place that choice is made
//! for installed plugins. Built-ins never ship a breaking major version, so a
//! built-in lesson keeps resolving across app updates.
//!
//! The manifest hash stays what it was: the integrity check for an installed
//! bundle (its directory and `plugin_installed` key), for the credential gate
//! and for grader bytes, and the record a credential carries of exactly what
//! graded it.

use serde::{Deserialize, Serialize};

/// A stored reference to a plugin: its manifest id and the oldest version
/// the referencing data accepts.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct PluginRef {
    /// The manifest `id`, `did:key:<author>#<slug>`.
    pub plugin_id: String,
    /// Semantic version; any compatible version (semver caret) at least
    /// this one satisfies the reference.
    pub min_version: String,
}

impl PluginRef {
    pub fn new(plugin_id: impl Into<String>, min_version: impl Into<String>) -> Self {
        Self {
            plugin_id: plugin_id.into(),
            min_version: min_version.into(),
        }
    }

    /// Whether a plugin at `version` satisfies this reference: compatible
    /// with the minimum under semver caret rules, and no older than it. From
    /// 1.0 a release is compatible within its major version; for 0.y.z the
    /// minor version is the breaking one (0.1 takes 0.1.5, not 0.2.0); for
    /// 0.0.z only that exact release is. A version that does not parse
    /// satisfies nothing.
    pub fn accepts(&self, version: &str) -> bool {
        let (Ok(min), Ok(candidate)) = (parse_version(&self.min_version), parse_version(version))
        else {
            return false;
        };
        let compatible = if min.major > 0 {
            candidate.major == min.major
        } else if min.minor > 0 {
            candidate.major == 0 && candidate.minor == min.minor
        } else {
            candidate.major == 0 && candidate.minor == 0 && candidate.patch == min.patch
        };
        compatible && candidate >= min
    }

    /// Of `candidates` (a version and the thing it belongs to), the newest
    /// one this reference accepts.
    pub fn newest<'a, T>(&self, candidates: impl IntoIterator<Item = (&'a str, T)>) -> Option<T> {
        candidates
            .into_iter()
            .filter(|(version, _)| self.accepts(version))
            .filter_map(|(version, item)| parse_version(version).ok().map(|v| (v, item)))
            .max_by(|(a, _), (b, _)| a.cmp(b))
            .map(|(_, item)| item)
    }
}

/// Parse a plugin version. Manifests must carry a semantic version
/// (`MAJOR.MINOR.PATCH`, optionally with a pre-release tag).
pub fn parse_version(version: &str) -> Result<semver::Version, String> {
    semver::Version::parse(version.trim())
        .map_err(|e| format!("plugin version '{version}' is not a semantic version: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "did:key:z6MkAuthor#editor";

    #[test]
    fn a_reference_accepts_newer_versions_within_its_major_only() {
        let lesson = PluginRef::new(ID, "1.2.0");
        assert!(lesson.accepts("1.2.0"));
        assert!(lesson.accepts("1.9.0"));
        assert!(!lesson.accepts("1.1.9"), "older than the minimum");
        assert!(!lesson.accepts("2.0.0"), "a new major may break the lesson");
        assert!(!lesson.accepts("0.9.0"));
        assert!(!lesson.accepts("one point nine"));
    }

    #[test]
    fn before_1_0_the_minor_version_is_the_breaking_one() {
        let lesson = PluginRef::new(ID, "0.1.0");
        assert!(lesson.accepts("0.1.0"));
        assert!(lesson.accepts("0.1.5"));
        assert!(!lesson.accepts("0.2.0"), "0.y: a new minor may break");
        assert!(!lesson.accepts("1.0.0"));
        assert!(!PluginRef::new(ID, "0.1.3").accepts("0.1.2"));
    }

    #[test]
    fn before_0_1_only_the_exact_version_is_accepted() {
        let lesson = PluginRef::new(ID, "0.0.3");
        assert!(lesson.accepts("0.0.3"));
        assert!(!lesson.accepts("0.0.4"), "0.0.z: every release may break");
        assert!(!lesson.accepts("0.1.0"));
    }

    #[test]
    fn the_newest_accepted_version_wins() {
        let lesson = PluginRef::new(ID, "1.2.0");
        let installed = [
            ("1.3.0", "a"),
            ("2.0.0", "b"),
            ("1.10.0", "c"),
            ("1.0.0", "d"),
        ];
        assert_eq!(lesson.newest(installed), Some("c"));
        assert_eq!(lesson.newest([("2.0.0", "b")]), None);
    }
}
