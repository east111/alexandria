# "None of these work" on the wire and in Cloud's store

Triage: ready-for-agent
Type: task
Repos: both
Part of: docs/interviews-visual-pass-spec.md

Spec: Implementation Decisions → Lists and the candidate's Interviews page ("None of these work"); Further Notes (steps 3 and 8 change what travels); Testing Decisions → Rust command tests, Cloud HTTP integration tests.

## What to build

One wire change that the app and Cloud make together. No screens change here: the candidate's button is ticket 10 and the console's display is ticket 13.

- **Wire.** The signed interview response (`InterviewResponse` in the app's `commands/hiring.rs` and in Cloud's `src/hiring.rs`) gains an optional decline reason with the one value "no time works". It is valid only on a decline, and a decline carrying it requires a non-empty note. The response format version (`FORMAT`) advances in both copies together; both copies keep refusing unknown fields, and an unknown reason value is refused.
- **App.** The command that answers an invitation can send a decline with this reason and its note, signed as today.
- **Cloud.** Stores the answer as declined with its reason and note (a new migration), returns both on the interview's console API, and refuses the reason without a note. An ordinary decline is stored and returned exactly as today. A new invitation is a new interview record; nothing reopens the old one.
- Merge the app and Cloud pull requests together, since both sides must speak the same format version.
- Propose matching edits to Cloud's organisations guide (the response format) and wait for the owner's go-ahead.

## Acceptance criteria

- [ ] App Rust tests: a signed "None of these work" response verifies; a response with an unknown reason, with the reason on an accept, or with the reason and no note is refused; an ordinary decline is unchanged.
- [ ] Cloud unit tests in `src/hiring.rs`: the same refusals and acceptances against Cloud's copy, and the app's signed bytes verify in Cloud (shared vector or matching fixture).
- [ ] Cloud HTTP integration tests beside `tests/hiring.rs`: a decline with the reason is stored as declined with its reason and note and is returned to the console; the same decline without a note is refused; an ordinary decline is stored and returned as before.
- [ ] App: `cargo fmt --check`, `cargo clippy -- -D warnings`, the hiring tests, `npm run check:tauri-commands` if the command signature changed, and the iOS `cargo check` with `--features tutoring-video-ios` pass.
- [ ] Cloud: `cargo fmt --check`, `cargo clippy -- -D warnings` and the HTTP integration suite against Postgres pass.
