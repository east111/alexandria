# Status lists a verifier may believe

Status: implemented
Updated: 2026-12-01
Triage: done
Repos: alexandria

A verifier reading a credential bundle must believe a status list only when the credential's issuer signed it. Today a bundle carries most lists unsigned and verifiers believe them. Background: [protocol-specification.md](protocol-specification.md) §14.11.2, §14.12b and §14.20, [ADR 0001](adr/0001-vc-first-credentials.md), [ADR 0003](adr/0003-credential-authority.md). Vocabulary: [GLOSSARY.md](../GLOSSARY.md). Specs that build on this one: `credential-share-spec.md`, `verification-verdicts-spec.md`.

## Problem Statement

A person whose credential has been revoked can hand a relying party a bundle in which it verifies as accepted.

A credential bundle carries two kinds of status list. Lists the exporting device itself issues travel as signed list documents. Every other list travels as a plain row of bits with no signature. The bundle's verifier loads a signed document when one covers a list, and otherwise loads the plain row as it stands. The bundle comes from the person presenting the credential, so the party with the motive to hide a revocation is the party who writes the bits.

Four facts make this worse than a missing check:

1. **The signature is thrown away on arrival.** A device checks a list's signature when the list arrives by gossip or by fetch, stores the bits, and discards the proof. It has nothing signed to export for another issuer's list even if the export wanted to.
2. **The gossiped signature carries no date.** It covers a version counter. A list that arrives by gossip cannot say when its issuer stood behind it.
3. **The same rule is already applied elsewhere.** Importing a file into the app deliberately ignores any status lists the file contains, for exactly this reason. Offline verification, the CLI and the standalone demo verifier do not.
4. **The issuer is told something untrue.** The revoke dialog says everyone who checks the credential will see it has been revoked. A verifier holding an older copy of the list will not.

## Solution

One signed form of a status list everywhere: the signed list document (`BitstringStatusListCredential`), which is dated and is checkable with standard tools.

- A device that issues a list signs the document whenever the list changes and gossips the document itself.
- A device that receives a list, by gossip or by fetch, checks the document and keeps it verbatim.
- A bundle carries the signed document for every list its credentials name. Unsigned rows leave the format.
- Opening a bundle is done in one place, in the verification library, and counts a list for a credential only when that credential's issuer signed it. Anything else is treated as if the list were not there, so the credential is pending rather than accepted.

Nothing a person sees changes except that a forged or stripped list no longer produces an acceptance, and the revoke dialog stops overpromising.

## User Stories

1. As a relying party, I want a revoked credential to verify as rejected even when the person presenting it built the bundle, so that the presenter cannot clear their own revocation.
2. As a relying party, I want a bundle whose status lists are not provably the issuer's to give a pending result, so that I am never told "not revoked" on the presenter's word.
3. As a relying party, I want a bundle that carries one bad list to still verify the credentials that do not depend on it, so that one fault does not hide every other result.
4. As a relying party, I want a revoked credential to be rejected even when its suspension list is missing or bad, so that a conclusive negative is not hidden behind an unknown.
5. As a relying party, I want each result to carry the date its issuer signed the status it was read from, so that I can see how current the answer is.
6. As a holder, I want my device to keep the issuer's signed list for each of my credentials, so that what I export can be checked by anyone.
7. As a holder, I want a credential whose list I have not yet received to be exported honestly without one, so that the verifier reports pending rather than my device inventing a clear list.
8. As a holder, I want an older bundle I already exported to still open, with its credentials readable, so that an old file is not a dead file.
9. As an issuer, I want only a list I signed to change how my credentials verify, in a bundle as on the network, so that the status changes only I can make (ADR 0003) hold everywhere.
10. As an issuer, I want an older signed copy of my list to lose to a newer one on every device, so that replaying an old copy cannot undo a revocation there.
11. As an issuer, I want the revoke dialog to tell me the truth about who sees a revocation and when, so that I do not assume an old copy has been recalled.
12. As a third-party developer, I want bundle opening and its rules in the permissively licensed verification library, so that I do not have to reimplement them or read application code.
13. As a third-party developer, I want conformance vectors that are whole bundles, including forged and stripped ones, so that I can prove my verifier refuses them.
14. As a maintainer, I want the app, the CLI and the demo verifier to open bundles through the same rules, so that the three cannot disagree.
15. As a maintainer, I want one signed form of a status list rather than two, so that there is one set of checks to keep correct.

## Implementation Decisions

### One signed form

- The signed list document is the only form in which a status list is gossiped, stored for export, or carried in a bundle.
- The detached signature over the list's identifier, issuer, purpose, version and bits, and the canonical byte layout it signs, are retired.
- The list's signed `validFrom` is the only ordering between copies. An issuer's `validFrom` for a list strictly increases with every signing.

### Issuing device

