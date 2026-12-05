# Suggest a small model at connection setup

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md

Spec: (c) Tutor and chat → Suggested model; User Stories 23, 24.

## What to build

- When a connection's model list contains a small model, connection setup suggests it for tutoring and chat, with a short reason ("Good for everyday tutoring and chat; costs less"). The person can pick any other model.
- Which listed models count as small is decided in one Tauri-free function over the listed model ids, with its rules in one place.
- An existing model choice is never changed, on setup, on re-listing models, or on upgrade.
- The suggestion's wording names no provider. New strings go into all nine locale catalogues.

## Acceptance criteria

- [ ] Unit tests: given model lists from each adapter's listing, the function picks a small model when one is listed and none otherwise.
- [ ] Command-boundary test: re-listing models for a connection with a saved model leaves the saved model unchanged.
- [ ] Vitest or desktop UI suite (`ChatConnectionForm`): the suggestion shows for a new connection whose list has a small model, and not when the person has already chosen a model; light and dark, desktop and phone width.
- [ ] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` pass.

## Pointers

- `crates/alexandria-ai/src/lib.rs` (`list_models`), `src/components/chat/ChatConnectionForm.vue`.

## Notes

- 2026-12-05: ticket written with the spec.
