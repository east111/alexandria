# Move the decision-tier pin from 1.13 to 1.14

Triage: ready-for-agent
Type: task
Repos: alexandria, alexandria-cloud, alexandria-monitoring
Part of: docs/small-models-spec.md

Spec: Shared → Jev stays the decision tier; Testing Decisions → Offline evaluation (the Jev pin change); Further Notes (monitoring vendors the decisions crate).

## What to build

- Record 1.14 responses for the decisions crate's existing evaluation manifest and contract-test cases, saved as fixtures. Run the contract tests and the offline evaluator (`examples/evaluate.rs`) against them and against the saved 1.13 responses, and record both reports in this ticket's Notes.
- Only if 1.14 passes: change `MODEL` in `crates/alexandria-decisions` to `jev-1.14.0`. The crate still rejects a reply naming any other model.
- In the same change, refresh the vendored `alexandria-decisions` (and `alexandria-learning-contracts`, if it differs) in Cloud and monitoring from the app's crates, with each repo's vendor manifest or checksums updated. Three pull requests, merged together.
- Task approvals for assist, request limits and deadlines do not change. Interface copy stays **Optional AI checks**, **AI provider API key** and **Check with AI**.
- Propose, do not make, the doc edits that name the pin: the app's `jev-integration.md`, Cloud's `jev-contracts.md` and monitoring's `jev-integration.md`.

## Acceptance criteria

- [ ] Decisions crate tests: a 1.14 reply is accepted; a 1.13 reply, or any other model name, is rejected.
- [ ] Offline evaluator reports for 1.13 and 1.14 on the same manifest are in Notes, and the 1.14 run passes the manifest's thresholds.
- [ ] `scripts/check-vendor.py --source <app crates>` passes in Cloud and in monitoring; each repo's CI vendor check passes.
- [ ] fmt and clippy pass in all three repos; Cloud's and monitoring's existing decision tests pass unchanged apart from the model string.

## Pointers

- `crates/alexandria-decisions/src/lib.rs` (`MODEL`), `src/evaluation.rs`, `examples/evaluate.rs`.
- Cloud: `vendor/`, `scripts/check-vendor.py`, `src/decisions.rs`. Monitoring: `vendor/`, `vendor/checksums.json`, `scripts/check-vendor.py`.

## Notes

- 2026-12-05: ticket written with the spec.
