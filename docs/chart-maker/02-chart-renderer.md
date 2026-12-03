# 02 Chart renderer

Triage: ready-for-agent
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

- [ ] vitest: tick step choice, discontinuity splitting, auto-framing of sin(x) and x², nearest-point lookup.
- [ ] Screenshot check (Playwright WebKit) light/dark at 390 and 1280 px in the ticket notes.
