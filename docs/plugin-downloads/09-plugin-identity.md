# 09 Lessons reference plugins by name and version

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 01, 02, 03, 04, 05, 06, 07, 08

Spec: Decisions 4, 5.

## What to build

- Every stored plugin reference (elements, grants, consents, settings, enrolment requirements) moves from the manifest CID to the plugin name (`did#slug`) plus a minimum version. Replace the columns; reset old data rather than migrate.
- Resolution: the newest installed version with the same major version and version ≥ the minimum. One function owns this; every caller goes through it.
- Credentials keep recording the exact manifest hash and grader hash used.
- Built-in manifest edits no longer orphan lessons.

## Acceptance criteria

- [x] Test: changing a built-in manifest's description (new CID) leaves an existing lesson playable.
- [x] Test: a lesson pinned to 1.2 resolves to installed 1.9 and refuses 2.0.
- [x] Test: an issued credential records manifest and grader hashes.
- [x] No `plugin_cid` lookup remains outside integrity checks (grep in the notes).
- [x] fmt, clippy, vue-tsc pass; types in `src/types/index.ts` match.

## Pointers

Element binding and lookup in `src-tauri/src/commands/plugins.rs` (~771) and `commands/elements.rs`, schema in `src-tauri/src/db/`, `src/types/index.ts`, `plugins/registry.rs`.

## Notes

2026-12-03 (done):

- Reference map. Moved from manifest CID to manifest id plus minimum version: `course_elements` (`plugin_id`, `plugin_min_version`), `assessment_items` and `assessment_probes` (same columns; the item's `plugin` is a `PluginRef`), `plugin_permissions` (key `(plugin_id, capability)`), `plugin_element_state`, `plugin_irl_submissions`, `plugin_dependencies` (`dependency_id`, `dependency_min_version`), the enrolment list (`course_required_plugins`, `install_course_plugins`, install progress events), the AI chat enrol check, demo and dev-seed lessons, and the hosted item wire reference (accepts `id` + `min_version`; a `cid` still names an exact bundled manifest and is turned into an id before the item is shown). Kept on CID, as installed-version identity or integrity: `plugin_installed` (key; gains a `plugin_id` column), the bundle directory and `plugin://` URL, `plugin_get_manifest`/`plugin_get_docs`/`plugin_read_asset_*`/`plugin_uninstall`/`plugin_set_enabled`/`plugin_list_dependencies`, the settings index and settings commands (values were already stored by manifest id), `plugin_catalog` and announcements (exact announced versions), `credential_trust`, `load_grader`, `find_bundle_by_cid`, the verifier, and the course document field (ticket 10).
- Resolver: `plugins::identity::PluginRef { plugin_id, min_version }` with `accepts` (same major, at least the minimum) and `newest`. `registry::resolve(db, &PluginRef)` is the one choice among installed versions; `builtins::find_bundle_for(&PluginRef)` applies the same rule to bundled plugins. Frontend: `plugin_resolve(pluginId, minVersion)`, and `plugin_ensure_installed`/`plugin_submit_and_grade` take the same pair. Manifests must now carry a semantic version.
- Reset (migration 49): `plugin_permissions`, `plugin_element_state`, `plugin_irl_submissions` and `plugin_dependencies` are recreated empty; the element and item columns are replaced (existing values dropped; bundled seeds refill them on profile open). `element_submissions` gains `plugin_manifest_cid`.
- Credentials: plugin credential evidence is now `[submission, grade:<grader>:<content>:<submission>, plugin_manifest:<manifest>]`; before, `credentials::issue` replaced the claim's refs with the submission alone.
- A built-in with an earlier version of the same id installed is reinstalled on a new build (even when course-scoped), and the stale row is pruned, so existing lessons keep playing.
- Grep: the remaining Rust `plugin_cid` uses are in `plugins/{registry,asset_protocol,settings,catalog,verifier,builtins}.rs`, `assessment/items.rs` (grader loading by the resolved bundle), `commands/plugins.rs` (the per-version commands above and the grade path's integrity checks), `commands/{courses,catalog}.rs` and `content_store/course.rs`/`domain/course_document.rs` (the course document), `commands/dev_seeds.rs` (exact-bundle checks) and test fixtures. None looks up stored data by CID.
- Deviations: publishing maps a lesson's reference to the resolved installed CID for the document (`document_plugin_cid` in `courses.rs`) and hydration maps a document CID back to an authoring plugin's id (`authoring_plugin_named_by` in `catalog.rs`); ticket 10 replaces both. Assessment-bank credentials still record only the grader CID. The reviewer's screen opens the newest installed version of the submitting plugin. "Same major" is literal, so every 0.x version satisfies a 0.x minimum.
- For ticket 11: grants are already keyed by manifest id and per capability, so a new version inherits them and a new capability asks again; media grants are per mount and unaffected. Cloud follow-up: hosted items should send `id` + `min_version`.
- Docs to update (not done, awaiting go-ahead): `docs/plugins.md` lines on `plugin_cid` dispatch and identity.
- Tests: `a_builtin_manifest_edit_leaves_an_existing_lesson_playable` (`builtins.rs`), `a_lesson_pinned_to_1_2_resolves_to_installed_1_9_and_refuses_2_0` (`registry.rs`), `an_issued_plugin_credential_records_the_manifest_and_grader_hashes` (`commands/plugins.rs`), plus resolver, hosted-item, editor and host tests. `cargo test --lib` 2327 passed; vitest 958 passed; the schema pins and `docs/database-schema.md` are updated for migration 49.
