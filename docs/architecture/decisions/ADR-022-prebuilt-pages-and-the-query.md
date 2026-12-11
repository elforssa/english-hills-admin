# ADR-022: Pages before sign-in are prebuilt, and no answer repeats its query

## Status

**Proposed** (2026-12-08) with correction BRC-r4 of the [branding and contacts plan](../plans/branding-contacts.md#the-rendering-rule-and-its-test). The correction was approved by the owner for architecture only on 2026-12-08 ([approval record](../plans/branding-contacts.md#approval-record-of-correction-brc-r4)). Implemented in pull request #256 (not merged): `scripts/test-rendering-rule.mjs` with `scripts/fixtures/rendering-rule.json`, run in Verify. This record stays proposed until the owner accepts it or the implementation is released.

## Date

2026-12-08.

## Context

- The Auth e-mail links carry a one-time code in the query of `/auth/confirm`, and `/inscription-compte` and `/login` receive a code or an error text in theirs. [ADR-017](ADR-017-auth-links-verify-on-click.md) and the e-mail links plan keep that code out of everything the application writes.
- In the installed Next.js 15.5, a page rendered at each request carries the request's address, query included, in the page data sent with it. A prebuilt page does not: it is built without a request. This is not in the framework's documentation; it was found in the installed source and measured on 2026-12-08 ([plan, the defect](../plans/branding-contacts.md#the-defect)).
- So the e-mail links rule held only because `/auth/confirm` was prebuilt, and no document said so. Plan BRC-r3 made every page per request for another reason and broke it; an existing test stopped the implementation before any merge.
- On `main`, thirteen pages are rendered per request, all behind a session: twelve because their address holds a record's id, and one redirect that reads named filters. They return their query to the signed-in person who asked.

## Decision (proposed)

1. **A page that can be opened without a session is prebuilt.** It is never rendered per request and never rebuilt by the server after the build.
2. **No answer to an anonymous request contains a value taken from its query,** in its body or in a header: pages, redirects and route handlers alike. **Two exceptions are pinned,** each needing something an anonymous caller cannot make up: the Meta webhook answers `hub.challenge` when the verify token equals the deployment's secret, as Meta's subscription check requires; and the sign-in callback, after a successful code exchange, redirects to the `next` path when it is a path of the application that the role may open. A further exception needs an architecture decision.
3. **The pages rendered per request are a fixed, pinned list,** each behind a session. The list grows only by an architecture decision, and no secret is ever put in the query of one of them.
4. **No layout reads the request or the database.** Data that every page needs is delivered by a route, not by rendering.
5. **A test enforces 1 to 4 for every route of the build,** by a census of rendering modes against a pinned list and by a marked request to every page and `GET` route, signed out and with each role; each exception of point 2 is pinned with its exact expected answer.
6. **A change of rendering or caching mode is a security-relevant change.** Its plan states what the framework adds to the answer beyond the application's own markup, and measures it.

## Consequences

- A value that every page shows and that can change without a deployment (the centre's identity today) arrives a moment after the page's frame.
- A new public page is covered by the test without editing it; a new per-request page fails the build until it is decided and pinned.
- The thirteen per-request pages keep returning their query to their signed-in user; that is recorded and bounded, not removed.

## Alternatives considered

Rendering every page per request; rendering only signed-in pages per request; prebuilt pages rebuilt by the server; moving secrets out of the query. The plan's [options](../plans/branding-contacts.md#options) give the reasons.
