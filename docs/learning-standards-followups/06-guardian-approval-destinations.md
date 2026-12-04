# 06 Guardian approval for record destinations

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/learning-standards-followups-spec.md
Blocked by: alexandria/docs/learning-standards-followups/04-guardian-approval-mocks.md, alexandria/docs/learning-standards-followups/05-guardian-approval-queue.md

Spec: Decision 4; Implementation Decisions → 5; user stories 5, 6, 8, 10; parent spec story 42.

## What to build

- On a supervised profile, adding a destination no longer refuses with `guardian_approval_required`. After the address check and the private-address confirmation, it stores a pending destination (address, network kind, store-issued key, secret in the encrypted secrets table, scope, identifier choice, derived identifier) and queues a `record_destination` request: address, network kind, course titles, responses included or not, identifier choice and the identifier, and the "cannot be recalled" note. Never the key or secret. The store is not contacted and nothing is queued for sending.
- Cancel deletes the pending destination and its secret and cancels the request.
- Allow: the next sending pass finishes the add (version negotiation, destination row, records in scope queued) and sends. A failure shows on the destination and retries.
- Don't allow: the pending destination and its secret are deleted; the panel shows it was not allowed until dismissed.
- Withdrawal by a guardian: the destination is removed exactly as the learner removing it (sending stops, the store is asked to void, the outcome is logged), and the learner is told.
- Interface, as signed off in ticket 04: the ask button on the consent screen, the waiting, allowed, not-allowed and withdrawn states in the destinations panel, and the guardian's card for this kind with its withdraw control. Remove the `organisations.records.guardianRequired` refusal string.
- Profiles that are not supervised behave exactly as today.

## Acceptance criteria

- [x] Host-seam test against the xAPI stub: on a supervised profile nothing reaches the store and nothing is queued before Allow; after Allow the store is negotiated, records in scope are sent and the access log has the send; after Don't allow no pending row or secret remains.
- [x] Test: a guardian's withdrawal removes the destination, stops sending, voids at the stub and logs it.
- [x] Test: the payload the guardian receives holds no key or secret.
- [x] Test: Cancel removes the pending destination and its secret.
- [x] Test: an unsupervised profile adds a destination with no request.
- [x] Interface tests for each state on both sides; the screens match the signed-off mocks on desktop and phone, light and dark.
- [x] fmt, clippy, `vue-tsc` pass.

## Pointers

`src-tauri/src/record_sending/destinations.rs` (`add`, `preview`, `remove`), `src-tauri/src/record_sending/tests.rs` (`a_supervised_profile_cannot_add_a_destination` is replaced), `src-tauri/src/commands/record_destinations.rs`, `src/components/records/RecordDestinations.vue` and its test, `src/components/guardian/`.

## Notes

### 2026-12-04: done

Built. On a supervised profile adding a record destination checks the address and the private-address confirmation, then keeps the store, its key and its secret on this device and asks the guardians (`record_destination_add` returns `asked`). The guardian's payload holds the address, network kind, course titles, whether responses go, the identifier choice and the identifier, never the key or secret. Nothing contacts the store before Allow; the next sending pass then negotiates, adds and sends. Cancel and Don't allow delete what was kept. A guardian's withdrawal stops sending at once and the next pass removes the store as the learner would, voiding what it received. The interface follows the signed-off boards: the ask button on the consent screen, the waiting, allowed, not-allowed and withdrawn states in the destinations panel, one Requests section on the child's page for every kind with a confirmed Withdraw, and the red count on "My Children". `organisations.records.guardianRequired` is gone. Unsupervised profiles are unchanged.

Deviations: a destination request has no expiry, since there is no organisation request to lapse. The new `organisations.records.*` strings are English only, on the pending-translation list; the guardian and chat strings are in all nine locales. The table is migration 54.

Tests: `a_supervised_profile_asks_its_guardian_and_nothing_reaches_the_store_before_allow`, `a_store_the_guardian_did_not_allow_leaves_nothing_behind`, `cancelling_a_request_removes_the_waiting_store_and_its_secret`, `a_guardian_withdrawal_removes_the_store_and_voids_what_it_received`, `a_supervised_profile_with_no_guardian_is_told_to_link_one` and `an_unsupervised_profile_adds_a_store_without_asking_anyone` replace `a_supervised_profile_cannot_add_a_destination`, whose refusal made every supervised path fail before. Interface tests in `RecordDestinations.test.ts` and `GuardianRequests.test.ts`; the guardian motion spec in the desktop UI harness passes. Screens were checked against the boards on desktop and phone, light and dark.

Commit: alexandria `cb0b8c8c`.

### 2026-12-04: review fixes

An allowed store that cannot be added (its address now leads to a different network, say) can be dropped with "Don't add it", which deletes the address, key and secret; before, it was tried on every pass with no way to stop it. A store withdrawn before it was added says nothing reached it, and the panel refreshes when an answer arrives. The two new strings are English only, like the rest of `organisations.records.*`.

Tests: `an_allowed_store_that_cannot_be_added_can_be_dropped`, `a_store_withdrawn_before_it_was_added_says_nothing_reached_it`, and two interface tests in `RecordDestinations.test.ts`; the refresh test failed with the change reverted.

Commit: alexandria `b8a24e9c`.
