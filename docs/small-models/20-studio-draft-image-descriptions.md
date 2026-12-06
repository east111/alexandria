# Studio drafts: image descriptions

Triage: done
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

- [x] Command-boundary tests (stub connection): one request per image asked for; a malformed reply leaves the lesson untouched; a kept description is stored as the image's text alternative and survives course export and import.
- [x] Payload pin test: only the chosen image and its nearby text are sent.
- [x] Under 13 no hosted request is made; during an attempt the request is refused.
- [x] Desktop UI suite: the destination and image list before sending; the review panel for descriptions; light and dark, desktop and phone width. New strings go into all nine locale catalogues.
- [x] fmt, clippy, `cargo test`, `vue-tsc -b --noEmit` pass.

## Pointers

- Ticket 18's draft path; `crates/alexandria-ai/src/model.rs` (message content).

## Notes

- 2026-12-05: ticket written with the spec.
- 2026-12-06 — `ea6e1b09`, `97d8693a`. The author selects one embedded PNG or JPEG in a saved HTML or Markdown lesson. Preparing the draft shows the actual re-encoded pixels, nearby text, model and endpoint. Sending is a separate action. A connection must be marked as accepting images in Studio settings. Age, guardian, assessment and connection checks run again before sending.
- Each request carries one metadata-free PNG and bounded adjacent text. External image addresses are never resolved. A second submission of the same in-flight draft is refused. Keep and Edit write the description as the image’s HTML `alt` attribute. An approved Markdown image becomes an HTML image so the learner’s existing lesson player reads its alternative text. Undo uses the stored lesson snapshot.
- The payload and adapter fixtures pin the selected pixels and fields, reject an unsupported source, and cover mixed HTML/Markdown where adjacent text contains another encoded image. Local command tests cover text-only models, malformed replies, both age and attempt gates, and separate requests for two images. A signed course was published to the fixture content store, imported into a second profile, and its lesson resolved with the kept alternative text.
- All 264 `alexandria-ai` and `alexandria-studio` tests passed with `cargo test --offline -p alexandria-ai -p alexandria-studio`. The app’s `studio_drafts`, `kept_image_alt` and `an_image_draft_has_one_request` tests passed. All 32 cases in `studio-draft-review.spec.ts` passed across Chromium and WebKit at 1280, 390 and 360 pixels in both themes. Two WebKit localhost navigation failures passed on rerun. All 1,223 Vitest tests passed with a 30-second timeout. No external inference was used.
- Ticket 01’s task table has not landed. Its image-description row should name the local or cheap tier, the author’s connection, and the fields `image` and `nearby_text`.
- Verification passed with `cargo fmt --check`, `cargo clippy --locked --offline --workspace --all-targets --no-default-features --features personhood-lab,dev-seeding -- -D warnings`, `npx vue-tsc -b --noEmit`, `npm run check:tauri-commands`, both i18n checks and `bash scripts/check-docs.sh`. The no-video Clippy configuration avoids the stale bundled media build path in the pre-seeded workspace target.
