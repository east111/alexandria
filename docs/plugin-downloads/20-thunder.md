# 20 Thunder pose model replaces Lightning

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 15

Spec: Decision 20.

## What to build

- Swap Workout Assist's MoveNet Lightning model for Thunder as one file. Keep the frame loop budget; report fps on desktop.
- Owner checks fps on a real phone; revert to Lightning if under about 15 fps. HITL for that check.

## Acceptance criteria

- [x] Workout Assist tests pass with Thunder.
- [x] Desktop fps measured in the notes.
- [ ] Owner phone fps noted.

## Pointers

`plugins/builtin/workout-assist/build/`, `ui/vendor/movenet.js`.

## Notes

### 2026-12-04

Built:

- `build/build.mjs` downloads MoveNet SinglePose Thunder v4 from Kaggle, checks the SHA-256 of `model.json` and its three weight shards, and bundles it as before into the one file `ui/vendor/movenet.js`. `build/inference.js` feeds Thunder's 256 × 256 input (Lightning took 192). `NOTICE.txt` names Thunder.
- The frame loop budget (`LIVE_MS`) is unchanged.
- `movenet.js` grows from 7.2 MB to 17.7 MB, so Workout Assist downloads about 18 MB: under the 20 MB mobile-data gate, and a first-party file, so the 16 MiB community per-file cap does not apply (spec Decision 9). The screen index picks up the new hash at build.

Desktop fps (Apple M4 Pro, macOS, WebGL backend, a 1280 × 720 frame, 100 timed detections after 10 warm-up, inference only):

| Engine | Lightning | Thunder |
|---|---|---|
| WebKit (Playwright) | 13.6 ms, 74 fps | 13.4 ms, 75 fps |
| Chromium (Playwright) | 10.9 ms, 92 fps | 11.8 ms, 85 fps |

Both stay far above the frame loop's sampling rate, so desktop gains Thunder's accuracy at no visible cost.

Open: the owner's phone check (about 15 fps or better keeps Thunder; below that, revert to Lightning by restoring the previous `build.mjs` hashes, URL and input size). HITL.

Fix: the plugin file server still applied the 16 MiB community cap to built-ins, so it refused the 17.7 MB `movenet.js` and the screen showed "Importing a module script failed". It now serves a built-in this binary ships without that cap, as installs already did; community plugins keep it.
