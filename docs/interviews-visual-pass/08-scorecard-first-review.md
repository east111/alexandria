# The review opens on the scorecard and remembers that it was sent

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/interviews-visual-pass-spec.md

Spec: Implementation Decisions → Review and scorecard; Lists and the candidate's Interviews page (loading and not-found on the review page); Further Notes (build order step 4); Testing Decisions → Desktop UI suite, Vitest, Rust command tests.

## What to build

Only `pages/interviews/Review.vue` and the panel scorecard command path change; the call is untouched, so this runs in parallel with the shell work.

- **Panel seat.** The review opens on a Scorecard tab. The scorecard is the main pane; Transcript, Summary, Integrity and Notes are the evidence pane, beside it on desktop and tabs on a phone (Scorecard first).
- **Ratings.** Each criterion shows its full label, its coverage chip and a four-segment rating ("1 Weak" to "4 Strong", at least 44 pixels tall) with "Not rated" as the cleared state. The recommendation is four large segments. "Send to {organisation}" sits in a bar pinned to the bottom of the pane.
- **Sent state.** The app stores the last scorecard it sent and when, with the local session, and returns it with the session. After sending, and after a reload or offline, the bar reads "Sent at 14:02" with "Edit and send again"; sending again replaces the scorecard in Cloud, as it does today.
- **Own interview.** A local interview's review has no scorecard and opens on Summary.
- **Tabs and states.** Review tabs are real tabs (tab roles, a selected state, arrow keys). A loading skeleton and a not-found state with a way back; a panel seat's back returns to the previous page.
- New strings into the English catalogs; colours, radii and type sizes from the tokens.
- Propose matching edits to interview-assistant.md and the database schema guide, and wait for the owner's go-ahead.

## Acceptance criteria

- [ ] Rust command test: sending a scorecard stores it with its time against the session, a second send replaces the stored one, and the stored scorecard is returned with the session (a failed send stores nothing).
- [ ] Vitest, `Review.test.ts`: a panel seat opens on Scorecard and a local interview on Summary with no scorecard; ratings clear back to "Not rated"; after a send, remounting the page shows "Sent at …" and "Edit and send again". Existing cases stay green.
- [ ] Desktop UI, light and dark, at 390×844 and 1440×900: the review opens on the scorecard for a panel seat; the send bar's box is inside the viewport with a long scorecard; the sent state is still shown after a page reload; tabs expose the tab role with one selected.
- [ ] `cargo fmt --check`, `cargo clippy -- -D warnings`, the interview panel tests, `npm run check:tauri-commands`, `vue-tsc -b --noEmit`, `npm test` and `npm run test:desktop-ui` pass.
