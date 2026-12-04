# The relay reads the field: mesh, warnings and probe

Triage: ready-for-agent
Type: task
Repos: alexandria-relay
Part of: docs/relay-transport-hint-spec.md

Spec: Relay; Testing Decisions → Relay.

## What to build

- The profile reader reads each relay's `transports` with the app's checks (non-empty, unique, only `tcp` and `quic`, `tcp` present). An absent field means `tcp` and `quic`, so a relay keeps starting with a profile from before the field. Other unknown fields stay ignored.
- Mesh: another profile relay gets QUIC addresses only when this relay runs QUIC and that relay's entry lists `quic`.
- At startup and in `doctor`, when the relay finds its own entry by PeerId, it compares the entry with its QUIC setting and logs a warning on a mismatch: the entry lists `quic` while QUIC is off, or QUIC is on while the entry does not list it. `doctor` prints the same line beside its transport line.
- `probe --network-profile`: when the expected PeerId comes from the profile, dial the transports the entry lists. An explicit `--quic` still adds QUIC. The CI deploy probe, which pins the PeerId from the app's profile, then checks every listed transport.
- Propose doc edits (README flags table, self-hosting guide's `probe` and mesh sections) and wait for the owner's go-ahead.

## Acceptance criteria

- [ ] Profile reader tests: absent field means both; each of the app's refusals is refused here too.
- [ ] Mesh tests: a peer relay listing only `tcp` gets no QUIC address even with QUIC on here; a peer listing `quic` gets one only with QUIC on here.
- [ ] Tests for both mismatch warnings and for `probe` taking its transports from the entry.
- [ ] fmt, clippy and the relay's tests pass.

## Pointers

- `src/profile.rs` (`RawRelay`, `ProfileRelay`), `src/mesh.rs` (QUIC addresses are added on this relay's own switch today), `src/doctor.rs` (`transport_line`), `src/probe.rs`, `src/addr.rs` (`tcp_and_quic`).
- CI deploy probe: `.github/workflows/fly-deploy.yml` reads the app's profile at run time.

## Notes

- 2026-12-04: ticket written with the spec in the app repository. Release it before the app change (ticket 04's order); with today's profile it behaves as before.
