# 05. The verify page shows verdicts from the reference verifier

Triage: done
Part of: docs/verification-verdicts-spec.md
Blocked by: docs/verification-verdicts/01-browser-build-release.md, docs/verification-verdicts/04-verify-page-policy.md
Repos: website
Type: task

## What

The verify page reads a share link, a dropped or pasted file or a bare credential, runs the browser build on it, and shows the verdicts in the table's wording. Its own TypeScript verifier and status-list fetch go.

## Acceptance

- Spec sections: **Verify page**, **Wording table**, the website bullets under **Documentation**, and every website case under **Testing Decisions**.
- A share link's data is read, then removed from the address before anything else runs.
- The organisation lookup goes to the one resolver, only when a credential names an organisation, with a five-second limit. A failure changes the provenance line, never the verdict.
- One credential shows the verdict block; several show one row each with three counts and no overall headline.
- The sample is a share file with signed lists made with a throwaway key.
- The privacy note says what leaves the browser and to whom.
- Copy follows the website's content policy.

## Notes

- **2026-12-01, closed.** Implemented on the spec's integration branches (app and website).
