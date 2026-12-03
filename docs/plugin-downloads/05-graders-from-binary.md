# 05 Built-in graders run from the binary

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: none

Spec: Decision 3.

## What to build

- Installing a built-in no longer writes `grader.wasm` to the plugin directory. Grading a built-in loads the grader from the embedded bytes; the compiled `.cwasm` cache stays on disk, keyed by the grader hash.
- Community plugins keep their on-disk grader.
- The credential check (exact manifest and grader bytes) keeps working.

## Acceptance criteria

- [x] Test: after installing a built-in editor, no `.wasm` grader file is in its directory; grading still works on desktop.
- [x] Test: credential trust still passes for a built-in and fails for an altered grader.
- [x] Test: a community plugin still grades from its on-disk grader.
- [x] fmt, clippy pass; iOS build check if cheap (`cargo check --target aarch64-apple-ios`).

## Pointers

`src-tauri/src/plugins/registry.rs` (`install_builtin`, `.cwasm` handling ~125-200), `src-tauri/src/commands/plugins.rs` (grade resolve ~760, `credential_trust` ~1057), `src-tauri/src/plugins/wasm_runtime.rs`.

## Notes

2026-12-03: `registry::load_grader(bundle_dir, plugin_cid, grader_cid)` is the one place grader bytes come from. A CID that names an embedded bundle gets that bundle's bytes; any other plugin reads `grader.wasm` from its directory. Both are hash-checked against the manifest's grader CID. The grade command and the assessment item grader and prober call it. Built-in installs write only the `.cwasm` cache (bound to the grader CID by its digest record), and the startup refresh deletes a `grader.wasm` left by older builds. `credential_trust` is unchanged. One deviation: the probe test that made a built-in grader unavailable by breaking `install_path` now uninstalls the plugin instead, since the path no longer matters for built-ins. The iOS lib check passes.
