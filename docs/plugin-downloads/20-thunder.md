# 20 Thunder pose model replaces Lightning

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 15

Spec: Decision 20.

## What to build

- Swap Workout Assist's MoveNet Lightning model for Thunder as one file. Keep the frame loop budget; report fps on desktop.
- Owner checks fps on a real phone; revert to Lightning if under about 15 fps. HITL for that check.

## Acceptance criteria

- [ ] Workout Assist tests pass with Thunder.
- [ ] Desktop fps measured in the notes.
- [ ] Owner phone fps noted.

## Pointers

`plugins/builtin/workout-assist/build/`, `ui/vendor/movenet.js`.
