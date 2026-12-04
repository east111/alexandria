# Assessment hardening follow-ups: `live` only where it can be met, an attempt key that survives a restart, and a pass mark per role

Status: implemented
Updated: 2026-12-04
Triage: done
Repos: alexandria, alexandria-cloud, website

Three follow-ups to [assessment-hardening-spec.md](assessment-hardening-spec.md), decided on 2026-12-04. Each closes something its notes left open: a role can require a rung it can never reach, an attested hosted attempt cannot survive an app restart, and the hosted service judges every role against one fixed pass mark. Background: [ADR 0008](adr/0008-hosted-organisation-issued-credentials.md), [ADR 0009](adr/0009-hosted-attempts-issuer-holds-answers.md), the hosted service's `docs/hosted-attempts.md`, the verifier library's [README](../crates/alexandria-verify/README.md). Vocabulary: [GLOSSARY.md](../GLOSSARY.md).

## Problem Statement

- **A role can require a rung it can never reach.** The `live` rung comes from a live segment the panel marks done in an interview. Interviews feed hosted attempts only: the hosted service credits `live` from an interview conducted after the attempt closed. On every other path the candidate's own device holds the answers, and nothing puts a live segment into that attempt's session. A role that requires `live` with `device` answer custody therefore never issues. Nothing says so when the role is made. The candidate finishes the attempt and the sponsor finds out at issuance, if at all.
- **An attested hosted attempt does not survive an app restart.** When a role requires `device_attested`, the iPhone registers an App Attest key when the attempt opens and asserts every answer with it. The app keeps the key's id in memory only. If the app restarts mid-attempt, it can resume at the same item but cannot assert the next answer. The service refuses the answer, and the attempt lapses as abandoned and counts against the retake limit.
- **Every role has the same pass mark.** The hosted service refuses to issue below 70% of the drawn items, whatever the role. An organisation cannot ask more of a senior role or less of a screening one. The share path has the same limit, but implicitly: a shared credential exists only once the candidate's own assessment passed its bank's threshold, which is 0.7 for every bundled bank. The organisation cannot set either.

## Solution

- **`live` needs issuer custody.** Every path that creates or edits a role's issuance policy refuses a required rung of `live` unless the policy also requires `issuer` answer custody, and says why. One check in the verifier library decides, so the app and the hosted service agree. **As a consequence, the app's role form loses `live`.** A role made on a sponsor's own device always has `device` custody, so no role the app makes can require `live`; `live` remains available only for hosted-service roles that hold their answers.
- **The attempt key is kept with the profile.** The app stores an attested hosted attempt's App Attest key id against the attempt in the profile database, uses it to resume after a restart, and deletes it when the attempt closes or the service reports it gone.
- **A pass mark per role.** The issuance policy gains `pass_mark`: the lowest score, as a fraction of the attempt, that the role accepts. It defaults to 0.7 and must lie from 0 to 1 (0–100%). The shared policy rule judges it on every path: the issuer's grade on a hosted attempt, and the score the credential states on the share path and on a sponsor's device. Administrators set it per role in the hosted service's console, and sponsors set it per role in the app's role form; both take a percentage and store a fraction. The verifier library's public API changes, so this ships as `alexandria-verify` 0.10.0.

## User Stories

### Organisation administrator

1. As an administrator, I want a role that requires `live` refused unless its answers are held by the organisation, so that I never publish a role no candidate can pass.
2. As an administrator, I want the refusal to say that `live` needs a hosted item bank, so that I know how to fix the role.
3. As an administrator, I want switching a `live` role back to `device` custody refused in the same way, so that the order of my edits cannot get around the check.
4. As an administrator, I want to set a role's pass mark, so that a senior role can ask more than a screening role.
5. As an administrator, I want a role I have not changed to keep the 70% pass mark, so that nothing gets weaker when this ships.
6. As an administrator, I want an impossible pass mark refused when I save it, so that a typo cannot stop a role from issuing or let every attempt through.
7. As an administrator, I want a refusal on a run to name the score and the pass mark, so that I can tell a near miss from a clear fail.

### Sponsor on their own device

8. As a sponsor, I want the role form not to offer `live`, and to say why, so that I do not make a role that can never issue.
9. As a sponsor, I want to set a role's pass mark in the role form, so that I can ask more or less of a role I issue from my own device.
10. As a sponsor, I want a role I leave at the default judged at 70% by the same rule the hosted service uses, so that a role means the same thing on my device and in the service.

