# 04 The pass mark in the app

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/assessment-followups-spec.md
Blocked by: 01

Spec sections: *A pass mark per role* (App), *The share path keeps its floor*, stories 9, 12, 13.

## What to build

Ticket 01 already passes the claim score through `judge_shared_rule`. This ticket covers what people see and the tests that pin the behaviour.

- `src/types/index.ts` `IssuancePolicy` gains `pass_mark?: number | null`, mirroring the library.
- The request card lists the pass mark with the other requirements, always when the request carries a policy: the set value, or 70% when unset (`requestPolicy.ts` gains a `passMark` item with a percent; `RequestPolicy.vue` renders it).
- The hosted refusal explanation (`assessment/hosted/refusal.rs`) names the candidate's score and the pass mark when a `score_below_pass` refusal carries them, and keeps today's sentence when it does not (an older service).
- The picker's refusal text for `score_below_pass` and `no_score` reads in plain words, as the other policy codes do.
- Sponsor-device roles: no pass-mark field in the role form (working assumption, spec Open question 2). They are judged at 0.7 through their `AssessedCredentialEvidence` entry.

## Acceptance criteria

- [ ] Test (in-memory database): a sponsor-device role credential is refused `score_below_pass` for a passed attempt scoring below 0.7, and issued at 0.7 or above. The issued credential's assessed entry states the score.
- [ ] Test: the exchange picker marks a credential scoring below a request's pass mark as not meeting it, with code `score_below_pass`.
- [ ] Test: `refusal::explain` names both numbers when present and falls back when absent.
- [ ] Vitest: the request card shows the set pass mark, and 70% when unset.
- [ ] fmt, clippy, `vue-tsc`, `npm run check:tauri-commands`, i18n parity (new strings English-only, listed pending) pass.

## Pointers

- `src-tauri/src/credentials/issue.rs` (`judge_shared_rule`), `src-tauri/src/commands/exchange.rs` (`ShareableCredential`, `shareable_credentials`), `src-tauri/src/commands/role_assessment.rs` (`issue_role_credential_with`, `assessed_entry`), `src-tauri/src/assessment/hosted/refusal.rs`, `src/utils/requestPolicy.ts` and its test, `src/components/organisations/RequestPolicy.vue`, `src/types/index.ts`.

## Notes

- Propose a line for `docs/sentinel.md` (credential requests and role issuance) on the pass mark and the default.
