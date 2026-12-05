# Coordinated deployment and device check

Triage: ready-for-human
Type: task
Repos: alexandria, alexandria-relay, alexandria-monitoring
Part of: docs/relay-transport-hint-spec.md
Blocked by: docs/relay-transport-hint/01-app-profile-field-and-dialing.md, docs/relay-transport-hint/02-relay-reads-transports.md, docs/relay-transport-hint/03-monitoring-reads-transports.md

Spec: Revision and deployment; Testing Decisions → Manual.

Needs the owner. Ships in the next coordinated app, relay and monitoring deployment (AGENTS.md, network profile rule). Do the steps in order; each ends with its checks and its rollback.

Relay and monitoring hostnames, PeerIds and registry origins below are placeholders: read them from the app's `src-tauri/resources/networks/preprod.json`.

## Runbook

What ships, as built (ticket Notes have the commits):

- Relay: `feat(profile): read each relay's transports from the network profile` and `docs(operations): describe the profile's per-relay transports`.
- Monitoring: `feat(observer): dial QUIC only to relays whose profile entry lists it`, then `chore(profile): sync the observer's network profile with the app's revision 5`, then `chore(profile): sync the observer's network profile with the app's revision 6`. The last one is held back until step 3.
- App: ticket 01's code commit (profile revision 6, `transports` on each relay) and the tracker commit.

### Step 1a: relay release

1. Merge the relay pull request (both relay commits). CI green.
2. Merge a `chore(release): prepare 0.5.0` pull request that bumps `version` in `Cargo.toml` and `Cargo.lock` from 0.4.0 to 0.5.0.
3. Dry run: push the tag `v0.5.0-rc.1` on that merge commit. It publishes the image without `latest` and runs `probe --help` from it; nothing deploys. Check that the help text shows the new `--network-profile` and `--quic` wording.
4. Push the tag `v0.5.0`. CI deploys Frankfurt, probes it, then deploys and probes Singapore.

Checks:

- Both deploy jobs are green. Each probe prints `Expected PeerId: … (from the network profile …)` and `PASS  tcp`, and no `Transports listed in the network profile` line and no `quic` line: the app's default branch still carries revision 5, whose relay entries have no `transports`, and the probe treats such an entry as before (TCP only).
- `GET <registry_https_origin>/health` for each relay: `status` `ok`, `version` `0.5.0`, `bootstrap_status` `disabled` (the Fly relays run without a network profile, so they join no mesh and log no transport warning).
- From a workstation with an app checkout: `alexandria-relay probe --host <dns_name> --network-profile src-tauri/resources/networks/preprod.json` for each relay passes over TCP.

Rollback: the relay repository's operations guide, "Rollback" (the `v0.4.0` image with that tag's Fly config, Frankfurt first). Nothing else pairs with it: 0.4.0 ignores `transports` and its probe dials TCP only.

### Step 1b: monitoring release

1. Open a pull request with only the first two monitoring commits (push the parent of the revision-6 commit as its own branch). Merge. The `profile-drift` job passes: the copy now equals the app's default branch at revision 5 (before this, the copy was at revision 4 and drift blocked every monitoring deploy).
2. Push the tag `v0.4.0` (the last tag is `v0.3.0`). CI deploys.

Checks:

- `GET /health` (public) reports `profile_revision` 5.
- Dashboard, Relay health: each scraped profile relay's card reads "Serves TCP and QUIC (network profile)", since revision 5 lists no transports and the observer reads that as both, as before. Connection counts and alerts look as they did before the deploy.

Rollback: redeploy the previous image with `fly releases` and `fly deploy --image <previous image> --config fly.toml`. Re-running an older tag's workflow does not work: `profile-drift` fails on its revision-4 copy and blocks the deploy job.

### Step 2: app merge

1. Merge the app pull request. CI green, including the iOS and Android type-checks.
2. Check that the default branch's `src-tauri/resources/networks/preprod.json` is revision 6 and every relay entry has `transports`.

From here monitoring's `profile-drift` fails on its default branch until step 3a, so monitoring cannot deploy in between. Relay deploys can: the CI probe reads the app's default branch at run time.

Rollback: revert the app merge commit. If step 3a has already merged, revert monitoring's revision-6 commit with it (otherwise drift blocks monitoring deploys). Relays need nothing: an entry without `transports` is probed over TCP, as before.

### Step 3: the same day as step 2

a. Monitoring: open a pull request with the revision-6 commit. `profile-drift` passes against the app's default branch. Merge and push the tag `v0.4.1`.

Checks:

