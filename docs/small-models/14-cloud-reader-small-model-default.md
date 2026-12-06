# Evaluate the small model and make it the default

Triage: ready-for-agent
Type: task
Repos: alexandria-cloud
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/11-cloud-reader-model-setting-cache.md, docs/small-models/13-cloud-reader-set-review.md

Spec: (b) Job-description reading in Cloud → Model, Evaluation gate; Testing Decisions → Offline evaluation (Cloud's corpus evaluator); User Stories 39, 44, 49.

## What to build

- `corpus eval` reports every metric the margins file names, including quote validity and schema failures, and names the model it scored. Self-hosters run the same command against their own server on the same set.
- Score the current model and the candidate (a current small hosted model, Claude Haiku 5.5 class; read model names and prices again first) on the reviewed held-out set, with the cached prefix from ticket 11. Write the switch report in Notes: both score sets, each metric against its margin, and the measured cost and latency per reading.
- If the candidate is within every margin and the owner approves the report (a dated note on the pull request or here), change the hosted default to the candidate. Otherwise change nothing and say which margin it missed.
- Descriptions in languages the set does not cover stay on the current model, decided by a local language check (survey existing open-source detectors first and say why one was chosen).

## Acceptance criteria

- [x] Corpus evaluator tests: schema failures and quote validity are counted; the report names its model.
- [ ] The switch report is in Notes, with the owner's dated approval before the default changes.
- [ ] Backend tests: the new default is used for a covered language; an uncovered language goes to the previous model; an explicit model setting overrides both.
- [x] HTTP integration test (stub server): a reading still records the model that answered it.
- [x] fmt and clippy pass.

## Pointers

- `src/bin/corpus.rs`, `src/corpus.rs` (`Score`), `src/llm/mod.rs`; ticket 12's margins file.

## Notes

- 2026-12-05: ticket written with the spec.

- 2026-12-06: Cloud revision `3180b80` implements the evaluator and English routing. The seven margin metrics include invalid quotes, and provider failures are recorded separately. Loopback tests cover English, French, uncertain input and explicit model overrides. PostgreSQL 18 and 19 each passed 749 tests with two ignored. The full held-out run requires configured access to both text models. The 50 reviewed examples remain unscored, the candidate route is disabled, and the hosted default stays on the baseline.
