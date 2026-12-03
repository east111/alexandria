# 06 Docs

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/chart-maker-spec.md
Blocked by: 05

## What to build

- `docs/plugins.md`: built-ins table row and platform test record row for Chart Maker.
- `plugins/builtin/chart-maker/README.md`.
- `demo-world/content/README.md`: the two new lessons.

## Acceptance criteria

- [x] `scripts/check-docs.sh` passes.
- [x] Owner approves the doc diff.

## Notes

### 2026-12-03

Built:

- `docs/plugins.md`: Chart Maker rows in the built-ins table and the platform test record (no recorded runs yet). The authoring section now says a graded plugin may carry an author editor, and that the host refuses an `author_config` with a top-level `grader_private`.
- `plugins/builtin/chart-maker/README.md`: the two modes, expression syntax, stored configuration, submission and grading, permissions.
- `demo-world/content/README.md`: a Chart Maker walkthrough for the two showcase lessons; the showcase lesson count is now twelve.

Deviations: none.
