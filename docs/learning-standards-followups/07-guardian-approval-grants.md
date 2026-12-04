# 07 Guardian approval for organisation grants

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/learning-standards-followups-spec.md
Blocked by: alexandria/docs/learning-standards-followups/04-guardian-approval-mocks.md, alexandria/docs/learning-standards-followups/05-guardian-approval-queue.md

Spec: Decision 4; Implementation Decisions → 5; user stories 5, 6, 8, 10; parent spec story 42.

## What to build

- On a supervised profile, approving any organisation access request (skills, records or both) stores the learner's choices and queues an `org_grant` request instead of signing. The request carries the organisation's name and verified domain, the purpose, the skills, whether it stays up to date, and for records the course titles, responses included or not, the identifier choice (with the proposed account's home page) and the revoke text; plus the request's expiry.
- Any later grant update other than a narrowing or a revoke also goes through the guardian. Narrowing and revoking need no approval.
- Nothing is signed or sent to the organisation while pending. The access request shows as waiting for the guardian, with Cancel.
- Allow: the ward signs the grant and sends it, at once if the vault is unlocked, else at the next unlock. If the access request expired meanwhile, nothing is sent and the learner is told.
- Don't allow: the stored choices are deleted and the request returns to the inbox unanswered.
- Withdrawal by a guardian: sending stops at once (the share's recipient and queue go, as a learner's revoke does first), and the revoke statement is signed and sent at once if the vault is unlocked, else at the next unlock; the learner is told.
- Interface, as signed off in ticket 04: the ask button on the request card, the waiting, not-allowed, expired and withdrawn states, and the guardian's card for this kind with its withdraw control.

## Acceptance criteria

- [ ] Host-seam test: on a supervised profile no grant is signed or sent before Allow, for a skill-only, a record-only and a mixed request; after Allow the grant carries the chosen skills and scope and record batches follow; after Don't allow nothing is stored and the request is unanswered.
- [ ] Test: an Allow arriving after the access request expired sends nothing and leaves a visible notice.
- [ ] Test: a guardian's withdrawal stops sends at once and revokes the grant, offline first and online when reachable.
- [ ] Test: narrowing and revoking on a supervised profile need no approval.
- [ ] Test: an unsupervised profile grants with no request.
- [ ] Interface tests for each state on both sides (replacing the `OrgRequests.test.ts` assertion that no guardian step exists); screens match the signed-off mocks on desktop and phone, light and dark.
- [ ] fmt, clippy, `vue-tsc` pass.

## Pointers

`src-tauri/src/commands/organisations.rs` (`org_grant`, `org_grant_narrow_records`, the revoke command), `src-tauri/src/record_sending/shares.rs` (`offer`, `approval`, `approve`, `stop`), `src/components/organisations/OrgRequests.vue` and `OrgRequests.test.ts`, `src/components/organisations/OrgAccess.vue`.
