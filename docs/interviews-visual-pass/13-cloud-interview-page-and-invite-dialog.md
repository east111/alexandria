# Cloud: the interview page in two columns, the invite dialog and styled fields

Triage: ready-for-agent
Type: task
Repos: alexandria-cloud
Part of: docs/interviews-visual-pass-spec.md
Blocked by: docs/interviews-visual-pass/09-no-time-works-decline.md

Spec: Implementation Decisions → Cloud; Lists and the candidate's Interviews page (Cloud's side of "None of these work"); Further Notes (build order steps 12 and 13); Testing Decisions → Cloud HTTP integration tests (the console's `InterviewInvite.test.ts`).

## What to build

All in Cloud's web console (`web/src/`). Steps 12 and 13 of the build order share the same files, so they are one ticket.

- **Fields.** The console's input style covers every input type the forms use, including inputs with no `type`, `date` and `datetime-local`.
- **Interview page** (`InterviewDetailView.vue`). From 1100 pixels two columns: a main column (Panel, the scorecard comparison with each panelist's recommendation in the header row, Integrity) and a 352-pixel rail that stays in view (Invitation, the signed answer, Record the interview, Make an offer). Below 1100 pixels one column, and the comparison becomes one card per panelist. Tables sit in scrolling wrappers; the add-panelist row has a narrow layout.
- **Invite dialog** (`InterviewInvite.vue`). The inline form becomes a dialog with add and remove rows for proposed times and panelists (keeping today's limits), styled fields and the join links shown once afterwards.
- **"None of these work".** An interview the candidate declined with ticket 09's reason reads "Asked for other times" with their note, not as turned down, and offers "Invite again", which opens the invite dialog with the role, criteria and panel carried over and creates a new interview record.
- **Words.** Outcomes and statuses are shown as words ("Advance", "Hold"), never stored values. The join-link notes say panelists open the link in the Alexandria app, on a computer or a phone.
- Propose the matching wording edit to Cloud's organisations guide ("desktop app") and wait for the owner's go-ahead.

## Acceptance criteria

- [ ] `InterviewInvite.test.ts`: the form opens as a dialog; times and panelists can be added and removed up to the limits; the body sent matches what the rows hold; the link note says "Alexandria app".
- [ ] `InterviewDetailView.test.ts`: each panelist's recommendation appears with their column; outcomes and statuses render as words; a "no time works" decline shows "Asked for other times" and the note; "Invite again" opens the dialog with role, criteria and panel filled; an ordinary decline reads as before.
- [ ] `hiring.test.ts`: the status and outcome labels for every stored value.
- [ ] Every input the invite and offer forms use matches the console's input style in light and dark (a test or a style rule covering each type).
- [ ] The console's `vue-tsc -b --noEmit` and tests pass; Cloud's `cargo fmt --check`, `cargo clippy -- -D warnings` and HTTP integration suite still pass.
