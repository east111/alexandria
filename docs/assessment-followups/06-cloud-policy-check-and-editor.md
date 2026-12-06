# 06 Hosted service refuses `live` without issuer custody; pass mark in the console

Triage: done
Type: task
Repos: alexandria-cloud
Part of: alexandria/docs/assessment-followups-spec.md
Blocked by: 05

Spec sections: *`live` needs issuer custody* (Hosted service), *A pass mark per role* (the range, console), stories 1–4, 6.

## What to build

- `parse_policy` in `src/http/issued_credentials.rs` runs the library's role-policy check from ticket 01 on the whole policy and refuses with its message as a 400 (`bad_request`). This covers `live` without `issuer` custody, in either order of edits, and an out-of-range pass mark. The existing checks stay. `PUT /api/roles/{id}/issuance-policy` is the only edit path, and role creation's fixed default already passes.
- Console editor (`IssuancePolicyEditor.vue`):
  - A pass-mark field, shown and entered as a percentage and saved as a fraction (owner decision, 2026-12-04). Empty means the default and saves no `pass_mark`. The field shows 70% as its placeholder.
  - The summary line names the pass mark.
  - Next to the rung choice, a line says that `live` needs answers the organisation holds (a hosted item bank).
  - The server's refusal shows in the existing error line.
- `IssuancePolicy` in `web/src/lib/issuance.ts` gains `pass_mark`. `policyIsEmpty` and `save`'s cleaning carry it.
- Existing roles in that state: nothing at load (spec). A role saved after this is checked.

## Acceptance criteria

- [x] HTTP tests: saving `live` with `device` custody or with custody unset is refused. Setting `live` first and then changing custody to `device` is refused. `live` with `issuer` is accepted.
- [x] HTTP tests: a pass mark of -0.1 or 1.5 is refused, and 0, 0.85 and 1 are accepted (range 0 to 1, owner decision 2026-12-04).
- [x] Console test: the editor saves 85% as `0.85`, saves an empty field as no `pass_mark`, and shows the refusal text.
- [x] fmt, clippy `-D warnings`, console `vue-tsc` and tests pass. Commits signed off (DCO).

## Pointers

- `src/http/issued_credentials.rs` (`parse_policy`, `set_policy`), `src/http/talent.rs` (role creation default), `web/src/components/IssuancePolicyEditor.vue`, `web/src/lib/issuance.ts`, `tests/org_issued_credentials.rs`.

## Notes

- Propose the policy editor change for the hosted service's organisations document.
- 2026-12-04 done (cloud `a3c26ce`). `parse_policy` runs `check_role_policy` on the whole policy and refuses with its message as a 400. The console editor takes the pass mark as a percentage (`passMarkFromPercent`, saved as a fraction, empty saves `null`), names it in the summary (70% when unset), says beside the rung that `live` needs answers the organisation holds, and shows the server's refusal in the error line. `IssuancePolicy` gains `pass_mark`; `policyIsEmpty` counts it. Two existing hosted tests that set `live` without custody now set `issuer`.
- Tests (real Postgres): `a_live_rung_without_issuer_custody_is_refused` (unset and `device` refused; `live` with `issuer` accepted, then changing custody to `device` refused and the stored policy kept), `a_pass_mark_outside_zero_to_one_is_refused` (-0.1, 1.5 refused; 0, 0.85, 1 accepted); `IssuancePolicyEditor.test.ts` (85% saves 0.85, empty saves none, refusal shown, summary, live hint).
- The organisations document landed with ticket 08.
