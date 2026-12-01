# 01. Share one credential: file, link and preview from the backend

Triage: done
Part of: docs/credential-share-spec.md
Type: task

## What

One backend command takes a credential identifier and returns the share file, the share link when one can be offered, and the result of verifying that share file the way a checker would. The link encoding lives in the verification library so that any checker can decode it with the same code.

## Acceptance

- Spec sections: **Share file**, **Share link**, **Interface to the backend**, and the protocol and network-profile bullets under **Documentation**.
- The share file is the existing bundle export given a set of one. Nothing new is added to the bundle format.
- The link encoding (version tag, compression, address-safe text) has an encode and a decode in the verification library, which stays free of I/O. Decoding a link yields the share file's bytes exactly.
- The verify page's address is a new optional field in the network profile. The preprod profile leaves it unset, so no link is offered until the verify page is ready; the monitoring copy of the profile therefore does not change.
- The link limit is chosen from measurement and the numbers are written in the spec's `## Notes`. A share file over the limit gets no link.
- The preview result carries what the share flow needs to show the verdict, the line saying who stands behind the credential, the status date, and whether the device lacks the issuer's signed status.
- Tests: every case in the spec's **Testing Decisions** except **Frontend** and **By hand**.

## Not in this ticket

The share flow in the interface, its copy, and the enterprise-boundary row (ticket 02).

## Notes

- **2026-12-01, closed.** Implemented on the spec's integration branch.
