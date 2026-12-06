# 01. Browser build of the verifier, attached to releases

Triage: done
Part of: docs/verification-verdicts-spec.md
Repos: alexandria
Type: task

## What

Finish the wrapper crate from the spike so it matches the spec, and attach its build to the app's releases so the website can pin it.

## Acceptance

- Spec sections: **Browser build of the reference verifier**, and the spike outcome in `## Notes`.
- Two calls as the spec describes. The results carry codes, never sentences. The provenance case is one of the five cases in the verdicts table.
- Native tests run the wrapper over every credential vector and every bundle vector and match the reference decision, pending reasons and flags. A vector that sets a non-default policy is the only allowed difference, and it is named in the test.
- The release asset is one archive: the module, its JavaScript glue, and the attestation trust inputs the app reads from its network profile, generated from the profile at build time and never copied by hand. A checksum file is published beside it.
- The release workflow builds it with the toolchain the spike recorded (clang that targets wasm32, `llvm-ar`). A local build script gives the same archive.
- The library README and the vectors README mention the wrapper; licence matches the library.

## Not in this ticket

The website (tickets 04 and 05), the CLI (ticket 02), the presentation rule (ticket 03).

## Notes

- **2026-12-01, closed.** Implemented on the spec's integration branches (app and website).
