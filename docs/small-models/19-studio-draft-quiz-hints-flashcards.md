# Studio drafts: quiz, hint ladder and flashcards

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/18-studio-draft-summary.md

Spec: (d) Studio drafts → Kinds, Structured output, Review, Result; Shared → Provenance label; User Stories 29, 30, 31, 38.

## What to build

- Three more kinds on ticket 18's path: a draft quiz for the lesson, a three-step hint ladder for a practice item, and flashcards. Each has its own output schema, validated locally, and goes through the same review with the machine-made label.
- Kept quiz questions are stored exactly as a hand-written quiz is, so they grade the same way. Hints attach to their practice item and show to learners one step at a time. Flashcards become course content.
- Kept content travels with the course and works offline with no key.

## Acceptance criteria

- [ ] Command-boundary tests: for each kind, a valid reply becomes reviewable content; a reply with the wrong shape (a quiz with no questions, a ladder without exactly three steps, an empty card) is discarded and the lesson is untouched.
- [ ] A kept quiz question is graded by the existing grader the same as a hand-written one; a kept hint ladder is served one step at a time to a learner with no connection.
- [ ] Publishing refuses a course with any unreviewed draft of these kinds.
- [ ] Desktop UI suite: each kind in the review panel, light and dark, desktop and phone width. New strings go into all nine locale catalogues.
- [ ] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` pass.

## Pointers

- `crates/alexandria-studio/src/store.rs` (`validate_output`, which already checks quiz and essay proposals).

## Notes

- 2026-12-05: ticket written with the spec.
