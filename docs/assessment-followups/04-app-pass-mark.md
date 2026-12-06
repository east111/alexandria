# 04 The pass mark in the app

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/assessment-followups-spec.md
Blocked by: 01, 02

Spec sections: *A pass mark per role* (App), *The share path keeps its floor*, Decisions (answered 2026-12-04), stories 9, 10, 13, 14.

## What to build

Ticket 01 already passes the claim score through `judge_shared_rule`, and ticket 02 runs the shared role-policy check at role creation. This ticket adds what people see, the sponsor's pass-mark field, and the tests that pin the behaviour.

**First, the mock.** This changes the UI, so before any of it is built, make a before/after mock of the role form with the pass-mark field and the role list line, desktop and phone, light and dark. Get the owner's sign-off on it and record the date in Notes. Build only after sign-off.

- `src/types/index.ts` `IssuancePolicy` gains `pass_mark?: number | null`, mirroring the library.
- **Sponsor role form** (`RoleIntegrityPolicy.vue`, with the role modal that saves it): a pass-mark field, entered as a percentage from 0 to 100 and saved as a fraction (`pass_mark`). Leaving it empty saves no `pass_mark`, which means the default 70%. The placeholder says 70%, and a line under it says what it means (the lowest score that earns the role's credential). An out-of-range value is refused in the form, and by `create_role_assessment_impl` through the shared check. The sponsor's role list (`pages/dashboard/Sponsor.vue`) shows the pass mark beside the required rung.
- **Request card**: lists the pass mark with the other requirements, always when the request carries a policy. It shows the set value, or 70% when unset (`requestPolicy.ts` gains a `passMark` item with a percent; `RequestPolicy.vue` renders it).
- **Hosted refusal explanation** (`assessment/hosted/refusal.rs`): names the candidate's score and the pass mark when a `score_below_pass` refusal carries them, and keeps today's sentence when it does not (an older service).
- **Picker refusal text**: `score_below_pass` and `no_score` read in plain words, as the other policy codes do.

## Acceptance criteria

- [x] Mock (desktop and phone, light and dark, before and after) signed off by the owner before building; sign-off date in Notes.
- [x] Test (in-memory database): a role created with `pass_mark: 0.85` stores it, and its credential is refused `score_below_pass` for a passed attempt at 0.8 and issued at 0.85. A role created without one is refused below 0.7 and issued at 0.7. The issued credential's assessed entry states the score.
- [x] Test: creating a role with a pass mark of -0.1 or 1.5 is refused; 0 and 1 are accepted.
- [x] Test: the exchange picker marks a credential scoring below a request's pass mark as not meeting it, with code `score_below_pass`.
- [x] Test: `refusal::explain` names both numbers when present and falls back when absent.
- [x] Vitest: the role form saves 85% as `0.85` and an empty field as no `pass_mark`, and refuses 101%. The request card shows the set pass mark, and 70% when unset.
- [x] Checked on desktop and phone widths, light and dark, after building.
- [x] fmt, clippy, `vue-tsc`, `npm run check:tauri-commands`, i18n parity (new strings English-only, listed pending) pass.

## Pointers

- `src-tauri/src/commands/role_assessment.rs` (`create_role_assessment_impl`, `issue_role_credential_with`, `assessed_entry`), `src-tauri/src/credentials/issue.rs` (`judge_shared_rule`), `src-tauri/src/commands/exchange.rs` (`ShareableCredential`, `shareable_credentials`), `src-tauri/src/assessment/hosted/refusal.rs`.
- `src/components/integrity/RoleIntegrityPolicy.vue` and its test, `src/utils/sentinel/rolePolicy.ts` (`RoleIntegrityChoice`, `integrityPolicyFields`), `src/pages/dashboard/Sponsor.vue`, `src/utils/requestPolicy.ts` and its test, `src/components/organisations/RequestPolicy.vue`, `src/types/index.ts`.

## Notes

- Propose lines for `docs/sentinel.md` (the role form, credential requests and role issuance) on the pass mark and its default.
- 2026-12-04 mock signed off by the owner (desktop and phone, light and dark, before and after), with its recommended choices: a "%" inside the field (a small `AppInput` addition), Min integrity stays a fraction, the pass mark emphasised in the role list, an unset pass mark shown as 70%, Create disabled while out of range, the field on its own row first under "Issuance policy", the phone dialog unchanged.
- 2026-12-04 done (app `4499b6f9`). `IssuancePolicy.pass_mark` in `src/types`; `AppInput` gains `hint` and `suffix`. The role modal in `Sponsor.vue` takes the pass mark as a percentage (`passMarkFromPercent` in `utils/sentinel/rolePolicy.ts`): empty saves none, 0 to 100 saves the fraction, anything else shows the range error and keeps Create disabled. Role cards show "pass mark N%", 70% when unset. The request card always lists the pass mark (`requestPolicy.ts` `passMark` item, right after custody), so its "no requirements" line is gone. The picker explains `score_below_pass` and `no_score`; `refusal::explain` names the score (rounded down to a tenth) and the pass mark when both are sent and keeps the old sentence otherwise, and explains `no_score`.
- Tests: `a_pass_mark_outside_zero_to_one_is_refused_at_creation`, `a_role_credential_needs_the_score_at_the_roles_pass_mark` (0.85 refuses 0.8 and issues 0.85; unset refuses 0.69 and issues 0.7; the assessed entry states the score), `the_picker_refuses_a_credential_scoring_below_the_pass_mark`, the two `refusal` tests; Vitest `Sponsor.test.ts` (85% saves 0.85, empty saves none, 101% refused with Create disabled, list shows 85% and 70%), `RequestPolicy.test.ts` (85% and 70%), `requestPolicy.test.ts`. vue-tsc, check:tauri-commands, i18n parity and no-raw-text, full vitest pass.
- Checked after building with a temporary Playwright fixture of the real Sponsor page (not committed): role list and role modal (empty, 101 with the error, 85) at 1280x800 and 390x844, light and dark.
- Deviation: the ticket lists the new strings as English-only pending; the build rules ask for translations, so the five `dashboard.sponsor` strings are translated in all 9 locales. The request-card and picker strings sit under the existing English-only `organisations.requests.assessment.policy.` and `.refusal.` prefixes, as their siblings do.
