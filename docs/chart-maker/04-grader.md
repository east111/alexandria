# 04 Match-the-graph grader

Triage: done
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

- [x] Rust tests: shared vectors pass; `2sin(x)` matches `sin(x)+sin(x)`; `x^2` does not match `x^2+0.1`; domain differences fail (`sqrt(x)` vs `sqrt(abs(x))`).
- [x] Built `.wasm` committed under `dist/` the way `mcq-grader` does; size in notes.
- [x] fmt, clippy pass.

## Notes

2026-12-03: built `plugins/builtin/chart-maker-grader/` (crate layout, `.gitignore`, release profile and checked-in `dist/` as in `mcq-grader`; kept out of the workspace by the existing `exclude = ["plugins"]`). Modules: `expr.rs` (parser port), `grade.rs` (sampling and comparison), `lib.rs` (ABI v1 exports and envelopes). 18 Rust tests.

Grade input (ticket 05 wires the manifest and UI to this):

```json
{
  "version": "1",
  "content": { "target": "2sin(x)", "x_min": -10, "x_max": 10, "angle": "rad",
               "target_shift": { "x": 0, "y": 0 } },
  "submission": { "expression": "sin(x)+sin(x)" }
}
```

- Only `target` is required. Any content field may sit in `content.grader_private` instead and wins there, so the target can be stored either flat (item merge) or nested (element `content_inline`).
- `x_min`/`x_max` default to -10/10 and must be finite with `x_min < x_max`; `angle` is `"rad"` (default) or `"deg"`. `target_shift` (set by probes) makes the expected function `target(x - shift.x) + shift.y`.

Output: `{"version":"1","score":1.0|0.0,"details":{"matched","samples":401,"mismatch"}}`, where `mismatch` is `{x, expected, got}` at the first differing point (`null` stands for an undefined value) or `null` on a match. Bad input is score 0 with `details.error`, never a trap; an expression that does not parse adds `field` (`target` or `expression`) and `at` (character index), with the screen's message (`"expression: close the bracket"`). A target undefined across the whole range is an error.

Matching rules:

- Points: the 201 grid points of 200 equal intervals, computed as `(x_min·(n−i) + x_max·i)/n` so round ranges hit exact values (x = 0, 1), plus one point per interval at the fractional part of `(i+1)·0.618…` (golden ratio, no randomness). 401 in all.
- At each point both must be undefined (NaN or ±infinity), or both defined with `|a − b| ≤ 1e-9 + 1e-6·max(|a|, |b|)`. So `3.14159x` passes for `πx`; `3.14x` and `x^2+0.1` do not.
- Maths is pure-Rust `libm`. `pow` follows `Math.pow` (NaN exponent, or ±1 to an infinite power, is NaN) so the grader and the screen agree on what is defined.

Probe (optional `alex_probe`, probe envelope v1): the seed picks a whole-number move (1–3 left/right, 0–2 up/down) that changes the learner's graph; the question is `{probe:"shift", prompt:"Move your graph 1 unit right and 2 units up.", shift, expression, x_min, x_max, angle}` (never the target), the expectation `{target, target_shift}`, time box 60 s, pass score 1. Declines (null question) without a usable target.

Wasm: `dist/chart_maker_grader.wasm`, 150,677 bytes (147.1 KiB), BLAKE3 `1144bfd2074e338a350b83951f2cac2ef29bb18fce350435ac3ab4dbb1c116b2`, no imports; exports `memory`, `alex_alloc`, `alex_dealloc`, `alex_grade`, `alex_probe`. A Wasmtime smoke run (fuel metering on) graded the ticket cases in 0.3–1.6 M fuel, against the 50 G default budget.

Deviations:

- Size is 147.1 KiB, under 150 KiB but 677 bytes over 150,000. Getting there: derived structs instead of `serde_json::Value` (-30 kB), one shared input struct for grade and probe (-3 kB), numbers read through `serde_json` instead of `str::parse` (-13 kB), and serde parse errors reported as line and column instead of serde's message (-3.5 kB). Dropping the probe would save another 9 kB.
- `libm` is added as a dependency (pure Rust, no imports), so host tests and the wasm compute the same bits.
- The crate is `cdylib` + `rlib` with `cfg_attr(not(test), no_std)` like `language-lab-grader`, because `mcq-grader` has no tests.
- Like `mcq-grader`, the wasm embeds the builder's cargo registry paths in panic-location strings, so byte-identical rebuilds need the same `CARGO_HOME` path.
- In a worktree nested inside the main checkout, cargo walks up to the parent workspace and refuses to build; build from a copy of the crate outside it.
