# The profile field, its validation and the app's bootstrap

Triage: ready-for-agent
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

- [ ] Network profile tests: each refusal above, and the embedded profile parses with every relay listing `tcp`.
- [ ] Discovery tests: no QUIC bootstrap address for a relay listing only `tcp`; QUIC on the DNS name and every fallback IP for a relay listing `quic` (from a test profile); expectations derived from the profile, not copied hostnames or counts. The existing `bootstrap_peers_returns_all_relay_addrs` test, which hard-codes eight addresses and the relay hostnames, is replaced.
- [ ] Any bundled-resource digest or test that pins the profile's bytes or revision is updated.
- [ ] fmt, clippy, the network profile and discovery tests, and `cargo check` for iOS with `--features tutoring-video-ios` pass.

## Pointers

- `src-tauri/src/network_profile.rs` (`RelayProfile`, `validate`), `src-tauri/resources/networks/preprod.json`.
- `src-tauri/src/p2p/discovery.rs` (`bootstrap_peers`, `built_in_relays`; the extra-relay helpers stay as they are).
- network-profiles.md, "Updating a profile", lists the checks a profile change needs.

## Notes

- 2026-12-04: ticket written with the spec. Merge it only as part of the coordinated deployment in ticket 04: the relay and monitoring changes (tickets 02 and 03) are released first.
