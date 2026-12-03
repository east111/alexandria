//! Who published a plugin.
//!
//! First-party status comes from the network profile's
//! `first_party_plugin_publishers` trust roots: a plugin is first-party when
//! its author DID is listed there. Every "is this ours?" decision goes through
//! [`is_first_party`]; nothing compares against a hard-coded DID or the
//! install source.
//!
//! The answer is only as trustworthy as the author DID it is given: installed
//! bundles have their manifest signature checked against that DID, and
//! built-ins are embedded in the binary.

use crate::network_profile::{embedded_preprod, NetworkProfile};

/// Whether `author_did` is a first-party publisher on this build's network.
/// An invalid embedded profile stops app setup, so `false` here only covers
/// tests and tools that run without one.
pub fn is_first_party(author_did: &str) -> bool {
    embedded_preprod().is_ok_and(|profile| is_first_party_on(profile, author_did))
}

/// As [`is_first_party`], against a given profile.
pub fn is_first_party_on(profile: &NetworkProfile, author_did: &str) -> bool {
    profile
        .first_party_plugin_publishers
        .iter()
        .any(|publisher| publisher == author_did)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::plugin::PluginManifest;
    use crate::plugins::builtins::{find_bundle_by_cid, mcq_plugin_cid, BUILTIN_PLUGINS};

    fn author_of(manifest_json: &[u8]) -> String {
        serde_json::from_slice::<PluginManifest>(manifest_json)
            .expect("built-in manifest parses")
            .author_did
    }

    #[test]
    fn a_manifest_from_the_first_party_did_is_first_party_and_another_did_is_not() {
        let mcq = find_bundle_by_cid(&mcq_plugin_cid()).expect("MCQ is built in");
        assert!(is_first_party(&author_of(mcq.manifest_json)));
        assert!(!is_first_party(
            "did:key:z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK"
        ));
        assert!(!is_first_party(""));
    }

    #[test]
    fn every_built_in_plugin_is_first_party() {
        for bundle in BUILTIN_PLUGINS {
            assert!(
                is_first_party(&author_of(bundle.manifest_json)),
                "{} is built in but its author is not a first-party publisher",
                bundle.slug
            );
        }
    }
}
