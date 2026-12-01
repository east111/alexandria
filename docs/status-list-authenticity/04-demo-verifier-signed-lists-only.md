# 04. The demo verifier believes only signed lists

Triage: ready-for-agent
Part of: docs/status-list-authenticity-spec.md
Blocked by: docs/status-list-authenticity/01-library-opens-bundles.md
Type: task

## What

The standalone demo verifier stops reading unsigned `status_lists` rows and applies the same four checks as the library to signed list documents in a bundle. Its existing test runs the bundle vectors from ticket 01 and must agree with them.

## Acceptance

- Spec section: **Callers** (demo verifier bullet), **Testing Decisions → Demo verifier**.
- It still uses only Node's built-in modules.
- Its fetch path, which already applies these checks to fetched lists, is unchanged in behaviour.

## Not in this ticket

Docs (ticket 05).
