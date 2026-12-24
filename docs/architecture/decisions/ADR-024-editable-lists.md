# ADR-024: A centre's programmes, levels, age bands and terms are lists in its database, with stored values that never change

## Status

**Proposed** (2026-12-19) with the [editable lists plan](../plans/editable-lists.md), revision EDL-r2 of 2026-12-20 (item 3(d) of the SaaS queue; EDL-r1 corrected after its independent review). **Approved by the owner for architecture only on 2026-12-20** at head `f9fbe16a4dee26395f7d97e1de0148ae1f8f11bd` ([approval record](../plans/editable-lists.md#approval-record)), with D1–D14 = A, as this record assumes. **Accepted** (2026-12-23): migration 149 released with PR 1 (#265, merge `0430f79`); the application's reads released with PR 2 (#269, merge `a6aaa5b`, `sendReceiptEmail` v22) the same day. The editing cards (PR 3, #270) are not merged.

## Date

2026-12-19.

## Context

- English Hills' vocabulary is typed in the code and in the database's rules: ten programme codes, thirty-six level names, four age categories and four terms, in nineteen check constraints, in about twenty function bodies and in the application's own lists ([inventory](../plans/editable-lists.md#verified-current-state)).
- Migration 140 already put the programmes and their levels in two tables, with the product rule that a stored code never changes and every screen shows the French label; those tables are read only for prices and prospects.
- The SaaS decision is one database per centre, the same code for all, settings only. Another centre must run with its own catalogue; English Hills must stay identical.
- Learners' files, groups, enrollments, charges and issued receipts store these values. Issued receipts are never rewritten.

## Decision (proposed)

1. **Four lists per centre database:** programmes with their levels, age bands and terms. The lists are the only source for the database's checks, the rules and every screen.
2. **A stored value never changes.** A programme and an age band have a fixed code and a name on screen that can change; a level and a term are their own name, fixed once used. No business row is ever rewritten by an edit of a list.
3. **The database refuses unknown values through links to the lists,** never through checks that call a lookup; the same links refuse to delete an item that any row uses, which is why the two level fields that have no rule today (an enrollment's and a charge's) are linked too. Where a link would accept more than today's typed check (the history values, the online codes on a CRM form mapping), a plain check naming only system values keeps today's refusal.
4. **Retire instead of delete.** A used item can only be retired: it is refused for new choices, by the forms and by the database, and stays valid on every row that already carries it. A row may take a retired value only from a row that already exists for the same learner: an existing enrollment from its group or from a charge, and a new enrollment from a charge of the same school year (a payment on an existing balance). A learner with neither cannot be placed in a retired programme's group.
5. **A programme's rules are properties of its row** (course dates required, individual course, default programme, its public), fixed once the programme is used.
6. **Four system lines exist in every centre** with fixed codes: the free line of a payment, the old balances, and the two online programmes, plus one history level name (`CECRL`) that only old receipts and old balances carry. They are the only values that remain in function bodies and checks; the history values are never newly chosen, on any path; the payment functions and the online module are not changed.
7. **The director alone edits the lists,** through commands with a version check and a journal entry; no API role writes a list table; every signed-in account reads the lists through one function, and so does the receipt e-mail function when it sends.
8. **The school year is not a list:** it stays 1 September to 31 August for every centre.

## Consequences

- A new centre gets its own catalogue from its first day, provided the « new center » script replaces the starting rows while its database is empty.
- English Hills' lists start as today's typed values; identity is proven by recordings of the code before the change, by asking the old and the new rules the same questions, and by fingerprints of the business tables at the release.
- A renamed programme shows its new name everywhere, reprints of old receipts included; the journal keeps each rename.
- Once a centre has used an item of its own, the typed checks cannot come back: recovery then goes forward, through the lists.
- The receipt e-mail function depends on one more database read at each send and is redeployed once.

## Alternatives considered

Typed values per centre in the code or in a deployment file; the key/value settings table; generated identifiers in place of the stored codes; checks that call a lookup function; triggers as the only guard; a display name for levels and terms; freezing a programme's name on each receipt; a school-year start per centre. The plan's [options](../plans/editable-lists.md#options-considered) and decisions give the reasons.
