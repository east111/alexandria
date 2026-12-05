# Job-description reading: stub model server, deadlines and defined results

Triage: ready-for-agent
Type: task
Repos: alexandria-cloud
Part of: docs/small-models-spec.md

Spec: (b) Job-description reading in Cloud → Deadlines, Defined results, Self-hosting (deadlines apply to a self-hosted server); Testing Decisions → Cloud HTTP integration tests; User Stories 41, 45, 50.

## What to build

- A stub model server binary, beside `mock-idp`, that speaks the OpenAI-compatible chat surface Cloud already supports and can be told per request to answer with a fixed extraction, stall, refuse, or return a malformed or schema-breaking reply. It reports a configurable model name and token counts.
- Every model call has a connection deadline and a total deadline, both deployment settings with defaults; each organisation has a limit on reading calls in flight, and a request over it gets Cloud's existing rate-limit response without touching the model. Inference is never retried automatically.
- One stable result per case, each with a code in the response body, an HTTP status, and console copy in the job-description reader that keeps the manual role form available:
  - `not_configured`: "Job-description reading isn't set up here. You can still create the role by hand."
  - `model_unavailable` (unreachable or timed out): "The reader didn't answer in time. Try again, or create the role by hand."
  - `model_refused`: "The reader couldn't read this description. You can create the role by hand."
  - `reply_invalid` (failed the schema): "The reader's answer couldn't be used. Try again, or create the role by hand."
  - The fifth case, allowance reached, comes with ticket 10.
- Propose, do not make, the doc edit that lists the same cases in the same words on Cloud's contract page and in the self-hosting guide.

## Acceptance criteria

- [ ] HTTP integration tests (Postgres, stub server as the configured backend): a stalled reply ends at the total deadline with `model_unavailable`; each defined result returns its code and status; a second organisation's reading proceeds while the first is at its in-flight limit.
- [ ] The stub is told how many times it was called: no case makes more than one model call per reading.
- [ ] Console unit test (`JdExtractor`): each code shows its copy and the manual role form stays reachable.
- [ ] `tests/route_authorisation.rs` still passes; fmt, clippy and `vue-tsc -b --noEmit` pass.

## Pointers

- `src/llm/mod.rs` (`Llm`, `LlmError`), `src/llm/jd.rs`, `src/http/talent.rs` (`extract_from_text`), `src/ratelimit.rs`, `src/bin/mock-idp.rs`.
- `web/src/components/JdExtractor.vue`, `web/src/components/ManualRole.vue`; `tests/learning_contract.rs` for extraction binding.

## Notes

- 2026-12-05: ticket written with the spec. Lands before any model change.
