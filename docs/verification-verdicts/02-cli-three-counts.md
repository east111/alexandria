# 02. The CLI reports three counts

Triage: done
Part of: docs/verification-verdicts-spec.md
Repos: alexandria
Type: task

## What

The CLI's offline verification summary counts accepted, can't-confirm and rejected separately, in the verdicts table's words, and lists can't-confirm credentials apart from rejected ones, each with its sentence.

## Acceptance

- Spec section: **CLI**, and the CLI bullet under **Testing Decisions**.
- Exit status and machine-readable output keep their meaning.

## Notes

- **2026-12-01, closed.** Implemented on the spec's integration branches (app and website).
