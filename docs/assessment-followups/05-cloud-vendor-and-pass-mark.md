# 05 Hosted service on verifier 0.10.0, pass mark on both paths

Triage: ready-for-agent
Type: task
Repos: alexandria-cloud
Part of: alexandria/docs/assessment-followups-spec.md
Blocked by: 01

Spec sections: *A pass mark per role* (Hosted service, Library release), stories 5, 7, 18.

## What to build

- Refresh `vendor/alexandria-verify` from the app's `crates/alexandria-verify` at the commit that carries ticket 01. Update `vendor/checksums.json` and its source line, and change the `=0.9.0` pins in `Cargo.toml` (both entries) to `=0.10.0`. Fix whatever no longer builds.
- Hosted path: remove `PASS_FRACTION` and the separate score check in `hosted_issuance::judge`. The policy rule judges the pass mark from the entry's `score`, which the judge already sets (`with_score`). Remove `ServiceRefusal::ScoreBelowPass`. The refusal now arrives as the policy's `score_below_pass` with `score` and `pass_mark`, and is stored and served as the other policy refusals are.
- Share path: `issued_credentials::issue` passes the shared credential's skill-claim score to `policy::evaluate`, so a share below the role's pass mark is refused `score_below_pass`. A credential with no skill claim is refused `no_score`. The role credential's `AssessedCredentialEvidence` now states that score (the library fills it).
- New roles keep their default policy (`probed`, `issuer`) and do not write `pass_mark`, so they read as 0.7.
- Console: `refusalReason` in `web/src/lib/issuance.ts` names the score and pass mark for `score_below_pass` (no more fixed "70% of the drawn items"), and explains `no_score`.
- Update `docs/hosted-attempts.md` *Issuance*: the pass mark comes from the role's policy (default 0.7), the refusal order, and the share path's check.

## Acceptance criteria

- [ ] HTTP tests: a hosted attempt below a role's set pass mark is refused `score_below_pass` with both numbers, and one at it is issued. With no pass mark set, 0.7 still decides, as today.
- [ ] HTTP test: a share whose claim score is below the role's pass mark is refused `score_below_pass`, and one above is issued with the score in its assessed entry.
- [ ] Unit test: `refusalReason` names both numbers.
- [ ] `scripts/check-vendor.py` passes with and without `--source <app>/crates`.
- [ ] fmt, clippy `-D warnings`, console `vue-tsc` and tests, `check-docs.sh` pass. Commits signed off (DCO).

## Pointers

- `src/hosted_issuance.rs` (`PASS_FRACTION`, `judge`), `src/issued_credentials.rs` (`ServiceRefusal`, `issue`), `src/http/talent.rs` (new-role default policy), `web/src/lib/issuance.ts` and `issuance.test.ts`, `tests/hosted_attempts.rs`, `tests/org_issued_credentials.rs`, `vendor/checksums.json`, `scripts/check-vendor.py`, `docs/hosted-attempts.md`.
- Prior art for a vendor refresh: hardening ticket [09](../assessment-hardening/09-cloud-hosted-issuance.md).

## Notes

- The app and the service deploy together (spec *Deployment*).
