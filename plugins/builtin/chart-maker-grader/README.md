# Chart Maker Grader

The deterministic WASM grader for Chart Maker's match-the-graph challenge.
It runs inside the host's
[`plugins/wasm_runtime`](../../../src-tauri/src/plugins/wasm_runtime.rs)
sandbox, under the same ABI v1 as the [MCQ grader](../mcq-grader/README.md),
and also exports the optional `alex_probe`.

## Envelopes

Grade input:

```json
{
  "version": "1",
  "content": { "target": "2sin(x)", "x_min": -10, "x_max": 10, "angle": "rad" },
  "submission": { "expression": "sin(x)+sin(x)" }
}
```

Only `target` is required. Any content field may sit in
`content.grader_private` instead, and wins there. `x_min`/`x_max` default to
-10/10 and `angle` (`"rad"` or `"deg"`) to radians. `target_shift: {x, y}`
moves the expected graph to `target(x - shift.x) + shift.y`; probes set it.

Output is `{"version":"1","score":1|0,"details":{...}}`. A comparison gives
`matched`, `samples` (401) and `mismatch` (`{x, expected, got}` at the first
differing point, `null` for an undefined value, or `null` on a match). Bad
input gives a score of 0 and `details.error`; an expression that does not
parse adds `field` (`target` or `expression`) and `at` (character index).

## Matching

Both functions are sampled at the 201 grid points of 200 equal intervals
across the range, plus one fixed point inside each interval placed by the
golden ratio (jitter without randomness). They match when, at every point,
both are undefined (NaN or infinite), or both are defined and
`|a - b| <= 1e-9 + 1e-6 * max(|a|, |b|)`.

## Probe

`alex_probe` takes the grade envelope plus `seed` and asks the learner to move
their graph by a whole number of units (1-3 left or right, 0-2 up or down,
picked from the seed). It skips moves that leave the learner's graph
unchanged. The expectation is the target with that `target_shift`, graded by
`alex_grade`. A `null` question declines (no usable target).

## Parser

`src/expr.rs` ports the screen's `../chart-maker/ui/expr.js`. Both run the
shared `../chart-maker/expr-vectors.json`, error messages and positions
included.

## Build

```bash
cargo test
cargo build --target wasm32-unknown-unknown --release
cp target/wasm32-unknown-unknown/release/chart_maker_grader.wasm dist/
```

`dist/` is checked in, so rebuild and commit it after any source change, and
update the grader CID in Chart Maker's manifest.

## Determinism

No clock, RNG, filesystem or network: the module has no imports. Sample
points are fixed and the maths is pure-Rust `libm`, so the wasm gives the
same bits everywhere.
