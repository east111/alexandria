# The profile field, its validation and the app's bootstrap

Triage: done
Type: task
Repos: alexandria
Part of: docs/relay-transport-hint-spec.md

Spec: Profile field; App; Testing Decisions → App.

## What to build

- `RelayProfile` gains `transports`: a required, non-empty list of unique values from `tcp` and `quic` that must include `tcp`. `NetworkProfile::validate` refuses an empty list, an unknown value, a repeated value, a list without `tcp`, and a missing field (the parser already denies unknown fields; add the new one).
- The bundled profile gives each relay its transports (the Fly relays: `tcp` alone, since they run with QUIC off) and advances `profile_revision` by one. `schema_version` stays.
- Bootstrap builds TCP addresses for every built-in relay's DNS name and fallback IPs as today, and QUIC addresses only for relays whose entry lists `quic`.
- Circuit listen and dial addresses and extra relays are unchanged.
- Propose the doc edit to network-profiles.md's schema table (the field and its rules) and wait for the owner's go-ahead; do not copy profile values into it.

## Acceptance criteria

- [x] Network profile tests: each refusal above, and the embedded profile parses with every relay listing `tcp`.
- [x] Discovery tests: no QUIC bootstrap address for a relay listing only `tcp`; QUIC on the DNS name and every fallback IP for a relay listing `quic` (from a test profile); expectations derived from the profile, not copied hostnames or counts. The existing `bootstrap_peers_returns_all_relay_addrs` test, which hard-codes eight addresses and the relay hostnames, is replaced.
- [x] Any bundled-resource digest or test that pins the profile's bytes or revision is updated.
- [x] fmt, clippy, the network profile and discovery tests, and `cargo check` for iOS with `--features tutoring-video-ios` pass.

## Pointers

- `src-tauri/src/network_profile.rs` (`RelayProfile`, `validate`), `src-tauri/resources/networks/preprod.json`.
- `src-tauri/src/p2p/discovery.rs` (`bootstrap_peers`, `built_in_relays`; the extra-relay helpers stay as they are).
- network-profiles.md, "Updating a profile", lists the checks a profile change needs.

## Notes

- 2026-12-04: ticket written with the spec. Merge it only as part of the coordinated deployment in ticket 04: the relay and monitoring changes (tickets 02 and 03) are released first.
- 2026-12-04: Built. `RelayProfile` has a required `transports: Vec<RelayTransport>` (`tcp`, `quic`, lowercase); `NetworkProfile::validate` refuses an empty list, a repeated value and a list without `tcp`, and the decoder refuses a missing field, an unknown value, `null` and a non-list, so all of them fail setup. `bootstrap_peers` now calls `built_in_bootstrap_addrs`, which builds TCP on the DNS name and every fallback IP and QUIC on the same hosts only for entries listing `quic`; circuit and extra-relay addresses are untouched. The bundled profile lists `tcp` alone for both relays and is at revision 6; `schema_version` and protocol IDs are unchanged. Nothing pins the profile's bytes or revision (the bootstrap-registry digest is of another file); monitoring's copy is refreshed in ticket 03.
  - Tests: red first (13 compile errors: no `RelayTransport`, `serves`, `transports` or `built_in_bootstrap_addrs`), then green. New: `embedded_relays_list_tcp`, `relay_transports_accept_tcp_alone_or_with_quic`, `relay_transports_refuse_a_missing_field_or_an_unknown_value`, `relay_transports_refuse_an_empty_repeated_or_tcp_less_list`, `bootstrap_peers_follow_each_built_in_relays_transports` (replaces `bootstrap_peers_returns_all_relay_addrs`; expectations built from the embedded entries) and `bootstrap_dials_quic_only_to_relays_that_list_it` (a test profile with the first relay serving QUIC).
  - Checks: `cargo fmt --all -- --check`; `cargo clippy -p alexandria-node -p alexandria -p alexandria-verify-wasm --all-targets --features alexandria-node/personhood-lab,alexandria-node/dev-seeding -- -D warnings` (the workspace-wide run needs ffmpeg for the `live` crate's default video feature, which Homebrew ffmpeg 9.1 breaks locally; CI covers it); `cargo test` of those crates (2,434 library tests pass; `e2e_vc`'s `blob_survives_origin_offline_via_pinner` timed out once on a loaded machine and passed on rerun, and touches no profile code); `cargo check -p alexandria-node --target aarch64-apple-ios --features tutoring-video-ios,dev-seeding`. All pass.
  - Commit: a82fea90.
  - Proposed, not made: network-profiles.md schema table gains a `transports` row (at least one of `tcp`/`quic`, unique, `tcp` required; bootstrap dials QUIC only to relays listing it), and its `profile_revision` cell moves to revision 6. The other discovery tests still hard-code the relay hostnames and a count of two; they could derive both from the profile the same way.
