# Job-description reading: the model as a setting, and a cached catalogue

Triage: ready-for-agent
Type: task
Repos: alexandria-cloud
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/09-cloud-reader-stub-deadlines-results.md

Spec: (b) Job-description reading in Cloud → Same pipeline, Model, Prompt caching, Self-hosting; Testing Decisions → Cloud HTTP integration tests (self-hosted-only, stored reading names its model); User Stories 40, 43, 47, 48.

## What to build

- The hosted model is a deployment setting. Its default stays the current model; this ticket changes no default.
- Instructions and the skill catalogue form a stable prefix, marked for provider caching on the hosted backend; the job description comes after it. The prefix bytes depend only on the active taxonomy. The self-hosted backend gets no cache marker and nothing else extra.
- Each stored reading keeps the model that produced it (`jd_extractions.model`), shown to the operator.
- With the self-hosted-only setting on, the hosted reader stays unreachable whatever hosted model is configured.
- Schema-constrained extraction, quote validation, demotion of unsupported requirements, the optional decision check and human acceptance are unchanged.
- Propose the doc edit for the new setting in the self-hosting guide and deployment doc.

## Acceptance criteria

- [ ] Unit tests on the request builders: the hosted request carries the cache marker on the instructions-and-catalogue prefix and not on the document; two requests under one taxonomy have byte-identical prefixes; a taxonomy change changes the prefix; the self-hosted request has no marker.
- [ ] Backend resolution tests: the hosted model setting is used when set and the current model otherwise; self-hosted-only with no base URL resolves to not configured with any hosted model set.
- [ ] HTTP integration test (stub server): the stored reading names the stub's model; the extraction-binding cases in `tests/learning_contract.rs` pass unchanged.
- [ ] fmt and clippy pass.

## Pointers

- `src/llm/mod.rs` (`Backend`, `Resolution::from_env_values`, `ANTHROPIC_MODEL`), `src/llm/jd.rs` (`extract_raw`), `migrations/0008_jd_extraction.sql`; `docs/self-hosting-the-model.md`.

## Notes

- 2026-12-05: ticket written with the spec.
