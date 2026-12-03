# 01 Expression language

Triage: ready-for-agent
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

- [ ] vitest: every vector in the shared file passes.
- [ ] Tests for implicit multiplication, precedence (`-x^2` = −(x²), `2^3^2` = 512), degrees vs radians, error messages.
- [ ] No dependency added.
