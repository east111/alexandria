use super::{cosine, Encoder, Vector, RUNTIME};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Sidecar to the signed taxonomy. Its digest binds the inputs without
/// including these runtime-specific floating-point bytes in the taxonomy.
#[derive(Serialize, Deserialize)]
pub struct SkillVectors {
    pub taxonomy_digest: String,
    pub revision: String,
    pub runtime: String,
    // Exact passage hashes also guard profile-specific edits to bundled skills.
    pub passages: BTreeMap<String, Vec<f32>>,
}

impl SkillVectors {
    pub fn verified(
        bytes: &[u8],
        digest: &str,
        revision: &str,
        canary: &str,
        encoder: &Encoder,
    ) -> Option<Self> {
        let bundle: Self = serde_json::from_slice(bytes).ok()?;
        if bundle.taxonomy_digest != digest
            || bundle.revision != revision
            || bundle.runtime != RUNTIME
        {
            return None;
        }
        let expected = bundle.get(canary)?;
        let actual = encoder.passage(canary).ok()?;
        (cosine(&actual, expected) >= 0.99).then_some(bundle)
    }

    pub fn get(&self, passage: &str) -> Option<&Vector> {
        let values = self
            .passages
            .get(blake3::hash(passage.as_bytes()).to_hex().as_str())?;
        values.as_slice().try_into().ok()
    }
}
