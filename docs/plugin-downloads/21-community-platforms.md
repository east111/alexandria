# 21 Community plugins declare every platform

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 11

Spec: Decision 16.

## What to build

- Installing a community plugin whose manifest does not list all five platforms is refused with a clear message.
- The authoring tools warn before publish.
- Manifest gains an optional test record reference for store review.

## Acceptance criteria

- [x] Test: a four-platform community manifest is refused; a five-platform one installs.
- [x] fmt, clippy pass.

## Pointers

`src-tauri/src/plugins/registry.rs` (`install_from_directory` ~430), `src-tauri/src/plugins/manifest.rs`.

## Notes

### 2026-12-03

Owner decision: refusing the install is enough. The refusal names the missing platforms, and the rule is exposed through manifest validation so a future publishing tool can run the same check.

Built:

- `manifest::require_every_platform` (with `missing_platforms` and `ALL_PLATFORMS`) refuses a manifest that leaves out any of macOS, Windows, Linux, iOS or Android. The message lists what is missing, for example "its manifest leaves out: android".
- `registry::install_from_directory` runs the check right after parsing, before the signature or any file is read. Built-in bundles do not pass through it; all twelve already declare every platform.
- Manifests gain an optional `test_record` reference for store review (`PluginManifest` in Rust and TypeScript). When present it must be non-blank and at most 2,048 characters.
- Tests: a four-platform community bundle is refused naming `android`, an empty list names all five, a five-platform bundle installs and keeps its `test_record`; manifest unit test for `missing_platforms` and `test_record` bounds.

Deviations:

- No authoring tool warns before publishing; none exists yet. `require_every_platform` is the shared check for one to call.

