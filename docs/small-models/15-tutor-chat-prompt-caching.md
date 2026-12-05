# Cached lesson and instructions for the tutor and chat

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md

Spec: (c) Tutor and chat → Caching, Usage; Shared → What may leave, Age rules are unchanged, Attempt gate is unchanged; Testing Decisions → Rust tests in the app (adapter tests, age rules, what may leave); User Stories 16, 19 to 22, 28.

## What to build

- In `alexandria-ai`, for providers that support prompt caching, the adapter marks the instructions and lesson text as a cacheable prefix; thread history and the new question follow. Providers without caching get exactly the request they get today.
- Same data, same destination, same review of what is sent: the chat review sheet and the tutor's lesson limit see the same content as before.
- `Usage` gains a cached-input count, read where the provider reports it and left empty where it does not. Messages store it, and the existing usage line shows it when present. No figure is invented.
- The tutor and chat turn payloads each have one building function, with a test pinning their fields. Add their rows to the task table (ticket 01) if it has merged.
- Age rules and the attempt gate are unchanged: `ai_access::may_use` and `no_attempt_in_progress` still run first.

## Acceptance criteria

- [ ] Adapter tests: the cache marker is on the instructions-and-lesson prefix for a supporting provider and absent for the others, whose request bodies are byte-identical to today's; cached input is read from each provider's reply where reported and empty otherwise.
- [ ] Command-boundary tests (in-memory database): under 13, no hosted call is made for the tutor or chat; 13 to 17 follows guardian approval per endpoint; during an attempt both are refused as today.
- [ ] Payload pin tests for the tutor and chat turn payloads.
- [ ] Vitest or desktop UI suite (`ChatFixture`): the usage line shows a cached count when present and nothing extra when absent. New strings go into all nine locale catalogues.
- [ ] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` pass; `src/types/index.ts` and the Rust domain structs change together.

## Pointers

- `crates/alexandria-ai/src/anthropic.rs` (cached usage is read and summed into input today), `compatible.rs`, `responses.rs`, `model.rs` (`Usage`).
- `src-tauri/src/commands/studio.rs` (`studio_ask_tutor`), `crates/alexandria-studio/src/store.rs` (`tutor_context`), `src-tauri/src/ai_chat/`, `src-tauri/src/ai_access.rs`.

## Notes

- 2026-12-05: ticket written with the spec.
