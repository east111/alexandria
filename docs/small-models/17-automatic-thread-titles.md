# Chat threads name themselves

Triage: ready-for-agent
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

- [ ] Command-boundary tests (in-memory database, a stub connection): the first completed exchange produces one title request and an automatic title; a typed title is never overwritten, before or after; the setting off means no request; a failed request leaves the placeholder and no error.
- [ ] Under 13 with a hosted connection, no title request is made; 13 to 17 follows guardian approval; during an attempt no title request is made.
- [ ] Payload pin test: the title request carries the first exchange only.
- [ ] Vitest: the thread list shows the automatic title, and the setting toggles.
- [ ] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` pass.

## Pointers

- `src-tauri/src/db/ai_chat.sql` (thread `title`), `src-tauri/src/ai_chat/store.rs`, `run.rs`, `turn.rs`; `src-tauri/src/ai_access.rs` (`Surface`).

## Notes

- 2026-12-05: ticket written with the spec.