- The device signs a list's document when the list is created and whenever one of its bits changes, as it already does for a hosted list, and gossips that document.
- A list the device issues is signed again at export time, as today, so an exported copy of the device's own list carries the export date.

### Receiving device

- A gossiped list document is applied only when all of these hold: its identifier names the issuer that signed it (URL or URN form, the existing rule), its proof verifies against that issuer's key, its subject is a status list of a purpose the device recognises, it is within the existing size cap, and its `validFrom` is later than the copy already held.
- These are the checks already applied to a fetched list. Gossip and fetch share one check.
- A list held under another issuer is never replaced. A list this device issues is never replaced from the network. Both rules exist today and stay.
- The device stores the document verbatim beside the decoded bits. The unused signature column is removed.
- The schema is replaced, not migrated: the project is pre-launch. A list held without its document counts as not held for export, and the device picks the document up from the next gossip or fetch.

### Bundle format

- A new format version carries `credentials`, `status_list_credentials`, `anchor_receipts` and `coverage_statements`. The unsigned `status_lists` rows are removed.
- An export takes a set of credentials and includes the signed list document for every list those credentials name and the device holds. "Export all" is the set of every credential.
- A list the device does not hold is left out. Nothing is synthesised.

### Opening a bundle

- A bundle module in the verification library parses a bundle of either format version and returns its credentials and a verification store built from it. The library stays free of I/O.
- A list counts for a credential only when the list document's proof verifies, its issuer is the credential's issuer, its identifier is the one the credential's status entry names, and its purpose is the entry's purpose.
- A list document that is present but fails any of those checks is left out, and a credential naming it is pending with the `*_unavailable` reason for that purpose.
- A list that is absent, including one supplied only as an unsigned row in an old-format bundle, makes a credential naming it pending with the `*_missing` reason.
- A bundle is refused as a whole only when it is not a bundle, exceeds the structural limits, or declares a format version the library does not know.
- The acceptance predicate (§14.13.3) does not change. A reject still outranks a pending reason.
- Each credential's result gains one optional field: the earliest `validFrom` among the status lists read for it. Surfaces use it to show how current the status is.

### Callers

- The app's offline verification and the CLI open bundles through the library module. The app's own bundle store is deleted.
- The standalone demo verifier stops reading unsigned rows and applies the same four checks.
- Importing a file into the app is unchanged: it still ignores lists in the file.
- The verification library's version is raised, since its public surface and result structure grow.

### Wire change

- The status-list gossip payload changes shape. Devices on an older build will not understand the new payload and the reverse. The project is pre-launch, so this ships as one coordinated app release.
- The relay does not read this topic. The monitoring observer counts it. Whether the observer's parser inspects the payload is for the implementer to confirm before release.

### Wording

- The revoke dialog's promise is reworded in every locale: a verifier sees the revocation once it has the issuer's current status, and a copy shared earlier keeps showing the status it was shared with.

### Documentation

- Protocol specification: §14.11.2 (the gossip paragraph and the two forms of list reference), §14.12b and §14.20 (what a bundle carries and what a verifier may believe from it), §14.13.1 (the new result field).
- The verification library's README and the conformance vectors' README.

## Testing Decisions

A good test here hands a verifier a whole bundle and a verification time and asserts each credential's decision and pending reasons. It does not assert how the store was built.

- **Main seam: bundle in, decisions out.** A new set of conformance vectors, each a complete bundle with a verification time and the expected result per credential. Cases: signed lists, clear on both, accepted; signed revocation list with the bit set, rejected; an old-format bundle whose unsigned row clears a revoked credential, pending (the regression for this defect); a list document with altered bits, pending and unavailable; a list document signed by a key other than the credential's issuer, pending and unavailable; a list document of the wrong purpose, pending and unavailable; revoked on a good revocation list with a bad suspension list, rejected; one bad list among several credentials, only its credentials pending. Prior art: the existing numbered credential vectors and the test that runs them.
- **Demo verifier.** Its existing test, which already reads the vector directory, runs the bundle vectors too and must agree.
- **Gossip handler: document in, stored or ignored.** The handler's existing test module is rewritten for the new payload: applied when the issuer signed it; dropped when unsigned, signed by another key, altered, older than the held copy, over the cap, or aimed at a list held under another issuer or issued locally.
- **Round trip.** An issuer revokes; the document is handed to a holder's handler; the holder exports; the export opens as rejected. One test at the Rust level with in-memory databases, as the existing bundle tests do.
- **Export is deterministic** for the same inputs and time, as the existing survivability test asserts.

## Out of Scope

- Any rule about how old a status copy may be. A signed copy proves the status when it was signed and nothing later.
- Fetching a current list from an issuer's status host during verification.
- Accepting signed list documents from an imported file. They would pass the same checks as gossip; whether import should take them is a separate decision.
- The share flow and its interface (`credential-share-spec.md`).
- How any surface words a result (`verification-verdicts-spec.md`).
- The hosted service. It verifies against lists it hosts and does not open bundles.

