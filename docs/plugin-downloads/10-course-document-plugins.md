# 10 Course documents carry every plugin reference

Triage: ready-for-agent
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

- [ ] Test: publish a course with an editor lesson, import it on a second profile, enrol: the editor installs.
- [ ] Test: course document round-trips the plugin reference and its signature verifies.
- [ ] fmt, clippy pass.

## Pointers

`src-tauri/src/commands/courses.rs` (~525), `src-tauri/src/commands/catalog.rs` (~581-600), `src-tauri/src/domain/course_document.rs`, `install_course_plugins`.
