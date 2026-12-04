# 08 Docs, the parent spec and the conformance statement

Triage: ready-for-agent
Type: task
Repos: alexandria, alexandria-cloud
Part of: alexandria/docs/learning-standards-followups-spec.md
Blocked by: alexandria/docs/learning-standards-followups/01-forwarding-access-log.md, alexandria/docs/learning-standards-followups/02-share-documents.md, alexandria/docs/learning-standards-followups/03-deletion-tombstones.md, alexandria/docs/learning-standards-followups/05-guardian-approval-queue.md, alexandria/docs/learning-standards-followups/06-guardian-approval-destinations.md, alexandria/docs/learning-standards-followups/07-guardian-approval-grants.md

Spec: Decision 1; Implementation Decisions → 1; Solution.

## What to build

The edits that carry Decision 1 are decided and made here:

- `docs/learning-standards-spec.md`:
  - Story 32 becomes the text in the spec's Implementation Decisions → 1.
  - Sending records → "Recipient identifier": keep the derivation; say "cannot be linked to the learner's DID" applies to record destinations, and that a record share is tied to the learner by its grant, whose request is addressed to the learner's DID and which the learner signs.
  - Story 42 names guardian approval for destinations and every organisation grant.
  - A Notes entry pointing at this spec.
- `docs/learning-standards-conformance.md`, "Records leaving the device": replace the record-share sentence ending "(owner decision pending)" with the statement in Implementation Decisions → 1, and "Record destinations are refused for supervised profiles until a guardian approval step exists" with the guardian approval step for destinations and grants. Hosted record store gaps: documents go on revoke, narrowing and end of enrolment, writes under a revoked share's identifier are refused, and forwarded copies appear in the learner's access log.

Then list under Notes, for the owner's go-ahead, the remaining edits, each with its file and the change; make them once approved. At least:

- `docs/protocol-specification.md`: the guardian link's approval request kinds, cancellation and withdrawal.
- `docs/architecture.md`, Roles, Modes & Guardianship: guardians approve record destinations and organisation grants as well as model connections, and can withdraw.
- `GLOSSARY.md`: "Guardian approval", if the learning standards terms have been added by then.
- Hosted service: `docs/organisations.md` on forwarded copies in the access log and on documents deleted and refused with a share.

## Acceptance criteria

- [ ] The Decision 1 edits are made; the remaining list is under Notes, and the approved edits are made.
- [ ] `scripts/check-docs.sh` passes in both repositories.

## Pointers

The parent spec's ticket 27 Notes hold the earlier consolidated list of proposed edits (item 3 includes the share wording); reconcile with it rather than duplicating.
