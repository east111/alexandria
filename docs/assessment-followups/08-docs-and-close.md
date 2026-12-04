# 08 Docs, glossary and close

Triage: done
Type: task
Repos: alexandria, alexandria-cloud
Part of: alexandria/docs/assessment-followups-spec.md
Blocked by: 01, 02, 03, 04, 05, 06, 07

Spec section: *Further Notes* (docs to propose).

## What to build

Make sure every doc change proposed by tickets 01–07 has landed, and propose whatever is missing (owner go-ahead before editing, per the workspace rule):

- `GLOSSARY.md`: **Pass mark** (ticket 01).
- `docs/sentinel.md`: the role form's rung (`live` needs a hosted role) and the pass mark on requests and role issuance (tickets 02, 04).
- `docs/database-schema.md`: the hosted-attempt key table (ticket 03).
- `crates/alexandria-verify/README.md` and `CHANGELOG.md` (ticket 01).
- Hosted service: `docs/hosted-attempts.md` *Issuance* (ticket 05) and the organisations document's policy editor (ticket 06).

Then close the spec: set `Triage: done` and `Status: implemented` on the spec and each ticket, and add a dated note listing deviations.

## Acceptance criteria

- [x] Every doc listed above matches the shipped behaviour.
- [x] `scripts/check-docs.sh` passes in both repos.
- [x] The spec carries a closing note.

## Pointers

- [assessment-hardening/12-docs-and-glossary.md](../assessment-hardening/12-docs-and-glossary.md) as prior art; `docs/agents/issue-tracker.md` (closing a spec).

## Notes
- 2026-12-04 done (app `1125cacb`, cloud `6b636bc`). Landed: `GLOSSARY.md` **Pass mark** (and Required rung, Assessed credential evidence), `docs/sentinel.md` (the role form's rung, the pass mark on role issuance, requests and the picker, the rule's order), `docs/database-schema.md` regenerated for `hosted_attempt_keys`, the library README and CHANGELOG (ticket 01), the hosted service's `docs/hosted-attempts.md` (ticket 05) and `docs/organisations.md` (the role-policy check, the pass mark on the share path, the editor). `scripts/check-docs.sh` passes in both repos.
