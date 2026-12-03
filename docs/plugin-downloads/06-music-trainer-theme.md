# 06 Music Instrument Trainer follows the app theme

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: none

Spec: Decision 1.

## What to build

- The plugin ignores the app theme; its "Enable microphone" button is near invisible in light mode. Use the host theme variables the other built-ins use.
- Check light and dark, phone and desktop widths, WebKit.

## Acceptance criteria

- [ ] Screenshots light/dark × phone/desktop attached to the ticket notes (scratch, not committed).
- [ ] The button meets 4.5:1 contrast in both themes.

## Pointers

`plugins/builtin/music-trainer/ui/`, theme handling in `plugins/builtin/music-reviews/ui/` or the editors for reference.
