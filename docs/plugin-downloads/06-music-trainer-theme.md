# 06 Music Instrument Trainer follows the app theme

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: none

Spec: Decision 1.

## What to build

- The plugin ignores the app theme; its "Enable microphone" button is near invisible in light mode. Use the host theme variables the other built-ins use.
- Check light and dark, phone and desktop widths, WebKit.

## Acceptance criteria

- [x] Screenshots light/dark × phone/desktop attached to the ticket notes (scratch, not committed).
- [x] The button meets 4.5:1 contrast in both themes.

## Pointers

`plugins/builtin/music-trainer/ui/`, theme handling in `plugins/builtin/music-reviews/ui/` or the editors for reference.

## Notes

### 2026-12-03

- `ui/index.html` now takes every colour from the host `--theme-*` tokens (background, foreground, muted, border, primary, success), with light/dark fallbacks for standalone use, as `music-reviews` does. The old `currentColor` mixes broke whenever the OS scheme differed from the app theme. `manifest.json` is unchanged.
- `ui/theme.test.js` loads the page, applies the light and dark host tokens as `bootstrap.js` does, and checks the button and page colours plus the 4.5:1 ratio.
- WebKit (Playwright) screenshots in the session scratchpad under `shots/06/`: `trainer-{light,dark}-{390,1280}.png`, plus `trainer-light-on-dark-os-*` and `trainer-dark-on-light-os-*` for the app theme set opposite the OS.
- Enable microphone contrast: light 6.29:1 (white text on `rgb(79, 70, 229)`), dark 5.95:1 (`rgb(17, 24, 39)` text on `rgb(129, 140, 248)`), the same at both widths and under either OS scheme.
