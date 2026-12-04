# 06 Guardian approval for record destinations

Triage: ready-for-agent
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

- [ ] Host-seam test against the xAPI stub: on a supervised profile nothing reaches the store and nothing is queued before Allow; after Allow the store is negotiated, records in scope are sent and the access log has the send; after Don't allow no pending row or secret remains.
- [ ] Test: a guardian's withdrawal removes the destination, stops sending, voids at the stub and logs it.
- [ ] Test: the payload the guardian receives holds no key or secret.
- [ ] Test: Cancel removes the pending destination and its secret.
- [ ] Test: an unsupervised profile adds a destination with no request.
- [ ] Interface tests for each state on both sides; the screens match the signed-off mocks on desktop and phone, light and dark.
- [ ] fmt, clippy, `vue-tsc` pass.

## Pointers

`src-tauri/src/record_sending/destinations.rs` (`add`, `preview`, `remove`), `src-tauri/src/record_sending/tests.rs` (`a_supervised_profile_cannot_add_a_destination` is replaced), `src-tauri/src/commands/record_destinations.rs`, `src/components/records/RecordDestinations.vue` and its test, `src/components/guardian/`.
