# Chart Maker

Type a function of `x` and see its graph. Each Chart Maker element is either
an explorer or a match-the-graph challenge.

| Mode | What you do |
|---|---|
| **Explorer** | Edit the functions and the graph redraws as you type. **Normal** is one function with a calculator keypad. **Scientific** adds up to four functions, radians or degrees, axis ranges and a value table. Drag and pinch to move around the graph; **Reset** returns to the lesson's view. |
| **Match the graph** | A target graph is drawn beside yours. Change your function until the two lie on top of each other, then choose **Check my function**. The built-in grader decides; any function with the same graph passes. |

An expression that does not parse keeps the last good graph on screen and
shows what is missing under the field. Chart Maker remembers each learner's
last mode for each activity, unless the author locks it.

## Expressions

- Numbers, `x`, `+ − × ÷ ^`, brackets and unary minus. Keyboard spellings
  (`* / - pi sqrt`) and display symbols (`× ÷ − π √`) both work.
- Implicit products: `2x`, `2sin(x)`, `(x+1)(x−1)`. They bind like `×`, so
  `1/2x` is (1/2)·x.
- `-x^2` is −(x²). `^` is right-associative, so `2^3^2` is 512.
- Functions: `sin cos tan asin acos atan ln log exp sqrt abs` (with brackets)
  and `root(n, x)`. `log` is base 10. `√` takes the operand right after it.
- `n!` is the factorial, with the gamma function between whole numbers.
- Constants `π` (or `pi`) and `e`. There is no exponent notation: `2e3` is
  2·e·3.
- In degrees, `sin cos tan` take degrees and `asin acos atan` return them.

The parser is [`ui/expr.js`](ui/expr.js). The grader's Rust port must agree
with it on every case in [`expr-vectors.json`](expr-vectors.json).

## For course authors

Open the element in the composer to use the editor: starting functions,
axis ranges, angle unit, mode lock and the challenge target, previewed on
the chart as you type. A field that does not parse, or a range with only
one end or with min ≥ max, shows its message and is not saved.

The stored configuration is public and is also the grader's `content`.
Every field is optional:

```json
{ "functions": ["sin(x)"], "x_min": -7, "x_max": 7, "y_min": -2, "y_max": 4,
  "angle": "rad", "mode_lock": "normal", "target": "2sin(x)+1" }
```

- `functions`: up to four starting expressions, or one with a `target`.
- `x_min`/`x_max` and `y_min`/`y_max` come in pairs. Without an x pair the
  chart and the grader use −10 to 10.
- `angle`: `"rad"` (default) or `"deg"`.
- `mode_lock`: `"normal"` hides the Normal/Scientific switch.
- `target`: makes the element a challenge. The learner gets one function and
  cannot change the angle unit, because the challenge is graded in the
  author's unit.

A challenge submits `{ "expression": "..." }` with
`{ activity: 'match_graph' }`. The grader samples both functions across the
lesson's x range and scores 1 when they match everywhere, 0 otherwise. See
the [grader README](../chart-maker-grader/README.md) for the sampling rule
and tolerance.

Chart Maker has no skill tag, so a passing grade issues no credential until
the taxonomy has a skill for functions and graphs.

## Permissions

None. Chart Maker uses no camera, microphone or network, and installs when a
course that uses it is enrolled in or one of its elements is opened.
