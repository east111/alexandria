# Coordinated deployment and device check

Triage: ready-for-human
Type: task
Repos: alexandria, alexandria-relay, alexandria-monitoring
Part of: docs/relay-transport-hint-spec.md
Blocked by: docs/relay-transport-hint/01-app-profile-field-and-dialing.md, docs/relay-transport-hint/02-relay-reads-transports.md, docs/relay-transport-hint/03-monitoring-reads-transports.md

Spec: Revision and deployment; Testing Decisions → Manual.

Needs the owner. Ships in the next coordinated app, relay and monitoring deployment (AGENTS.md, network profile rule).

1. Release the relay (ticket 02) and the observer (ticket 03). Check both still behave as before against the current profile: relay mesh and `/health`, observer bootstrap and dashboard.
2. Merge the app change (ticket 01) with the new profile revision.
3. The same day: refresh the observer's profile copy and redeploy it; redeploy the relays so the CI deploy probe checks the transports the new profile lists. Neither relay should log a transport mismatch warning.
4. Ship the app release that carries the new profile.
5. On a real phone and a desktop running that release: the app's log shows no QUIC dial to a built-in relay whose entry lists only `tcp`, and the app joins the network as before. Monitoring shows those relays healthy.

Rollback: any step can be undone alone. Older readers ignore the field, and newer readers treat a missing field as both transports.

## Notes

- 2026-12-04: ticket written with the spec. Record each step's result here with its date.
