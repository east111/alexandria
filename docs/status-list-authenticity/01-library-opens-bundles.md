# 01. The verification library opens bundles

Triage: done
Part of: docs/status-list-authenticity-spec.md
Type: task

## What

A bundle module in `alexandria-verify` that parses a bundle of either format version and returns its credentials plus a `VerificationStore` built from it, applying the four checks in the spec's **Opening a bundle** section. Each verification result gains the optional status-date field described there.

## Acceptance

- Spec sections: **Opening a bundle** (all bullets), **Bundle format** (the new format version's shape; this ticket defines the wire types, ticket 03 produces them).
- The library stays I/O-free; `tests/no_io_deps.rs` still passes.
- New bundle conformance vectors and a test that runs them, covering every case in the spec's **Testing Decisions → Main seam**. Each vector is a complete bundle, a verification time and the expected result per credential. Signed material is generated deterministically from fixed test keys, as the existing vectors are.
- Existing credential vectors still pass. The new result field is omitted from serialised output when absent, so existing vector expectations are unchanged.
- An unknown format version or an over-limit bundle is an error; a bad or absent list is a per-credential pending reason, never an error.

## Not in this ticket

App and CLI callers (ticket 03), the demo verifier (ticket 04), docs and version bump (ticket 05).

## Notes

- **2026-12-01, closed.** Implemented and merged into the spec's integration branch.
