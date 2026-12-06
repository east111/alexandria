//! Build the sidecar from an exported TaxonomySnapshot and a verified local
//! E5 pack. The maintenance command reads no profile or learner data.
use alexandria_learning_contracts::TaxonomySnapshot;
use alexandria_studio::meaning_search::{skills::SkillVectors, Encoder, RUNTIME};
use anyhow::{ensure, Result};
use std::{collections::BTreeMap, fs, path::Path};

fn main() -> Result<()> {
    let args: Vec<_> = std::env::args().collect();
    ensure!(
        args.len() == 4,
        "usage: build_skill_vectors SNAPSHOT VERIFIED_PACK_DIRECTORY OUTPUT"
    );
    let dir = Path::new(&args[2]);
    let snapshot: TaxonomySnapshot = serde_json::from_slice(&fs::read(&args[1])?)?;
    snapshot.validate(&snapshot.network_id)?;
    let revision = fs::read_to_string(dir.join("revision"))?;
    let encoder = Encoder::load(&dir.join("model_int8.onnx"), &dir.join("tokenizer.json"))?;
    let mut passages = BTreeMap::new();
    for skill in snapshot.skills {
        let text = format!("{}. {}", skill.name, skill.description);
        let key = blake3::hash(text.as_bytes()).to_hex().to_string();
        passages.insert(key, encoder.passage(&text)?.to_vec());
    }
    let bundle = SkillVectors {
        taxonomy_digest: snapshot.digest,
        revision,
        runtime: RUNTIME.into(),
        passages,
    };
    fs::write(&args[3], serde_json::to_vec(&bundle)?)?;
    Ok(())
}
