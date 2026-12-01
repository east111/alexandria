//! Print the release archive's `trust.json`: the attestation trust inputs
//! the app reads, derived from its network profile and `tauri.conf.json`
//! (see `alexandria_verify_wasm::trust_inputs`).
//!
//! ```sh
//! cargo run -p alexandria-verify-wasm --bin trust-json [-- <profile.json> <tauri.conf.json>]
//! ```
//!
//! Without arguments it reads the preprod profile and the app's
//! `tauri.conf.json` from this repository.

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use serde_json::Value;

fn read(path: &Path) -> Result<Value, String> {
    let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))
}

fn run() -> Result<String, String> {
    let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let args: Vec<PathBuf> = std::env::args_os().skip(1).map(PathBuf::from).collect();
    let (profile, tauri_conf) = match args.as_slice() {
        [] => (
            repo.join("src-tauri/resources/networks/preprod.json"),
            repo.join("src-tauri/tauri.conf.json"),
        ),
        [profile, tauri_conf] => (profile.clone(), tauri_conf.clone()),
        _ => return Err("usage: trust-json [<profile.json> <tauri.conf.json>]".into()),
    };
    let trust =
        alexandria_verify_wasm::trust_inputs::from_sources(&read(&profile)?, &read(&tauri_conf)?)
            .map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&trust).map_err(|e| e.to_string())
}

fn main() -> ExitCode {
    match run() {
        Ok(json) => {
            println!("{json}");
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("trust-json: {e}");
            ExitCode::FAILURE
        }
    }
}
