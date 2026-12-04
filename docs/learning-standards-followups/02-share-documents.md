# 02 Documents go with the share

Triage: ready-for-agent
Type: task
Repos: alexandria-cloud, alexandria
Part of: alexandria/docs/learning-standards-followups-spec.md
Blocked by: none

Spec: Decision 3; Implementation Decisions → 3; user story 3.

## What to build

Hosted service, for the `state` and `agent_profile` documents whose `agent_key` is the key of the account a share's grant names (the same key function statements use); activity profile documents are never touched:

- **Revoke**, and an update that drops the record scope: delete all of them in the transaction that records it.
- **Narrowing:** delete the `state` documents whose activity sits under a course the share no longer covers, using the statements' course rule (`shared_records::course_of`), in the transaction that records the narrowing.
- **End of enrolment:** delete them for every share the learner holds with the organisation, in the transaction that reduces their records to counts, from the enrolment endpoint and from the sweep.
- **Shared accounts:** skip a revoke's or narrowing's deletion while another active share of the same learner with the organisation names the same account.
- **Refuse new writes:** record a revoked share's account for the organisation. `PUT` and `POST` of a `state` or `agent_profile` document under it answer 403 with an xAPI error body and store nothing. A new active share naming the same account lifts it; otherwise the record lives as long as the share's statement tombstones.

App:

- The share's revoke and narrow texts (`organisations.records.share.undoStops`, `narrowNote`) say what the organisation's tools stored under the share's identifier is deleted too. English first.

## Acceptance criteria

- [ ] Integration test: a revoke deletes the share account's state and agent profile documents; activity profiles and other agents' documents remain; dropping the record scope by an update does the same.
- [ ] Integration test: a narrowing deletes state documents under the removed course only, and keeps agent profiles and state under kept courses.
- [ ] Integration test: ending the last enrolment deletes the documents of each of that learner's shares, by the endpoint and by the sweep.
- [ ] Integration test: with a second active share naming the same account (own DID), documents stay through the first share's revoke.
- [ ] Integration test: after a revoke, a state or agent profile write under the account is 403 and stores nothing; a new share naming the same own-DID account lifts it.
- [ ] The xAPI conformance job still passes.
- [ ] fmt, clippy, `vue-tsc` pass; hosted service commits signed off.

## Pointers

`src/shared_records.rs` (`forget_share`, `forget_outside`, `end_of_enrolment`, `sweep`, `course_of`), `src/http/access.rs` (revoke and update), `src/xapi_store/documents.rs`, `src/http/xapi_documents.rs`, `src/xapi_store/query.rs` (`agent_key`), migration `0065_xapi_documents.sql`. Parent spec ticket 21's Notes raised this.
