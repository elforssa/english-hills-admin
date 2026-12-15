# ADR-021: Centre identity lives in each centre's database and is read on the server

## Status

**Proposed** (2026-12-07) with the [branding and contacts plan](../plans/branding-contacts.md), revision BRC-r3 (BRC-r1 was reviewed CHANGES REQUIRED; points 3, 5 and 6 below were made more precise in BRC-r2, and point 3 reworded in BRC-r3). The plan was approved by the owner for architecture only on 2026-12-07 (D1–D10 = A); pull request 1 (#256) is implemented to BRC-r4 and not merged or released (see the plan's implementation record). This record stays proposed until the owner accepts it or the implementation is released. **Corrected on 2026-12-08 with BRC-r4,** approved by the owner for architecture only that day (D11 = A, D12 = A): point 3 and the fourth consequence are withdrawn and replaced as written under [Correction with BRC-r4](#correction-with-brc-r4-2026-12-08). Not implemented; the record stays proposed under the same rule.

## Date

2026-12-07.

## Context

The owner's [SaaS decisions brief](../../saas-decisions-brief.md) sells the platform to other language centres, one separate database per centre with the same code, and asks for « branding and contacts from settings » so that a centre's director changes them without code edits. The repository reading for the plan found three facts that shape the decision:

- The card « Informations du centre » stores a JSON text in the key/value table `app_config`, which admin and director can write directly, which every signed-in role except reception can read whole, and which reception and the anonymous role cannot read at all. Only two features read that row; every page, printed document and e-mail repeats the centre's name, logo and contacts from the code.
- The centre's name is needed on pages shown before sign-in, where there is no account, while migration 143 established that the anonymous role holds no privilege and may execute nothing but the clocks.
- Four database functions of the family portal carry the centre's name or its e-mail domain in their bodies.

## Decision (proposed)

1. **One identity record per centre database**, in a dedicated one-row table with typed, validated columns, and the logo in a second table of the same database. Neither table is reachable directly by any role.
2. **Changes go through commands** that only the director may call, with a version check ([ADR-009](ADR-009-conflicts-never-retryable.md)) and an activity-log entry. The field that decides which e-mail domain may not open a family account has no command.
3. **Reads happen on the server.** The application reads the record with its privileged server client through a function that returns public fields only, and places the values in the page for signed-in and signed-out visitors alike. The read happens when a page is requested, never when the application is built: the build needs no database and no prerendered page holds a centre's values. The anonymous role gets no grant, and no route returns the record as data to an anonymous caller.
4. **Database functions read the same record** through private helpers, instead of carrying the centre's name or domain in their bodies.
5. **The logo is an uploaded picture, never a program:** PNG or JPEG only, checked by content, size-limited, served by the application from its own origin with a fixed type, and only under the address of the current logo.
6. **Reading the identity never decides access.** A failed read gives neutral text; it does not block a page, does not show another centre's values, and is never kept in a cache.
7. **What is not identity stays elsewhere:** the sending address and site address are deployment settings; Supabase Auth e-mail templates are per-project configuration written from the identity when a centre is created; the receipt template and number prefix are their own settings (item 3(c)).

## Consequences

- A director can rebrand a centre without a developer, and a second centre never shows the first centre's name on the surfaces in scope.
- The anonymous-role ratchet of migration 143 is unchanged.
- The application makes a privileged server-side read of public fields; it is cached and refreshed when the director saves.
- Pages that show the identity, which is every page under the root layout, are rendered on the server at each request instead of being prebuilt; the cost is measured at implementation.
- The logo is inside every database backup; it is limited to a small picture.
- Every new page, document or e-mail must take the centre's name, contacts and logo from the record; a test fails when they are typed in code again.
- Supabase Auth e-mails do not follow a later rename by themselves; the operator re-applies the templates.
- A new centre's database starts with the first centre's seed until the « new center » script replaces it.

## Correction with BRC-r4 (2026-12-08)

Approved by the owner for architecture only on 2026-12-08 with the plan's [correction](../plans/branding-contacts.md#approval-record-of-correction-brc-r4). The implementation of point 3 stopped: a page that the framework renders at each request carries its own address, query included, in the page data it sends, so the one-time code of an e-mail link would have been written into the page ([plan, the defect](../plans/branding-contacts.md#the-defect)).

- **Point 3, corrected text. Reads happen on the server, and pages are not rendered for them.** The application reads the record with its privileged server client through a function that returns public fields only. One route of the application answers those public fields, and a second the current logo; every page, signed in or not, asks the first when it opens. No layout and no page reads the record, so every page keeps its rendering mode: the build needs no database and no prerendered page holds a centre's values. The anonymous role gets no grant. Apart from those two routes, nothing answers an anonymous request with something of the centre.
- **Fourth consequence, corrected text.** Pages show the centre's name and logo a moment after their frame, and a director's change reaches other browsers within ten minutes at most, usually five.
- **Withdrawn:** « places the values in the page », « no route returns the record as data to an anonymous caller » and « rendered on the server at each request ».
- **The general rule this exposed** (which pages may be rendered per request, and that no answer repeats its query) is its own decision: [ADR-022](ADR-022-prebuilt-pages-and-the-query.md).

## Alternatives considered

Keeping the JSON row in `app_config`; a function executable by the anonymous role; deployment environment variables; a configuration file per centre; a public storage bucket for the logo. The plan's [options](../plans/branding-contacts.md#options-considered) give the reasons against each.
