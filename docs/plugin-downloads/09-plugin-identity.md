# 09 Lessons reference plugins by name and version

Triage: ready-for-agent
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

- [ ] Test: changing a built-in manifest's description (new CID) leaves an existing lesson playable.
- [ ] Test: a lesson pinned to 1.2 resolves to installed 1.9 and refuses 2.0.
- [ ] Test: an issued credential records manifest and grader hashes.
- [ ] No `plugin_cid` lookup remains outside integrity checks (grep in the notes).
- [ ] fmt, clippy, vue-tsc pass; types in `src/types/index.ts` match.

## Pointers

Element binding and lookup in `src-tauri/src/commands/plugins.rs` (~771) and `commands/elements.rs`, schema in `src-tauri/src/db/`, `src/types/index.ts`, `plugins/registry.rs`.
