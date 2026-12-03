# 07 Workout Assist mirrors the learner only

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: none

Spec: Decision 19.

## What to build

- Only the learner's camera view is mirrored. The coach recording plays as recorded, so text in it reads correctly.
- Pose comparison treats the learner as following a mirror: compare the learner's pose with the coach pose flipped left-right (swap left/right keypoints and mirror x).
- Cues still name the learner's own limb.

## Acceptance criteria

- [x] Unit test in `motion.test.js`: a learner raising their left arm matches a coach raising their right arm; the same arm does not.
- [x] Unit test: cue for a wrong arm names the learner's side.
- [x] Coach video element has no mirror transform; learner view has one.

## Pointers

`plugins/builtin/workout-assist/ui/motion.js`, `ui/app.js`, `ui/motion.test.js`.

## Notes

2026-12-03: `compare` in `motion.js` now matches the learner against the coach's mirror image (left/right keypoints swapped, x flipped across the 0–1000 square). `follow` and the cues pick this up unchanged, and limbs keep the learner's names. In `style.css` only the `#you` video and canvas get `scaleX(-1)`; the coach clip and skeleton play as recorded. `app.js` needed no change. Tests: two new cases in `motion.test.js`, plus a new `view.test.js` that loads `index.html` and `style.css` into jsdom and checks the computed transforms. One deviation: the third criterion is tested in that new jsdom file, not in `motion.test.js`. `manifest.json` is unchanged.
