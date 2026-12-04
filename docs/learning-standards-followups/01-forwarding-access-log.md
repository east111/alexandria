# 01 Forwarded copies in the access log

Triage: ready-for-agent
Type: task
Repos: alexandria-cloud, alexandria
Part of: alexandria/docs/learning-standards-followups-spec.md
Blocked by: none

Spec: Decisions 2 and 6; Implementation Decisions → 2; user story 2; parent spec story 38.

## What to build

Hosted service:

- The access log gets an entry kind: console view, record store read, forwarded. Replace the `via_record_store` flag with it (pre-launch, no data kept).
- When the forwarding worker finishes a batch, write one `forwarded` entry per learner whose records the store accepted in that batch, in one write, in the transaction that records the outcome. Singles re-sent after a refused batch belong to that batch. Voids, failures and cancelled rows write nothing.
- The learner's access log endpoint returns each entry's kind.

App:

- The hosted access log rows carry the kind. Show a `forwarded` entry as "Copied to {organisation}'s own record store" and a record store read as "Read through {organisation}'s record store", each with its time, instead of passing the raw role into the console-view sentence. English first; other locales listed as pending translation.

## Acceptance criteria

- [ ] Integration test (stub external store): a batch with records of two learners writes one entry for each; a batch refused and re-sent one by one writes one entry per learner whose statements were accepted; a void, a failed batch and a cancelled row write none.
- [ ] Integration test: the learner endpoint returns the kind, and only that learner's entries.
- [ ] Interface test: each kind renders its own sentence; no raw role value reaches the screen.
- [ ] fmt, clippy, `vue-tsc` pass; hosted service commits signed off.

## Pointers

- Hosted service: `src/record_forwarding.rs` (`deliver_batch`, `finish`), `src/xapi_store/records.rs` (`log_reads`), `src/http/cohort.rs` (learner access log endpoint), migration `0064_xapi_statements_resource.sql` (`via_record_store`).
- App: `src-tauri/src/commands/holder_pull.rs` (access log rows), `src/components/organisations/OrgAccess.vue` (Recent views), `src/locales/en/organisations.json` (`organisations.access.views`).
