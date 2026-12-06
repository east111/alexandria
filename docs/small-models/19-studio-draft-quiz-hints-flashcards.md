# Studio drafts: quiz, hint ladder and flashcards

Triage: done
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

- [x] Command-boundary tests: for each kind, a valid reply becomes reviewable content; a reply with the wrong shape (a quiz with no questions, a ladder without exactly three steps, an empty card) is discarded and the lesson is untouched.
- [x] A kept quiz question is graded by the existing grader the same as a hand-written one; a kept hint ladder is served one step at a time to a learner with no connection.
- [x] Publishing refuses a course with any unreviewed draft of these kinds.
- [x] Desktop UI suite: each kind in the review panel, light and dark, desktop and phone width. New strings go into all nine locale catalogues.
- [x] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` pass.

## Pointers

- `crates/alexandria-studio/src/store.rs` (`validate_output`, which already checks quiz and essay proposals).

## Notes

- 2026-12-05: ticket written with the spec.
- 2026-12-06: Implemented quiz, three-step hint ladder and flashcard drafts in `35da78d5`. All three use the Studio connection, attempt and age checks, local schema validation and revision-checked review actions. Keeping a quiz inserts an ordinary quiz after the lesson. Keeping a ladder attaches it to the selected practice question. Keeping flashcards appends tap-to-reveal cards to the lesson.
- `9c35218b` preserves the summary setup, payload, labels and existing reviews. The panel retains author edits after approval. Asking for the same kept quiz returns that quiz with its Undo action. Published courses reference approved practice questions and flashcards by content hash. A hint ladder on a hand-written quiz includes the selected question, its self-check answer and hints in the release. Other questions and author-only metadata stay in the draft course.
- `59299179` exercises quiz insertion and Undo beside the existing lesson, exam and hand-written quiz. The publication test opens the signed course and reads its practice and flashcard blobs after clearing the author's content key.
- `d0a495ec` renders the flashcard heading in the learner's HTML reader. `1bf70dda` checks that each kind blocks publishing and that the course publishes once every draft has been reviewed. Integration tip `aeddc972` was merged in `4348c2dc`.
- Rust checks passed: `cargo fmt --all --check`, `cargo clippy --workspace --no-default-features --all-targets --features personhood-lab,dev-seeding -- -D warnings`, `cargo test -p alexandria-node --lib --features personhood-lab,dev-seeding -- studio_drafts:: packages_in_courses:: published_text_release --test-threads=2` (24 tests), and `cargo test -p alexandria-studio -p alexandria-ai -- --test-threads=2` (263 tests). The local checks used the non-video feature set.
- Frontend checks passed: `npx vue-tsc -b --noEmit`, `npm run check:tauri-commands`, `npm run i18n:parity`, `npm run i18n:no-raw-text`, and `npm test -- --maxWorkers=2` (1,226 tests). The learner quiz suite also passed on its own after the final hint-display change.
- `DESKTOP_UI_PORT=5719 npm run test:desktop-ui -- tests/desktop-ui/studio-draft-review.spec.ts tests/desktop-ui/course-editor-package.spec.ts --workers=2` passed all 44 cases in Chromium and WebKit, covering keyboard review and the light/dark layouts at widths of 1280, 390 and 360 pixels.
