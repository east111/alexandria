# Ranked keyword search in the palette

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/03-search-model-spike.md

Spec: (a) On-device search → Layers and fallback (the keyword layer), Ship rule (the keyword layer can ship alone); User Stories 4, 8, 11, 13.

## What to build

- A local full-text index over skills, courses and classrooms, using the same SQLite FTS5 feature that powers chat thread search, with ranking and prefix matching. It is kept current when an entry arrives or changes, off the typing path.
- Ranking and query logic is Tauri-free and lives in `alexandria-studio` (ADR 0004), beside the lexical skill matcher; the app re-exports it and adds one command.
- The search palette shows keyword results best match first, above today's substring matches, which stay as the bottom layer. If the index is missing or not yet built, the palette behaves exactly as today with no error.
- The optional relevance check for people with a key (`decision_search`) stays a separate step on top of local results, unchanged.

## Acceptance criteria

- [ ] Rust tests at the command boundary (in-memory database, migrations): prefix queries match; results are ranked; an entry changed after indexing is found by its new text; an empty or missing index returns no error.
- [ ] Vitest (`useOmniSearch`): keyword results come first and in rank order; with the keyword command failing, results equal today's; typing is never blocked while the index builds.
- [ ] The relevance check still runs on request over the merged local results.
- [ ] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` and `npm run check:tauri-commands` pass.

## Pointers

- `src/composables/useOmniSearch.ts` and its test; `src/components/omni/OmniSearch.vue`.
- `src-tauri/src/db/ai_chat_search.sql` (the FTS5 prior art); `crates/alexandria-studio/src/jd_parser.rs`.

## Notes

- 2026-12-05: ticket written with the spec. Blocked by the spike only because the spec lets no part (a) code land before the spike report; it ships whatever the spike finds.
