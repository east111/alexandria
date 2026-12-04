# 02 The app refuses `live` on a role made on a device

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/assessment-followups-spec.md
Blocked by: 01

Spec sections: *`live` needs issuer custody*, stories 1, 8.

## What to build

- `create_role_assessment_impl` runs the library's role-policy check from ticket 01 on the policy it stores, after it has set `required_answer_custody: device`. A role made on a device always has `device` custody, so a role requiring `live` is refused with the check's message. The existing refusal of `issuer` custody stays and keeps its place, before the check.
- The role form (`RoleIntegrityPolicy.vue`) does not offer `live` as a required rung for a role made here. Next to the rung choice it says why: a live segment counts only for an attempt the organisation's hosted service runs, and a role made on this device keeps the answers on candidates' devices. The coverage statement preview no longer needs a `live` row here.
- Replace `a_role_that_requires_live_issues_only_once_the_panel_marked_a_live_segment` in `role_assessment.rs`: creating that role is now refused. Assert the refusal and its message. The live-segment counting it exercised still belongs to interviews and stays covered there.
- Existing rows: nothing at load (spec *Existing roles in that state*). No open-time check and no flag.

## Acceptance criteria

- [ ] Test: creating a role with `min_verification_rung: live` is refused with the shared check's code or message, whatever custody the request names.
- [ ] Test: every other rung is still accepted, and `issuer` custody is still refused first.
- [ ] Vitest: the role form offers no `live` choice and shows the reason.
- [ ] fmt, clippy, `vue-tsc`, `npm run check:tauri-commands`, i18n parity (new strings English-only, listed pending) pass.

## Pointers

- `src-tauri/src/commands/role_assessment.rs` (`create_role_assessment_impl`, the tests `a_role_on_a_sponsors_device_requires_device_custody` and the `live` test), `src/components/integrity/RoleIntegrityPolicy.vue` and its test, `src/utils/sentinel/rolePolicy.ts` (`VERIFICATION_RUNGS`, shared with other surfaces: filter in the form, do not change the list).

## Notes

- Propose a line in `docs/sentinel.md` where the role form's rung is described.
