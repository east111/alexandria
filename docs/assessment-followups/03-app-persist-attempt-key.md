# 03 An attested hosted attempt's key survives a restart

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/assessment-followups-spec.md
Blocked by: none

Spec sections: *The attempt key is kept with the profile*, stories 11, 12, 15.

## What to build

- A profile-database table holding, per hosted attempt, the service origin, the attempt id, the App Attest key id registered at open and the time it was stored. Add it with the next migration in `db::schema::MIGRATIONS`. No data migration.
- Replace the in-memory `device_keys()` / `device_key_for` in `src-tauri/src/assessment/hosted/mod.rs`. `HostedService` stays free of database access: `open` hands back the key id it registered (when attested), and `answer` and `close` take the key id to assert with. The commands in `commands/hosted_attempt.rs` read and write the table through the profile's database executor (`DatabaseWorkload::Learner`, `state.profile_lease()`), as `hosted_attempt_close` already does for its inputs.
- Write the row once the service has accepted the open. Read it for each answer and for the close, so an attempt resumed after a restart (the page resumes via the terms reply's `open_attempt`) asserts with the key it registered.
- Delete the row when the service confirms the attempt closed: the close reply, or `hosted_attempt_result` showing it closed after a failed close. Also delete it when resume, answer or close returns `not_found` (closed or abandoned). When an attempt opens, delete rows more than a day old.
- The key id never appears in a log line, and the client's `Debug` output leaves it out.
- Update the module doc in `hosted/mod.rs`: it says the key id is held in memory.

## Acceptance criteria

- [x] Stub-service test with an in-memory profile database and a recording fake `PlatformKey`: an attested attempt opened by one `HostedService` is answered by a fresh `HostedService` (a restart) with an assertion from the same key id, which the stub sees on the answer request.
- [x] Test: the row is gone after a successful close, and after a `not_found` resume.
- [x] Test: an unattested attempt stores nothing and sends no assertion.
- [x] Test: no captured log line contains the key id. The existing item-text test still passes.
- [x] fmt, clippy on desktop, and `cargo check --target aarch64-apple-ios --features tutoring-video-ios` pass.

## Pointers

- `src-tauri/src/assessment/hosted/mod.rs` (`PlatformKey`, `NativePlatformKey`, `HostedService::open/answer/close`, `device_keys`), `src-tauri/src/assessment/hosted/tests.rs` (stub service, log capture, `database_holds`), `src-tauri/src/commands/hosted_attempt.rs` (`platform()`, the commands), `src-tauri/src/db/schema.rs`.
- Profile isolation and encryption: `src-tauri/src/AGENTS.md` (one SQLCipher database per profile).

## Notes

- Storage is plain profile data and is not cfg-gated, so desktop tests cover it. Only `NativePlatformKey` reaches App Attest, and it is chosen at runtime for iOS as today.
- The real-device check (restart an iPhone mid-attempt on a `device_attested` role and finish it) is the owner's. It joins the device task in [sentinel trust profiles ticket 16](../sentinel-trust-profiles/16-device-runtime-verification.md).
- Propose the new table for `docs/database-schema.md`.
- 2026-12-04 done (app `605bba1f`). New `assessment/hosted/keys.rs`: the `hosted_attempt_keys` table (migration 51, `WITHOUT ROWID`, primary key origin and attempt id, `created_at` unix seconds), the `AttemptKeys` store and the `open`/`resume`/`answer`/`close`/`result` calls the commands use. The key is stored once the service accepts the open, read for each asserted request, forgotten on a confirmed close, on a result reading `closed` and on `not_found`; an open prunes rows older than a day. `HostedService` keeps no key map: `open` returns `Opened` with the key, `answer` and `close` take it. `AttemptKeyId` and `DeviceKey` have redacted `Debug`.
- Tests: `an_attested_attempts_key_survives_a_restart` (a new service and the same profile database assert the next answer and the close with the registered key), `an_attempt_reported_gone_forgets_its_key`, `an_unattested_attempt_keeps_no_key_and_sends_no_assertion` (also pruning); schema tests updated (158 tables in the test count, migration 51). iOS `cargo check -p alexandria-node --target aarch64-apple-ios --features tutoring-video-ios` passes.
- The real-device restart check stays with the owner (see above). The schema doc landed with ticket 08, with `hosted_attempt_keys` filed under Assessments in the generator.
