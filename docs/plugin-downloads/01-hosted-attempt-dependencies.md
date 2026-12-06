# 01 Hosted attempts install a plugin's dependencies

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: none

Spec: Decision 2.

## What to build

- `commands/hosted_attempt.rs` installs only the one bundle it finds. Replace that with `ensure_installed` from `commands/plugins.rs`, which installs the plugin and its dependencies in order.
- Keep the existing refusal for plugins the app does not ship.

## Acceptance criteria

- [x] Test: a hosted attempt whose item names the `editors` collection on a fresh profile installs the collection and all four language editors.
- [x] Test: a hosted attempt for a plugin the app does not ship still fails with `PluginNotBundled`.
- [x] fmt, clippy pass.

## Pointers

`src-tauri/src/commands/hosted_attempt.rs` (~95), `ensure_installed` and `builtin_install_plan` in `src-tauri/src/commands/plugins.rs`.

## Notes

2026-12-03: `with_plugin_installed` now runs one database job that calls a new sync `install_item_plugin`. It refuses a plugin the app does not ship (`PluginNotBundled`) and otherwise calls `ensure_installed` (now `pub(crate)` in `commands/plugins.rs`), so dependencies install first. Two inline tests in `hosted_attempt.rs` cover the `editors` collection on a fresh profile and the refusal. No deviations.
