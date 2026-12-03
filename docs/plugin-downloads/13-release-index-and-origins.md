# 13 Release screen index and download origins

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 09, 10, 11

Spec: Decisions 7, 9.

## What to build

- Build step: generate an index of every built-in screen file (plugin name, version, path, BLAKE3 hash, size) and embed it in the binary. Graders and MCQ stay embedded.
- Release workflow uploads each screen file as a release asset named by hash.
- Network profile gains a list of web origins for plugin files (GitHub release assets for now).
- First-party plugins are exempt from the community per-file cap.

## Acceptance criteria

- [ ] Test: the embedded index matches the files in `plugins/builtin/` (hashes and sizes).
- [ ] Release workflow change reviewed in a dry run (`act` or workflow lint); no secrets added.
- [ ] Network profile parses with the origin list; `check-docs.sh` and profile tests pass.

## Pointers

`src-tauri/build.rs`, `.github/workflows/` release workflow, `src-tauri/resources/networks/preprod.json`, `src-tauri/src/network_profile.rs`, `src-tauri/src/plugins/registry.rs` (caps ~26-30, ~320).