## Further Notes

- **How the defect was confirmed.** The revoked conformance credential was wrapped in a bundle with its list as an unsigned row. The standalone demo verifier rejected it. With one bit cleared in the row, the same verifier accepted it. The app's offline verification takes the same path in the code; it was read, not run.
- **This spec describes an unfixed defect in a public repository.** Land it together with the fix, not ahead of it.
- **Exposure.** The project is pre-launch with no known relying parties.
- **What stays true after the fix.** A presenter can still hand over an older, genuinely signed copy made before a revocation. The result's date shows that. Closing it needs a source the presenter does not control, which is the status-host fetch listed as out of scope.

## Notes

2026-12-01: where the build differs from this spec. The documentation follows the build.

- **`issued_here` column.** Gossip and fetch now share one check, which must never replace a list this device issues. The fetch path was handed the profile's DID; the gossip handler has only the database. So `credential_status_lists` gains `issued_here` (1 by default, 0 for a list received by gossip or fetch), and the shared check reads it from the row. `version` stays, as the local change counter for lists issued here and their host publication.
- **The library reads lists through a new store method.** `VerificationStore::status_list(entry, issuer)` returns the bits and the signed `validFrom` (`StatusListEvidence`). It has a default that calls `status_list_bits` with no date, so existing stores are unchanged. `BundleStore` overrides it to apply the four checks per credential, and answers `status_list_bits` as unavailable because a list asked for by id alone cannot be matched to a credential's issuer.
- **Two good copies of one list in a bundle.** The spec is silent. The later `validFrom` counts, in the library and in the demo verifier.
- **Old-format bundles.** A signed document in a format 1.0 bundle counts like any other; only its unsigned rows are ignored. A tenth bundle vector covers it, and a ninth separates "signed by another key" from "a list from another issuer".
- **Strictly increasing `validFrom`.** When two signings of a list fall in the same second, the later is dated one second on.
- **Demo verifier and answer custody.** Its credential-vector test leaves vectors with custody defects out of the decision check, because the demo verifier does not judge answer custody. This gap was already there: it accepts credentials the reference rejects on custody. The bundle vectors have no custody defects and are checked in full.
- **CLI and TUI export unlock the vault.** The export signs this profile's own lists again, so the CLI's `credentials export` now unlocks the issuer key rather than only opening the database. The TUI already held the unlocked vault and asks for nothing more.
- **Library version.** The spec says to raise it. 0.9.0 was never published to crates.io (the latest published is 0.7.0), so it stays at 0.9.0 and its changelog carries this work.
- **Monitoring.** The observer only subscribes to the status topic and does not parse its payload, so the wire change needs nothing there.
- **Where the bundle rules are documented.** The protocol specification gains §14.20.5 for bundle contents and what a verifier may believe from them, rather than spreading them across §14.20's existing subsections.

2026-12-01: after review.

- **Who sets `issued_here`.** `revoke` and `write_bit` (suspend, reinstate) set `issued_here = 1` on the list they change, and `ensure` sets it on a list it adopts, such as this issuer's own list first received from the network.
- **This profile's own lists are refused from the network.** The shared receive check refuses a list whose issuer is this profile: the DID the caller knows (the fetch path passes it) or, failing that, any DID this device issues a list under (the gossip handler has only the database).
- **What still refuses a bundle.** A `credentials` entry that is not a credential, or is over the single-credential limits, refuses the whole bundle, because there is no credential left to report pending. A `status_list_credentials`, `anchor_receipts` or `coverage_statements` field of the wrong shape is read as absent, and an entry in one that does not decode is skipped.
- **Copies are ordered by instant.** Two copies of a list, and the earliest status date, compare the instants their `validFrom` names, with numeric offsets allowed. A bundle's list whose `validFrom` is not a time does not count; a date a store reports that is not a time is left out of `status_valid_from`.
- **Signing a list issued here for export.** A copy already signed at or after the export time goes as it is: its bits are current. Otherwise the list is signed one second after its last signing if the export time is not later, and that signing becomes the stored copy so later signings are dated after it. A list with a change not yet signed is not stored at export, so the change is still signed and gossiped by the next publication.
- **The demo verifier's fetch path** dates a bundle copy only by documents that count for the credential's entry, so a document someone else signed under the issuer's list id cannot make the host's list look older.

- **2026-12-01, closed.** Tickets 01 to 05 and the code-review fixes are implemented on one integration branch. Verification: library 252 tests, app library 2,295, end-to-end credential tests 39, CLI 128, demo verifier 24, plus fmt, clippy (video crates excluded locally), vue-tsc and the docs and commit checks. The app's offline verification was confirmed to report a forged old-format bundle as pending by a regression test.
