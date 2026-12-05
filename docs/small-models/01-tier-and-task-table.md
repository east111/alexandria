# Tier names and the task table

Triage: ready-for-agent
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

- [ ] Contracts crate tests: every task has exactly one row; embedding-tier rows name no fields; the crate still has no I/O dependencies.
- [ ] App test: for every task with a builder in the tree, the builder's outgoing fields equal its row's list; adding a field to any builder without changing the row fails.
- [ ] App test: no task row allows a hosted destination for a learner under 13 (checked against the existing age rules in `ai_access`).
- [ ] fmt, clippy and `cargo test` for the contracts crate and `alexandria-node` pass.

## Pointers

- `crates/alexandria-learning-contracts/src/lib.rs`; `src-tauri/src/ai_access.rs` (age bands, `Surface`).
- Prior art for field pins: the invariants that keep guardian tables out of device sync and private fields out of the published profile.

## Notes

- 2026-12-05: ticket written with the spec. Independent of parts (a) to (d); none of them waits for it.
