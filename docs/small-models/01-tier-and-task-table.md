# Tier names and the task table

Triage: done
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md

Spec: Shared → Tier per task, Where shared code lives, What may leave, Keys; User Stories 52.

## What to build

- In `alexandria-learning-contracts` (permissive, I/O-free), add the five tier names (embedding, local, decision, cheap, strong) and one table listing every model-using task with its tier, who holds the key (the person, the author, the Cloud operator, nobody), and the named fields it may send. Embedding-tier tasks send nothing.
- Rows for every model-using task on the default branch at merge time: chat, the lesson tutor, Studio runs, the generated probe, Optional AI checks, Cloud job-description reading, and each wave-1 task (search, tutor caching, thread titles, Studio drafts) whose ticket has already merged. A wave-1 ticket that merges after this one adds its own row.
- In the app, each listed task's single payload-building function is tied to its row, so that a builder with no row, or a field the row does not name, fails a test.
- A screen asks for a task, never a model: no new code path picks a model by name outside the table.
- Cloud and monitoring are not touched; their vendored copy picks this up at the next vendor refresh. `alexandria-ai` stays out of the contracts crate.

## Acceptance criteria

- [x] Contracts crate tests: every task has exactly one row; embedding-tier rows name no fields; the crate still has no I/O dependencies.
- [x] App test: for every task with a builder in the tree, the builder's outgoing fields equal its row's list; adding a field to any builder without changing the row fails.
- [x] App test: no task row allows a hosted destination for a learner under 13 (checked against the existing age rules in `ai_access`).
- [x] fmt, clippy and `cargo test` for the contracts crate and `alexandria-node` pass.

## Pointers

- `crates/alexandria-learning-contracts/src/lib.rs`; `src-tauri/src/ai_access.rs` (age bands, `Surface`).
- Prior art for field pins: the invariants that keep guardian tables out of device sync and private fields out of the published profile.

## Notes

- 2026-12-05: ticket written with the spec. Independent of parts (a) to (d); none of them waits for it.
- 2026-12-06 — `e5f8db52` defines the five tiers and 21 disclosure rows. The catalogue covers 17 app requests, on-device semantic search, both Cloud job-description passes and the monitoring incident review. Semantic search has no key or outgoing fields. Its results remain subject to the device rollout gate.
- `d44486bb` binds each app request to its row. The disclosure test exercises the actual builders, including cached and uncached tutor prompts, both probe passes, typed decision questions, five draft kinds and the image message. Adding a temporary `candidate_count` to the search builder failed the test with that unexpected field. Removing it restored the declared payload.
- The generative tier describes the task. Existing workflows and probes use the strong tier in the catalogue, with the saved role connection selecting the model. The sponsor names the probe connection and the profile running the attempt holds its credential. The strong Cloud reader row describes the current baseline pending evaluation. Automatic decisions use their configured decision-service key and existing controls.
- The under-13 author-review regression failed on the original gate and passed with the shared age check. Every row was tested against a hosted connection and the fixed decision service using a migrated in-memory profile.
- Integration commits `55375b35` and `6adf7c12` retain the local-decisions developer setting and SQLite keyword search. The app checks the decision settings before sending a request and before accepting its result. Keyword lookup is local and adds no provider request.
- The full app library run passed 2,557 tests with 13 ignored. The peer-storage integration test timed out once fetching a blob. On the final integration, all 45 cases across the three app integration suites passed serially, including that fetch, and all 204 contracts and Studio tests passed.
- Strict Vue type checking, the Tauri command guard, both i18n checks, 14 search composable cases and 10 Chromium/WebKit cases covering local decisions and keyword search passed. The tests used fixtures for model responses.
- On `6adf7c12`, all 86 affected app tests passed, including the builder, under-13, decision, keyword and schema checks. Rust 1.91.0 passed `cargo fmt --all --check` and `cargo clippy --locked --offline --workspace --all-targets --no-default-features --features personhood-lab,dev-seeding -- -D warnings`. The additional default-feature Clippy attempt encountered a stale path in the vendored WebRTC build cache.
