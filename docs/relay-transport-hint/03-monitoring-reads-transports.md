# The observer reads the field

Triage: done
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

- [x] Loader tests: absent field means both; a relay listing only `tcp` loads with no QUIC.
- [x] Bootstrap address tests beside `bootstrap_dials_each_relay_by_name_and_fallback_ip_over_tcp_and_quic`: no QUIC address for a relay listing only `tcp`.
- [x] fmt, clippy, the observer's tests and `vue-tsc` for the dashboard pass.

## Pointers

- `observer/src/profile.rs`, `observer/src/relays.rs` (`bootstrap_addrs`), the dashboard under `web/`.
- The `profile-drift` job in the repository's CI workflow.

## Notes

- 2026-12-04: ticket written with the spec in the app repository. Release the code before the app change (ticket 04's order); the profile copy is refreshed after it.
- 2026-12-04: Built in the monitoring repository. The loader reads each relay's `transports` (absent means both; `null`, unknown values, an empty or repeated list and a list without `tcp` are refused, as the app refuses them). `Relay::bootstrap_addrs` adds QUIC only for relays that list it. `/api/relay-metrics` and its event stream add `transports` (the entry's list, or `null` when the scraped identity is not a profile relay), and each relay health card shows "Serves TCP only (network profile) · no QUIC connections expected" or "Serves TCP and QUIC (network profile)".
  - Deviation: the dashboard label sits on the relay health card, which exists only for relays the observer scrapes; an unscraped profile relay has no card, as before.
  - Profile copy: two commits. The first syncs the copy to the app's current default branch (revision 5; it was at revision 4 and drift blocked deploys), so the observer can be released first. The second syncs it to revision 6 and merges after ticket 01 (ticket 04, step 3).
  - Tests: `a_relay_without_transports_serves_tcp_and_quic`, `a_relay_listing_only_tcp_loads_with_no_quic`, `transports_follow_the_apps_rules`, `bootstrap_dials_quic_only_to_relays_that_list_it` (beside the existing bootstrap test), `embedded_relays_get_quic_bootstrap_addresses_only_when_listed`, `observations_carry_the_transports_their_profile_entry_lists`, and a web test for the label. Written alongside the code; no separate red run was kept.
  - Checks: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` (78 pass, with the revision-5 and revision-6 copies), `npx vue-tsc -b --noEmit`, `npm test` (16 pass).
  - Commits: 14e7133 (code), ee23992 (revision 5), b72e5f2 (revision 6).
  - Proposed, not made: the architecture document's network profile section says bootstrap addresses follow each relay's `transports`.