### Candidate

11. As a candidate on an iPhone, I want an attested attempt to continue at the same question after the app restarts, so that a crash does not cost me an attempt.
12. As a candidate, I want the clock rule to stay as it is across a restart, so that a restart gives me no extra time and costs me none.
13. As a candidate, I want a request to show the pass mark beside its other requirements, so that I know the bar before I start.
14. As a candidate, I want a refusal to tell me my score and the pass mark, so that I know how far off I was.
15. As a candidate using more than one profile on a device, I want one profile's attempt key never used for another profile's attempt, so that the profiles stay separate.

### Verifier and maintainer

16. As a verifier, I want a role credential's evidence entry to state the score it was issued on, so that I can check the pass mark myself.
17. As a maintainer, I want the pass mark and the `live` check in the one shared library, so that the app, the hosted service and independent verifiers agree.
18. As a maintainer, I want the library's API change released as a new minor version with its changelog, so that anyone who embeds it sees what changed.
19. As a maintainer, I want the hosted service's vendored copy of the library refreshed from the app's source with checksums, so that the service runs the code that was reviewed.

## Implementation Decisions

### Vocabulary

- **Pass mark**: the lowest score an issuance policy accepts, as a fraction of the attempt (0.7 unless the role sets another). It is distinct from a question bank's pass threshold, which decides whether a learner's own assessment passed and its credential exists. Added to the glossary with ticket 01.

### `live` needs issuer custody

- The verifier library gains one check over an issuance policy, used where a role's policy is created or saved (not where a credential is judged). It refuses a policy whose `min_verification_rung` is `live` unless its `required_answer_custody` is `issuer`, with a stable code (`live_requires_issuer_custody`) and a message saying that a live segment counts only for an attempt the organisation's hosted service runs.
- **App.** `create_role_assessment_impl` in `src-tauri/src/commands/role_assessment.rs` already refuses `issuer` custody and stores `device`. It now runs the shared check after setting custody, so every `live` role made on a device is refused. The role form (`RoleIntegrityPolicy.vue`) loses `live`: it no longer offers it, and says why. The app has no edit path for a role's policy; role status changes do not touch it.
- **Hosted service.** The two places a role's policy is written are role creation in `src/http/talent.rs` (a fixed default of `probed` and `issuer`, which passes) and `PUT /api/roles/{id}/issuance-policy` through `parse_policy` in `src/http/issued_credentials.rs`. `parse_policy` runs the shared check on the whole policy, so either order of edits is refused. The console editor shows the refusal and explains `live` next to the rung choice.
- **Existing roles in that state: nothing at load.** No row is migrated, refused on open or flagged. The project is pre-launch and its data is disposable, no seed creates such a role, and issuance already refuses one with `rung_below_minimum`. A hosted-service role in that state is refused the next time its policy is saved. This is the simplest choice, and it is recorded here so it is not mistaken for an oversight.
- The existing app test that creates a `live` role on a device and issues once a live segment is recorded directly is replaced. Creating that role is now refused.

### The attempt key is kept with the profile

- A new profile-database table maps a hosted attempt (the service origin and the attempt id) to the App Attest key id registered when it opened, with its creation time. The profile database is the per-profile SQLCipher database, so the key id is encrypted at rest and visible only to the profile that opened the attempt. A schema migration adds the table (the next number in `db::schema::MIGRATIONS`). There is no data migration: there is nothing to carry over.
- **Written** when an attested attempt opens, once the service has accepted the open request. **Read** for every asserted request on that attempt (each answer and the close), including after a restart, when the page resumes through the terms reply's open attempt. **Deleted** when the service confirms the attempt closed (a close reply, or a result read after a failed close), and when it reports the attempt gone (`not_found` on resume, answer or close: closed or abandoned). Opening a new attempt also deletes rows more than a day old, longer than any attempt can stay open, so a lapsed attempt leaves nothing behind.
- The in-memory map in `src-tauri/src/assessment/hosted/mod.rs` (`device_keys()`, `device_key_for`) goes. `HostedService` stays free of database access: the caller passes the key in and receives the registered key back, and the commands in `commands/hosted_attempt.rs` read and write the table through the profile's database executor. The exact shape is the ticket's choice.
- The key id is not logged. Like item text, it stays out of log lines.
- Platform code stays as it is: `NativePlatformKey` calls App Attest only on iOS, and the storage is plain profile data that compiles and is tested on every platform. The iOS build is checked with `--features tutoring-video-ios`.
- The service side does not change. It already keeps the key registered at open and checks the assertion counter.

