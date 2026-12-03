# 07 Workout Assist mirrors the learner only

Triage: ready-for-agent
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

- [ ] Unit test in `motion.test.js`: a learner raising their left arm matches a coach raising their right arm; the same arm does not.
- [ ] Unit test: cue for a wrong arm names the learner's side.
- [ ] Coach video element has no mirror transform; learner view has one.

## Pointers

`plugins/builtin/workout-assist/ui/motion.js`, `ui/app.js`, `ui/motion.test.js`.
