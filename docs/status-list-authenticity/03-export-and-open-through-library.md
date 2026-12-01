# 03. Export the new format; open bundles through the library

Triage: done
Part of: docs/status-list-authenticity-spec.md
Blocked by: docs/status-list-authenticity/01-library-opens-bundles.md, docs/status-list-authenticity/02-gossip-carries-signed-document.md
Type: task

## What

The app exports bundles in the new format with the stored signed document for every list its credentials name. The app's offline verification and the CLI open bundles through the library module from ticket 01; the app's own bundle store is deleted.

## Acceptance

- Spec sections: **Bundle format**, **Callers** (app and CLI bullets).
- Export takes a set of credentials; "Export all" passes every credential. A list the device does not hold is left out. A list the device issues is signed again at export time.
- Export stays deterministic for the same inputs and time.
- The round-trip test in the spec's **Testing Decisions → Round trip**.
- A regression test: an old-format bundle whose unsigned row clears a revoked credential verifies as pending through the app's offline verification.
- The CLI summary keeps its current shape (the three-count change belongs to a later spec).

## Not in this ticket

The demo verifier (ticket 04), docs and wording (ticket 05).

## Notes

- **2026-12-01, closed.** Implemented and merged into the spec's integration branch.
