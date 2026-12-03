# 03 The lesson editor installs a plugin on save

Triage: done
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

- [x] vitest: picking a waiting plugin does not call `plugin_ensure_installed`; saving does.
- [x] vitest: switching between three waiting plugins and then cancelling installs nothing.
- [x] Existing PluginEditor tests updated, none deleted without replacement.
- [x] vue-tsc pass.

## Pointers

`src/components/composer/editors/PluginEditor.vue` (`changePlugin`, ~65), its test file, the element save path in the composer.

## Notes

- 2026-12-03: done. `changePlugin` no longer installs; a waiting pick shows "{name} downloads when you save the lesson ({size})" in the preview area (new key `instructor.editors.plugin.downloadsOnSave`, nine locales). `save()` installs the pending plugin, reloads the list, then writes the element. Opening an element whose plugin is missing still installs it on mount. "Cancel" is tested as picking the blank option and leaving the editor unsaved; the composer has no separate cancel. An authoring plugin's visual editor only appears after the first save, since it needs the plugin on the device; that first save stores `content_inline: "{}"`. The old pick-installs test became the save-installs test; two tests were added (three picks then cancel, opening an existing lesson).
