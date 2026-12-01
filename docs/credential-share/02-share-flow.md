# 02. The share flow in the app

Triage: done
Part of: docs/credential-share-spec.md
Blocked by: docs/credential-share/01-share-command.md
Type: task

## What

**Share** on the Credentials page and on a credential's detail view leads to: choose a credential, preview what the checker will see, then copy the link or save the file. The existing selective form moves behind an advanced option, unchanged.

## Acceptance

- Spec sections: **Flow**, the copy bullet under **Interface to the backend**, and the enterprise-boundary bullet under **Documentation**.
- The preview uses the wording of the verdicts spec (Valid, Not valid, Can't confirm yet, who stands behind it, status date), reusing the app's existing reason and provenance sentences where they exist.
- When no link is offered, the flow offers the file and says why in one line.
- On a phone, the system share sheet replaces copy and save where the platform offers it from the web view. Where it does not, the flow keeps copy and save, and the gap is recorded in the spec's `## Notes`.
- All new copy exists in every locale the app ships.
- The composable driving the flow has unit tests for the chosen credential, the preview state and the absent-link case.

## Notes

- **2026-12-01, closed.** Implemented on the spec's integration branch.
