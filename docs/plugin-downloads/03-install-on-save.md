# 03 The lesson editor installs a plugin on save

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: none

Spec: Decision 2.

## What to build

- Picking a waiting plugin in `PluginEditor.vue`'s dropdown no longer installs it. The pick is held in the draft; the plugin installs when the author saves the lesson.
- Until saved, the preview area says the plugin will download on save, with its size.
- Opening an existing element whose plugin is missing still installs it (an activity being opened counts as use).

## Acceptance criteria

- [ ] vitest: picking a waiting plugin does not call `plugin_ensure_installed`; saving does.
- [ ] vitest: switching between three waiting plugins and then cancelling installs nothing.
- [ ] Existing PluginEditor tests updated, none deleted without replacement.
- [ ] vue-tsc pass.

## Pointers

`src/components/composer/editors/PluginEditor.vue` (`changePlugin`, ~65), its test file, the element save path in the composer.
