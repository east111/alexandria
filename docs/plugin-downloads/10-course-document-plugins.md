# 10 Course documents carry every plugin reference

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 09

Spec: Decisions 2, 4.

## What to build

- The signed course document carries the plugin name and minimum version for every plugin element, not only authoring plugins.
- Catalog hydration and `course_required_plugins` read it, so enrolling in a network course installs its plugins.
- The enrolment size shown to the learner comes from this list.

## Acceptance criteria

- [x] Test: publish a course with an editor lesson, import it on a second profile, enrol: the editor installs.
- [x] Test: course document round-trips the plugin reference and its signature verifies.
- [x] fmt, clippy pass.

## Pointers

`src-tauri/src/commands/courses.rs` (~525), `src-tauri/src/commands/catalog.rs` (~581-600), `src-tauri/src/domain/course_document.rs`, `install_course_plugins`.

## Notes

2026-12-03 (done):

- Signed course document (`domain/course_document.rs`, `content_store/course.rs`, `commands/courses.rs`): replaced `DocumentElement.plugin_cid` with `plugin: Option<PluginRef>` (`plugin_id` + `min_version`). Every `plugin` element now carries its plugin reference in the signed document while keeping inline lesson configuration public only for plugins with a visual editor (`authoring`). Document signing and verification validate that every plugin reference carries a `did:*#<slug>` id and a semantic minimum version.
- Hydration and enrolment (`commands/catalog.rs`, `commands/plugins.rs`, `src/components/course/EnrollPluginDialog.vue`): `hydrate_catalog_course_db` stores `plugin_id` and `plugin_min_version` for every `plugin` element. `RequiredPlugin` now includes `size_bytes`, computed from `course_plugin_refs` and `builtin_install_plan` with shared dependencies counted once and zero once installed, matching what `install_course_plugins` stores.
- Follow-ups from ticket 09 review also landed here: `PluginRef::accepts` enforces semver caret rules before 1.0 (0.y pins minor, 0.0.z pins exact patch); fixed and adaptive assessment-bank credentials record `plugin_manifest:<cid>` alongside `grade:<grader>:<content>:<submission>` via migration 50 (`attempt_item_manifest`, `docs/database-schema.md` regenerated and schema tests updated); `docs/plugins.md` updated for plugin identity, course-document references and credential evidence.
- Checks: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test --lib` (2337 passed), `vue-tsc -b --noEmit`, `vitest run` (958 passed), `npm run check:tauri-commands`, `scripts/db/generate-schema-doc.py --check`, and `scripts/check-docs.sh` all pass.
- Key tests: `enrolling_in_a_published_course_with_an_editor_lesson_installs_the_editor` (`commands/courses.rs`), `a_plugin_reference_round_trips_under_the_signature` and `a_plugin_reference_without_a_semantic_minimum_version_is_refused` (`content_store/course.rs`), `every_hydrated_plugin_lesson_keeps_its_name_and_minimum_version` (`commands/catalog.rs`), `the_enrolment_size_is_what_enrolling_stores` (`commands/plugins.rs`), plus 0.x semver and bank-credential manifest tests (`plugins/identity.rs`, `plugins/registry.rs`, `plugins/builtins.rs`, `commands/assessment.rs`, `commands/adaptive.rs`).
