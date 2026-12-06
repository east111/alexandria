# Device runtime verification

Triage: ready-for-human
Repos: alexandria
Part of: docs/sentinel-trust-profiles-spec.md
Blocked by: docs/sentinel-trust-profiles/12-desktop-device-axis.md

Needs the owner. Steps: [sentinel-runbook.md](../sentinel-runbook.md) Procedure 5.

- **App Attest:** enabled on the app identifier; nothing left to configure.
- **iOS checks, on the first TestFlight build that carries ticket 12:** an iPhone reads `device_attested`; a desktop paired with that iPhone reads `companion_attested` (a paired phone was present; nothing is claimed about the desktop), its credential carries `assuranceLevel: companion_attested`, and it never selects the `attested` or `full` profile. Since assessment hardening a paired desktop no longer reads `device_attested`. Negative checks: a phone signed in as another learner, an expired code, and an unpaired session (stays `core` / `local`).
- **Android, on hold:** link a Cloud project for Play Integrity, add the response keys to the preprod network profile, then verify `device_attested` on an Android device.
- **Windows, watchlist by signing publisher:** the publisher reader has only been compiled, never run on a Windows machine ([assessment-hardening/06](../assessment-hardening/06-watchlist-signing-identity.md)). On a real Windows machine, during an assessment: a watched tool signed by a listed publisher (TeamViewer or AnyDesk), renamed to an unlisted file name, raises the same flag at the same severity as under its own name, and the rule reads `signer:<publisher>`; an unsigned copy, or one whose signature was stripped, falls back to name matching; nothing else on the machine starts matching.
- **Hosted attempts end to end, on real devices against a local Cloud:** run the hosted service locally with `APP_ATTEST_APP_ID` set (and `APP_ATTEST_ALLOW_DEVELOPMENT=1` for a debug build) and point the app at it (Settings → Developer → Alexandria Cloud address, at an address the phone can reach). Publish two roles with hosted banks: one that requires `device_attested`, one that does not. Check:
  - **iPhone, the `device_attested` role:** the attempt registers an App Attest key at open, every answer request and the close carry an assertion the service accepts, and the run and the issued credential state `device_attested`.
  - **Desktop paired with an iPhone, the other role:** the close evidence comes from the paired phone and the service accepts it; the run reads `companion_attested`, not `device_attested`.
  - **Negative:** a desktop is refused the `device_attested` role before the first item, with the verified-device reason.
  - **Restart mid-attempt, once assessment follow-ups ticket 03 lands** (`docs/assessment-followups/03-*`, part of `docs/assessment-followups-spec.md`): on an iPhone, in a hosted attempt for the role that requires a verified device, quit and reopen the app partway through; the attempt resumes at the same item and its answers are still accepted, instead of lapsing as abandoned.

## Notes

- 2026-12-04: corrected the paired-desktop expectation to `companion_attested`; added the Windows signing-publisher check, the hosted attempt checks and the restart check, as the owner decided (recorded in [assessment-hardening-spec.md](../assessment-hardening-spec.md) under Decisions).
