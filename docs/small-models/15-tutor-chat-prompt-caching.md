# Cached lesson and instructions for the tutor and chat

Triage: done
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

- [x] Adapter tests: the cache marker is on the instructions-and-lesson prefix for a supporting provider and absent for the others, whose request bodies are byte-identical to today's; cached input is read from each provider's reply where reported and empty otherwise.
- [x] Command-boundary tests (in-memory database): under 13, no hosted call is made for the tutor or chat; 13 to 17 follows guardian approval per endpoint; during an attempt both are refused as today.
- [x] Payload pin tests for the tutor and chat turn payloads.
- [x] Vitest or desktop UI suite (`ChatFixture`): the usage line shows a cached count when present and nothing extra when absent. New strings go into all nine locale catalogues.
- [x] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` pass; `src/types/index.ts` and the Rust domain structs change together.

## Pointers

- `crates/alexandria-ai/src/anthropic.rs` (cached usage is read and summed into input today), `compatible.rs`, `responses.rs`, `model.rs` (`Usage`).
- `src-tauri/src/commands/studio.rs` (`studio_ask_tutor`), `crates/alexandria-studio/src/store.rs` (`tutor_context`), `src-tauri/src/ai_chat/`, `src-tauri/src/ai_access.rs`.

## Notes

- 2026-12-05: ticket written with the spec.
- 2026-12-06: built. `ChatRequest.cache_prefix` names the leading messages that repeat across turns; the Messages adapter puts one five-minute breakpoint on the last of them (on the `system` block, or on that message's own text block). The compatible and Responses adapters send the same bytes with or without it (tested byte for byte); OpenAI-style providers cache on their own, so they need no marker. `Usage.cached_input_tokens` is read from `cache_read_input_tokens` (Messages), `prompt_tokens_details.cached_tokens` (compatible) and `input_tokens_details.cached_tokens` (Responses), and stays empty when absent. Chat marks its system message (instructions, memory, attached lessons). The tutor builder (`commands/studio.rs` `tutor_request`) keeps today's single message for protocols without a marker and, for the Messages protocol, sends the lesson as its own message after the instructions with the conversation and question after it, so the lesson is a cacheable prefix; same fields, same destination, same 256 KB lesson bound. The tutor's pre-call checks are one function, `tutor_turn_context`.
- Deviations: the app had no rendered usage line (the `chat.message.usage` string existed unused), so answers now show `in · out` beside the model when both counts are reported, plus `N cached` when the cached count is above zero (a reported zero adds nothing). Migration 61 `chat_message_cached_input` per the allocation; the migration order test now checks increasing numbers instead of contiguous ones. Ticket 01's task table has not merged, so no rows were added.
- Test evidence: `cargo test -p alexandria-ai` (adapter marker, byte-identical bodies, cached usage per protocol); `cargo test -p alexandria-node --lib -- ai_chat:: db:: ai_access:: commands::studio::` (chat and tutor payload pins, chat and tutor age-rule and attempt-gate tests, stored cached count, migrations); `npx vitest run src/components/chat/ChatMessageItem.test.ts`; `tests/desktop-ui/chat-usage.spec.ts` in Chromium and WebKit, light and dark, desktop and two phone widths.
- Commits: 4098785e (adapters), f28fac79 (chat), a8b9439c (tutor).
