# Learning standards follow-ups: honest shares, guardian approval, deletion that sticks

Status: draft
Updated: 2026-12-04
Triage: ready-for-agent
Repos: alexandria, alexandria-cloud

The learning standards work ([learning-standards-spec.md](learning-standards-spec.md), tickets 01 to 29) is built. Its review left owner decisions, taken on 2026-12-04 and final. This spec turns them into tickets and records what is kept as built. Background: the guardian link in [architecture.md](architecture.md#roles-modes--guardianship) and [protocol-specification.md](protocol-specification.md#guardian-link-protocol), the chat's Allow / Don't allow cards and guardian approvals in [ai-chat-spec.md](ai-chat-spec.md) (section 26, "Chat actions" and "Minors"), the conformance statement [learning-standards-conformance.md](learning-standards-conformance.md). Vocabulary: [GLOSSARY.md](../GLOSSARY.md) and the parent spec's Vocabulary section.

The project is pre-launch with disposable data. Every change below replaces the legacy path and its seeds; there are no data migrations and no compatibility shims.

## Problem Statement

- **The parent spec promises more than a record share can give.** Story 32 and the "Recipient identifier" rule say no recipient can link its identifier to the learner's DID. A record share answers a request the organisation addressed to the learner's DID, under a grant the learner signs with that DID, so the organisation knows whose records it receives. The promise holds for record destinations, not for shares.
- **Forwarding is invisible to the learner.** The hosted service copies shared records to an organisation's own store, but the learner's access log shows reads through the hosted service only, not the copy (story 38).
- **Ending a share leaves documents behind.** State and agent profile documents an organisation's tools keyed to the share's identifier stay for 180 days after a revoke, a narrowing or the end of the learner's enrolment, and the tools can keep writing more.
- **Supervised profiles have no guardian step for sharing.** Adding a record destination is refused outright; an organisation grant, with or without records, goes ahead with no guardian involved. Story 42 asks for the same consent rules as any other guardian-supervised action, and the chat already has a guardian approval that works across devices.
- **Deleting a record does not stick.** Deleting an activity log entry removes the row, but a writer that reports the same event again (a relaunch, a package session folded again) writes it back.

## Solution

- **The spec says what a share reveals.** A record share names the learner to the organisation by its nature. The no-linking promise covers record destinations; recipient identifiers still stop two recipients from matching records by identifier.
- **Every forwarded copy is in the learner's access log.** One entry per forwarded batch: "copied to <organisation>'s own record store".
- **Documents go with the share.** Revoking deletes the state and agent profile documents keyed to the share's identifier, narrowing deletes those for courses no longer in scope, the end of an enrolment deletes them too, and the record store refuses new ones under a revoked share's identifier.
- **A guardian allows or declines, from their own device, and can withdraw later.** On a supervised profile, adding a record destination and every organisation grant become requests. They travel sealed over the existing guardian link, the guardian answers on a card with Allow and Don't allow, and nothing is sent anywhere until they allow it.
- **Deleted records stay deleted.** Deleting a record leaves a tombstone keyed by the event's id, and a writer that reports the event again is ignored.

## User Stories

1. As a learner, I want the consent screen and the docs to say plainly that an organisation I share records with knows they are mine, so that I am not promised more privacy than I get.
2. As a learner, I want to see every time the hosted service copied my records to an organisation's own store, so that I know where copies are.
3. As a learner, I want revoking or narrowing a share, or leaving the organisation, to delete what its tools stored against my share's identifier, and to stop them storing more after a revoke, so that ending a share means the same for documents as for statements.
4. As a learner, I want a record I deleted never to come back, so that deleting means what it says.
5. As a supervised learner, I want to ask my guardian to allow a record destination or an organisation's request instead of being refused or going unsupervised, so that I can share with their agreement.
6. As a supervised learner, I want to see that a request is waiting, allowed, not allowed or withdrawn, and to cancel it, so that I know where it stands.
7. As a guardian, I want to be told when my ward asks for anything that needs my approval, so that I do not have to keep checking.
8. As a guardian, I want to see where records or skills would go, which courses, whether individual answers are included and how my ward will be identified, so that I can decide knowing what is shared.
9. As a guardian, I want to answer only from my own device, so that nobody holding my ward's device can approve on my behalf.
10. As a guardian, I want to withdraw something I allowed, so that I can end a share or destination I no longer agree with.
11. As a maintainer, I want one guardian approval queue for every kind of request, so that remote model connections and sharing follow one tested path.

## Decisions

### Owner decisions, 2026-12-04

1. **What a record share reveals** (reverses the first draft's per-share signing key). A record share names the learner to the organisation by its nature: the request is addressed to the learner's DID and the grant is signed with it. The no-linking promise covers record destinations only. Recipient identifiers (HKDF-SHA256 per-recipient keys, HMAC-SHA256 statement and registration identifiers) still stop two recipients from matching records by identifier. Batches keep their format; no per-share key; the hosted service keeps the learner's DID on the statements it holds. The parent spec's story 32 and "Recipient identifier" text, and the conformance statement, are amended to say so.
2. **Forwarding in the access log** (story 38). One access log entry per forwarded batch, reading "copied to <organisation>'s own record store".
3. **Documents go with the share.** State and agent profile documents keyed to a share's identifier are deleted when the share is revoked, when it is narrowed (for courses no longer in scope) and when the learner's enrolment with the organisation ends. The record store refuses new state and agent profile writes under a revoked share's identifier.
4. **Guardian approval, built now**, reusing the chat's Allow / Don't allow approval cards:
   - On a supervised profile, adding a record destination and **every organisation grant** (skills, records or both) go through the guardian.
   - A guardian can **withdraw** an allowed destination or grant later; it ends as if the learner had removed or revoked it.
   - With several guardians, **the first answer settles** a request.
   - Model connection requests share the queue and its behaviour, **notifications included**.
   - Before/after mocks, desktop and phone, light and dark, are signed off before any interface work, and show all the user-visible wording for sign-off.
5. **Deletion tombstones.** Deleting an activity log entry leaves a tombstone keyed by event id, so a re-report does not bring it back. Retention is decided in Implementation Decisions → 4.
6. **Wording.** The forwarding entry reads "copied to <organisation>'s own record store". All other user-visible wording is this spec's proposed text, shown in the mocks for sign-off.

### Kept as built

Decided, no work:

- Narrowing a share deletes, voids at the organisation's own store and tombstones the records outside the narrowed scope.
- Only a revoke (and a narrowing, above) sends voiding statements to the organisation's own store. Records the hosted service deletes at the end of an enrolment or by retention are not voided there, and deleting a record on the device voids nothing anywhere.
- Statements an organisation's own tools write are not forwarded.
- A course made only of package elements issues no credential.
- The record store takes any absolute IRI as an account home page.
- Extracted package files are deleted after 14 days unused.
- Recipient identifiers stay as derived today (see Notes on the hash used).
- A cmi5 unit may send `initialized` before it reads the learner preferences document.
- The record share wire format and the hosted service's statement table.
- The share consent's identifier note, which already says the organisation can tell the records are the learner's.

## Implementation Decisions

### 1. What a share reveals

Stated in the parent spec and the conformance statement (ticket 08), in these words or close to them:

- A record share is a grant to an organisation that asked you for your records by your DID. It knows the records are yours, and its administrators see who holds an active share.
- Recipient identifiers still differ per recipient, so two recipients cannot match your records by identifier. Matching on timestamps and course remains possible, as the parent spec's Further Notes say.
- A record destination you add yourself never learns your DID unless you choose to use it.

Story 32 becomes: "As a learner, I want each recipient to see an identifier made only for them, so that two recipients cannot match my records by their identifiers, and so that a store I send to directly cannot link them to my DID unless I choose." The "Recipient identifier" rule in Sending records keeps its derivation and says the "cannot be linked to the learner's DID" part applies to record destinations; a record share is tied to the learner by its grant.

### 2. Forwarded copies in the access log

- When the forwarding worker finishes a batch, it writes one access log entry for each learner whose records the store accepted in that batch, in one write, in the transaction that records the outcome. A batch is one claimed request of up to 50 statements, including the statements re-sent one by one after the store refused the batch, so a refusal never multiplies entries.
- The entry is a named entry of a new kind, `forwarded`, beside console views and record store reads. The learner's access log endpoint returns each entry's kind, and the app shows a `forwarded` entry as "Copied to {organisation}'s own record store" with its time.
- Voiding statements, attempts that failed and rows cancelled before sending write nothing: none of them leaves a new copy at the store.
- The access log's existing 24-month retention applies.
- Record store reads currently reach the app with the role `record_store` and are shown through the console-view sentence, which prints that raw value. The same ticket gives them their own kind and sentence ("Read through {organisation}'s record store").

### 3. Documents go with the share

The share's identifier is the account its grant names. Its documents are the `state` and `agent_profile` documents whose agent is that account; activity profile documents name no learner and are never touched.

- **Revoke**, and an update that drops the record scope (which ends a share for records as a revoke does): delete all of them, in the transaction that records it.
- **Narrowing:** delete the `state` documents whose activity sits under a course the share no longer covers, in the transaction that records the narrowing, using the same course rule as statements (activity ids `<creator>/courses/<id>/...`). Agent profile documents name no course and stay.
- **End of enrolment:** when the learner's records are reduced to counts and deleted, delete the documents of every share that learner holds with the organisation, in the same transaction, both when the enrolment endpoint ends it and in the sweep.
- **Shared accounts:** while another active share of the same learner with the same organisation names the same account (possible only with the learner's own DID or the same proposed account), a revoke or narrowing of one of them leaves the documents.
- **Refusing new writes:** a revoked share's account is recorded for the organisation. A `PUT` or `POST` of a `state` or `agent_profile` document under it is refused with 403 and an xAPI error body, and nothing is stored. Reads find nothing. The record is lifted when a new active share names the same account (own DID or proposed account); a pairwise account is never named again, so its record stays as long as the share's statement tombstones do.
- The learner-facing revoke and narrow texts for a share say documents go too.

### 4. Deletion tombstones

- Deleting records (one, a selection, or everything) writes a tombstone per deleted record in the same transaction: the BLAKE3 hash of the record's local id, the record's registration, and the time. The hash keeps any part of the record, such as a verb inside a local id, out of the row; the profile database's encryption is what protects it at rest.
- Every learning record writer, and the cmi5 unit statements written beside them, checks for a tombstone before writing and writes nothing when one matches. A tombstoned record is never queued, sent or exported.
- **Retention:** a tombstone is kept while its registration (the enrolment or package attempt) still exists on the device, and swept at profile open once it does not, because nothing can report an event under a registration that is gone. A tombstone with no registration is kept for the profile's life. Tombstones are device-local, like the records, and go with the profile.
- Records removed by the log's size limit get no tombstone: that is not the learner deleting them. A pruned record reported again is written again; recipients that already hold it see the same statement id and count it a duplicate.
- Deleting still voids nothing at recipients, as built. The delete confirmation's wording is unchanged.

### 5. Guardian approval

**Who is supervised.** The predicate the destinations code uses today: the holder is a minor by birthdate, or the profile has an active guardian link as a ward. It moves to one shared place and covers destinations and grants.

**What needs approval.** Adding a record destination, and every organisation grant: skills, records or both. Narrowing a grant, removing a destination and revoking a grant need no approval: they only reduce sharing. Any other grant update the format allows goes through the guardian.

**Where the guardian answers: their own device, always.** The guardian link is cross-device and cross-user by design, so oversight cannot be forged on the ward's device. The ward's profile never shows an Allow control. A request travels sealed over `/alexandria/guardian/1.0` on the next guardian sync, which runs periodically and when either side opens the guardian screens; asking also starts a sync. If the guardian is offline, the request waits. This is the path remote model approvals already use.

**One queue for every kind of request.** The chat's approval channel is specific to model connections in its wire message, its two tables and its interface. It becomes one guardian approval queue with a kind: model connection, record destination, organisation grant. Pre-launch, the AI-specific tables and wire payload are replaced, not kept beside the new ones. Every kind behaves the same: notifications, several guardians, withdrawal. Each kind states what binds a decision: a model connection, its endpoint, as today; a destination or a grant, a digest of the exact request the guardian saw, so any change to it needs a new request. The tables stay out of device sync, and the existing test that guards this lists them. Payload fields are bounded, as they are today.

**What the guardian sees**, on a card headed "{ward} is asking to", with Allow and Don't allow, on the child's page under a requests section shared by every kind:

- A record destination: the store's address, whether it is on the ward's device or a private network, the courses by title, whether individual responses are included, the identifier the records will carry (made only for this store, or the ward's own), and that records already sent cannot be recalled. Never the key or secret the store issued, and never the records.
- An organisation grant: the organisation's name and verified domain, the request's purpose, the skills, whether it stays up to date, and when there are records, the courses, whether individual responses are included, the identifier choice (including the proposed account's home page), what revoking deletes and what it cannot recall. Also when the request expires.
- A model connection: as today (name, endpoint, model).

**Notifications.** A new request raises a local notification on the guardian's device, and a decision or a withdrawal raises one on the ward's. They are local producers, like completed guardian links, with no remote push. Every kind, model connections included.

**Several guardians.** A request goes to every active guardian link. The first answer the ward applies settles it; the other guardians' cards show it as answered and offer no Allow. Any guardian may withdraw an allowed request.

**While a request is pending:**

- Destination: the app checks the address and the private-address confirmation as the preview does now, then stores a pending destination: address, network kind, the store-issued key and secret (in the encrypted secrets table, as for a destination), scope, identifier choice and the derived identifier. It is not a recipient, nothing is queued, and the store is not contacted. The destinations panel shows it as waiting, with Cancel.
- Grant: nothing is signed or sent to the organisation, which learns nothing, not even that a guardian was asked. The access request shows as waiting for the guardian, with Cancel.
- Cancel deletes what is pending (a destination's secret included) and tells the guardians on the next sync; their cards show the request as withdrawn by the ward and offer no Allow.
- A grant request expires with the organisation's access request. The cards then show it as expired and offer no Allow.

**When the answer arrives:**

- Allow, destination: the ward's device finishes adding it on its next sending pass: version negotiation, the destination row, the records in scope queued, and sending. A failure then (an unreachable store, a refused version) shows on the destination and is retried; the learner can remove it.
- Allow, grant: the ward's device signs the grant and sends it, at once if the vault is unlocked, else at the next unlock. If the access request expired meanwhile, nothing is sent and the learner is told.
- Allow, model connection: as today.
- Don't allow: whatever is pending is deleted and the learner sees that their guardian did not allow it until they dismiss it. They may ask again, which is a new request.

**Withdrawal.** A guardian can withdraw an allowed request from its card at any time. When the withdrawal reaches the ward's device:

- Destination: removed exactly as the learner removing it: sending stops, the store is asked to void what it received, and the outcome is logged.
- Grant: sending stops at once (the share's recipient and queue go, as a learner's revoke does first), and the revoke statement is signed and sent at once if the vault is unlocked, else at the next unlock. The hosted service then deletes as on any revoke.
- Model connection: as today.
- The learner is told, and the card on both sides shows it as withdrawn. Using it again needs a new request.

**Mocks first.** Before/after mocks, desktop and phone, light and dark, are drawn and signed off before any interface ticket starts. They carry every string for sign-off: the ask button ("Ask {guardian} to allow"), the waiting, not-allowed, withdrawn and expired labels, the card heading ("{ward} is asking to") and its lines for each kind, the withdraw control and its confirmation, the notifications, and the new access log and revoke texts.

## Testing Decisions

Tests drive what a learner, a guardian, an organisation or an external tool can observe, at the seams the parent spec set up.

1. **Host seam (Rust, in-memory database).**
   - Guardian queue: two profiles exchange requests and answers through `handle_guardian_request`, as the existing approval test does. A ward's request reaches only its guardians and an answer only its ward; an answer for a request that changed, was cancelled or expired does not apply; with two guardians the first answer settles it; nothing is sent, queued or signed before Allow; after Allow a destination is added and records queue, and a grant is signed; after Don't allow nothing pending remains and the secret is gone; a withdrawal removes a destination with voiding and revokes a grant; skill-only grants on a supervised profile wait for Allow; notifications are recorded once per request, answer and withdrawal; the model connection tests still pass; the new tables are not device-synced.
   - Tombstones: delete, report the same event again, nothing is written or queued; delete all, every writer repeated, the log stays empty; removing the registration and reopening the profile sweeps its tombstones; pruning by the size limit leaves none.
2. **Record store seam (hosted service, HTTP against Postgres).** A forwarded batch writes one access log entry per learner whose records the store accepted, singles after a refusal included, and nothing for voids or failures. Documents: a revoke deletes the share account's state and agent profile documents; a narrowing deletes its state documents under removed courses only; the end of an enrolment deletes them for every share of that learner; activity profiles and other agents' documents stay; another active share naming the same account keeps them; writes under a revoked share's account are refused with 403 until a new share names it.
3. **Interface (Vitest and the desktop UI harness).** The ask button and waiting state on a supervised profile, the guardian card's Allow, Don't allow and withdraw for each kind and state, and the new access log and revoke sentences.

## Out of Scope

- Hiding the learner from the organisation they share with, or making the grant pseudonymous.
- Tombstones for records the size limit removes, and voiding at recipients when a record is deleted locally.
- Any change to the kept-as-built items above.

## Tickets

Three pull requests: the app's tombstones, the hosted service's half, and guardian approval, which starts with the mocks. Documentation last.

**Hosted service**

- [01 Forwarded copies in the access log](learning-standards-followups/01-forwarding-access-log.md)
- [02 Documents go with the share](learning-standards-followups/02-share-documents.md)

**Activity log (app)**

- [03 Deletion tombstones in the activity log](learning-standards-followups/03-deletion-tombstones.md)

**Guardian approval (app)**

- [04 Guardian approval mocks](learning-standards-followups/04-guardian-approval-mocks.md) (owner sign-off)
- [05 One guardian approval queue](learning-standards-followups/05-guardian-approval-queue.md)
- [06 Guardian approval for record destinations](learning-standards-followups/06-guardian-approval-destinations.md)
- [07 Guardian approval for organisation grants](learning-standards-followups/07-guardian-approval-grants.md)

**Docs**

- [08 Docs, the parent spec and the conformance statement](learning-standards-followups/08-docs-and-conformance.md)

## Notes

- 2026-12-04: Spec written from the owner's decisions on the learning standards review. Findings while reading the code:
  - The owner's list keeps "BLAKE3 recipient identifiers". Recipient identifiers (the pairwise actor, statement and registration identifiers) are derived with HKDF-SHA256 and HMAC-SHA256 in `alexandria_studio::xapi::identifiers`; BLAKE3 keys the per-package learner identifier given to content and the cmi5 registration. Read as "identifier derivation is kept as built"; nothing here changes either.
  - The guardian approval channel is specific to model connections end to end, and its guardian-side buttons read Approve, Decline and Withdraw rather than the chat cards' Allow and Don't allow. No notification reaches a guardian when a ward asks today.
  - Organisation grants on supervised profiles go ahead with no guardian step (ticket 17 of the parent spec), while record destinations are refused outright (ticket 16).
  - Record store reads appear in the learner's access log through the console-view sentence with the raw role `record_store`.
- 2026-12-04: Owner answers to the first draft's questions. The per-share signing key and its three tickets are dropped: it could not hide the learner from the organisation that asked, so the spec is amended to say what a share reveals instead. Guardians can withdraw; the first of several guardians to answer settles a request; skill-only grants on supervised profiles need a guardian too; documents also go on narrowing and at the end of an enrolment, and writes under a revoked share's identifier are refused; model connection requests notify guardians too; the forwarding entry says "own record store". Tickets renumbered 01 to 08. No open questions remain.
