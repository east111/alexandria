# 04 Match-the-graph grader

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/chart-maker-spec.md
Blocked by: 01

## What to build

- Rust grader crate at `plugins/builtin/chart-maker-grader/` following `mcq-grader`'s layout and the grader contract (see `docs/plugins.md`).
- Input: the target expression, the learner's expression, x range, angle unit. Grade: sample both at fixed points across the range (plus random-free fixed jitter), pass when they agree within a relative/absolute tolerance at all finite points and are undefined at the same points.
- Its own Rust parser; it must pass the shared `expr-vectors.json`.
- Deterministic, no imports, small (target under 150 kB).

## Acceptance criteria

- [ ] Rust tests: shared vectors pass; `2sin(x)` matches `sin(x)+sin(x)`; `x^2` does not match `x^2+0.1`; domain differences fail (`sqrt(x)` vs `sqrt(abs(x))`).
- [ ] Built `.wasm` committed under `dist/` the way `mcq-grader` does; size in notes.
- [ ] fmt, clippy pass.
