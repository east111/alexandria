# 02. Gossip carries the signed list document

Triage: done
Part of: docs/status-list-authenticity-spec.md
Type: task

## What

Status-list gossip carries the signed `BitstringStatusListCredential` instead of the detached signature. The issuing device signs and gossips the document on every change; a receiving device checks it with the same check a fetched list gets and stores it verbatim.

## Acceptance

- Spec sections: **One signed form**, **Issuing device**, **Receiving device**, **Wire change**.
- Gossip and fetch share one check (the library's existing fetched-list check, or one function both call).
- The issuer's `validFrom` for a list strictly increases across signings, including two changes within the same second.
- The schema stores the document beside the bits; the unused `signature` column goes. Replace the baseline schema, no migration (pre-launch, disposable data).
- The detached-signature payload, its canonical byte layout and their builder are removed, with every caller.
- The gossip handler's test module is rewritten for the new payload and covers every case in the spec's **Testing Decisions → Gossip handler**.

## Not in this ticket

Export and bundle opening (ticket 03).

## Notes

- **2026-12-01, closed.** Implemented and merged into the spec's integration branch.
