# Suggest a small model at connection setup

Triage: done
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

- [x] Unit tests: given model lists from each adapter's listing, the function picks a small model when one is listed and none otherwise.
- [x] Command-boundary test: re-listing models for a connection with a saved model leaves the saved model unchanged.
- [x] Vitest or desktop UI suite (`ChatConnectionForm`): the suggestion shows for a new connection whose list has a small model, and not when the person has already chosen a model; light and dark, desktop and phone width.
- [x] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` pass.

## Pointers

- `crates/alexandria-ai/src/lib.rs` (`list_models`), `src/components/chat/ChatConnectionForm.vue`.

## Notes

- 2026-12-05: ticket written with the spec.
- 2026-12-06. Setup lists models on request for a pasted key or a local endpoint. The first plan sign-in reuses its existing listing. The same Rust selector recognises small chat families and size tags up to eight billion parameters. A suggestion changes the editable field only when accepted. Reconnecting a plan keeps its saved model even if the provider omits it. The saved-connection listing retains its existing response format.
- Regression tests first reproduced a cloud key carrying over to local setup, a missing choice on the plan welcome screen, and a large model suggested because its publisher was named “small”. The tests pass with the fixes. The empty model field now shows the listed suggestion as its placeholder. All nine catalogues contain the new copy.
- The adapter suite passed with fixture listings from all three protocols, including the existing prompt-cache payload and usage tests. Chromium and WebKit exercised suggestion, acceptance, override, re-listing and empty suggestions in light and dark at desktop, 390 px and 360 px. The cold motion fixture timed out before rendering in Chromium. With that fixture preloaded, both specs passed all 26 cases on a dedicated port without retries or changes to browser timeouts.
- Rust tests passed with `cargo test -p alexandria-ai` (79) and `cargo test -p alexandria-node --features personhood-lab,dev-seeding --lib -- ai_chat:: commands::ai_chat:: commands::ai_signin:: commands::studio:: ai_access::` (117). The command tests used a migrated in-memory database and a loopback model listing. An unsaved preview created no connection. Re-listing preserved the saved model and revision even when its ID was absent.
- Frontend gates passed with `npx vue-tsc -b --noEmit`, the command guard, locale parity and raw-text checks. All 1,229 Vitest tests passed with two workers and a 30-second per-test timeout.
- Formatting passed with `cargo fmt --check`. Workspace Clippy passed with `cargo clippy --workspace --no-default-features --all-targets --features personhood-lab,dev-seeding -- -D warnings`. The macOS check excludes optional tutoring video and echo cancellation. The docs and commit-message checks passed.
- Implementation commits `e3e68f5f` and `f4525258`.
