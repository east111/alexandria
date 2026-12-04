# 07 Guardian approval for organisation grants

Triage: done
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

- [x] Host-seam test: on a supervised profile no grant is signed or sent before Allow, for a skill-only, a record-only and a mixed request; after Allow the grant carries the chosen skills and scope and record batches follow; after Don't allow nothing is stored and the request is unanswered.
- [x] Test: an Allow arriving after the access request expired sends nothing and leaves a visible notice.
- [x] Test: a guardian's withdrawal stops sends at once and revokes the grant, offline first and online when reachable.
- [x] Test: narrowing and revoking on a supervised profile need no approval.
- [x] Test: an unsupervised profile grants with no request.
- [x] Interface tests for each state on both sides (replacing the `OrgRequests.test.ts` assertion that no guardian step exists); screens match the signed-off mocks on desktop and phone, light and dark.
- [x] fmt, clippy, `vue-tsc` pass.

## Pointers

`src-tauri/src/commands/organisations.rs` (`org_grant`, `org_grant_narrow_records`, the revoke command), `src-tauri/src/record_sending/shares.rs` (`offer`, `approval`, `approve`, `stop`), `src/components/organisations/OrgRequests.vue` and `OrgRequests.test.ts`, `src/components/organisations/OrgAccess.vue`.

## Notes

### 2026-12-04: done

Built. On a supervised profile approving an access request (skills, records or both) keeps the learner's choices and asks the guardians instead of signing (`org_grant` returns `asked`). The payload carries the organisation and its verified domain, the purpose, the skills, whether it stays up to date, and for records the course titles, whether responses go and the identifier choice with the proposed home page. Its expiry is the access request's. Turning "Keep up to date" on asks too; narrowing, stopping sync and revoking never do. Allowed grants are signed and sent by `org_guardian_grants_finish`, one pass at a time, which runs whenever the profile opens, a guardian's answer arrives or the Organisations screen opens. An Allow after the access request expired sends nothing and shows "Expired" with the guardian's name. Don't allow deletes the choices and returns the request to the inbox, unanswered, with a notice until dismissed. A guardian's withdrawal stops record sends at once (the share's recipient and queue go), drops the grant from "Who has access" and keeps it out of sync at once, and the revoke is sent by the same pass when the organisation can be reached. The interface follows the signed-off boards on both sides.

Deviations: "Sharing starts the next time you unlock this profile" (drawn for a locked vault) is not used. An allowed grant not yet sent has no entry in "Who has access", so its request card says "Allowed by {guardian}. Sharing with {org} now." and, if sending failed, why and that it is tried again. A guardian withdrawing an allowed "Keep up to date" turns syncing off rather than revoking the grant. A withdrawal that lands while an allowed grant is being sent still revokes the grant once made.

Tests: `a_supervised_grant_waits_for_its_guardian_then_sends_what_was_chosen` (skill-only, record-only and mixed: nothing signed, stored or sent before Allow; afterwards the grant carries the chosen skills and scope and record batches follow), `a_grant_its_guardian_does_not_allow_keeps_nothing_and_stays_unanswered`, `an_allow_after_the_request_expired_sends_nothing_and_says_so`, `a_guardian_withdrawal_stops_sends_at_once_and_revokes_when_reachable`, `a_withdrawal_while_the_grant_is_being_sent_still_revokes_it`, `narrowing_revoking_and_unsupervised_grants_need_no_guardian` and `a_grant_a_guardian_withdrew_is_no_longer_kept_up_to_date`. `a_withdrawal_while_the_grant_is_being_sent_still_revokes_it` failed with the race handling reverted, and `a_grant_a_guardian_withdrew_is_no_longer_kept_up_to_date` failed with the withdrawal check broken. Nine interface tests in `OrgRequests.test.ts` and `OrgAccess.test.ts` (each state on the ward side) failed against the previous components and pass now; the guardian side is covered by `GuardianRequests.test.ts`. The `OrgRequests.test.ts` assertion that no guardian step exists is replaced. Screens were checked against the boards on desktop and phone, light and dark.

Commit: alexandria `87961169`.

### 2026-12-04: review fixes

- A "Keep up to date" withdrawn while it was being sent turns syncing off again. Before, it was recorded as done and stayed on.
- An allowed grant is recorded as sent in the transaction that stores it, so a withdrawal that landed meanwhile stops its record share before any sending pass sees it.
- The learner's choices get the same checks as an unsupervised grant before a guardian is asked, and chosen skills need evidence.
- A grant or sync change is not asked about twice while one is waiting or allowed and unsent.
- A request whose access request expired reads as expired when listed.
- A skill without evidence is shown to the guardian without a level.
- A supervised learner with no guardian is told to link one.
- An allowed grant is sent at once whether or not notifications are on.

Tests: `a_keep_up_to_date_withdrawn_while_it_is_being_sent_is_turned_off_again`, `an_allowed_grant_not_sent_yet_is_not_asked_about_again` and `a_request_nobody_answered_before_the_access_request_expired_reads_as_expired` failed before the fixes and pass now. Interface tests cover the no-guardian message and the levelless skill.

Commit: alexandria `b8a24e9c`.