### A pass mark per role

- **The field.** `IssuancePolicy` gains `pass_mark: Option<f64>`, left out of the stored shape while unset. The shared rule judges `pass_mark` when set and `DEFAULT_PASS_MARK` (0.7) when not, so a policy stored before this change, and the default policy, now ask for 70%. This replaces the library's earlier statement that the default policy asks for nothing.
- **The range.** A pass mark is a finite number from 0 to 1 inclusive, the same range as the minimum integrity score (owner decision, 2026-12-04). The shared check from the `live` section also refuses an out-of-range pass mark (`pass_mark_out_of_range`), so the console and the app validate in one place. The rule treats a stored pass mark outside the range as unmet, never as met.
- **The score each entry point judges.** The rule judges the score it can see, never a number from elsewhere:
  - `evaluate_hosted`: the `score` the `HostedAttemptEvidence` entry states (the issuer's grade over the drawn items; it already carries this).
  - `evaluate_assessed`: a new `score` on `AssessedCredentialEvidence`, which `AssessedCredentialEvidence::new` fills from the assessed credential's skill claim, so the issuer states the score it judged. It is left out while unset. A score outside 0 to 1 makes the entry malformed. Verifiers before 0.10.0 ignore the field.
  - `evaluate`: the score of the credential being judged, which the caller passes in (the skill claim's `score`). The library offers a helper that reads it from a credential.
- **The refusals.** `PolicyRefusal` gains `ScoreBelowPass { score, pass_mark }` with the existing wire code `score_below_pass`, so the app's and console's existing explanations still match, and `NoScore` (`no_score`) when the rule has no score to judge. The rule judges the pass mark right after custody and before status. On a hosted attempt this keeps today's order: custody is met there, and the service's own checks (no assertion, invalid evidence, the organisation's own key) still come first.
- **Hosted service.** `PASS_FRACTION` and `ServiceRefusal::ScoreBelowPass` in `src/hosted_issuance.rs` and `src/issued_credentials.rs` are removed. The hosted judge leaves the pass mark to `evaluate_hosted` and the share path to `evaluate` with the shared credential's claim score. This is the share path's implicit 0.7 made explicit and per role. A new role's default policy does not write `pass_mark`, so it reads as 0.7. The console editor offers the field. The refusal text names the score and the pass mark instead of the fixed "70% of the drawn items".
- **App.** The app's dispatch over the shared rule (`judge_shared_rule` in `src-tauri/src/credentials/issue.rs`) passes the claim score to `evaluate`. It does so both at issuance and in the exchange's picker, so the picker agrees with the service. Sponsor-device roles are judged through their `AssessedCredentialEvidence` entry at the pass mark the sponsor sets in the role form (owner decision, 2026-12-04): a percentage field, stored as a fraction, empty meaning the default 0.7. `create_role_assessment_impl` validates it through the shared check. The form change is shown as a before/after mock (desktop and phone, light and dark) and signed off before it is built. The request card lists the pass mark with the other requirements: the policy already reaches the candidate's app inside the request, so it is not hidden. The hosted refusal explanation names the score and the pass mark when the refusal carries them. `src/types/index.ts` mirrors the new field.
- **The share path keeps its floor.** A shared credential still exists only once the candidate's own assessment passed its bank's threshold. On that path a pass mark below the bank's threshold therefore changes nothing, and one above it refuses credentials that passed the bank. This is a consequence, not a separate rule.
- **Library release.** `alexandria-verify` goes to 0.10.0 (0.9.0 was published to crates.io on 2026-12-04 without the pass mark). This covers the crate version, the dependency in `crates/alexandria-verify-wasm`, a README line "New in 0.10.0", and a CHANGELOG section listing the breaking changes: the new field and its default, the `evaluate` signature, the new refusal variants, the new entry field and the new policy check. The CHANGELOG's 0.9.0 heading still reads "unreleased" and gets its release date. The issuance-policy vector format gains a score input, existing vectors get one, and new vectors cover the pass mark.
- **The hosted service's vendored copy** is refreshed from the app's source at the commit that carries 0.10.0, with `vendor/checksums.json` updated, its pin changed to `=0.10.0`, and `scripts/check-vendor.py --source <app>/crates` passing. Publishing 0.10.0 to crates.io is the owner's step after merge. The vendored copy comes from source and does not wait for it.
- **Website verifier.** On the website's main branch the verifier (`utils/credential.ts`) is a TypeScript reimplementation that checks the signature, the status list and the validity window. It reads no issuance policy and no evidence entry, so it needs no change. The browser build of the library (`crates/alexandria-verify-wasm`) applies only the verification policy, never an issuance policy, so the pass mark changes nothing it reports. Ticket 07 confirms this against the release and records it on the website's pending branch that switches to the browser build.

### Deployment

The app, the hosted service and the vendored library change together, as for the last two specs. An app older than this change ignores `pass_mark` in a request, so its picker can offer a credential the service then refuses with `score_below_pass`. Release the app and the service together.

## Testing Decisions

A good test drives what an administrator, a candidate's device or a verifier can observe: a policy goes in and is accepted or refused, a request goes out with or without an assertion, a credential is issued or refused with a code. Tests do not assert on table layouts or internal calls.

Every seam below exists already:

1. **Verifier library's public functions with fixed vectors, no I/O** (`crates/alexandria-verify/tests/policy_vectors.rs`, `tests/vectors/issuance-policy/`). Pass mark met and unmet at the default and at a set value on each entry point; `no_score`; out-of-range stored pass mark unmet; `AssessedCredentialEvidence` carries the claim's score and a malformed score is refused; the policy check refuses `live` without `issuer` custody and an out-of-range pass mark, and accepts `live` with `issuer`. Prior art: the custody and rung vectors (32–53).
2. **App role and issuance modules with an in-memory database** (inline tests in `src-tauri/src/commands/role_assessment.rs`, `credentials::fixtures`). A `live` role is refused at creation; a role's credential is refused `score_below_pass` below its pass mark (set, or 0.7) and issued at or above it; an out-of-range pass mark is refused at creation; the picker reports `score_below_pass` for a credential the service would refuse. Prior art: `a_role_on_a_sponsors_device_requires_device_custody`.
3. **The hosted client against the stub service with an in-memory profile database** (`src-tauri/src/assessment/hosted/tests.rs`). With a recording fake `PlatformKey`: an attested attempt opened by one client is answered by a fresh client (a restart) with an assertion from the same key id, read from the profile database; the row is gone after close and after `not_found`; no key id appears in captured logs. Prior art: `a_hosted_attempts_item_text_stays_out_of_the_database_and_logs`.
4. **Hosted service HTTP API against a real database** (`tests/hosted_attempts.rs`, `tests/org_issued_credentials.rs`). A policy with `live` and `device` or unset custody is refused on save, and in either edit order; `live` with `issuer` is accepted; an out-of-range pass mark is refused; a hosted attempt below a set pass mark is refused `score_below_pass` with both numbers, and passes at it; a share whose claim score is below the role's pass mark is refused the same way. Prior art: the existing `score_below_pass` and policy-save tests.
5. **Console unit tests** (`web/src/lib/issuance.test.ts`). The refusal text names the score and the pass mark.

Real App Attest cannot run in CI. The fake `PlatformKey` stands in, and the real-device restart check joins the owner's device task (see Out of Scope).

## Out of Scope

- **Device tests already placed elsewhere.** The Windows signer-identity match on a real machine and the hosted-attempt end-to-end run on a real iPhone are in sentinel trust profiles ticket 16 ([16-device-runtime-verification.md](sentinel-trust-profiles/16-device-runtime-verification.md)), the owner's device task. The real-device check of ticket 03 (restart an iPhone mid-attempt on a `device_attested` role, then finish it) joins that list. It is not a ticket here.
- Linking an interview to a sponsor-device role attempt so that `live` could count there. That would be a new decision; this spec refuses the combination instead.
- A pass mark per skill or per item, partial credit or curved scores.
- Android App Attest equivalents: Android attestation stays off, and attested hosted attempts stay iOS-only.
- Any change to how the hosted service grades or times an attempt.
- Translations of the new strings. They are added in English and listed as pending in the parity check, as usual.

## Further Notes

- **Default behaviour changes slightly on a sponsor's device.** Before, a role credential needed only an attempt that passed its bank's threshold. Now it also needs the role's pass mark (0.7 unless the sponsor sets another) under the shared rule. For bundled banks (all 0.7) nothing changes. A profile bank with a lower threshold can now produce a passed attempt that a role refuses with `score_below_pass`.
- **The hardening spec's known gap is closed by refusal.** Its notes record that a sponsor-device role requiring `live` cannot issue from a real interview. Such a role can no longer be made.
- **No new ADR.** The pass mark is one more requirement in the existing shared rule (ADR 0009 already places the score with the issuer on a hosted attempt). The `live` check follows from the existing custody decision.
- **Docs to propose with each ticket**: the glossary (pass mark), `docs/sentinel.md` (role form: rung and pass mark), `docs/database-schema.md` (the new table), the library README and CHANGELOG, the module doc in `assessment/hosted/mod.rs`, and in the hosted service `docs/hosted-attempts.md` (Issuance) and its organisations document (the policy editor).

## Open questions

None. The three questions raised in the first draft were answered on 2026-12-04 and are recorded under Decisions.

## Decisions

Taken on 2026-12-04:

| Question | Decision |
|---|---|
| `live` with `device` custody | Refused at creation and on every policy edit, app and console, with a clear message. |
| Existing roles in that state | Nothing at load: no migration, no refusal on open, no flag. Issuance already refuses them, and a hosted role is refused on its next save. |
| App Attest key id of a hosted attempt | Stored per attempt in the profile database, deleted on close or when the service reports the attempt gone, used to resume. |
| Pass mark | `pass_mark` in the issuance policy, default 0.7, range-checked, judged by the shared rule on every path, editable per role in the console and in the app's role form. |
| Library version | `alexandria-verify` 0.10.0; the hosted service's vendored copy refreshed with checksums. |

Answered on 2026-12-04, after the first draft:

| Question | Decision |
|---|---|
| Pass mark range | 0 to 1 inclusive (0–100%), the same range as the minimum integrity score. No floor. |
| Pass mark in the app's sponsor role form | Yes. Sponsors creating a role on their own device set it too, not only administrators in the console. The form change needs a before/after mock (desktop and phone, light and dark) signed off before building. |
| How the console takes the pass mark | A percentage field, stored as a fraction. The app's role form does the same. |
| The app's role form and `live` | Stated plainly: the form loses `live`, since a role made in the app always has `device` custody. |

## Tickets

Ticket 01 lands first: it changes the library's API, so the app tickets that use the new check and the hosted service's refresh wait for it. Ticket 04 also waits for 02, which wires the shared check into role creation, and starts with a mock for sign-off. Ticket 03 depends on none of them and can run in parallel.

| # | Ticket | Repos | Blocked by |
|---|---|---|---|
| 01 | [Pass mark and role-policy check in the verifier library (0.10.0)](assessment-followups/01-verify-pass-mark-and-policy-check.md) | alexandria | none |
| 02 | [The app refuses `live` on a role made on a device](assessment-followups/02-app-refuse-live-without-issuer-custody.md) | alexandria | 01 |
| 03 | [An attested hosted attempt's key survives a restart](assessment-followups/03-app-persist-attempt-key.md) | alexandria | none |
| 04 | [The pass mark in the app](assessment-followups/04-app-pass-mark.md) | alexandria | 01, 02 |
| 05 | [Hosted service on verifier 0.10.0, pass mark on both paths](assessment-followups/05-cloud-vendor-and-pass-mark.md) | alexandria-cloud | 01 |
| 06 | [Hosted service refuses `live` without issuer custody; pass mark in the console](assessment-followups/06-cloud-policy-check-and-editor.md) | alexandria-cloud | 05 |
| 07 | [Website verifier against 0.10.0](assessment-followups/07-website-verifier-check.md) | website | 01 |
| 08 | [Docs, glossary and close](assessment-followups/08-docs-and-close.md) | alexandria, alexandria-cloud | 01–07 |

## Notes

- 2026-12-04 implemented: tickets 01 to 08 are done (app `73a775f6`, `bf1f0d99`, `605bba1f`, `4499b6f9`, `1125cacb`; hosted service `0d17153`, `a3c26ce`, `6b636bc`). Deviations: the new role-form strings are translated in every locale rather than left English-only (ticket 04); a role credential on a sponsor's device now needs the attempt's assessment credential to state a score, so an attempt passed without one is refused `no_score` (ticket 01); the request card always lists the pass mark, so its "no requirements" line is gone (ticket 04); the website branch's PR note is left to the owner (ticket 07). Open for the owner: publishing `alexandria-verify` 0.10.0, the iPhone restart check (ticket 03), and the website branch's pin once a release carries 0.10.0.
