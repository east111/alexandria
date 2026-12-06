# Ranked keyword search in the palette

Triage: done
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

- [x] Rust tests at the command boundary (in-memory database, migrations): prefix queries match; results are ranked; an entry changed after indexing is found by its new text; an empty or missing index returns no error.
- [x] Vitest (`useOmniSearch`): keyword results come first and in rank order; with the keyword command failing, results equal today's; typing is never blocked while the index builds.
- [x] The relevance check still runs on request over the merged local results.
- [x] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` and `npm run check:tauri-commands` pass.

## Pointers

- `src/composables/useOmniSearch.ts` and its test; `src/components/omni/OmniSearch.vue`.
- `src-tauri/src/db/ai_chat_search.sql` (the FTS5 prior art); `crates/alexandria-studio/src/jd_parser.rs`.

## Notes

- 2026-12-05: ticket written with the spec. Blocked by the spike only because the spec lets no part (a) code land before the spike report; it ships whatever the spike finds.

### 2026-12-06 implementation

- Commit `429aa285` adds the ranked keyword command and migration 64. Profile open indexes existing metadata. Source writes update the index in the same transaction, including new courses announced to the local public catalogue. Classroom hits require active membership in the current profile.
- The palette displays substring matches while keyword search is pending. It merges local matches by route, preserves their display order for keyboard selection and passes the merged candidates to the existing optional relevance check. A late response cannot replace a newer query or reorder rows after keyboard navigation.
- An in-memory SQLite replay used the production migration and ranking query with the 113 bundled skills, their bundled synonyms, 18 course titles and 18 joined classroom titles. The expected item appeared in the first five for 23 of 54 development queries and 25 of 54 held-out queries. The held-out hits comprised 16 typos, nine synonyms and zero cross-language queries, matching the spike's keyword baseline.
- The app library suite passed 2,560 tests with 13 ignored, and 197 Studio tests passed. All six keyword tests and all 27 schema tests also passed in focused runs. The hosted-assessment privacy tests still scan every persistent table. Query tokenization uses a connection-local virtual table with no stored rows.
- After the integration merge, the two palette Vitest files passed 16 tests. Chromium and WebKit passed all 12 palette and search-pack cases, including the Enter target at desktop width and both phone widths. Strict TypeScript, command registration, i18n parity, raw-text checks, formatting and schema documentation checks passed.
- Workspace Clippy passed on macOS with `--workspace --all-targets --no-default-features --features personhood-lab,dev-seeding -- -D warnings`. The app library tests used the same two app features. The media crates’ video defaults are excluded from the local lint run.
