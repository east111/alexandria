# 02 Install failures are visible

Triage: done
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

- [x] vitest: an install that rejects shows the error and a retry button in PluginHost; retry calls install again.
- [x] vitest: PluginEditor shows an install error.
- [x] Rust test or code check: no grader compile inside `db_executor.execute` closures on the install path.
- [x] vue-tsc, i18n parity, fmt, clippy pass.

## Pointers

`src/components/plugin/PluginHost.vue` (~170), `src/components/composer/editors/PluginEditor.vue`, `src-tauri/src/commands/plugins.rs` (~353), `src-tauri/src/commands/dev_seeds.rs` (~580).

## Notes

2026-12-03: `PluginHost` stops at a rejected `plugin_ensure_installed` and shows the error in the activity frame with a Retry that runs the whole load again. `PluginEditor` does the same for the install it runs when a lesson with a plugin opens. It leaves the pick-time install alone, because ticket 03 replaces it. New strings `plugins.host.installFailed` and `instructor.editors.plugin.installFailed` are in all nine locales; Retry reuses `common.actions.retry`. In `commands/plugins.rs`, `ensure_installed` is now async and takes the app state. It reads the missing bundles under the lock, compiles each grader on the blocking pool with profile-lease checks (as `dev_seeds` does), then writes under the lock through `install_builtin_prepared`. `install_course_plugins` follows the same path. A source-check test keeps `registry::install_builtin(` out of the command code. Deviation: `commands/hosted_attempt.rs` still calls `install_builtin` under the lock. Ticket 01 replaces that call with `ensure_installed`, which now runs outside the lock.
