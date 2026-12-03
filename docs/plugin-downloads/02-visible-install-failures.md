# 02 Install failures are visible

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: none

Spec: Decision 2.

## What to build

- `PluginHost.vue` swallows the error from `plugin_ensure_installed`. Show the failure in the activity frame (for example disk full) with a retry, instead of falling through to "not installed".
- `PluginEditor.vue`: same for an author's install.
- Grader compilation during install runs inside the database executor. Move it off the lock, as `dev_seeds.rs` already does.
- Strings in all nine locales.

## Acceptance criteria

- [ ] vitest: an install that rejects shows the error and a retry button in PluginHost; retry calls install again.
- [ ] vitest: PluginEditor shows an install error.
- [ ] Rust test or code check: no grader compile inside `db_executor.execute` closures on the install path.
- [ ] vue-tsc, i18n parity, fmt, clippy pass.

## Pointers

`src/components/plugin/PluginHost.vue` (~170), `src/components/composer/editors/PluginEditor.vue`, `src-tauri/src/commands/plugins.rs` (~353), `src-tauri/src/commands/dev_seeds.rs` (~580).