- `GET /health` reports `profile_revision` 6.
- Dashboard, Relay health: each Fly relay's card reads "Serves TCP only (network profile) · no QUIC connections expected". The observer's QUIC connection count to them drops to zero; that is expected, not a fault.
- `GET /api/relay-metrics` (behind the dashboard login) has `"transports": ["tcp"]` on each Fly relay's observation.

b. Relays: in the relay repository run the CI workflow by hand with `target: production`. It deploys the `sha-<commit>` image of the default branch (the `v0.5.0` source) to Frankfurt then Singapore and probes each against the app's default branch.

Checks:

- Each probe prints `Transports listed in the network profile: tcp` and `PASS  tcp`, and no `FAIL`. A transport the profile lists and the relay does not serve fails this probe, so a pass is the check that each entry matches its relay.
- Neither relay logs a transport mismatch warning. The Fly relays run without `--network-profile`, so they cannot log one; the probe above is the real check.

Rollback: monitoring as in step 1b (back to the `v0.4.0` image; revert the revision-6 commit only together with an app revert). The relays run the same source as before this step; nothing to undo.

### Step 4: app release

1. Merge a `chore(release): prepare <next version>` pull request that bumps the version in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `Cargo.lock` and `src-tauri/tauri.conf.json`.
2. Push an annotated tag `v<next version>` on its merge commit and follow [releasing.md](../releasing.md). TestFlight first: cancel the desktop run after the tag push and re-run it once TestFlight processing succeeds.

Checks: both release workflows green; the build appears in TestFlight and the Play internal track; the GitHub release is published with updater metadata.

Rollback: a shipped build cannot be withdrawn from devices, and it does not need to be: relays and monitoring accept revision 6, and the Fly relays do serve TCP only. A further profile change is a new revision in a new release.

### Step 5: device check

1. Install the release on a real phone and on a desktop. Start each from a fresh install, or judge only the bootstrap lines: known-peer dials from earlier sessions can carry stale addresses.
2. Read `diag.log` in the app's data directory (on a phone, copy it off the device with `xcrun devicectl device copy from` or `adb shell run-as <application id> cat`; Home's diagnostics view exists only in development builds). The `start_node: dialing bootstrap` lines for each built-in relay whose entry lists only `tcp` show `/tcp/` addresses on its DNS name and every fallback IP, and no `/udp/…/quic-v1` address.
3. The app joins the network as before: relay reservations are accepted and peers appear.
4. Monitoring shows those relays fresh and healthy, labelled TCP only, with no new alerts.

### Rollback pairing

| Undo | Pair it with |
|---|---|
| Relay 0.5.0 back to 0.4.0 | Nothing |
| Monitoring back to the `v0.4.0` image (step 3a undone) | Nothing, unless the app merge is also reverted |
| Monitoring back to the `v0.3.0` image | Nothing; its observer ignores `transports` |
| App merge reverted (step 2 undone) | Revert monitoring's revision-6 commit, if merged |
| Monitoring's revision-6 commit reverted | Only together with an app revert; otherwise drift blocks monitoring deploys |

Older readers ignore the field; newer readers treat a missing field as both transports (the relay's probe treats it as TCP, as before). Any step can be undone on its own within these pairs.

## Notes

- 2026-12-04: ticket written with the spec. Record each step's result here with its date.
- 2026-12-04: Runbook written after tickets 01–03 were built. Nothing deployed, tagged or changed on Fly.
- 2026-12-05: Step 1a done. Relay `v0.5.0-rc.1` showed the new `--network-profile` and `--quic` help text. `v0.5.0` deployed Frankfurt then Singapore. Each probe matched the profile's PeerId and passed TCP, with no transports line. Both `/health`: `ok`, `0.5.0`, `bootstrap_status` `disabled`.
- 2026-12-05: Step 1b done. The monitoring code and revision-5 copy were already merged. `v0.4.0` deployed; `/health` reported `profile_revision` 5.
- 2026-12-05: Step 2 done. The app merge put revision 6 on the default branch, with `transports: ["tcp"]` on both relays. Before it, new wasmtime and vue-i18n advisories failed Security Audit on every branch; a separate patch-bump pull request fixed that first.
- 2026-12-05: Step 3 done the same day. Monitoring merged the revision-6 copy and tagged `v0.4.1`; `/health` reports `profile_revision` 6. The manual production relay run probed each relay: `Transports listed in the network profile: tcp`, `PASS  tcp`, no `FAIL`. The dashboard's relay cards and the `/api/relay-metrics` `transports` field are behind the login and not yet checked. Next: step 4 (app release) after the owner's yes, then step 5.
