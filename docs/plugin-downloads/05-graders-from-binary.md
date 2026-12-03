# 05 Built-in graders run from the binary

Triage: ready-for-agent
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

- [ ] Test: after installing a built-in editor, no `.wasm` grader file is in its directory; grading still works on desktop.
- [ ] Test: credential trust still passes for a built-in and fails for an altered grader.
- [ ] Test: a community plugin still grades from its on-disk grader.
- [ ] fmt, clippy pass; iOS build check if cheap (`cargo check --target aarch64-apple-ios`).

## Pointers

`src-tauri/src/plugins/registry.rs` (`install_builtin`, `.cwasm` handling ~125-200), `src-tauri/src/commands/plugins.rs` (grade resolve ~760, `credential_trust` ~1057), `src-tauri/src/plugins/wasm_runtime.rs`.
