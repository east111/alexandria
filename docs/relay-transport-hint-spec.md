# Per-relay transport hint in the network profile

Status: active
Updated: 2026-12-04
Triage: ready-for-agent
Repos: alexandria, alexandria-relay, alexandria-monitoring

Each relay in the network profile says which transports it serves, and the app, the relays and monitoring dial only those. Background: [network-profiles.md](network-profiles.md), [ADR 0002](adr/0002-bundled-network-profiles.md), [extra-relay-addresses-spec.md](extra-relay-addresses-spec.md), and the relay repository's `docs/relay-transports-spec.md`, whose first recorded follow-up this is. Tickets are under [relay-transport-hint/](relay-transport-hint/).

## Problem Statement

The project's relays run on Fly.io, which does not deliver UDP reliably. Since relay v0.4.0 both Fly relays run with QUIC off: they take TCP with PROXY protocol v2, listen on no UDP port and advertise no QUIC address. The network profile cannot say so.

- **The app dials addresses that never answer.** A relay entry in the profile is a PeerId, a DNS name, a port, fallback IPs and a registry origin. Bootstrap dials TCP and QUIC on the DNS name and on every fallback IP of every built-in relay. Half of those dials go to QUIC addresses the relay does not serve; each waits out the QUIC handshake timeout while TCP wins. On a phone on a poor link that is wasted battery and radio time at every start and resume.
- **Monitoring does the same.** The observer builds its bootstrap set the way the app does, TCP and QUIC for every profile relay, and the dashboard shows Fly relays with no QUIC connections, which reads as half-broken.
- **The relay mesh guesses.** A relay running with a profile gives every other profile relay QUIC addresses whenever it runs QUIC itself, whether or not the other relay serves QUIC.
- **A relay that does serve QUIC must keep getting QUIC dials.** The relay binary keeps QUIC on by default for self-hosters; a profile that names such a relay should say so, and clients should use it.

## Solution

Each relay entry in the profile gains a list of the transports that relay serves. The app's bootstrap, the observer's bootstrap and the relay mesh dial QUIC only to relays that list it. The relay warns when its own entry disagrees with how it runs, and the deploy probe checks every transport the entry lists. The profile revision advances by one, and the change ships in the next coordinated app, relay and monitoring deployment.

## User Stories

1. As a learner, I want my app to stop dialing relay addresses that never answer, so that it reaches the network sooner after it starts or resumes.
2. As a learner on mobile data, I want no handshake attempts to transports a relay does not serve, so that joining the network costs less battery and data.
3. As an operator, I want the network profile to state which transports each relay serves, so that the app, the relays and monitoring agree from one source.
4. As an operator of a relay that serves QUIC, I want clients to keep dialing it over QUIC, so that the hint does not remove a working transport.
5. As an operator watching monitoring, I want a relay that serves only TCP to show as healthy, so that missing QUIC connections are not mistaken for a fault.
6. As an operator, I want a relay to warn me when its profile entry and its own QUIC setting disagree, so that a wrong entry is caught before clients rely on it.
7. As an operator, I want the deploy probe to check every transport the profile lists for the relay it deployed, so that a profile claiming a transport the relay does not serve fails the deploy.
8. As a maintainer, I want a profile with an unknown, repeated or missing transport refused at app setup, so that a typo cannot silently stop the app reaching a relay.
9. As a self-hoster with a profile from before this change, I want my relay and observer to keep starting and behave as before, so that the change does not force a profile update on me.

## Implementation Decisions

### Profile field

- Each entry in `relays` gains `transports`: a non-empty list of unique values from `tcp` and `quic`.
- `tcp` is required in every list. Circuit listen and dial addresses are TCP only, and the PROXY v2 path is TCP, so a relay without TCP would be unreachable for circuits.
- In the app the field is required. The app's parser is the authority on the profile and the profile ships inside the app, so there is no older profile for it to accept. An empty list, an unknown value, a repeated value, a list without `tcp` or a missing field refuses the profile at setup, like any other malformed field.
- `schema_version` does not change. The field is additive, and the relay and the observer ignore fields they do not read; bumping the schema version would make the deployed relays and observer refuse the new profile.
- `profile_revision` advances by one.
- The Fly relays list `tcp` alone. Values are read from the profile; docs and code do not copy them.

### App

- Bootstrap: for each built-in relay, TCP on its DNS name and every fallback IP; QUIC on the same addresses only when the entry lists `quic`.
- Circuit listen and dial addresses are unchanged: they are already TCP.
- Addresses learned later need no filtering: a relay with QUIC off advertises no QUIC address through Identify or Kademlia (relay v0.4.0).
- The swarm keeps its QUIC transport. Peers and relays that serve QUIC are still reached over it.
- Extra relays from Settings → Community connections have no profile entry and keep dialing TCP and QUIC on every resolved address.

### Relay

