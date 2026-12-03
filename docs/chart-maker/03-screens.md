# 03 Normal and Scientific screens

Triage: ready-for-agent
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

- [ ] vitest: mode switch, live redraw on input, last-good graph on an incomplete expression, mode lock, keypad inserts at cursor.
- [ ] Screenshots light/dark × phone/desktop × both modes in the ticket notes (WebKit).
