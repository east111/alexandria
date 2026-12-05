# Studio drafts: image descriptions

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: docs/small-models-spec.md
Blocked by: docs/small-models/18-studio-draft-summary.md

Spec: (d) Studio drafts → Kinds (image descriptions), When and with what, Review, Result; Shared → What may leave; User Stories 32, 35, 36, 38.

## What to build

- The author can ask for a draft description of each image in a lesson. The request sends the image and the nearby lesson text to the author's own connection; before a hosted call the author sees the destination and which images will be sent.
- A connection whose model cannot take images says so before any request, rather than failing after one.
- Drafts go through ticket 18's review with the machine-made label. A kept description becomes the image's text alternative, read by screen readers and carried with the course.
- The image-description payload has one building function with a test pinning its fields (the image, the nearby text, nothing else). Add its row to the task table (ticket 01) if it has merged.

## Acceptance criteria

- [ ] Command-boundary tests (stub connection): one request per image asked for; a malformed reply leaves the lesson untouched; a kept description is stored as the image's text alternative and survives course export and import.
- [ ] Payload pin test: only the chosen image and its nearby text are sent.
- [ ] Under 13 no hosted request is made; during an attempt the request is refused.
- [ ] Desktop UI suite: the destination and image list before sending; the review panel for descriptions; light and dark, desktop and phone width. New strings go into all nine locale catalogues.
- [ ] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` pass.

## Pointers

- Ticket 18's draft path; `crates/alexandria-ai/src/model.rs` (message content).

## Notes

- 2026-12-05: ticket written with the spec.
