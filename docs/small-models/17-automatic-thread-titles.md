# Chat threads name themselves

Triage: done
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md

Spec: (c) Tutor and chat → Titles; Shared → What may leave, Age rules are unchanged, Attempt gate is unchanged; Testing Decisions → Rust tests in the app (typed title never overwritten, titles refused during an attempt, age rules, what may leave); User Stories 25 to 28.

## What to build

- After the first completed exchange in a thread, one extra request on the same connection asks for a short title, built from that exchange only (the first question and answer, no lesson text, memory or attachments).
- A title the person typed is never replaced: the thread records whether its title was typed or automatic.
- The request goes through the same `ai_access` checks as the chat turn (age rules, guardian approval, attempt gate). On any failure or refusal it is skipped with no message.
- A chat setting, on by default, switches automatic titles off; when off, no title request is made. New strings go into all nine locale catalogues.
- The title payload has one building function with a test pinning its fields. Add its row to the task table (ticket 01) if it has merged.

## Acceptance criteria

- [x] Command-boundary tests (in-memory database, a stub connection): the first completed exchange produces one title request and an automatic title; a typed title is never overwritten, before or after; the setting off means no request; a failed request leaves the placeholder and no error.
- [x] Under 13 with a hosted connection, no title request is made; 13 to 17 follows guardian approval; during an attempt no title request is made.
- [x] Payload pin test: the title request carries the first exchange only.
- [x] Vitest: the thread list shows the automatic title, and the setting toggles.
- [x] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` pass.

## Pointers

- `src-tauri/src/db/ai_chat.sql` (thread `title`), `src-tauri/src/ai_chat/store.rs`, `run.rs`, `turn.rs`; `src-tauri/src/ai_access.rs` (`Surface`).

## Notes

- 2026-12-05: ticket written with the spec.
- 2026-12-06. Implemented the title request and the default-on chat setting in `f30ba112` and `1922f2e9`. Merge `65c1d66b` kept prompt caching, Studio drafts and migration 62 alongside migration 61. Ticket 01's task table had not landed.
- `7bd45ec1` binds naming to the newly saved first answer, its original question and its reviewed connection. The app rechecks access before sending and before saving. A failed chat answer can be retried. A failed title leaves the placeholder and later completions do not retry it. Migration 62 conservatively preserves every pre-existing nonempty name because older profiles did not distinguish typed names from placeholders.
- `f8395557` keeps delayed title events and earlier thread reads from replacing a more recent name. Vitest reproduced both races and passed all five cases after the fixes. The setting test uses the same string-keyed write as the settings command.
- `cargo test -p alexandria-node --lib -- ai_chat:: ai_access:: db:: settings::` passed 235 tests. The merged adapter and Studio suites passed all 258 tests with `cargo test -p alexandria-ai -p alexandria-studio`. The edited-connection test failed on the pre-fix run and passed after the fix. Tests covered raw settings writes, unreadable settings, age and guardian approval, assessments, typed renames during a request, retry behavior and migration 62.
- The browser test in `68a9c791` exercises the real chat host. All 12 title-setting checks passed in Chromium and WebKit at 1280×800, 390×844 and 360×800, in light and dark. The title and cached-usage Vitest suites passed all eight tests.
- `cargo fmt --all --check`, `cargo clippy --workspace --all-targets --features personhood-lab,dev-seeding -- -D warnings`, `npx vue-tsc -b --noEmit`, `npm run check:tauri-commands`, `npm run i18n:parity`, `npm run i18n:no-raw-text`, `python3 scripts/db/generate-schema-doc.py --check` and `bash scripts/check-docs.sh` passed. The local macOS checks use the build rules' feature set without static tutoring video.
