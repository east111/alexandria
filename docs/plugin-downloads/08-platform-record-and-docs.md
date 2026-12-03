# 08 Platform test record and PR 1 docs

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 01, 02, 03, 04, 05, 06, 07

Spec: Decisions 1, 2.

## What to build

- Add a platform test record to `docs/plugins.md`: one row per built-in, one column per platform, each cell the date and kind of test (device, emulator, browser engine) or "not tested". Record what exists now honestly.
- Run Music Reviews and Music Instrument Trainer on the iOS Simulator and Android Emulator (permission prompt, layout, recording start). Record the results.
- Doc edits approved by the owner: `docs/plugins.md` (scope, install on use, built-ins table, 3D Model Explorer and Workout Assist rows, remove "profile setup installs the editors"), `demo-world/content/README.md`, plugin READMEs, the stale `music-reviews/screenshots/timeline.svg`, the `PluginScope` doc comment in `domain/plugin.rs`, and `src-tauri/src/AGENTS.md` (release builds no longer install plugins).

## Acceptance criteria

- [x] `scripts/check-docs.sh` passes.
- [x] Platform record present; no cell claims a test that did not happen.
- [x] Emulator results for both Music plugins in the ticket notes.

## Pointers

`docs/plugins.md`, `demo-world/content/README.md`, `plugins/builtin/*/README.md`, `src-tauri/src/domain/plugin.rs`, `src-tauri/src/AGENTS.md`.

## Notes

2026-12-03: from the port onto main, also fix: `docs/plugins.md:76` (only MCQ installs at startup; every built-in is announced to the catalog; others install on enrolment or first use), rows for `model-explorer` and `language-lab` in the built-ins table, and the demo-world README sentence saying profile setup imports the bundled plugins. Language Lab's settings (speech-pack download) appear only once it is installed; say so in its README.

2026-12-03 (done):

- Docs: `docs/plugins.md` gains a "Scope and install on use" section, an updated `builtins` and `catalog` row (MCQ only at startup, refresh only on a new build, stale built-in catalog rows deleted), `model-explorer` and `language-lab` rows, the Workout Assist mirroring note, and the platform test record. Also edited: `demo-world/content/README.md`, the `editors` and Language Lab READMEs (Language Lab's settings appear once it is installed), the `PluginScope` doc comments, `src-tauri/src/AGENTS.md`, and `docs/building.md`. The stale `music-reviews/screenshots/timeline.svg` is replaced by `timeline.webp`, a WebKit capture of the current screen (14 kB; `builtins.rs` and the README point at it).
- iOS Simulator (iPhone 17, iOS 26.4, debug build without tutoring video, fresh profile): Settings → Plugins listed only MCQ. Music Instrument Trainer: picking it in a new lesson showed "downloads when you save the lesson (9 kB)"; Save installed it. In the player it loaded in the app theme, the in-app microphone consent dialog appeared, and after "Allow this session" the meter read the simulated microphone. Music Reviews (Plugins Showcase, seeded from Settings → Developer, which installs the course's plugins): the layout fits the phone, the consent dialog appeared, and Start began listening ("Hearing E3", pitch dot on the track). Settings → Plugins then listed 12.
- Screenshots (session scratchpad, `shots/08/`): `ios-plugins-before.png`, `ios-trainer-pick-before-save.png`, `ios-trainer-after-save.png`, `ios-trainer-loaded.png`, `ios-trainer-consent.png`, `ios-trainer-recording.png`, `ios-reviews-loaded.png`, `ios-reviews-consent.png`, `ios-reviews-recording.png`, `ios-plugins-after.png`.
- Android: not tested; no Android emulator is available on this machine.
- Deviations and findings: Music Instrument Trainer is in no example course, so it was tested in a lesson authored on the device. No iOS system microphone prompt appeared on the simulator, also after resetting the permission; check on a real iPhone. After the in-app consent the plugin frame reloads, so the learner taps Enable microphone or Start a second time. Found on the phone, not fixed: below 640 px there is no learner/instructor switch (the simulator was rotated to landscape to switch), Home's "Create course" opens a missing `/instructor/courses/new` route, My courses has no entry point below the sidebar breakpoint, and in instructor mode the top bar overflows (search and notifications overlap, the avatar is clipped). The record leaves out a 2026-07 Android IRL Review fix whose device kind is not recorded, and the Music Reviews WebKit capture, which only rendered the page.

