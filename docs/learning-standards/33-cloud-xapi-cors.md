# CORS on the hosted xAPI endpoints

Triage: done
Type: task
Repos: alexandria-cloud
Part of: docs/learning-standards-spec.md

Spec: Record store (hosted service); user stories for integrators. Left open by tickets 20 and 21 and listed under the record store's known limits in the conformance statement.

## What to build

A browser-based xAPI client on another origin (a reporting dashboard, an authoring tool's preview) cannot call an organisation's record store: `/xapi/` answers no CORS headers, so the browser blocks the response and refuses every preflight.

- Each organisation keeps a list of allowed origins for its record store, set by an administrator in the console beside the interface credentials (Operations → Record store). The list starts empty, so nothing changes for an organisation until it adds an origin. An entry is an exact origin: scheme, host and optional port, `https` only except `http://localhost` and loopback addresses; no wildcards, paths or `*`. Adding and removing an origin go on the audit chain, like credentials.
- A request under an organisation's `/xapi/<organisation id>/` base from an origin on that organisation's list gets CORS headers naming that origin (never `*`) and `Vary: Origin`. A request from any other origin gets no CORS headers, so the browser refuses it; a preflight from an unlisted origin is answered 403 with no CORS headers. Requests with no `Origin` header (server-side clients) are unaffected.
- `OPTIONS` preflights under `/xapi/` are answered before authentication, with no body, from the list of the organisation the path names.
- Allowed request headers: `Authorization`, `Content-Type`, `X-Experience-API-Version`, `If-Match`, `If-None-Match`. Allowed methods: `GET`, `HEAD`, `PUT`, `POST`, `DELETE`, `OPTIONS`. Exposed response headers: `X-Experience-API-Version`, `X-Experience-API-Consistent-Through`, `Last-Modified`, `ETag`, `Location`.
- Interface credentials travel in the `Authorization` header, never in cookies. `Access-Control-Allow-Credentials` is never sent, so a page cannot ride an administrator's console session into `/xapi/`.
- For a listed origin, 401, 403 and error responses carry the same CORS headers, so the client can read why it was refused.
- The 1.0.3 alternate request syntax (a form POST with `method=`), which exists for clients that cannot send custom headers cross-origin, keeps working as today.
- `/api`, `/auth` and the console get no new CORS headers.
- The `/xapi/` rate limits and the residency refusal apply to cross-origin requests as to any other. A preflight is not counted against a credential.

## Acceptance criteria

- [x] Integration test: a preflight from a listed origin for a statements `POST` with `Authorization` and `X-Experience-API-Version` gets that origin, the allowed methods and headers, and no `Access-Control-Allow-Credentials`.
- [x] Integration test: a preflight from an unlisted origin, and from an origin listed only by another organisation, is 403 with no CORS headers; a request with no `Origin` behaves as today.
- [x] Integration test: an administrator adds and removes an origin through the console API; each change is audited; a malformed or wildcard origin is refused.
- [x] Integration test: a cross-origin `GET` of statements from a listed origin with a valid credential exposes `X-Experience-API-Consistent-Through`; a wrong credential gets 401 with CORS headers.
- [x] Integration test: `/api` and `/auth` responses carry no CORS headers.
- [x] The conformance suite still passes for 1.0.3 and 2.0.
- [x] The record store section of `docs/organisations.md` and the app's conformance statement drop the "No CORS" limit (propose the edits; wait for the owner's go-ahead).
- [x] fmt, clippy and the existing record store tests pass.

## Pointers

- `src/xapi_store/mod.rs` (the `/xapi/` router), `src/xapi_store/credentials.rs` and its console page (where the origin list sits beside the credentials), `src/ratelimit.rs`.
- The list is per organisation and tenant-scoped like the rest; a new table needs row-level security like the credentials table.
- `tower-http` is already a dependency. Its `cors` layer can take a predicate, but the allowed set depends on the organisation in the path, so a small handler of our own may read more simply.
- Tests beside the existing record store integration tests, against Postgres.

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions. The work is in the hosted service repository; the ticket lives here with the rest of the learning standards tickets.
- 2026-12-04: the owner chose a per-organisation allow-list of origins set in the console; other origins are refused, and `*` is never sent.
- 2026-12-04: backend built in the hosted service (commit 26bf01f; 8e79465 before a rebase). A migration adds the per-organisation origin table with row-level security; the console API lists, adds and removes origins (`/api/xapi/origins`), each change on the audit chain (`xapi.origin_added`, `xapi.origin_removed`). An origin is normalised to scheme, host and port and refused when it is `*`, carries a path, query, fragment or user info, or is plain `http` other than localhost or loopback. One middleware, outermost, answers `/xapi/<organisation id>/` preflights before authentication (204 with the listed origin, or 403 bare) and adds the origin, `Vary: Origin` and the exposed headers to every response for a listed origin, refusals included. `Access-Control-Allow-Credentials` is never sent. Preflights are rate limited by address in the record store class and never charged to a credential.
- 2026-12-04: tests: five integration tests in `tests/xapi_cors.rs` against Postgres 19 (red: four of five failed with the middleware unwired; green: all pass) plus unit tests for normalisation. The full test suite, the conformance suite (1.0.3: 1365 of 1365; 2.0.0: 1435 of 1435), fmt and clippy pass.
- 2026-12-04: awaiting mock sign-off. The console section that lists, adds and removes origins (Operations → Record store, beside the interface credentials) is visible UI and is not built; its before/after mock went to the owner with the build report. The edits to `docs/organisations.md` and the conformance statement are proposed, not made. The ticket closes when the console section is built after sign-off.
- 2026-12-04: review follow-up (hosted service commit 28a8b9e; 67d83b0 before a rebase). A request that is not a preflight now passes the rate limiter before its origin is looked up, and a rate limit answer (429) is returned without the lookup, so it carries no CORS headers: a browser page sees it as a failed request and retries later. Every answer to a record store request with an `Origin` now carries `Vary: Origin`, listed or not, preflight refusals included. New test in `tests/ratelimit.rs` (red against the earlier middleware: no `Vary` on the 429). `tests/xapi_cors.rs`, `tests/ratelimit.rs`, fmt and clippy pass. In the full suite against a reused database, `tests/status_lists.rs` fails two tests that sign with fixed issuer keys; that is ticket 35's Cloud row, not this change.
- 2026-12-04: doc proposal, corrected. `docs/organisations.md` has no "No CORS" line to drop: its record store section gains a short description of the allowed origins (who sets them, exact origins only, no credentials mode, rate limit answers carry no CORS headers). The app's conformance statement drops its "No CORS" known limit.
- 2026-12-04: console section built from the signed-off mock (hosted service commit b8645fa). Operations → Record store gains "Browser origins" after the credentials: a line on what the list is for, an origin field with Add origin, the hint "One exact origin: https, a host and an optional port. http only for localhost. No paths or wildcards.", the server's refusal shown under the field (which turns amber), a note when the listed origin differs from what was typed, and a table of origins with when each was added and Remove; on a phone the rows stack. Tests: `web/src/lib/origins.test.ts` and `web/src/components/RecordStoreOrigins.test.ts` (four component tests: lists, adds, shows a refusal, removes). The branch was rebased on the hosted service's main, whose migration 0068 is new, so the origin table's migration is now 0070. Checks after the rebase: `cargo fmt --check`, `cargo clippy --all-targets -D warnings`, the full `cargo test` against Postgres 19 (every test ran, none skipped), the console's `vue-tsc` and vitest (170 passed), `scripts/check-docs.sh` and the commit subject check pass. The edits to `docs/organisations.md` and the conformance statement stay proposed, not made.