- The profile reader reads `transports` with the same checks as the app. When the field is absent it means `tcp` and `quic`, today's behaviour, so a relay keeps starting with an older profile.
- Mesh: another profile relay gets QUIC addresses only when this relay runs QUIC and that relay's entry lists `quic`.
- At startup and in `doctor`, a relay that finds its own entry by PeerId compares it with its QUIC setting and logs a warning when they disagree: the entry lists `quic` but QUIC is off (clients will dial an address that never answers), or QUIC is on but the entry does not list it (no client will dial it).
- `probe` with `--network-profile`: when the expected PeerId comes from the profile, the transports to dial default to the entry's list. The CI deploy probe, which already pins the PeerId from the app's profile, therefore fails a deploy when the profile lists a transport the relay does not answer on. An explicit `--quic` still adds QUIC.

### Monitoring

- The profile loader reads `transports`; absent means `tcp` and `quic`.
- Bootstrap addresses include QUIC only for relays that list it.
- The dashboard shows each infrastructure relay's listed transports, and a relay that lists only `tcp` is not expected to have QUIC connections.
- The observer's byte-identical copy of the profile is refreshed in the same change; the profile drift job blocks monitoring deploys until it is.

### Revision and deployment

- AGENTS.md requires protocol-affecting profile changes to ship in one coordinated app, relay and monitoring deployment. This change is built for, and ships in, the next one.
- Order inside that deployment:
  1. Relay and monitoring releases that read the field go first. With today's profile they behave exactly as before.
  2. The app change merges, carrying the field and the revision bump. The same day, monitoring refreshes its profile copy and redeploys, and the relays are redeployed so the deploy probe reads the new profile.
  3. The app release that carries the new profile ships.
- Each step is safe on its own: older readers ignore the field, and newer readers treat a missing field as both transports. Rolling back the app leaves the relays and monitoring working.

## Testing Decisions

A good test here feeds a profile in and checks the addresses that come out, or the refusal. Tests derive expectations from the embedded profile, never from copied hostnames, PeerIds or address counts.

- **App:** network profile tests for each refusal (empty, unknown value, repeated value, no `tcp`, missing field) and that the embedded profile parses. Discovery tests that bootstrap addresses follow each relay's `transports`: no QUIC address for a relay listing only `tcp`, QUIC on the DNS name and every fallback IP for a relay listing `quic` (a test profile can supply one). The existing bootstrap test that hard-codes eight addresses and the relay hostnames is replaced. Prior art: the network profile and discovery tests in `src-tauri/src/network_profile.rs` and `src-tauri/src/p2p/discovery.rs`.
- **Relay:** profile reader tests (absent field means both; the app's refusals); mesh tests (a QUIC address for a peer only when both sides allow it); the startup and `doctor` mismatch warning; `probe` choosing transports from the entry. Prior art: the relay's profile and mesh tests.
- **Monitoring:** loader tests and bootstrap address tests beside the existing one that dials each relay by name and fallback IP over TCP and QUIC.
- **Manual, after the deployment:** on a real device, the app's log shows no QUIC dial to a built-in relay that lists only `tcp`, and monitoring shows those relays healthy. This joins the coordinated deployment ticket.

## Out of Scope

- QUIC on the Fly relays, and re-testing Fly's UDP when it ships edge QUIC support (the relay spec's second follow-up).
- A transport setting for extra relays.
- Transports other than TCP and QUIC.
- Moving the remaining wire protocol IDs under the profile's namespace (network-profiles.md, "Coordinated work still required"). It may share the same coordinated deployment, but it is its own change.
- A relay-side setting that keeps a staging relay out of the DHT. Deferred until the next staging rehearsal is planned; it gets its own spec in the relay repository then.
- A signed remote profile update; a profile change still needs an app release.

## Further Notes

- **Why the app requires the field and the relay does not.** The app reads only the profile bundled with it, so requiring the field costs nothing and catches a missing entry at setup. Relays and observers run against profiles an operator supplies, sometimes older than their binary; for them the old behaviour is the safe default.
- **Why `tcp` is mandatory.** A QUIC-only relay is conceivable, but circuits, the PROXY v2 path and every client's fallback are TCP today. Allowing it would need circuit addresses per transport first.
- **Documentation to update**, proposed with the code: the schema table in network-profiles.md (the field and its rules), the relay's self-hosting guide and README (`probe` defaults, the mismatch warning), and the observer's architecture document (bootstrap addresses follow the profile).

## Tickets

| Ticket | Repos | Title |
|---|---|---|
| [01](relay-transport-hint/01-app-profile-field-and-dialing.md) | alexandria | The profile field, its validation and the app's bootstrap |
| [02](relay-transport-hint/02-relay-reads-transports.md) | alexandria-relay | The relay reads the field: mesh, warnings and probe |
| [03](relay-transport-hint/03-monitoring-reads-transports.md) | alexandria-monitoring | The observer reads the field |
| [04](relay-transport-hint/04-coordinated-deployment.md) | all three | Coordinated deployment and device check |

## Notes

- 2026-12-04: spec written from the owner's answer to the relay follow-up questions: build the transport hint in the next coordinated deployment.
- 2026-12-04: Tickets 01–03 built in the three repositories; ticket 04 (the coordinated deployment) is open with an ordered runbook. One deviation, recorded in ticket 02: the relay's `probe` reads an entry without `transports` as before (TCP unless `--quic`), so the CI deploy probe keeps passing between the relay release and the app merge.
