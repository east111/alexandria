# 04 Startup refresh only on app change, and stale catalog rows go

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: none

Spec: Decision 1.

## What to build

- `install_all` rewrites every installed course plugin's files on every launch. Record the app build that last refreshed them and skip the rewrite when it is unchanged.
- Catalog rows for built-in CIDs that the current binary no longer ships are deleted at startup, so Browse shows no duplicates.
- `upsert_announcement` updates `source` on conflict.

## Acceptance criteria

- [ ] Test: a second startup with the same build writes no plugin files.
- [ ] Test: a startup with a new build refreshes installed course plugins.
- [ ] Test: a catalog row for an old built-in CID is gone after startup; a community row is kept.
- [ ] fmt, clippy pass.

## Pointers

`src-tauri/src/plugins/builtins.rs` (`install_all`, `CATALOG_EPOCH`), `src-tauri/src/plugins/registry.rs` (`refresh_builtin_files`, ~765), `src-tauri/src/plugins/catalog.rs` (~40).
