# 07 Website verifier against 0.10.0

Triage: done
Type: task
Repos: website
Part of: alexandria/docs/assessment-followups-spec.md
Blocked by: 01

Spec section: *A pass mark per role* (Website verifier).

## What to build

Confirm, and record, that the website's verifier needs no change for `alexandria-verify` 0.10.0.

- **Main branch.** The verify page's checks (`utils/credential.ts`) are a TypeScript reimplementation: signature, status list and validity window. They read no issuance policy and no evidence entry, so neither the pass mark nor the new `score` on `AssessedCredentialEvidence` reaches them. Expected: no change.
- **The pending branch that moves the page to the browser build** (`crates/alexandria-verify-wasm`). The wrapper applies only the verification policy, never an issuance policy. The one 0.10.0 change it can show is an assessed entry with an out-of-range `score` reading as malformed. When that branch next moves its pin to an app release, a release carrying 0.10.0 needs nothing more. Record this on the branch's PR.
- If either check finds something that does need changing, stop and write it up in this ticket's Notes for the owner rather than changing the page.

## Acceptance criteria

- [x] A note here records what was checked on main and on the pending branch, and the outcome.
- [x] If a change is needed, it is described, not made.

## Pointers

- Website: `pages/verify.vue`, `utils/credential.ts`. App: `crates/alexandria-verify-wasm/src/lib.rs`, `src/tests.rs`.

## Notes
- 2026-12-04 done; no website change needed. Main (`utils/credential.ts`, `pages/verify.vue`): the checks are signature, status list and validity window; neither reads an issuance policy or an evidence entry, so the pass mark and the assessed entry's `score` never reach them. Pending branch that moves the page to the browser build: its pin (`verifier.pin.json`) is still the `UNRELEASED` placeholder, and the wrapper (`crates/alexandria-verify-wasm`) applies only the default verification policy. The one 0.10.0 change it can show is an assessed entry with an out-of-range `score` reading as malformed. When the branch moves its pin to a release carrying 0.10.0, nothing more is needed.
- Not recorded on that branch's PR: commenting on a PR is outside this build's remit, so the owner adds the line.
