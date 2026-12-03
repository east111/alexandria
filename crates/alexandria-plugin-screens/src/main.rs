//! `alexandria-plugin-screens stage <plugins/builtin> <out-dir>`: copy every
//! built-in screen file into `out-dir` named by its BLAKE3 hash, with the
//! index beside them, ready to upload as release assets.

use std::path::Path;
use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (root, out) = match args.as_slice() {
        [cmd, root, out] if cmd == "stage" => (root, out),
        _ => {
            eprintln!("usage: alexandria-plugin-screens stage <plugins/builtin> <out-dir>");
            return ExitCode::from(2);
        }
    };
    match alexandria_plugin_screens::stage(Path::new(root), Path::new(out)) {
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
