# 04 Startup refresh only on app change, and stale catalog rows go

Triage: done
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

- [x] Test: a second startup with the same build writes no plugin files.
- [x] Test: a startup with a new build refreshes installed course plugins.
- [x] Test: a catalog row for an old built-in CID is gone after startup; a community row is kept.
- [x] fmt, clippy pass.

## Pointers

`src-tauri/src/plugins/builtins.rs` (`install_all`, `CATALOG_EPOCH`), `src-tauri/src/plugins/registry.rs` (`refresh_builtin_files`, ~765), `src-tauri/src/plugins/catalog.rs` (~40).

## Notes

2026-12-03: `install_all` records the build that last refreshed installed builtins in a device-scoped `app_settings` row (`plugins.builtin_refreshed_build`, kept out of the settings registry). It skips file writes when that matches, unless a plugin's directory is missing. The build id is the app version plus a fingerprint of `plugins/builtin/` taken by `build.rs`, so a UI-only change in a dev build still counts as a new build. `catalog::prune_builtins_except` drops `source = 'builtin'` rows for CIDs the binary no longer ships; `upsert_announcement` now updates `source`. The old "every startup refreshes" test became the new-build test. `docs/plugins.md` (builtins row) still says installed builtins refresh at every startup and needs a follow-up edit.
