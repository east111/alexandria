# 01 Expression language

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/chart-maker-spec.md
Blocked by: none

## What to build

- A JavaScript parser and evaluator for y = f(x) in `plugins/builtin/chart-maker/ui/expr.js`: numbers, `x`, `+ − × ÷ ^`, unary minus, implicit multiplication (`2x`, `2sin(x)`, `(x+1)(x−1)`), functions sin cos tan asin acos atan ln log exp sqrt root(n, x) abs, factorial (`n!`, gamma for non-integers), constants π e, degrees or radians for trig.
- Accept both the display symbols (× ÷ − π √) and keyboard ASCII (* / - pi sqrt).
- Errors name what is missing ("close the bracket", "a number or x after +") and where.
- A shared vector file `plugins/builtin/chart-maker/expr-vectors.json` (expression, x, expected value or error) that the grader (04) also tests against.

## Acceptance criteria

- [x] vitest: every vector in the shared file passes.
- [x] Tests for implicit multiplication, precedence (`-x^2` = −(x²), `2^3^2` = 512), degrees vs radians, error messages.
- [x] No dependency added.

## Notes

2026-12-03: built `plugins/builtin/chart-maker/ui/expr.js` (plain ES module, no dependencies, no Node APIs), `plugins/builtin/chart-maker/expr-vectors.json` (94 vectors: values, undefined points, errors) and `ui/expr.test.js` (102 vitest cases).

Public API of `expr.js`:

- `compile(source, { angle: 'rad' | 'deg' } = {})` returns `{ ok: true, fn }`, where `fn(x)` returns a number (NaN or ±Infinity where f is undefined), or `{ ok: false, error: { message, at } }`, where `at` is a character index into `source`.
- `evaluate(source, x, opts)` is the one-shot form: `{ ok: true, value }` or the same error.

Rules the grader (04) must match, all pinned in the vectors:

- Implicit products bind like ×: `2x^2` is 2(x²), `1/2x` is (1/2)x. Two bare numbers (`2 3`) are an error, not a product.
- `√` takes the operand right after it, so `√x^2` is (√x)². `sqrt` and other names need brackets (`sin x` is an error).
- Names are matched longest first and case-insensitively: `exp` beats `e`, `ex` is e·x, `pix` is π·x.
- `log` is base 10. `root(n, x)` keeps odd roots of negatives real; `(-8)^(1/3)` stays undefined, as in `Math.pow` and Rust's `powf`.
- `n!` is exact for whole numbers up to 170 (Infinity above), undefined at negative integers, and gamma(n + 1) between them (Lanczos, g = 7).
- Degrees convert the input of sin/cos/tan and the output of asin/acos/atan.

Deviations: none from the ticket. No `|x|` bar syntax; the keypad's |x| key should insert `abs(`. No exponent notation (`2e3` is 2·e·3). The vectors' `about` field says graders must reject every error vector but need not match its message.
