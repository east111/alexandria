# Chart Maker: plot a function, or find the function for a graph

Status: draft
Updated: 2026-12-03
Triage: ready-for-agent
Repos: alexandria
Blocked by: alexandria/docs/plugin-downloads/08-platform-record-and-docs.md

A built-in plugin where a learner types a function and sees its chart, with a calculator-style Normal mode and a Scientific mode. As a graded activity, the author shows a target graph and the learner types a function that draws it. Background: [plugins.md](plugins.md), [plugin-downloads-spec.md](plugin-downloads-spec.md).

## Decisions

Settled with the owner on 2026-12-03.

1. Two activity uses: an explorer (plot freely) and a graded challenge (match the author's target graph). The challenge is graded by comparing the two functions at sample points; it earns credentials.
2. Authors get a visual editor: starting functions, axis ranges, the challenge target, and an optional mode lock (Normal only). The learner's last-used mode is remembered.
3. Course-scoped (installs on use), all five platforms, no third-party libraries: own expression parser and canvas chart. Screen under 100 kB. The grader is a small WebAssembly module embedded in the app, like MCQ's.
4. Both modes plot y = f(x) only. Scientific adds inverse trig, ln, log, eˣ, 10ˣ, |x|, n!, xʸ, ʸ√x, e; up to four functions; degrees or radians; axis ranges; a value table. Polar and parametric are later.
5. The chart redraws as the learner types. No Plot key; Normal mode's freed slot holds `xʸ`. An incomplete expression keeps the last good graph and says what is missing.
6. Gestures move the chart (drag, pinch, wheel); tapping reads a point; Reset returns to the default view. No zoom or pan buttons.
7. Lands as its own pull request stacked on the plugin storage-on-use work (PR 1 of the plugin downloads spec).

## UI

Mocks signed off on 2026-12-03 (phone and desktop, light and dark). Normal mode: chart, one function field, calculator keypad. Scientific mode: chart, up to four coloured function rows with remove buttons, "Add function", chips for radians/degrees, axis ranges and table, larger keypad. Desktop puts the chart on the left and controls on the right; typing works without the keypad.

## Tickets

- [01 Expression language](chart-maker/01-expression-language.md)
- [02 Chart renderer](chart-maker/02-chart-renderer.md)
- [03 Normal and Scientific screens](chart-maker/03-screens.md)
- [04 Match-the-graph grader](chart-maker/04-grader.md)
- [05 Authoring, manifest and showcase lesson](chart-maker/05-authoring-and-bundle.md)
- [06 Docs](chart-maker/06-docs.md)
