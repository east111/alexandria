# Studio drafts, first kind: summary with key terms

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md

Spec: (d) Studio drafts → When and with what, Structured output, Review, Result; Shared → Provenance label, Content-hash cache, What may leave, Age rules are unchanged, Attempt gate is unchanged; Testing Decisions → Rust tests in the app, Desktop UI suite (Studio draft review panel); User Stories 31, 33 to 38.

## What to build

The tracer bullet for author drafts, end to end with one kind.

- While editing a lesson, the author can ask for a draft summary with key terms. The request uses the author's own connection, hosted or on their own machine or network, and is made only on request; before a hosted call the author sees its destination.
- Structured output: `alexandria-ai` adapters ask the provider to enforce the draft's output schema where they can, and every reply is validated locally. A reply that fails validation is discarded and the lesson is untouched.
- The draft goes through Studio's existing review-and-apply step with Keep, Edit and Discard. Machine-made text carries a reviewed flag, the same idea as the unreviewed-translation flag on locales, shown as "Machine-made · review" until the author keeps or edits it. A course with unreviewed machine-made content cannot be published.
- Kept drafts are ordinary course content: they travel with the course and need no model on the learner's device.
- Drafts are keyed by the hash of their input plus the model, inside one profile.
- No draft request is ever made for a learner. Age rules and the attempt gate (`Surface::StudioRun`) apply as for Studio runs.
- The draft payload has one building function with a test pinning its fields. Add its row to the task table (ticket 01) if it has merged.

## Acceptance criteria

- [ ] Adapter tests: the schema is sent to providers that support enforcing it and not to the others; a reply that breaks the schema is rejected locally either way.
- [ ] Command-boundary tests (in-memory database, a stub connection): a malformed reply leaves the lesson byte-identical; Keep and Edit store the content as reviewed; Discard stores nothing; publishing refuses a course with unreviewed machine-made content; a repeated request with the same input and model reuses the stored draft.
- [ ] Under 13 no hosted draft request is made; 13 to 17 follows guardian approval; during an attempt the request is refused.
- [ ] Payload pin test for the draft request.
- [ ] Desktop UI suite (course-editor fixtures): the review panel with its machine-made label and Keep, Edit and Discard, by mouse and by keyboard, light and dark, desktop and phone width. New strings go into all nine locale catalogues.
- [ ] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit`, `npm run check:tauri-commands` pass.

## Pointers

- `crates/alexandria-studio/src/store.rs` (`apply_run`, `validate_output`), `src-tauri/src/commands/studio.rs`, `src/components/composer/StudioRunPanel.vue`; `src/locales/meta.ts` (`reviewed`).
- `crates/alexandria-ai/src/` adapters; `tests/desktop-ui/courseEditorBackend.ts`.

## Notes

- 2026-12-05: ticket written with the spec.
