# Reading position on this device

Triage: done
Type: task
Repos: alexandria
Part of: docs/phone-chrome-spec.md
Blocked by: docs/phone-chrome/07-reading-mode.md, docs/phone-chrome/08-resume-last-lesson.md

Spec: Resume (stage 2): reading position; Testing Decisions → Rust command tests, Desktop UI suite.

## What to build

- A device-only, per-profile store of how far down a text lesson the learner has read, keyed by course and lesson, outside `SYNCABLE_TABLES` and the guardian snapshot. Commands to save, read and clear it.
- The player saves the position from reading mode's scroll listener (throttled), restores it once the lesson's content has laid out, and clears it when the lesson is completed. Text lessons only.

## Acceptance criteria

- [x] Rust command tests (in-memory database plus migrations): save, read and clear; the position appears in nothing sync sends, including the settings snapshot and the guardian snapshot (prior art: the sync allow-list test).
- [x] Desktop UI: scroll halfway through a text lesson, leave, reopen it, and the scroller returns to the same offset after layout; after completing the lesson it reopens at the top.
- [x] `cargo fmt --check`, `cargo clippy -- -D warnings`, `npm run check:tauri-commands`, `vue-tsc` and the desktop UI suite pass.

## Notes

### 2026-12-06

- `85a868d3` exercises a fetched text lesson whose content arrives after entry. On the first Chromium run, reopening at 390 px returned to 0 instead of the saved 758 px. The same test covers completion and runs in both themes at 390×844, 360×800 and 1280×800.
- `df7db534` adds migration 63 and the per-profile save, read and clear commands. The player uses the existing scroll listener, coalesces writes over 400 ms, captures the final offset on navigation and restores after the text renderer supplies its content. Scrolling back to the top, completing the lesson or restarting the course clears the saved position.
- Rust command tests first reproduced two stale offsets. A late save recreated 181 px after local completion. A completion synced from a paired device left 4729.25 px on the receiving device. Both cases now pass. The sync payload, its settings and the guardian activity snapshot all exclude reading positions.
- Rust checks used `cargo test -p alexandria-node --lib --features personhood-lab,dev-seeding <filter> -- --test-threads=1`. The filters `db::schema_tests`, `enrollment::tests`, `p2p::sync::tests` and `p2p::guardian::tests` passed 25, 20, 18 and 22 cases respectively. The two `reading_position` cases also passed alone. `cargo fmt --check`, schema regeneration, its freshness check and both generator tests passed. `cargo clippy -p alexandria-node --all-targets --features personhood-lab,dev-seeding -- -D warnings` passed with the local video feature omitted per the build rules.
- `npx vue-tsc -b --noEmit`, the Tauri command guard, locale parity and the raw-text check passed. All 1,246 Vitest tests passed with one worker and a 30 s test timeout after six atlas failures on the first run.
- The integrated desktop UI suite ran with two workers, a dedicated port, a 90 s test timeout and one retry. Playwright reported 1,128 passed, four passed on retry and six skipped. All 12 reading-position cases passed on their first attempt. Native device verification remains with the [stage 2 phone pass](11-stage-2-phone-pass.md).
