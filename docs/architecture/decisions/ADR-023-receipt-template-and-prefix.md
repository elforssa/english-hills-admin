# ADR-023: One receipt template fed by the centre's identity, and the number prefix as a setting fixed at the first receipt

## Status

**Accepted** (released 2026-12-19). Proposed (2026-12-17) with the [receipt template plan](../plans/receipt-template.md), revision RTP-r1, **approved by the owner for architecture only on 2026-12-18** at head `2ef040d5d52c20a836068f30cdc3559f9c5fbad2` ([approval record](../plans/receipt-template.md#approval-record)), with D1–D8 and D10 = A and D9 = B, as this record assumes. The review notes bound to the implementation narrow point 4 to roles and sessions that run with triggers enabled and extend the guard to insert, delete and truncate of the settings row. Pull request 1 implemented on 2026-12-18 (#262, not merged, migration 148 local only; [implementation record](../plans/receipt-template.md#implementation-record--pull-request-1-262)); one design detail added there for review note 2: a statement-level trigger takes the counter row lock before a direct `UPDATE` or `DELETE` locks the settings row. **Released 2026-12-19:** migration 148 applied and #262 merged as `48dc8dd` and deployed on 2026-12-19, `sendReceiptEmail` v21 deployed the same day ([release record](../plans/receipt-template.md#release-record--migration-148-r2r6-r8-closeout)). Pull request 2 (#263, not merged) removes the old logo file and carries review notes 1 and 2 of #262 ([implementation record](../plans/receipt-template.md#implementation-record--pull-request-2-263)). Not yet observed: the first real receipt e-mail « sent » after the redeployment.

## Date

2026-12-17.

## Context

- A receipt is drawn in three places: the receipt page on screen, the PDF built in the browser (staff and family portals) and the e-mail built by the `sendReceiptEmail` function. Each has the centre's name, tagline, the lines under the logo, the logo file and the colours typed in, and they already differ in several labels ([inventory](../plans/receipt-template.md#the-receipt-today-three-copies)).
- Since migration 147 the centre's name, logo and contacts live in one record per centre database ([ADR-021](ADR-021-centre-identity.md)); its point 7 left the receipt template and the number prefix to their own settings.
- Numbers are gap-free, assigned only by the database, with one counter that continues across years ([ADR-012](ADR-012-gap-free-receipt-numbering.md)). The prefix « EH- » is written inside the numbering function.
- Issued receipts are financial records: their numbers, amounts and the counter must never change, and English Hills' receipts must stay identical.

## Decision (proposed)

1. **One template.** One pure module decides the centre's parts of a receipt (logo, title, lines under the logo, tagline, footer, file names) and every label, for the page, the PDF and the e-mail. The e-mail function carries a byte-identical copy, kept equal by a test.
2. **The centre's parts come from the identity record**; the number prefix and the two lines under the logo are a **one-row receipt settings table** of each centre database, read through one function by signed-in people and the service role, changed only by the director through one command with a version check and a journal entry.
3. **The numbering function reads the prefix from that table, under the counter lock.** Nothing else in numbering changes: same counter row, same year rule, at least five digits, a supplied number still refused. A missing settings row refuses the receipt.
4. **The prefix is fixed once the centre has issued a receipt,** for every role and path, the database owner included, enforced by a guard that takes the counter lock. A centre's receipts form one series for life; English Hills' prefix stays « EH ».
5. **Issued receipts are never re-derived.** Every output prints the stored number and amounts; a reprint draws today's identity around them. The historical series `EH-HIST-2026-` stays English Hills' own.
6. **No receipt output from an identity or settings that have not loaded:** the browser prints nothing and says why; the function fails the e-mail before contacting the provider, leaving it retryable.
7. **Colours and legal identifiers are not settings** in this decision; a font for scripts the PDF's built-in font cannot print is not added.

## Consequences

- A new centre's receipts carry its own identity and series from its first receipt, provided the « new center » script sets the prefix first; a forgotten prefix stays « EH » for good, so that script must refuse to finish without it.
- English Hills' outputs are proven identical against recordings of the code before the change, apart from named differences the owner chose.
- A change of the director's identity changes the letterhead of reprints of old receipts, never their number, date or amounts.
- The e-mail function depends on two database reads at each send and is redeployed with the release.

## Alternatives considered

A prefix that may change with a continuing counter, or with a counter per prefix; storing the settings in the identity table, in `app_config` or in the counter table; delivering them through the anonymous identity route; importing the application's template into the function; freezing the identity on each receipt. The plan's [options](../plans/receipt-template.md#options-considered) and decisions give the reasons.
