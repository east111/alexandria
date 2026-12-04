# 04 Guardian approval mocks

Triage: done
Type: task
Repos: alexandria
Part of: alexandria/docs/learning-standards-followups-spec.md
Blocked by: none

Spec: Decisions 4 and 6; Implementation Decisions → 5 ("Mocks first"); user stories 5 to 10.

## What to build

Before/after boards, each screen on desktop and phone, in light and dark, drawn from the current screens and design tokens:

- Ward, record destination: the consent screen with the ask button in place of "Approve and send"; the destinations panel with a store waiting (with Cancel), allowed, not allowed, and withdrawn by the guardian.
- Ward, organisation grant: the request card (skills only, records only, both) with the ask button; the request waiting for the guardian (with Cancel); not allowed; expired; an active grant withdrawn by the guardian.
- Guardian, child page: one requests section holding cards of every kind (model connection, record destination, organisation grant), each headed "{ward} is asking to" with Allow and Don't allow, in every state (pending, allowed with a withdraw control, not allowed, withdrawn by the ward, withdrawn by a guardian, answered by another guardian, expired), and the withdraw confirmation. The model connection card moves from Approve/Decline to the same card.
- Notifications: a new request on the guardian's device; an answer and a withdrawal on the ward's.
- The other new strings in context: the access log's "Copied to {organisation}'s own record store" and "Read through {organisation}'s record store" entries, and the share revoke and narrow texts that mention documents (tickets 01 and 02).

Every string is the spec's proposed text (Implementation Decisions → 5, "Mocks first"), laid out on the boards so the owner signs off the wording with the screens. Dialogs and cards stand off the page; no zoom or pan button clusters; layouts fill the space available. HITL: the owner signs off before tickets 06 and 07 start their interface work.

## Acceptance criteria

- [x] Boards shown to the owner; sign-off, any changes to screens or wording, noted here.

## Pointers

`src/components/guardian/GuardianAiRequests.vue`, `src/pages/guardian/ChildDetail.vue`, the chat's action card (`src/components/chat/ChatActionCard.vue`), `src/components/records/` (destinations panel and consent), `src/components/organisations/OrgAccess.vue`, `src/components/organisations/OrgRequests.vue` (the access request card).

## Notes

### 2026-12-04: signed off

The owner signed off the boards on 2026-12-04, kept outside the repository, with these 12 choices:

1. Every ward-side state names the guardian.
2. With several guardians the button says "Ask your guardians to allow", and the answer names who gave it.
3. A skills-only request gets two ask buttons.
4. A destination that was not allowed or was withdrawn stays listed until dismissed, with no "Ask again".
5. Cancel request has no confirmation.
6. The sidebar's "My Children" gets a red count, and the child's page has the sections "Waiting for you" and "Answered".
7. Notifications name nobody.
8. "Recent views" becomes "Recent access".
9. The notifications empty hint mentions guardian requests.
10. An answered request collapses to one line, with a Withdraw link.
11. "{org} knows these records are {name}'s." stays.
12. The ward's AI-connection labels move to the Allow wording.

Accepted notes where the spec's wording did not fit:

- Don't allow sends the request back to the inbox with a notice until it is dismissed.
- RecordConsent gets a supervised variant of "Nothing is sent until you approve".
- A decline is final.
- Withdraw asks for confirmation.
