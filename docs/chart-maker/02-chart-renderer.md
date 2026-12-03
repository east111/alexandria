# 02 Chart renderer

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/chart-maker-spec.md
Blocked by: none

## What to build

- Canvas chart in `ui/chart.js`: grid, axes, tick labels with sensible steps, up to four coloured curves, crisp on high-DPI screens.
- Breaks the line at discontinuities and non-finite values (tan, 1/x, ln of negatives) instead of drawing vertical joins.
- Frames itself on the first plot; drag, pinch and wheel move and zoom; tap or click shows the point on the nearest curve; Reset returns to the default view. No zoom/pan buttons.
- Colours from the host theme variables (light and dark).

## Acceptance criteria

- [x] vitest: tick step choice, discontinuity splitting, auto-framing of sin(x) and x², nearest-point lookup.
- [x] Screenshot check (Playwright WebKit) light/dark at 390 and 1280 px in the ticket notes.

## Notes

### 2026-12-03

Built `plugins/builtin/chart-maker/ui/chart.js` (plain ES module, no dependencies) with `chart.test.js` (30 vitest cases). The pure logic sits apart from the canvas code and is tested directly.

Public API:

- `createChart(canvas, { curves, view, xRange, onPoint })` returns `{ setCurves(curves), setView(view), reset(), redraw(), destroy(), view, point }`. Curves are `(x) => number` functions; `null` marks an empty row so each row keeps its colour. Without `view`, the first `setCurves` whose curves have values frames the chart, and later edits keep that view. `setView` sets an author view and makes it the one Reset returns to. `onPoint(point | null)` fires after a tap; `point` is `{ index, x, y }` and follows its curve while the function is edited.
- Pure helpers: `tickStep`, `ticks`, `stepDecimals`, `formatTick`, `toScreen`, `toData`, `panView`, `zoomView`, `sampleCurve`, `frameFor`, `nearestPoint`, `chartColors`, plus `DEFAULT_X_RANGE` (−10 to 10) and `TAP_RADIUS` (32 px).

Behaviour:

- Lines break where a function is undefined or throws. At a large jump the interval is bisected: a pole stays tall and overshoots, but a steep continuous curve does not. Each piece follows the curve right up to the break, so it runs off the edge of the chart.
- Framing fits y to the 5–95% band of values, reaching out to the true extremes unless they lie far beyond it (so x² shows 0–100 and tan shows its shape), with 10% padding.
- Curve colours are `--theme-primary`, `--theme-error`, `--theme-success` and `--theme-warning`. The grid uses `--theme-border`, labels `--theme-muted-foreground`, and the readout `--theme-card` and `--theme-foreground`, with light/dark fallbacks outside the app. The chart redraws when the host changes `<html>` style/class, when the OS scheme changes and on resize.

Screenshots (WebKit, scale 2, in the session scratchpad, not committed): `chart-{all,sin,sq}-{390,1280}-{light,dark}.png`. `all` is sin, tan, 1/x and ln together; `sin` and `sq` show first-plot framing. Each has a tap readout at x = 2.

Deviations:

- The Reset button belongs to the screens in ticket 03, which call `chart.reset()`. The chart is only the canvas.
- A tap more than 32 px from every curve clears the readout instead of snapping to a distant curve.
