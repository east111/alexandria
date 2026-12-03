# 19 Sharing plugin files with peers

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 14

Spec: Decision 15.

## What to build

- Devices holding plugin files announce and serve them like course content. Phones serve only on Wi-Fi.

## Acceptance criteria

- [ ] Test: a stored plugin file is announced to the provider index; serving is off on a metered phone connection.
- [ ] fmt, clippy pass.

## Pointers

`src-tauri/src/content_store/`, `src-tauri/src/p2p/discovery.rs`.
