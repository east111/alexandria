# The observer reads the field

Triage: ready-for-agent
Type: task
Repos: alexandria-monitoring
Part of: docs/relay-transport-hint-spec.md

Spec: Monitoring; Testing Decisions → Monitoring.

## What to build

- The observer's profile loader reads each relay's `transports`; an absent field means `tcp` and `quic`. Other unknown fields stay ignored.
- Bootstrap addresses: TCP on each relay's DNS name and fallback IPs as today; QUIC only for relays that list it.
- The dashboard shows each infrastructure relay's listed transports, and a relay that lists only `tcp` is not shown as missing QUIC.
- Once the app change (ticket 01) merges, refresh the byte-identical profile copy in `observer/resources/networks/` in the same day; the profile drift job blocks deploys until it matches.
- Propose the edit to the architecture document's network profile section and wait for the owner's go-ahead.

## Acceptance criteria

- [ ] Loader tests: absent field means both; a relay listing only `tcp` loads with no QUIC.
- [ ] Bootstrap address tests beside `bootstrap_dials_each_relay_by_name_and_fallback_ip_over_tcp_and_quic`: no QUIC address for a relay listing only `tcp`.
- [ ] fmt, clippy, the observer's tests and `vue-tsc` for the dashboard pass.

## Pointers

- `observer/src/profile.rs`, `observer/src/relays.rs` (`bootstrap_addrs`), the dashboard under `web/`.
- The `profile-drift` job in the repository's CI workflow.

## Notes

- 2026-12-04: ticket written with the spec in the app repository. Release the code before the app change (ticket 04's order); the profile copy is refreshed after it.
