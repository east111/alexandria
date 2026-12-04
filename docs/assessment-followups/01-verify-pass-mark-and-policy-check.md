# 01 Pass mark and role-policy check in the verifier library (0.10.0)

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/assessment-followups-spec.md
Blocked by: none

Spec sections: *A pass mark per role*, *`live` needs issuer custody* (the shared check), stories 4–7, 16–18.

## What to build

In `crates/alexandria-verify`:

- `IssuancePolicy::pass_mark: Option<f64>`, `#[serde(default, skip_serializing_if = "Option::is_none")]`, and `pub const DEFAULT_PASS_MARK: f64 = 0.7`. The rule judges `pass_mark.unwrap_or(DEFAULT_PASS_MARK)`. `for_request` carries it.
- A score input to the rule's `judge`, judged right after custody: below the pass mark → `PolicyRefusal::ScoreBelowPass { score, pass_mark }` (code `score_below_pass`); no score → `PolicyRefusal::NoScore` (code `no_score`); a stored pass mark that is not finite or is outside 0 to 1 is unmet.
- Each entry point's score:
  - `evaluate_hosted` reads `HostedAttemptEvidence::score`.
  - `evaluate_assessed` reads a new `AssessedCredentialEvidence::score: Option<f64>` (`score`, omitted while unset). `AssessedCredentialEvidence::new` fills it from the assessed credential's `SkillClaim::score`. A score outside 0 to 1 makes the entry malformed.
  - `evaluate` takes the score as a new argument. Add a helper that reads a credential's skill-claim score for callers.
- A role-policy check, for the places a role's policy is created or saved (not for judging credentials). For example, `IssuancePolicy::check_role_policy(&self) -> Result<(), RolePolicyDefect>`; the naming is yours. Refuse `min_verification_rung: live` unless `required_answer_custody` is `issuer` (`live_requires_issuer_custody`), and a pass mark outside 0 to 1 or not finite (`pass_mark_out_of_range`; 0 to 1 inclusive, owner decision 2026-12-04). Each defect has a stable code and a message an administrator can act on: the `live` message says a live segment counts only for an attempt the organisation's hosted service runs.
- Vectors: the issuance-policy vector format gains a `score` input (documented in `tests/policy_vectors.rs` and the vectors README). Existing vectors get a passing score so their expectations stand, and hosted vectors state it in their entry. New vectors cover the pass mark met and unmet at the default and at a set value on each entry point, `no_score`, an out-of-range stored pass mark, and the assessed entry's score. Add unit tests for the role-policy check.
- Release as 0.10.0: `Cargo.toml` version, the `alexandria-verify` dependency in `crates/alexandria-verify-wasm/Cargo.toml` (both entries), README "New in 0.10.0" in place of the 0.9.0 line, and a CHANGELOG `## 0.10.0` section with a *Breaking changes* list. The list covers: the default policy now asks for 70%; the `evaluate` signature; `PolicyRefusal` gains two variants; `AssessedCredentialEvidence` gains `score` and no longer derives `Eq`; the new check. Date the `0.9.0 (unreleased)` heading as released on 2026-12-04.
- Keep the workspace building and green: pass the skill claim's score to `evaluate` in `judge_shared_rule` (`src-tauri/src/credentials/issue.rs`), and fix any app test whose fixture scores below 0.7 under a policy. The app's user-facing changes are ticket 04.

## Acceptance criteria

- [x] Vectors and unit tests above pass. Every existing vector keeps its expected result.
- [x] `cargo test -p alexandria-verify` (with and without `--features attestation`), `cargo test -p alexandria-verify-wasm`, and the app's workspace tests pass.
- [x] fmt, workspace clippy `-D warnings`, `check-docs.sh` pass.
- [x] Glossary entry **Pass mark** proposed (spec *Vocabulary*), with *Avoid: pass threshold* (that is a question bank's).

## Pointers

- `crates/alexandria-verify/src/policy.rs` (`IssuancePolicy`, `PolicyRefusal`, `judge`, the three `evaluate*`), `src/assessed.rs` (`AssessedCredentialEvidence::new`, `find`), `src/custody.rs` (`HostedAttemptEvidence::score`), `src/vc/mod.rs` (`SkillClaim`).
- `crates/alexandria-verify/tests/policy_vectors.rs`, `tests/vectors/issuance-policy/`, `tests/vectors/README.md` (the issuance-policy section).
- `crates/alexandria-verify/README.md`, `CHANGELOG.md`, `crates/alexandria-verify-wasm/Cargo.toml`.

## Notes

- Publishing 0.10.0 to crates.io is the owner's step after merge. The hosted service vendors from source (ticket 05) and does not wait for it.
- Older verifiers ignore the new `score` on `AssessedCredentialEvidence` (the entry does not deny unknown fields). Keep it that way.
- 2026-12-04 done (app `73a775f6`). `IssuancePolicy::pass_mark` (default `DEFAULT_PASS_MARK` 0.7), `effective_pass_mark`, `check_role_policy` returning `RolePolicyDefect` (`live_requires_issuer_custody`, `pass_mark_out_of_range`), `claim_score`, and the refusals `score_below_pass` (with `score`, `pass_mark`) and `no_score`, judged right after custody. `evaluate` takes the score as a new argument; `evaluate_assessed` and `evaluate_hosted` read it from the entry. `AssessedCredentialEvidence` gains `score`, filled from the skill claim; a score outside 0 to 1 does not parse. Vectors 54 to 71 added, every existing vector given a passing score and regenerated with unchanged results. Version 0.10.0 in the crate, the wasm crate's pin and `Cargo.lock`; README "New in 0.10.0" and CHANGELOG "0.10.0 (unreleased)" (0.9.0 dated). Not published.
- Red: with the pass-mark check disabled, vector 54 fails; restored. Green: `cargo test -p alexandria-verify` with and without `--features attestation`, `cargo test -p alexandria-verify-wasm`, verify clippy, workspace clippy (`personhood-lab,dev-seeding`, without the two video crates locally), fmt.
- App callers: `judge_shared_rule` passes `claim_score` of the credential being judged. A role credential issued on a sponsor's device now needs the attempt's assessment credential to state a score (its assessed entry carries it); the role tests grade attempts with a credential (`graded` fixture). An attempt passed without a credential is refused `no_score`.
- The glossary entry landed with ticket 08.
