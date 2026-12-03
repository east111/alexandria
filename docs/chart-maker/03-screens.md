# 03 Normal and Scientific screens

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/chart-maker-spec.md
Blocked by: 01, 02

## What to build

- Build the signed-off mocks: segmented Normal/Scientific switch; Normal = one function + calculator keypad (`xʸ` where the mock had Plot); Scientific = up to four functions, Add function, radians/degrees, axis ranges, value table, larger keypad.
- Live redraw as the learner types; an incomplete expression keeps the last good graph and shows the parser's message.
- Typing on a keyboard works in both modes; the keypad inserts at the cursor.
- Remember the learner's last mode per activity through the plugin host storage; obey an author's mode lock.
- Phone and desktop layouts as in the mocks; touch targets at least 44 px.

## Acceptance criteria

- [x] vitest: mode switch, live redraw on input, last-good graph on an incomplete expression, mode lock, keypad inserts at cursor.
- [x] Screenshots light/dark × phone/desktop × both modes in the ticket notes (WebKit).

## Notes

### 2026-12-03

Built the plugin page in `plugins/builtin/chart-maker/ui/`: `index.html` (entry), `style.css`, `app.js` (entry wiring) and `screen.js`, with `screen.test.js` (30 vitest cases). `mountScreen(document, { alex, createChart })` takes the bridge and the chart factory as arguments, so the tests drive the real markup with a fake `window.alex` and a recording chart. The page, `chart.js` and `expr.js` together are about 60 kB.

Host APIs used: `alex.ready([])`, `alex.onHost` for `init` (`content`, `state`, `mode`), `alex.persistState({ mode, angle })` for the remembered mode (learn mode only, so an author preview or review saves nothing) and `alex.submit` for the challenge. Colours are the host `--theme-*` tokens with light and dark fallbacks. Function dots use the chart's curve slots.

Author config read from `init.payload.content`. Every field is optional, and ticket 05's editor should write these names:

- `functions`: starting expressions, up to four. Default `['sin(x)']`, or one empty row in a challenge.
- `x_range`, `y_range`: `[min, max]`. Both set the chart's view and Reset target. `x_range` alone sets the x range the chart frames itself across.
- `angle`: `'rad'` (default) or `'deg'`.
- `mode_lock`: `'normal'` hides the switch and ignores a saved Scientific.
- `target`: the challenge expression. It is drawn in the fourth curve slot (`--theme-warning`) with a Target/Yours legend. The learner gets one function in either mode and cannot change the angle unit, because the challenge is graded in the author's unit. **Check my function** calls `alex.submit({ expression, angle }, { activity: 'match_graph' })` and reads `score` (1 matches, below 1 does not).

Behaviour: the chart redraws on every keystroke. An incomplete expression keeps the row's last good graph and shows the parser's message under the field. Keypad keys keep the field focused and insert at the cursor or over a selection. ⌫ deletes a whole `name(` at once. Typing on a physical keyboard reaches the function even when the chart or a button has focus. On touch screens the fields set `inputmode="none"`, so the system keyboard does not cover the keypad. Range fields and the table follow the chart after gestures and Reset. A tapped point is read out in the header status line as well as on the canvas.

Screenshots (WebKit, scale 2, full page, in the session scratchpad, not committed): `cm03-{normal,scientific}-{390,1280}-{light,dark}.png`, plus `cm03-challenge-390-light.png` and `cm03-challenge-1280-dark.png` showing an incomplete expression over its last good graph.

Deviations:

- No Plot key. Normal's last row is **Clear | xʸ** and Scientific's is a full-width **Clear**.
- The |x| key inserts `abs(`, eˣ `e^(`, 10ˣ `10^(`, ʸ√x `root(`, √ `√(`, x² `^2`.
- Desktop Scientific keeps the keypad below the table, which the desktop mock left out. Axis ranges and the table open from chips in both layouts.
- Small controls (Reset, chips, ✕, Add function) look as in the mocks but have a 44 px hit area. Keys, tabs and fields are 44 px or taller.
- The submission shape `{ expression, angle }` is provisional until ticket 04/05 fix the grader input.
