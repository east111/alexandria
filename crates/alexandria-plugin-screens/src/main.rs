//! `alexandria-plugin-screens stage <plugins/builtin> <out-dir> [--release <tag>]`:
//! copy every built-in screen file into `out-dir` named by its BLAKE3 hash,
//! with the index beside them, ready to upload as release assets. With
//! `--release`, also write the public plugin catalog (`plugin-index.json`).

use std::path::Path;
use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (root, out, release) = match args.as_slice() {
        [cmd, root, out] if cmd == "stage" => (root, out, None),
        [cmd, root, out, flag, tag] if cmd == "stage" && flag == "--release" => {
            (root, out, Some(tag))
        }
        _ => {
            eprintln!(
                "usage: alexandria-plugin-screens stage <plugins/builtin> <out-dir> [--release <tag>]"
            );
            return ExitCode::from(2);
        }
    };
    let (root, out) = (Path::new(root), Path::new(out));
    let staged = match release {
        Some(tag) => alexandria_plugin_screens::stage_release(root, out, tag),
        None => alexandria_plugin_screens::stage(root, out),
    };
    match staged {
        Ok(files) => {
            let bytes: u64 = files.iter().map(|f| f.size).sum();
            println!("staged {} screen files ({bytes} bytes)", files.len());
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("error: {e}");
            ExitCode::FAILURE
        }
    }
}
