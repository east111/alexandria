# 05 One guardian approval queue

Triage: ready-for-agent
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

- [ ] The existing model connection approval tests pass, adapted to the new storage, with notifications now recorded.
- [ ] Test (two profiles over `handle_guardian_request`): a request of each kind reaches only its guardians, and the answer only its ward; an answer with a different binding, for a cancelled request or for an expired one does not apply.
- [ ] Test (ward with two guardians): the first answer settles it, the other guardian's copy shows it answered and cannot allow it; either guardian can withdraw it afterwards.
- [ ] Test: a cancellation reaches the guardians and leaves no way to allow the request.
- [ ] Test: notifications are recorded on each side, once per request, answer and withdrawal.
- [ ] `guardian_tables_never_device_synced` lists the new tables.
- [ ] fmt, clippy pass.

## Pointers

`src-tauri/src/p2p/guardian.rs` (`GuardianRequest::ApprovalRequest` and `ApprovalDecision`, their handlers, the tests at the end), `src-tauri/src/commands/guardian.rs` (`guardian_sync_all`, `send_approval_requests`, `deliver_approval_decisions`, `guardian_decide_ai_request`), `src-tauri/src/ai_access.rs`, `src-tauri/src/domain/guardian_ai.rs`, `src-tauri/src/db/ai_connection_approvals.sql`, `src-tauri/src/notifications/`, `src-tauri/src/record_sending/destinations.rs` (`supervised`).
