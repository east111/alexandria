# 05. Docs, revoke wording and library version

Triage: done
Part of: docs/status-list-authenticity-spec.md
Blocked by: docs/status-list-authenticity/03-export-and-open-through-library.md, docs/status-list-authenticity/04-demo-verifier-signed-lists-only.md
Type: task

## What

Bring the documentation and user-facing wording in line with tickets 01 to 04, and raise the library version.

## Acceptance

- Spec sections: **Wording**, **Documentation**, and the version bullet under **Callers**.
- The revoke dialog's body is reworded in every locale the app ships.
- Protocol specification sections named in the spec, the library README and the vectors README describe what was built, not what was planned. Where the code differs from the spec, the docs follow the code and the difference is noted in the spec's `## Notes`.
- Library version: if the current version was never published to crates.io, keep it; otherwise raise the minor version. Update every in-repo reference.
- `scripts/check-docs.sh` passes.

## Notes

- **2026-12-01, closed.** Implemented and merged into the spec's integration branch.
