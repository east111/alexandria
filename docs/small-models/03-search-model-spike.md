# Spike: which on-device search model, if any

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md

Spec: (a) On-device search → Spike first, Ship rule; Testing Decisions → Offline evaluation (search), Not automated; Further Notes (owner approves the spike report; held-out and development splits).

## What to build

No product code. Answer the spike's nine questions and record the result as a short report in this ticket's Notes:

1. The checkpoint: multilingual, under a licence that allows shipping it as a pack, covering all nine app languages (`src/locales/meta.ts`). English-only models are out.
2. Size on disk and memory at load, per quantisation.
3. Whether it loads and runs through candle or tract (both already in `src-tauri/Cargo.toml`) on macOS, Windows, Linux, iOS and Android, with no new native dependency.
4. Cold load time and time to embed one query on a low-end phone.
5. Vector width, and whether shortened vectors keep enough quality.
6. Quality on a relevance judgement set in each app language (typos, synonyms, cross-language queries), against keyword search alone (SQLite FTS5 with ranking and prefix matching).
7. Whether skill vectors computed at build time agree closely enough with query vectors computed on each platform to ship ready-made.
8. Time, battery and heat to index a catalogue of realistic size on a phone, and when indexing should run.
9. Where the pack is hosted, at which pinned revision, and how the download behaves on a metered connection (`src-tauri/src/net.rs` has the existing metered detection).

Also commit the relevance judgement set, split into a held-out set and a development set, as test data ticket 06 scores against. Throwaway measurement code stays off the default branch.

## Acceptance criteria

- [ ] Notes hold the report: one answer per question, with the measurement behind each number and the device or platform it was taken on.
- [ ] The report states whether a candidate meets the ship rule (works on all five platforms) and names the checkpoint, revision, file sizes and hashes for ticket 04; or says that none does.
- [ ] The judgement set is committed with a held-out and a development split, covering all nine app languages, with the three query kinds labelled.
- [ ] The owner's approval of the report is recorded as a dated note before this ticket is set to done. If no candidate meets the ship rule, the owner decides what happens to tickets 04, 06 and 07; ticket 05 can still ship.

## Pointers

- `src-tauri/src/speech/registry.rs` (how packs are pinned today), `crates/alexandria-studio/src/jd_parser.rs` (the lexical matcher the ranking sits beside).
- Background: docs/cheap-model-use-cases-research.md.

## Notes

- 2026-12-05: ticket written with the spec.
