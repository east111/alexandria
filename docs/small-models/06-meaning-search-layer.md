# Meaning search on the device

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/04-search-pack.md, docs/small-models/05-keyword-search-layer.md

Spec: (a) On-device search → Layers and fallback, Vectors; Shared → Content-hash cache, Age rules are unchanged, Attempt gate is unchanged; Testing Decisions → Offline evaluation (search), Rust tests in the app (pack registry fallback).

## What to build

- Embedding and ranking logic, Tauri-free, in `alexandria-studio` beside the keyword layer: load the search pack through the runtime the spike chose, embed a query, compare by brute force (no vector index library), and merge meaning, keyword and substring results into one ranked list, each result tagged with its layer. A query the meaning layer corrected comes back with the corrected text.
- Vectors: course and classroom vectors are computed on the device when an entry arrives or changes, off the typing path, and stored in the encrypted profile database keyed by input hash plus pack revision. Skill vectors ship ready-made beside the taxonomy, keyed by taxonomy digest and pack revision and outside the digest, if the spike found build-time vectors agree; otherwise they are computed on the device like courses.
- Fallback: a missing, loading, damaged or wrong-revision pack, or stale vectors, gives the keyword and substring layers alone, with no error. Nothing is sent anywhere, at any age, and no approval or attempt gate applies.
- An offline evaluation command scores the held-out judgement set from ticket 03 for the keyword layer alone and with the pack, per app language. Record its report in Notes. The development split is the only one used to tune thresholds.
- Add the search task to the task table (ticket 01) as embedding tier with no fields, if that ticket has merged.

## Acceptance criteria

- [ ] Rust tests at the command boundary (in-memory database, migrations, a small test pack): meaning results are tagged; missing, truncated, wrong-hash and wrong-revision packs return keyword and substring results and no error; a changed course gets a new vector and the old one is not used; vectors of one profile are never read by another.
- [ ] A test pins the search task's outgoing payload as empty: no network call is made by any search path.
- [ ] The evaluation report, keyword alone and with the pack for each of the nine languages, is in Notes.
- [ ] fmt, clippy, `cargo test`, and `cargo check` for iOS with `--features tutoring-video-ios` and for Android pass.

## Pointers

- Ticket 03's Notes (runtime, vector width, indexing schedule, ready-made skill vectors); `crates/alexandria-studio/src/jd_parser.rs`; ADR 0004.

## Notes

- 2026-12-05: ticket written with the spec.
