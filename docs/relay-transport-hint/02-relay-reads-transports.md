# The relay reads the field: mesh, warnings and probe

Triage: done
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

- [x] Profile reader tests: absent field means both; each of the app's refusals is refused here too.
- [x] Mesh tests: a peer relay listing only `tcp` gets no QUIC address even with QUIC on here; a peer listing `quic` gets one only with QUIC on here.
- [x] Tests for both mismatch warnings and for `probe` taking its transports from the entry.
- [x] fmt, clippy and the relay's tests pass.

## Pointers

- `src/profile.rs` (`RawRelay`, `ProfileRelay`), `src/mesh.rs` (QUIC addresses are added on this relay's own switch today), `src/doctor.rs` (`transport_line`), `src/probe.rs`, `src/addr.rs` (`tcp_and_quic`).
- CI deploy probe: `.github/workflows/fly-deploy.yml` reads the app's profile at run time.

## Notes

- 2026-12-04: ticket written with the spec in the app repository. Release it before the app change (ticket 04's order); with today's profile it behaves as before.
- 2026-12-04: Built in the relay repository. `profile.rs` reads `transports` into `ProfileRelay::listed_transports` (`None` when absent; `transports()` then answers `tcp`, `quic`) with the app's checks and the app's refusals, including `null`. The mesh adds QUIC addresses for a peer relay only when this relay runs QUIC and the peer's entry lists `quic`. `start` logs `TRANSPORT …` at warn, and `doctor` prints `WARN  …` on the line after its transport line, when the relay's own entry disagrees with its QUIC setting; the warning says when the entry has no field and is read as both. `probe` replaces its private transport enum with the profile's and dials the transports the entry lists, plus QUIC with `--quic`, and prints the listed set.
  - Deviation: `probe` reads an entry *without* `transports` as before (TCP, plus QUIC with `--quic`), not as both. The CI deploy probe reads the app's default branch at run time; reading a missing field as both would make it dial QUIC at the Fly relays while the app still carries revision 5, and fail ticket 04's step 1. Everywhere else a missing field means both, as the spec says.
  - Tests: `an_entry_without_transports_means_tcp_and_quic`, `listed_transports_are_read`, `transports_are_checked_like_the_app_checks_them`, `a_mismatch_between_the_own_entry_and_the_quic_setting_is_reported`; mesh `a_peer_listing_only_tcp_gets_no_quic_address_even_with_quic_on`, `a_peer_listing_quic_gets_a_quic_address_with_quic_on` and the reworked `with_quic_off_peer_relays_get_no_quic_address`; probe `transports_come_from_the_profile_entry_and_quic_adds_quic`; black-box `doctor_warns_when_the_profile_lists_quic_but_quic_is_off`, `doctor_warns_when_quic_is_on_but_the_profile_does_not_list_it`, `doctor_says_nothing_when_the_profile_agrees_with_the_quic_setting`, `probe_dials_every_transport_the_profile_entry_lists`, `probe_fails_when_the_relay_does_not_serve_a_listed_transport`, `probe_of_a_tcp_only_entry_dials_tcp_alone_and_quic_still_adds_quic`. Written alongside the code; no separate red run was kept.
  - Checks: `cargo fmt --check`, `cargo clippy --locked --all-targets -- -D warnings`, `cargo test --locked` all pass. Two timing tests in `tests/store.rs` failed once while another build loaded the machine and passed on rerun (alone and single-threaded); they do not touch this change.
  - Docs (the brief asked for these): `docs/operations.md` describes the per-relay transports, the warning and the deploy probe; the relay-transports spec marks follow-up 1 as specced and built.
  - Commits: 6ea9d2c, 86658e7.
  - Proposed, not made: README flags table (`probe --network-profile` now picks the transports; `--quic` adds QUIC whatever the entry lists) and the self-hosting guide's `probe` and mesh sections (the entry's `transports`, the mismatch warning and its two cases).
