# 21 Community plugins declare every platform

Triage: ready-for-agent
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

- [ ] Test: a four-platform community manifest is refused; a five-platform one installs.
- [ ] fmt, clippy pass.

## Pointers

`src-tauri/src/plugins/registry.rs` (`install_from_directory` ~430), `src-tauri/src/plugins/manifest.rs`.
