# Meaning search on the device

Triage: done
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

- [x] Rust tests at the command boundary (in-memory database, migrations, a small test pack): meaning results are tagged; missing, truncated, wrong-hash and wrong-revision packs return keyword and substring results and no error; a changed course gets a new vector and the old one is not used; vectors of one profile are never read by another.
- [x] A test pins the search task's outgoing payload as empty: no network call is made by any search path.
- [x] The evaluation report, keyword alone and with the pack for each of the nine languages, is in Notes.
- [x] fmt, clippy, `cargo test`, and `cargo check` for iOS with `--features tutoring-video-ios` and for Android pass.

## Pointers

- Ticket 03's Notes (runtime, vector width, indexing schedule, ready-made skill vectors); `crates/alexandria-studio/src/jd_parser.rs`; ADR 0004.

## Notes

- 2026-12-05: ticket written with the spec.

### 2026-12-06 implementation and offline evaluation

The preview build enables the local indexer and the `meaning_search` command with the Cargo feature `meaning-search-preview`. The command takes the query and the existing substring hits in display order. It returns `hits` with `kind`, `id`, `title` and `layer`, plus an optional `corrected_query`. A correction requires the first fused and dense hit to agree on a title within one spelling edit of the query. The shipping palette still uses ticket 05. Ticket 07 owns palette integration, and ticket 08 must pass on a physical phone before rollout. The existing optional Jev ranking and its local-only switch retain their separate task. The embedding task uses the existing `SemanticSearch` row with zero outgoing fields.

The encoder runs the unmodified INT8 graph on tract 0.22.6 with the pure-Rust tokenizer, E5 query and passage prefixes, a 64-token ceiling, unpadded inputs, and 384 normalized components. The 113 bundled skill vectors live [beside the taxonomy](../../bootstrap/skill_vectors.json). The sidecar binds the taxonomy digest, graph revision and runtime. A first-load skill cosine below 0.99 selects local recomputation. Profile-specific input hashes and a conditional write prevent stale results when a course changes during indexing. A background worker processes one visible entry at a time and yields to search activity.

The Rust scorer loaded the two hash-verified pack files from disk, applied the production migrations to an in-memory profile and ranked 113 skills, 18 courses and 18 joined classrooms. The table counts held-out queries whose labelled target appeared in the first five. Each language has six judgements. Equal-weight reciprocal-rank fusion uses the first ten hits from each list and the spike's rank constant of 60. The held-out split supplied no ranking parameters. Development gave 23/54 keyword hits and 42/54 fused hits. The unpadded Bengali development query had cosine 0.997762 to the stored ONNX Runtime reference.

| Language | Keyword top five | With pack top five |
|---|---:|---:|
| English | 2 | 4 |
| Chinese | 0 | 6 |
| Spanish | 2 | 4 |
| French | 2 | 4 |
| Hindi | 4 | 5 |
| Urdu | 3 | 5 |
| Telugu | 4 | 3 |
| Marathi | 4 | 5 |
| Bengali | 4 | 5 |
| **Total** | **25/54** | **41/54** |

Telugu lost one top-five hit. These are the authored judgements from ticket 03. Independent native-speaker review and physical-phone latency, memory, battery and thermal measurements remain open.

To reproduce, set `ALEXANDRIA_SEARCH_PACK` to the local directory containing the pinned graph and tokenizer, then run:

```sh
cargo test -p alexandria-node --lib offline_search_evaluation -- --ignored --nocapture
```

**Verification.** Rust 1.91.0 passed formatting and Clippy for the app and Studio with all targets and warnings denied. ARM64 Android and iOS compiled with the preview enabled, including the iOS tutoring-video feature. On macOS the migrated-profile command tests passed with the tiny local pack and zero connections to its listening endpoint. All 27 schema tests, 22 Sentinel runtime tests, 197 Studio tests, 14 palette tests, strict Vue typechecking, command registration, schema generation and documentation checks passed. A second generation of the shipped skill vectors was byte-identical.

The final Cargo run covered the app, Studio and learning contracts. The app library passed 2,567 tests with 14 ignored, including the separately exercised offline scorer. The only failing test across the three packages was `offline_peer_fetch::blob_survives_origin_offline_via_pinner`. The pinner timed out connecting to its provider on this build and on the unmodified ticket 01 integration commit. The integration rerun below covers this test target.

On this macOS host, the final run used a test-process proxy at an unused loopback port for external HTTP and excluded localhost from proxying. This allowed the iroh loopback unit tests and cmi5 tests to finish. The on-device search implementation and production network settings require no proxy configuration. Ticket 08 still owns physical-phone verification.

The pinner fixture used the provider’s advertised addresses even though the scenario
calls for three peers on loopback. Commit `d122989f` makes both dials use the
provider’s bound IPv4 port on localhost. The unchanged assertions verify that the
pinner replicates the blob and serves identical bytes to a third peer after the
origin shuts down. All 39 tests in the affected integration target passed on rerun.
