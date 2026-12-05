# 08 Docs, the parent spec and the conformance statement

Triage: done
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

- [x] The Decision 1 edits are made; the remaining list is under Notes, and the approved edits are made.
- [x] `scripts/check-docs.sh` passes in both repositories.

## Pointers

The parent spec's ticket 27 Notes hold the earlier consolidated list of proposed edits (item 3 includes the share wording); reconcile with it rather than duplicating.

## Notes

### 2026-12-04: Decision 1 edits made; the rest waits for the owner

Made:

- `docs/learning-standards-spec.md`: story 32 takes the text in Implementation Decisions → 1. Story 42 says a guardian allows each record destination and every organisation grant before anything is sent, and can withdraw it. The "Recipient identifier" rule already limited "cannot be linked to the learner's DID" to record destinations; it now also says the organisation's administrators see who holds an active share. A Notes entry points here.
- `docs/learning-standards-conformance.md`, "Records leaving the device": the record share sentence that ended "(owner decision pending)" is replaced by the statement in Implementation Decisions → 1. The supervised-profile refusal is replaced by the guardian approval step for destinations and every grant. "Hosted record store": forwarded copies in the learner's access log, and documents that go with a share (revoke, narrowing, end of enrolment) with writes under a revoked share's identifier refused. The leftover "The owner may still choose to keep narrowed-away records instead" is removed, since narrowing is kept as built.

Proposed, not made (for the owner's go-ahead). This reconciles with item 3 of the parent spec's ticket 27 Notes, whose "Sending records" bullet these edits supersede:

1. `docs/protocol-specification.md`, Guardian Link Protocol: list the approval requests next to `Link`, `ActivityPush`, `ActivityPull` and `Revoke`. Requests are sealed per kind (`ai_connection`, `record_destination`, `org_grant`) and carry a binding (the endpoint, or a digest of the payload). There are field bounds (64 courses per scope, 64 skills per grant, 200 characters per title). A request goes to every active guardian link and the first answer the ward applies settles it. The ward sends a cancellation and tells the other guardians a request was answered. A guardian can withdraw an allowed request. A grant request carries its expiry.
2. `docs/architecture.md`, Roles, Modes & Guardianship: a guardian allows a supervised profile's remote model connections, record destinations and every organisation grant (skills-only included), and can withdraw any of them. Narrowing, stopping sync and revoking never wait. The queue never device-syncs.
3. `GLOSSARY.md`: **Guardian approval** (a supervised learner's request that a guardian allows before anything is sent; kinds, binding, withdrawal), to land with the parent spec's proposed "Learning standards" section (ticket 27 Notes, item 1), which is not in yet.
4. alexandria-cloud `docs/organisations.md`: the learner's access log has three kinds of entry (console view, record store read, copy forwarded to the organisation's own store). A share's state and agent profile documents are deleted on revoke, narrowing and end of enrolment, and writes under a revoked share's identifier are refused with 403.
5. `docs/database-schema.md` (generated) is current at 54 migrations; nothing to propose.

### Approved documentation updates

The guardian link protocol, architecture and glossary describe approval,
cancellation and withdrawal. The companion Cloud change covers the three
learner access log kinds and the lifetime of a share’s state and agent
profile documents. [Cloud documentation change](https://github.com/ifftu-dev/alexandria-cloud/pull/37).
