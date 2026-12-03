# 01 Hosted attempts install a plugin's dependencies

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: none

Spec: Decision 2.

## What to build

- `commands/hosted_attempt.rs` installs only the one bundle it finds. Replace that with `ensure_installed` from `commands/plugins.rs`, which installs the plugin and its dependencies in order.
- Keep the existing refusal for plugins the app does not ship.

## Acceptance criteria

- [ ] Test: a hosted attempt whose item names the `editors` collection on a fresh profile installs the collection and all four language editors.
- [ ] Test: a hosted attempt for a plugin the app does not ship still fails with `PluginNotBundled`.
- [ ] fmt, clippy pass.

## Pointers

`src-tauri/src/commands/hosted_attempt.rs` (~95), `ensure_installed` and `builtin_install_plan` in `src-tauri/src/commands/plugins.rs`.
