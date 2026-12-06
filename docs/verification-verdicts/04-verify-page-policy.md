# 04. The verify page gets its own policy and loads the browser build

Triage: done
Part of: docs/verification-verdicts-spec.md
Repos: website
Type: task

## What

The website serves `/verify` with its own content security policy and no analytics, every link to it forces a full page load, and the site fetches the pinned browser build of the verifier at build time.

## Acceptance

- Spec section: **Verify page** (the analytics, policy and resolver bullets), and the per-page policy outcome in `## Notes`.
- `/verify` is served exactly one policy: no analytics origin, `'wasm-unsafe-eval'` added, the one DNS-over-HTTPS resolver in `connect-src`. Every other page keeps its current policy.
- The analytics script is absent from the generated `/verify` page and present on other pages.
- Every link to `/verify` reloads the page.
- The build fetches the release archive named by a pinned version and checksum and fails on a mismatch. A local override lets development and tests use a locally built archive before the first release carries one.
- A scheduled job reports when a newer release exists.
- The website docs (`deployment.md`, `analytics.md`) say what changed.

## Notes

- **2026-12-01, closed.** Implemented on the spec's integration branches (app and website).
