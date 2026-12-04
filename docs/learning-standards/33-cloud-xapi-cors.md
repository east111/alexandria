# CORS on the hosted xAPI endpoints

Triage: ready-for-agent
Type: task
Repos: alexandria-cloud
Part of: docs/learning-standards-spec.md

Spec: Record store (hosted service); user stories for integrators. Left open by tickets 20 and 21 and listed under the record store's known limits in the conformance statement.

## What to build

A browser-based xAPI client on another origin (a reporting dashboard, an authoring tool's preview) cannot call an organisation's record store: `/xapi/` answers no CORS headers, so the browser blocks the response and refuses every preflight.

- Every response under `/xapi/` carries CORS headers, and `OPTIONS` preflights under `/xapi/` are answered before authentication, with no body.
- Allowed request headers: `Authorization`, `Content-Type`, `X-Experience-API-Version`, `If-Match`, `If-None-Match`. Allowed methods: `GET`, `HEAD`, `PUT`, `POST`, `DELETE`, `OPTIONS`. Exposed response headers: `X-Experience-API-Version`, `X-Experience-API-Consistent-Through`, `Last-Modified`, `ETag`, `Location`.
- Interface credentials travel in the `Authorization` header, never in cookies. `Access-Control-Allow-Credentials` is never sent, so a page cannot ride an administrator's console session into `/xapi/`.
- 401, 403 and error responses carry the same CORS headers, so a client can read why it was refused.
- The 1.0.3 alternate request syntax (a form POST with `method=`), which exists for clients that cannot send custom headers cross-origin, keeps working as today.
- `/api`, `/auth` and the console get no new CORS headers.
- The `/xapi/` rate limits and the residency refusal apply to cross-origin requests as to any other. A preflight is not counted against a credential.

## Acceptance criteria

- [ ] Integration test: a preflight from another origin for a statements `POST` with `Authorization` and `X-Experience-API-Version` gets the allowed origin, methods and headers, and no `Access-Control-Allow-Credentials`.
- [ ] Integration test: a cross-origin `GET` of statements with a valid credential exposes `X-Experience-API-Consistent-Through`; a wrong credential gets 401 with CORS headers.
- [ ] Integration test: `/api` and `/auth` responses carry no CORS headers.
- [ ] The conformance suite still passes for 1.0.3 and 2.0.
- [ ] The record store section of `docs/organisations.md` and the app's conformance statement drop the "No CORS" limit (propose the edits; wait for the owner's go-ahead).
- [ ] fmt, clippy and the existing record store tests pass.

## Pointers

- `src/xapi_store/mod.rs` (the `/xapi/` router), `src/ratelimit.rs`.
- `tower-http` is already a dependency; its `cors` feature is not enabled yet.
- Tests beside the existing record store integration tests, against Postgres.

## Notes

- 2026-12-04: ticket written from the owner's answers to the follow-up questions. The work is in the hosted service repository; the ticket lives here with the rest of the learning standards tickets.
- Open question: any origin (`Access-Control-Allow-Origin: *`, the usual choice for record stores, safe here because nothing rides on cookies), or a per-organisation allow-list an administrator sets in the console? This ticket assumes any origin unless the owner chooses the list.
