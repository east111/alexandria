# Job-description reading: meter and monthly allowance

Triage: ready-for-agent
Type: task
Repos: alexandria-cloud
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/09-cloud-reader-stub-deadlines-results.md

Spec: (b) Job-description reading in Cloud → Meter, Cap, Defined results (allowance reached), Self-hosting (meter and cap apply to a self-hosted server); Testing Decisions → Cloud HTTP integration tests; User Stories 42, 45, 46, 50.

## What to build

- Each reading attempt that reaches the model writes one usage record with its own usage kind: organisation, model, input, cached and output token counts as the backend reports them, and outcome. Counts only: no document text, keys or candidate identities. The records are append-only by grant, like `metered_events`, and invoices do not read them.
- Read cached-input counts from both backends where reported; a backend that reports none records none, never an invented zero.
- A monthly allowance per organisation: a deployment default plus a per-organisation override that only the operator can set. It is enforced from the stored records, so it holds across server instances and restarts. A reading over the allowance gets the fifth defined result, `allowance_reached`: "Your organisation has used this month's job-description reading allowance. You can still create the role by hand." The model is not called.
- Organisation admins see this month's use against the allowance in the console.
- Propose the doc edit adding the usage kind, the allowance setting and `allowance_reached` to Cloud's billing and contract docs.

## Acceptance criteria

- [ ] HTTP integration tests: one usage record per reading, for success and for each failure outcome, with counts and the model name and no document text (the stored row is checked for the source text); the allowance holds across two server instances sharing one database; a reading over it returns `allowance_reached` and the stub records no call.
- [ ] The record cannot be updated or deleted by the request role (no UPDATE or DELETE grant, as for `metered_events`); invoice tests are unchanged.
- [ ] A self-hosted backend (the stub) is metered and capped the same way.
- [ ] Console test: admins see use against the allowance; other roles do not.
- [ ] fmt, clippy, migrations and `vue-tsc -b --noEmit` pass.

## Pointers

- `migrations/0011_billing.sql`, `migrations/0026_metered_events_are_append_only.sql`, `src/billing.rs`, `src/invoice.rs`, `src/llm/mod.rs` (`Usage`); `tests/subscriptions.rs`, `tests/invoice.rs`; `web/src/views/BillingView.vue`.

## Notes

- 2026-12-05: ticket written with the spec. The allowance's unit (tokens or readings) is the implementer's choice; record it here and in the doc proposal.
