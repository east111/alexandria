# 05 Authoring, manifest and showcase lesson

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/chart-maker-spec.md
Blocked by: 03, 04

## What to build

- `manifest.json`: `"scope": "course"`, all five platforms, kinds interactive + graded, authoring editor, the grader CID.
- Author editor: starting functions, axis ranges, challenge target (with live preview), mode lock.
- Register in `src-tauri/src/plugins/builtins.rs` like the other built-ins (the existing tests for scope and platforms must pass).
- Add an explorer lesson and a match-the-graph lesson to the showcase course in `demo-world/content`.

## Acceptance criteria

- [x] Rust tests: the builtin tests pass with Chart Maker included; grading a correct and a wrong answer through the plugin grade path.
- [x] Author editor vitest: settings round-trip into the element's config.
- [x] fmt, clippy, vue-tsc, vitest pass.

## Notes

### 2026-12-03

Built:

- `plugins/builtin/chart-maker/manifest.json`: kinds graded + interactive, `"authoring": true`, `"scope": "course"`, all five platforms, no capabilities. Plugin CID (BLAKE3 of the manifest) `0ad28711bc1d2feafab82b76f4e77146e863f424ec9580a5373e0aebee9640d2`. Grader `cid`/`blake3` `1144bfd2074e338a350b83951f2cac2ef29bb18fce350435ac3ab4dbb1c116b2`, the committed `chart_maker_grader.wasm`. A builtins test checks this against the embedded bytes, and a credential test checks that every bundled grader passes the trust check.
- `CHART_MAKER_BUNDLE` in `builtins.rs`, after Language Lab. Tests: every non-test `ui/` file is embedded; a challenge grades 1.0 for a right answer and 0.0 for a wrong one through install, `load_grader` and the Wasmtime runtime, in radians and degrees.
- `ui/config.js` (`readConfig`, `writeConfig`, `viewOptions`) is the one reader of the stored config, used by the screens and the editor. `ui/author.js` is the editor: author mode hides the learner's header and controls and shows a settings form beside the chart, which previews the starting functions, the target and the ranges as the author types. Each valid edit is sent as `author_config`. An expression that does not parse, or a range with one end, non-numbers or min ≥ max, shows its message under the field and is not sent. `author.test.js` has 11 vitest cases, including the round trip.
- Showcase: chapter `ch_plugin_demo_chart` with `el_plugin_demo_chart_explore` (sin and cos) and `el_plugin_demo_chart_match` (target `2sin(x)+1` on −7 to 7, Normal only, starting from `sin(x)`). Showcase element count 10 → 12. The dev seed lists `plugin:chart-maker` as a dependency of the course.

Final stored config (every field optional), the same object the grader reads as `content`:

```json
{ "functions": ["sin(x)"], "x_min": -7, "x_max": 7, "y_min": -2, "y_max": 4,
  "angle": "rad", "mode_lock": "normal", "target": "2sin(x)+1" }
```

- `functions`: non-empty expressions, up to four, or one with a `target`. `x_min`/`x_max` and `y_min`/`y_max` are written in pairs or not at all. A y pair alone shows x from −10 to 10, the grader's default range. `angle` is always written. `mode_lock` and `target` are written only when set. Ticket 03's `x_range`/`y_range` arrays are replaced by the flat pairs.
- Submission: `alex.submit({ expression }, { activity: 'match_graph' })`. The angle unit and range come from the lesson, not the learner.

Deviations:

- `manifest::validate` refused visual authoring for any plugin with a grader. It now requires only the interactive kind. Authored config is published by hash, so `PluginHost` refuses an `author_config` with a top-level `grader_private`. `docs/plugins.md` still says authoring needs an interactive-only plugin with no grader; ticket 06 should update it.
- `PluginHost` graded with `content_inline` only, so a learner of a published course (config by hash, no inline copy) would send `{}`. It now falls back to the published configuration.
- The challenge has no skill tag: the taxonomy has no functions-and-graphs skill. A passing grade therefore issues no credential until such a skill exists.
- No icon or README yet. The README is ticket 06.
- Screenshots (WebKit, scale 2, in the session scratchpad, not committed): `cm05-author-{challenge,explorer}-{390,1280}-{light,dark}.png`. The explorer shots show a parse error under a function.
