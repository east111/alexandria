# 16 Keep, delete and space

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 15

Spec: Decisions 2, 13.

## What to build

- A plugin is kept while: an enrolled course uses it, a lesson the user edited uses it (untouched example courses do not count), or an assessment attempt with it is in progress. Instructor review installs it temporarily and releases it after.
- When none holds, its files are deleted from the device store once no profile needs them; the plugin row stays so re-enrolling downloads again.

## Acceptance criteria

- [ ] Test: leaving the last course deletes the files; leaving one of two courses keeps them.
- [ ] Test: an untouched example course does not keep a plugin; an edited one does.
- [ ] Test: a plugin used by another profile on the device is kept.
- [ ] fmt, clippy pass.

## Pointers

Enrolment commands, `install_course_plugins`, the device store from ticket 14.
