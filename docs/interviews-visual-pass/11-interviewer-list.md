# The interviewer's list: segments, rows and a loading state

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/interviews-visual-pass-spec.md

Spec: Implementation Decisions → Lists and the candidate's Interviews page (the interviewer's list); Further Notes (build order step 9); Testing Decisions → Vitest, Desktop UI suite.

## What to build

Only `pages/interviews/Index.vue` and its create dialog change.

- The statistic cards go; an Upcoming / In progress / Completed control groups the interviews. The list fills the window.
- Each row says the title, the candidate, the time, the status in plain words, coverage, and one action whose label says what it does.
- Phone: compact rows of about 72 pixels and "New interview" in the header, so the first interview is on the first screen.
- A loading skeleton while the list loads; the page title follows the polished screens' style.
- The page stays in Instructor mode. The hard-coded strings (default criteria, row actions, the subtitle) and the raw status badge move into the catalogs; the delete icon button gets an accessible name.

## Acceptance criteria

- [ ] Vitest for the list: interviews fall into Upcoming, In progress and Completed by status; each row shows its status in words and one action; the skeleton shows while loading and the empty state when there are none.
- [ ] Desktop UI, light and dark, at 390×844 and 1440×900: no statistic cards; on a phone the first row's box starts within the first screen and "New interview" is in the header; the delete button is reachable by its name.
- [ ] `npm run i18n:no-raw-text` finds no hard-coded strings in the list page; `vue-tsc -b --noEmit`, `npm test`, `npm run build` and `npm run test:desktop-ui` pass.
