# 05 One guardian approval queue

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/learning-standards-followups-spec.md
Blocked by: none

Spec: Decision 4; Implementation Decisions → 5 ("One queue for every kind of request", "Notifications", "Several guardians", the pending, answer and withdrawal rules); user stories 7, 9 to 11.

## What to build

Backend only; the interface comes with tickets 06 and 07.

- Replace the model-connection-only approval storage (`ai_connection_approvals` on the ward, `guardian_ai_requests` on the guardian) with one queue on each side keyed by request id, with a kind (`ai_connection`, `record_destination`, `org_grant`), the payload the guardian sees, the decision binding, and a status: pending, approved, declined, withdrawn by the ward (cancelled), withdrawn by a guardian, answered elsewhere, expired. Baseline schema, no data migration.
- The sealed approval request becomes a tagged payload per kind; the answer carries the request id, the binding and the answer; the ward can send a cancellation; a guardian can send a withdrawal of an allowed request. Field bounds as today, plus at most 64 courses per scope, 64 skills per grant and 200 characters per title.
- Bindings: a model connection binds to its endpoint, as now; a destination or grant binds to a digest of the exact payload. The ward applies an answer only to a pending request with the same binding.
- A grant request carries its expiry; past it the ward marks it expired and ignores a later answer.
- Several guardians: the request goes to every active guardian link; the first answer the ward applies settles it, and the ward tells the other guardians it was answered. Any guardian may withdraw an allowed request.
- Withdrawal hands the request's kind a hook to end it on the ward (tickets 06 and 07 implement removal and revoke; a model connection loses its approval, as a withdrawal does today).
- Local notifications: a new request on the guardian's device; an answer or a withdrawal on the ward's. Every kind, model connections included.
- `ai_access` keeps its rules and reads the queue for its kind.
- The new tables join the guardian tables that never device-sync.
- Move the supervised predicate (`destinations::supervised`) to one shared function for tickets 06 and 07.

## Acceptance criteria

- [x] The existing model connection approval tests pass, adapted to the new storage, with notifications now recorded.
- [x] Test (two profiles over `handle_guardian_request`): a request of each kind reaches only its guardians, and the answer only its ward; an answer with a different binding, for a cancelled request or for an expired one does not apply.
- [x] Test (ward with two guardians): the first answer settles it, the other guardian's copy shows it answered and cannot allow it; either guardian can withdraw it afterwards.
- [x] Test: a cancellation reaches the guardians and leaves no way to allow the request.
- [x] Test: notifications are recorded on each side, once per request, answer and withdrawal.
- [x] `guardian_tables_never_device_synced` lists the new tables.
- [x] fmt, clippy pass.

## Pointers

`src-tauri/src/p2p/guardian.rs` (`GuardianRequest::ApprovalRequest` and `ApprovalDecision`, their handlers, the tests at the end), `src-tauri/src/commands/guardian.rs` (`guardian_sync_all`, `send_approval_requests`, `deliver_approval_decisions`, `guardian_decide_ai_request`), `src-tauri/src/ai_access.rs`, `src-tauri/src/domain/guardian_ai.rs`, `src-tauri/src/db/ai_connection_approvals.sql`, `src-tauri/src/notifications/`, `src-tauri/src/record_sending/destinations.rs` (`supervised`).

## Notes

### 2026-12-04: done

Built. One approval queue on each side (`guardian_approval_requests` and `guardian_approval_deliveries` on the ward, `guardian_ward_requests` on the guardian) replaces the model-connection-only tables. Each request has a kind, the payload the guardian sees, a binding (the endpoint for a model connection, a digest of the payload otherwise) and a status. Requests are sealed per kind and go to every active guardian link. The first answer the ward applies settles a request and the other guardians are told. The ward can cancel and dismiss, and any guardian can withdraw an allowed request through a per-kind hook. A grant request carries its expiry. Requests, answers and withdrawals raise local notifications for every kind, model connections included. `ai_access` reads the queue. The supervised predicate is one shared function, and the new tables never device-sync. The ward's chat labels use the Allow wording (ticket 04, choice 12).

Deviations: "answered elsewhere" is not a separate status. The guardian's copy keeps the settled status and records that another guardian answered, and who, which is what the interface shows. The tables are added as migration 53 rather than to a baseline. The regenerated schema document for them landed with ticket 06.

Tests: `a_request_of_each_kind_reaches_only_its_guardians_and_the_answer_only_its_ward`, `an_answer_for_a_changed_cancelled_or_expired_request_does_not_apply`, `with_two_guardians_the_first_answer_settles_it_and_either_can_withdraw`, `a_cancellation_reaches_every_guardian_and_leaves_no_way_to_allow`, `notifications_are_recorded_once_per_request_answer_and_withdrawal` (two profiles over `handle_guardian_request`), plus the queue's own tests and the existing model connection tests adapted. Written with the change.

Commit: alexandria `fc3d5b59`.

### 2026-12-04: review fixes

An answer that does not apply now tells that guardian how the request stands. A second guardian giving the same answer hears who answered first. An Allow withdrawn before it reached the ward returns that guardian's copy to waiting, so it can be answered again, where before the request could wait forever. A request arriving or settling over the guardian link tells the interface whether or not notifications are on.

Tests: `a_guardian_whose_answer_did_not_apply_hears_how_the_request_stands` failed before the fix and passes now.

Commit: alexandria `b8a24e9c`.
