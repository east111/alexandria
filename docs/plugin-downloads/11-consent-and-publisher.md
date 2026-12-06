# 11 Consent carries across versions; first-party publisher

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/plugin-downloads-spec.md
Blocked by: 09

Spec: Decisions 6, 14.

## What to build

- Camera and microphone consent recorded for a plugin carries to a newer version that requests no new capability. A version adding a capability asks again for that capability only.
- The built-in publisher DID is listed in the network profile's trust roots; built-ins are recognised as first-party through it, not through a hard-coded check.

## Acceptance criteria

- [x] Test: consent survives a version bump with the same capabilities; a new capability is asked for.
- [x] Test: a manifest from the first-party DID is first-party; another DID is not.
- [x] fmt, clippy pass.

## Pointers

Consent storage in `src-tauri/src/commands/plugins.rs` (`plugin_set_media_grants`), `src-tauri/resources/networks/preprod.json`, `src-tauri/src/network_profile.rs`.

## Notes

2026-12-03 (done):

- Consent across versions: `plugin_permissions` is keyed by `(plugin_id, capability)` and survives upgrading/uninstalling an older version while a newer version stays installed. `PluginHost.vue` scopes `grantedCapabilities` to the mounted manifest's declared `capabilities` and refuses undeclared capability requests without prompting, so carried camera/microphone grants apply to newer versions that declare them while any newly added capability triggers a prompt for that capability alone.
- First-party publisher trust root: added `first_party_plugin_publishers` (validated non-empty unique `did:key` list) to `NetworkProfile` (`src-tauri/src/network_profile.rs`) and `src-tauri/resources/networks/preprod.json` (`profile_revision` bumped to 4). Added `src-tauri/src/plugins/publisher.rs` (`is_first_party` / `is_first_party_on`), derived `PluginCatalogEntry.first_party` on read in `plugins/catalog.rs` (and `src/types/index.ts`), switched `Browse.vue` grouping and `commands/identity.rs` `"Alexandria"` display-name resolution to use `is_first_party` rather than `source = 'builtin'`.
- Updated `docs/network-profiles.md`, `docs/plugins.md`, and `docs/multi-user-profiles.md`.
- Tests: `camera_consent_survives_a_version_bump_and_the_old_version_leaving` (`registry.rs`), `a_manifest_from_the_first_party_did_is_first_party_and_another_did_is_not` and `every_built_in_plugin_is_first_party` (`publisher.rs`), `first_party_publishers_must_be_unique_did_keys` (`network_profile.rs`), `an_entry_is_first_party_by_its_publisher_not_its_source` (`catalog.rs`), `a_first_party_publisher_is_named_alexandria_with_no_plugin_installed` (`commands/identity.rs`), and the `PluginHost.test.ts` capability carryover/undeclared tests. Checks passed: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test --lib` (2333 passed), `vue-tsc -b --noEmit`, `vitest run` (960 passed), `check:tauri-commands`, `check-docs.sh`.
