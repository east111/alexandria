# 11 Consent carries across versions; first-party publisher

Triage: ready-for-agent
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 09

Spec: Decisions 6, 14.

## What to build

- Camera and microphone consent recorded for a plugin carries to a newer version that requests no new capability. A version adding a capability asks again for that capability only.
- The built-in publisher DID is listed in the network profile's trust roots; built-ins are recognised as first-party through it, not through a hard-coded check.

## Acceptance criteria

- [ ] Test: consent survives a version bump with the same capabilities; a new capability is asked for.
- [ ] Test: a manifest from the first-party DID is first-party; another DID is not.
- [ ] fmt, clippy pass.

## Pointers

Consent storage in `src-tauri/src/commands/plugins.rs` (`plugin_set_media_grants`), `src-tauri/resources/networks/preprod.json`, `src-tauri/src/network_profile.rs`.
