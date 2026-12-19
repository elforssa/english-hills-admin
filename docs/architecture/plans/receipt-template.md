> **Status: PULL REQUEST 1 RELEASED 2026-12-19; PULL REQUEST 2 IMPLEMENTED, NOT MERGED.** Approved for architecture by Maroine on 2026-12-18 at head `2ef040d5d52c20a836068f30cdc3559f9c5fbad2` (« Approve as recommended », D1–D8 and D10 = A, D9 = B; [approval record](#approval-record)). **Release 148** ([release record](#release-record--migration-148-r2r6-r8-closeout)): migration 148 applied to Production on 2026-12-19 10:57:56–59 UTC, #262 squash-merged as `48dc8dd` and deployed (success 11:00:28 UTC), `sendReceiptEmail` v21 deployed 11:00:49 UTC; the on-screen check passed read-only; the first real receipt e-mail « sent » after the redeployment is **not observed yet**. **Pull request 2** (#263; [implementation record](#implementation-record--pull-request-2-263)): the old logo file removed (D8, step R7), review notes 1 and 2 of #262, and this closeout (R8). Not merged; its merge needs the owner's approval.
>
> **Status before release: APPROVED, ARCHITECTURE ONLY** (Maroine, 2026-12-18, at head `2ef040d5d52c20a836068f30cdc3559f9c5fbad2`, in the owner's words « Approve as recommended », D1–D8 and D10 = A, D9 = B; see the [approval record](#approval-record)). Reviewed READY FOR FINAL REVIEW on that head; four review notes are bound to the implementation ([review notes](#review-notes-carried-into-the-contract)). **Pull request 1 implemented, not merged** (#262, 2026-12-18; [implementation record](#implementation-record--pull-request-1-262)): migration 148 applied only to a private local stack. No merge, Production read, backup, data step or release is approved.
>
> **Status at proposal: PROPOSED, ARCHITECTURE ONLY** (revision RTP-r1, 2026-12-17; Tier 3; item 3(c) of the SaaS queue). Written from `origin/main` `e7fde9737b6664bda8b62746da6510e6091f6391` by the architecture session; no application code, no migration file and no Production access. **Nothing here is approved:** decisions D1–D10 are open, and the implementation, migration 148, every Production read, the backup, the release and every merge each need the owner's own explicit approval.

# Owner summary

**One receipt template, with the number prefix as a setting.** This is item 3(c) of the SaaS queue, the third step-1 outcome for the « Essentiel » modules in the [SaaS decisions brief](../../saas-decisions-brief.md). Since item 3(b), the centre's name, logo and contacts come from one record that the director edits in Paramètres, everywhere except on receipts, which were left for this item. Today a receipt is drawn in three separate places (the receipt page on screen, the PDF, and the e-mail sent by a Supabase function), each with « English Hills », the tagline, « Centre Almaz, Casablanca », the logo file and the « EH- » number series typed in. After this work all three draw from one template fed by the centre's record, and the number prefix is a centre setting: a second centre issues receipts with its own name, logo and series, while English Hills' receipts stay exactly as they are.

## What will change

- **One template.** One file decides everything a receipt says: the centre's parts (name, logo, tagline, the two lines under the logo, the footer, the file names) and the wording of every line. The receipt page, the PDF and the e-mail only draw what it gives them.
- **The centre's parts come from the centre's record** (migration 147), the one the sign-in page, certificates, report cards and e-mails already use.
- **A small « Reçus » settings record** holds what the centre's record does not: the number prefix (« EH » today) and the two short lines printed under the logo (« Language Center » and « Centre Almaz, Casablanca » today).
- **The database's numbering reads the prefix from that record** instead of having « EH- » written inside it. Nothing else in numbering changes: same counter, same year rule, at least five digits.
- **The receipt e-mail** reads the centre's record and the receipt settings when it sends. Its function is redeployed once, at the release.
- **English Hills sees no difference.** With the starting values, every receipt English Hills prints, downloads or e-mails is the same as today: byte for byte for the PDF and the e-mail, which tests compare with recordings made from today's code before anything is changed (every PDF also carries its creation time and a random file identifier, so any two downloads already differ by those; the tests fix them). The only exceptions are the ones you choose: the phone on the receipt page (D5) and, if you wish, aligning small wording differences (D4).

## What staff/users will be able to do

- **Director:** in Paramètres › « Reçus », change the two lines under the logo at any time, and choose the number prefix until the centre issues its first receipt (D1, D2). Each change is written in the activity log.
- **Everyone else:** nothing new. The same receipt screens, PDFs and e-mails.
- **A future client centre:** receipts with its own name, logo, tagline, lines and number series from its first receipt, once the « new center » script (item 4) has set them.

## What remains restricted

- **Issued receipts, their numbers and the counter never change.** Migration 148 writes no receipt and does not touch the counter. A reprint shows the stored number and the stored amounts, never recomputed.
- **The prefix is fixed once the centre has issued a receipt** (D1 = A), for every role, direct database access included. At English Hills it is therefore « EH » for good.
- **The historical series « EH-HIST-2026- »** (the 54 old receipts numbered on 2026-10-28) stays English Hills' own; nothing about it changes.
- **Colours stay as they are** (decision D3 of item 3(b)): the blue and red bands are not a setting.
- **No legal identifiers** (ICE, IF, RC, patente) are added in this item (D7).
- **The help guide's example « EH-2026-… » stays,** like the rest of the guide (decision D8 of item 3(b)).
- **The online classroom is not touched.**

## UI impact

- Paramètres: one new card « Reçus » with three fields (the prefix, line 1, line 2). The prefix is greyed out once a receipt exists, with a sentence saying why. Other staff see the card read-only.
- Receipts list, receipt page, the portals' receipt buttons: no visible change at English Hills, apart from D5. As on the other documents since item 3(b), a PDF or print button pressed in the fraction of a second before the centre's record has loaded prints nothing and says « Informations du centre en cours de chargement. Patientez un instant. »; if the record or the receipt settings cannot be read, nothing is printed and a French message says why.

## Database impact

- **One migration (148).** It adds a one-row table for the receipt settings with one read function and one change function, a guard that refuses a prefix change once a receipt exists, and it **re-creates one existing function**: the one that gives each new receipt its number, so that it reads the prefix from the table instead of « EH- » written inside it. Its text differs from today's only there, and a test proves it.
- It deletes nothing, rewrites no row and touches neither the counter nor any issued receipt.

## Important security decisions

- **Numbers stay the database's alone.** No screen or request sends a number or a prefix with a receipt. The prefix is read inside the numbering function while it holds the counter, so it cannot change in the middle of an issue.
- **The prefix cannot change after the first receipt,** even by the operator, so a centre's receipts always form one series (D1).
- **The receipt settings are readable only by signed-in people** (they are printed on every receipt anyway) and changeable only by the director. No anonymous access and no new route.
- **The e-mail function keeps its own secret check and its existing service key;** it gets no new secret. If it cannot read the centre's record or the settings, it sends nothing and marks the e-mail failed, so « Réessayer l’email » works later.
- **What the director types is untrusted text:** limited in length, refused when the PDF cannot print it, escaped in the e-mail.

## Risks / owner review points

1. **The numbering function is the heart of gap-free numbering ([ADR-012](../decisions/ADR-012-gap-free-receipt-numbering.md)), and it is re-created.** Only the line that writes the prefix changes. Tests cover the counter, the year change at midnight on 31 December, six-digit numbers, the refusals and concurrent payments; the release checks inside its own transaction that the next number is exactly the one English Hills would have received; a prepared script puts back today's function in seconds.
2. **The e-mail function must be redeployed** (a Production step) with the same « no JWT check » setting as today, or receipt e-mails stop. A mistake leaves e-mails « failed » (nothing lost, retryable) and is undone by redeploying today's version. An e-mail for a real receipt sent by today's version (v20, deployed 2026-11-26) is still recorded as not observed: the pre-checks count delivery results since then, without any personal data, so that a problem that already exists is not blamed on this release.
3. **The prefix is fixed at the first receipt** (D1). A client centre must have its prefix set before its first payment. The « new center » script (item 4) must set it and refuse to finish otherwise, or that centre keeps « EH » for good.
4. **A reprint shows today's identity** (D6). If a director later changes the logo or the lines, an old receipt reprinted shows the new letterhead with its original number, date and amounts. Certificates and report cards already behave this way.
5. **The PDF's built-in font prints Latin letters and French accents, not Arabic script** (D10). This is already true of learners' names. A centre whose name is written in Arabic script would see wrong signs on its PDFs; the plan warns the director and refuses such characters in the two receipt lines, and adds no font.
6. **A new centre's database starts with English Hills' receipt settings** until the item 4 script replaces them, exactly as for the identity record.
7. **The receipt page on screen will show the phone in the national form** if you choose D5 = A, as the PDF already does and as the product rule of 2026-11-26 requires; today it shows the stored « +212… » form.

---

# What the brief asks for

The coordinator's brief for item 3(c): one receipt template fed by the identity record, and the receipt number prefix as a centre setting, so that a new centre issues receipts with its own identity and series, while English Hills' receipts stay byte for byte as today with the seed. Receipts are issued financial records: existing numbers, the counter and issued receipts must never change. The plan must say how the prefix interacts with the counter, the history, reprints, corrections and the EH-HIST series; cover legal identifiers only as far as the brief allows; keep colours out (D3 of item 3(b)); measure the inventory on the code; number any migration 148; and list every owner decision with options and a recommendation. Plan only.

# Verified current state

## Baseline and evidence limits

- **Code:** `origin/main` at `e7fde97` (PR #259, the second pull request of item 3(b), merged on 2026-12-17). Latest migration **147**; next free number **148**. The latest definitions of `set_receipt_number()` and `finance_security.guard_receipt_number()` are those of [migration 122](../../../supabase/migrations/122_finance_corrections_numbering_guardrails.sql); migration 144 only locks and digests the counter table.
- **Production, from records only** (this session read nothing in Production): migration 147 applied on 2026-12-15 ([release record](branding-contacts.md#release-record--migration-147-b2b7-and-b9-closeout)); counter « EH » = 470 and 361 receipts on 2026-11-30 ([Release B record](unused-features-removal.md#release-b-release-record--2026-11-30)); `sendReceiptEmail` v20 with `verify_jwt` false since 2026-11-26 ([B2 release record](receptionist-workflow.md#release-record-pr-b2--2026-11-26)); the Production-only constraint `receipts_number_required` since data step D1 ([D1–D3 release record](payment-corrections-receipts.md#d1d3-release-record)). Whether the function's secrets are set is not knowable from the repository; step R2 reads their names.
- **Lag noted, not fixed here:** [CURRENT_STATE](../../ai/CURRENT_STATE.md) (as of 2026-12-15) still describes PR #259 as not merged; the coordinator's [ledger](../../ai/SAAS_LEDGER.md) records its merge and deployment on 2026-12-17. This plan relies only on the merged code.

## The receipt today: three copies

Counted at the baseline. « Lines » are code lines that carry a value of the centre.

| Surface | File (lines) | What is typed | Seen by |
| --- | --- | --- | --- |
| Receipt page on screen (and what a browser prints with Ctrl+P) | `src/app/(admin)/receipts/[id]/print/page.jsx` (3: lines 95, 96, 108) | the logo file `/eh-logo.png` with the text alternative « English Hills »; « Language Center » and « Centre Almaz, Casablanca » on two lines; « Learn Today » / « Lead Tomorrow »; the footer « English Hills Language Center · Learn Today, Lead Tomorrow »; the two brand colours | Staff |
| PDF (download, « Imprimer A5 », bulk) | [receiptPdf.js](../../../src/lib/receiptPdf.js) (6: lines 32, 99, 101, 103, 150, 160) | the logo fetched from `/eh-logo.png` and drawn as a PNG in a 31 × 16.9 mm box; the text « ENGLISH HILLS » when the logo cannot be loaded; « Language Center · Centre Almaz, Casablanca »; « LEARN TODAY, LEAD TOMORROW »; the footer on every page; the file name `recu-english-hills-<number>.pdf`; the two brand colours | Staff, and families: the parent and student portals build the PDF in their browser |
| Bulk PDF file | [receipts/page.jsx](../../../src/app/(admin)/receipts/page.jsx) (1: line 80) | `recus-english-hills-<date>.pdf` | Staff |
| Receipt e-mail | [sendReceiptEmail/index.ts](../../../supabase/functions/sendReceiptEmail/index.ts) (2: lines 56, 58) | the title « English Hills Language Center »; the closing line « English Hills Language Center — Casablanca »; a fallback sender « English Hills Language Center » with Resend's test address, used only when the deployment's sending address is missing; the two brand colours | Families (the address on the receipt) |
| Numbering | [migration 122](../../../supabase/migrations/122_finance_corrections_numbering_guardrails.sql): `set_receipt_number()`, `guard_receipt_number()`, the counter's one-off seed | the « EH- » prefix of every new number; the historical pattern `EH-HIST-2026-NNNN`; the counter row's key « EH » | Everyone who sees a receipt |
| Export order | [receiptFinance.js](../../../src/lib/receiptFinance.js) (`receiptNumberSortKey`) | the patterns `EH-YYYY-N` and `EH-HIST-YYYY-N` | Staff (CSV order) |
| Help guide | [GuideContent.jsx](../../../src/app/(admin)/helpdesk/GuideContent.jsx) (1: line 1087) | « (de la forme EH-2026-…) » | Staff; stays English Hills' (D8 of item 3(b)) |
| Logo file | `public/eh-logo.png`; its exemption in the middleware's matcher (line 234); 9 test and script files and one fixture read or name it | the picture | — |

In total, group D of item 3(b)'s inventory is **4 files and 12 lines**, plus the numbering function. The PDF is built from **7 places in 4 files**: the receipts list (bulk), the receipt page (download, print), the parent portal (two buttons) and the student portal (two buttons). The portals' receipt previews show a short summary and the PDF button; they are not copies of the layout. The identity ratchet of item 3(b) allows exactly the 10 receipt lines under `src/` and the middleware's logo line ([ratchet](../../../scripts/test-centre-identity-ratchet.mjs)); it does not scan the e-mail function.

## How a number is made today

`set_receipt_number()` runs before each receipt is inserted. It refuses a supplied number (`22023`), adds 1 to the counter row « EH » of `receipt_number_counters` (the row stays locked until the payment commits, so concurrent payments queue and a rolled-back payment gives its number back), and writes `'EH-' || <year of issue on the centre clock> || '-' || <counter, at least five digits>`. A missing counter row refuses the receipt (`55000`). The counter continues across years. `guard_receipt_number()` refuses any change of an issued number for every role; its one exception, used once on 2026-10-28, numbered the 54 historical receipts in the series `EH-HIST-2026-0001` to `0054` and needs a database owner session and a transaction-local setting that no request can provide.

## Findings

**Finding 1 — the three copies already differ.** Beyond the centre's parts, the receipt page, the PDF and the e-mail word several lines differently:

| Item | Receipt page | PDF | E-mail |
| --- | --- | --- | --- |
| Phone | stored form (« +212… » since migration 139) | national form (`receiptPhone`) | not shown |
| Learner e-mail, status, reference | shown | shown | not shown |
| « Historique » when no programme | when `legacy` | when `legacy` or `is_legacy` (family projection) | whenever the programme has no label |
| Gross price | « Prix brut convenu » | « Prix brut convenu » | « Prix brut » |
| Paid before | « Payé avant ce reçu » | « Payé avant ce reçu » | « Déjà payé » |
| Discount sign | « − » (minus sign) | « - » (hyphen) | « − » |
| Payment method | « Mode : » | « Mode de paiement » | « Mode » |
| Amounts | two decimals when not whole | two decimals when not whole | up to two decimals |
| Service line | `receiptServiceDescription` | `receiptServiceDescription` | `serviceLine(service_description)` |

**Finding 2 — the receipt page shows the stored phone.** Since migration 139 a new receipt copies the learner's E.164 number. The PDF prints it in the national form, but the receipt page shows it as stored, although the product rule of 2026-11-26 (« every screen, list, export and printed receipt shows a stored phone in the French national form ») covers it. The phone test covers the PDF and its printout, which share one builder, not the page on screen (D5).

**Finding 3 — only one database function writes the prefix.** `set_receipt_number()` writes « EH- »; the guard's historical pattern and the counter's seed are English Hills' history and stay as they are. No other function, view or policy reads or writes a prefix.

**Finding 4 — the e-mail function cannot import the application's files.** It is deployed on its own from `supabase/functions/sendReceiptEmail/`. It already carries a copy of the programme labels, kept equal to the application's by [a test](../../../scripts/test-catalogue-labels.mjs); the same method serves the template.

**Finding 5 — a new centre's database would not have `receipts_number_required`.** The constraint (every receipt has a number) exists only in Production, added by data step D1; no migration creates it. The numbering trigger still gives every receipt a number, so this is a missing second safety, not a gap in numbering. It is not added in 148, because the historical-numbering test inserts an unnumbered receipt on purpose; it is recorded for item 4.

**Finding 6 — the PDF uses the PDF format's built-in Helvetica.** It prints Latin letters, French accents and common punctuation, not Arabic script. Learners' names already have this limit (D10).

**Finding 7 — the rule « no document from an identity that has not loaded » (invariant 11 of item 3(b)) has no receipt equivalent yet,** because receipts kept their typed values.

# Scope and non-goals

**In scope:** one template for the receipt page, the PDF (single and bulk) and the e-mail; the centre's parts from the identity record; the receipt settings (prefix, two lines) with their card; the prefix in the numbering function; the e-mail function's reads and redeployment; the ratchet extended to the e-mail function; the old logo file (D8).

**Not in scope:** any change to issued receipts, the counter, voids, corrections, idempotency or the delivery rules (when an e-mail is sent, skipped or retried); the receipt's layout, which stays as it is; colours; legal identifiers (D7); a font for Arabic script (D10); the help guide; the identity record and its functions (147); the online module; the Content-Security-Policy; Supabase project settings; a historical series for another centre; the `receipts_number_required` constraint (finding 5).

# Options considered

## How the prefix behaves over time (D1)

- **Fixed at the first receipt (recommended).** One series per centre for life. Nothing to reconcile, no mixed prefixes in exports.
- **Changeable, the counter continuing.** Numbers stay unique and gap-free across the change, but a centre's receipts carry two prefixes, and an accountant may read the switch as a new book.
- **Changeable, a counter per prefix.** Two receipts can then share year and suffix; going back to an old prefix needs rules; the counter table gains rows and the numbering function a choice. The most complex.

## Where the receipt settings live

- **Their own one-row table (chosen).** [ADR-021](../decisions/ADR-021-centre-identity.md) point 7 already says the receipt template and prefix are their own settings.
- **New columns in `centre_identity`.** Would re-create 147's read and change functions and widen what its anonymous route may return. Rejected.
- **The key/value table `app_config`.** Admin can write it directly and item 3(d) reworks it. Rejected.
- **A column of `receipt_number_counters`.** The counter table is a finance control object, locked and digested by releases; a setting does not belong there. Rejected.

## How browsers get the settings

- **A read function for signed-in people (chosen),** as the module switches are read ([ADR-020](../decisions/ADR-020-module-switches.md)). Receipts exist only behind a sign-in.
- **Adding them to `GET /api/branding/identity`.** That answer is anonymous; this would widen what a visitor without an account can read (D5 of item 3(b)). Rejected.
- **A new server route.** Nothing needs a server read. Rejected.

## How the e-mail function gets the template

- **A byte-identical copy in its folder, checked in CI (chosen),** as for the programme labels.
- **Importing the application's file.** The function is bundled from its own folder. Rejected.
- **A shared folder under `supabase/functions/` imported by the application.** Mixes two deployment units. Rejected.

# Design

## The template (one file)

`src/lib/receiptTemplate.mjs`: pure functions and constants, no import, no network, no React, so that the e-mail function can carry an exact copy. It provides:

- **`receiptBranding(identity, settings)`**: the centre's parts of a receipt, from a loaded identity and the receipt settings, or nothing when either is missing. Its rules, with what English Hills gets from the seed:

| Part | Rule | English Hills with the seed |
| --- | --- | --- |
| Logo | the identity's logo; in the PDF, drawn inside today's 31 × 16.9 mm box keeping its proportions, size rounded to 0.1 mm, as PNG or JPEG from its type; on the page, the same picture at today's height | the same PNG bytes as `public/eh-logo.png`, drawn at 31 × 16.9 mm |
| Title when there is no logo (PDF) | the short name in capitals | ENGLISH HILLS |
| Logo text alternative (page) | the short name | English Hills |
| Lines under the logo | settings line 1 and line 2: joined with « · » in the PDF, starting 4 mm after the logo's drawn width (at the margin without a logo), as today; on two lines on the page; an empty line is left out | Language Center · Centre Almaz, Casablanca, at 35 mm from the margin |
| Tagline block | the identity's tagline: in capitals in the PDF; on the page split into two lines at its first « , », the comma and the space after it dropped (the page's style shows capitals) | LEARN TODAY, LEAD TOMORROW |
| Footer (every PDF page, the page) | name « · » tagline; the name alone without a tagline | English Hills Language Center · Learn Today, Lead Tomorrow |
| E-mail title | the name | English Hills Language Center |
| E-mail closing line | name « — » city; the name alone without a city | English Hills Language Center — Casablanca |
| PDF file | `recu-<slug>-<number>.pdf` (the date when there is no number, as today); slug: the short name in lower case, accents removed, every other run of characters made « - »; `recu-<number>.pdf` when the slug is empty | `recu-english-hills-<number>.pdf` |
| Bulk PDF file | `recus-<slug>-<date>.pdf` | `recus-english-hills-<date>.pdf` |

- **The wording table**: every label of the three outputs, as today (D4 = A keeps finding 1's differences as named entries; D4 = B makes them one).
- **The e-mail builder**: the e-mail's subject and HTML, moved verbatim from the function (escaping and number format included), with the centre's parts from `receiptBranding`; the function passes its programme-label helpers in.
- **`pdfPrintable(text)`**: whether the PDF's font can print a text (the Windows Latin-1 set the built-in font encodes).

**Text that does not fit.** In the PDF each centre text has a fixed box. A text too long for its box is set smaller, down to a floor, then cut with « … »; it is never drawn over another part. English Hills' texts fit their boxes, so they are drawn exactly as today (tested). The page and the e-mail wrap long text as any web page does.

## The three outputs

- **PDF** ([receiptPdf.js](../../../src/lib/receiptPdf.js)): draws the template's parts. The logo comes from the identity's logo address (`/api/branding/logo/<digest>`, kept per digest for the session), no longer from `/eh-logo.png`; when it cannot be loaded, or the centre has no logo, the title text is drawn as today. The PDF is built only from a loaded identity and loaded settings; otherwise the French message of the other documents is shown and nothing is built.
- **Receipt page** (`src/app/(admin)/receipts/[id]/print/page.jsx`): the identity from the existing provider (`useCentre()`), the settings from the read function; the logo through the existing `CentreLogo` component at today's height (text alternative: the short name; the short name as text if the picture cannot be loaded), as the other pages since item 3(b). The rest of the page is unchanged (D5 aside).
- **Callers**: the 7 places that build a PDF pass the identity and the settings; the portals already read the identity.
- **E-mail** (the function): described below.

## The receipt settings (migration 148)

- **Table `public.receipt_settings`**, one row (`singleton`, like the identity table): `number_prefix` (2 to 6 characters: a capital letter, then capital letters or digits), `header_line1` and `header_line2` (0 to 80 characters each, no control character, printable by the PDF's font), `updated_at`, `updated_by`. Row-level security on, no policy, every privilege revoked from `PUBLIC`, `anon`, `authenticated` and `service_role`.
- **Starting row:** `('EH', 'Language Center', 'Centre Almaz, Casablanca')`, in every database the migrations build, including a new centre's until item 4 replaces it (risk 6).
- **Read: `public.get_receipt_settings()`** returns the prefix, the two lines, `prefix_locked` (whether any receipt row exists, voided and deleted ones included) and `updated_at`. Security definer with a fixed search path; executable by `authenticated` and `service_role` only; refuses `anon`, a pending account and a missing profile (`42501`), exactly as `get_module_switches()` does.
- **Change: `public.set_receipt_settings(p_data jsonb, p_expected_updated_at timestamptz)`**, executable by `authenticated`, director only (`42501` otherwise). Known keys only; values checked as the table checks them (`22023` with a hint per case); a stale version gives `PT409` ([ADR-009](../decisions/ADR-009-conflicts-never-retryable.md)); one `activity_log` row per change with the changed fields before and after, as `set_centre_identity` writes. It first locks the counter row, then the settings row.
- **Guard: a trigger on `receipt_settings`** (`finance_security.guard_receipt_prefix()`, no API privilege) refuses a change of `number_prefix` once any receipt row exists (voided and deleted ones included), for every role, the database owner included (`22023`, hint `receipts.prefix_locked`, message « Le préfixe ne change plus après le premier reçu. »). It takes the counter row lock before it looks, so a change and an issue never cross (see below). Setting the same value again is not a change.
- **Where the settings reach people:** the card and the receipt screens through `get_receipt_settings()` with the browser client, kept five minutes by the existing query client and refreshed on save; the e-mail function with its service key at each send.

## Numbers: the prefix in the numbering function

`public.set_receipt_number()` is re-created from its migration-122 body. Only the assembly changes:

```text
122:  new.receipt_number := 'EH-' || to_char(public.business_date(clock_timestamp()), 'YYYY') || …
148:  select number_prefix into v_prefix from public.receipt_settings where singleton;
      if v_prefix is null then raise exception 'Receipt settings are missing.' using errcode = '55000'; end if;
      new.receipt_number := v_prefix || '-' || to_char(public.business_date(clock_timestamp()), 'YYYY') || …
```

The read comes **after** the counter update, so it happens while the function holds the counter row. Everything else is the 122 text: the refusal of a supplied number, the counter row « EH » (its key stays, an internal name no screen shows), the `+ 1`, the missing-counter refusal, the year of issue on the centre clock, at least five digits, never truncated.

**Why a prefix change and an issue never cross.** An issue holds the counter row from its update until its payment commits; the guard and the change command take the same row first. If a payment is being recorded, a prefix change waits, then sees the receipt and is refused. If a prefix change is being saved (only possible before the first receipt), the payment waits, then reads the new prefix, because each statement of the function sees what was committed before it started (payments run at the database's default isolation level, where this holds).

**A missing settings row refuses the receipt** (`55000`): the payment fails as a whole and nothing is recorded. No API role can delete the row.

## History, reprints, corrections and the historical series

| Situation | What happens |
| --- | --- |
| Receipts already issued | Untouched. The prefix is part of each stored number; nothing re-derives it. |
| The counter | Same row, same value, `+ 1` per receipt, never reset by the prefix (D1 = A: it cannot change once a receipt exists). At English Hills the receipt after the release takes exactly the number it would have taken without it. |
| Year change | Unchanged: the year of issue on the centre clock, not the payment date; the counter continues across years ([ADR-012](../decisions/ADR-012-gap-free-receipt-numbering.md)). |
| Reprint, PDF download, e-mail retry | The stored number, date, learner and amounts; the letterhead is today's identity (D6). |
| Void (« Annuler », `void_financial_receipt`) | Unchanged: the receipt keeps its number and prints « Annulé ». |
| Receipt created by mistake (`delete_mistaken_receipt`, a soft deletion) | Unchanged: the number is kept and never reused. |
| Replacement payment after a void | A new receipt with the next number of the same series. |
| Historical series `EH-HIST-2026-` | Unchanged and English Hills' own: the guard keeps its pattern and its conditions. A client centre has none; importing old receipts for a client centre would be its own plan. |
| CSV export order | Main series, then historical, then any other, as today; the patterns accept any prefix of the settings' form, so English Hills' order is identical (existing test). |
| Search by number, duplicate panel | Unchanged: they read the stored text. |

## The e-mail function

- At each send, inside the sending step, it reads `get_centre_identity()` and `get_receipt_settings()` with its existing service key (REST calls of the same kind as its receipt lookup), builds the subject and HTML with its copy of the template, then sends. **If either read fails or returns no usable row, it raises before contacting the provider:** the existing delivery workflow then marks the e-mail `failed` with the error, nothing is sent, and staff can use « Réessayer l’email ».
- What is sent, to whom, when it is skipped (already sent, unknown history, voided, no address) and the idempotency key are unchanged ([deliveryWorkflow.mjs](../../../supabase/functions/sendReceiptEmail/deliveryWorkflow.mjs) and [receiptState.mjs](../../../supabase/functions/sendReceiptEmail/receiptState.mjs) are not changed).
- The sender stays the deployment's sending address. The fallback used only when that address is missing becomes the neutral sender of [email.js](../../../src/lib/email.js) since item 3(b); step R2 checks that the address is set, so English Hills' sender does not change.
- It is redeployed once, at step R5, from the merge commit, with `--no-verify-jwt`, as at the release of 2026-11-26: the database calls it with its own secret, which the function checks.

## The « Reçus » card

`src/components/settings/ReceiptSettingsCard.jsx` in Paramètres, next to « Informations du centre »: the prefix (with the format « EH-AAAA-00001 » under it; disabled with « Le préfixe ne change plus après le premier reçu. » once a receipt exists), line 1, line 2, and « Enregistrer » for the director; read-only for other staff, as the identity card. It refuses characters the PDF cannot print in the two lines, and warns the director when the centre's name, short name, tagline or city contain such characters (D10). It saves through `set_receipt_settings` with the version it read, and answers a stale version with the usual « reload » message.

## English Hills stays identical: how it is proven

1. **Recorded first.** Before any receipt file changes, the implementation records, from the base commit's own code, the outputs for a fixed set of synthetic receipts (contract, prerequisite 4): the PDF bytes with the creation time and file identifier fixed (jsPDF 4.2.1 writes both into every file, so two downloads of the same receipt already differ by them today), the list of drawing calls, the bulk PDF, both file names, the receipt page's markup, and the e-mail's subject, HTML, recipients, sender and idempotency key, obtained by running the base function's code with its provider replaced by a recorder.
2. **Compared after.** The new code with the seed identity and settings must reproduce every recording exactly. **Named differences, and only these:** the page's logo element (same picture, served from the identity's logo address); the page's phone line if D5 = A; the e-mail's fallback sender, which English Hills does not use (R2 checks it); and finding 1's lines if D4 = B.
3. **On Production,** the same holds only while the identity record still has its starting values for the parts receipts use; step R2 compares them, and the owner compares a PDF downloaded before the release with one downloaded after (step R6).

## The ratchet

The identity ratchet scans `supabase/functions/` as well as `src/`; the receipt entries of its allow-list are removed in the first pull request; a marker for a typed number prefix (`EH-` followed by a year) is added, with the help guide's example as its one allowed line. The middleware's logo entry goes with the logo file in the second pull request (D8).

# Security review points

1. **Numbers.** The prefix enters a number only inside `set_receipt_number()` (security definer, fixed search path, no API privilege), read under the counter lock; no client sends a prefix or a number; the format is checked by the table, the command and the guard.
2. **One series.** The guard refuses a prefix change once a receipt exists, for every role and path, under the counter lock.
3. **The settings.** No direct table access for any API role; one read function for signed-in real roles and the service role; one director command with a version check and a journal entry. `anon` executes none of 148's functions ([anonymous role rules](../../ai/SECURITY_RULES.md#anonymous-role-migration-143-live-since-2026-11-28)); the anonymous identity route is unchanged.
4. **The e-mail function.** Its authentication, its service key and its `verify_jwt` setting are unchanged; it reads two functions the service role may already execute (147) or is granted (148); no new secret; no identity value enters a log.
5. **Untrusted text.** The two lines are short, free of control characters and printable; the identity's values are escaped in the e-mail's HTML; jsPDF draws plain text; the page relies on React's escaping. File names contain only the slug's letters, digits and « - », and the stored number.
6. **The logo.** Fetched from the application's own logo route (same origin; the Content-Security-Policy is unchanged), only under the current digest; a failed fetch prints the title text.
7. **Fail closed.** A missing settings row refuses a receipt; an unreadable identity or settings refuses a PDF and fails an e-mail before sending; none of them changes a number or a delivery decision.

# Invariants

1. **English Hills identical.** With the seed, for every recorded shape, the PDF bytes (creation time and file identifier fixed by the test), the bulk PDF bytes, the e-mail's subject, HTML, recipients and idempotency key, the sender with the deployment address set, and both file names equal the recordings of the base commit; the receipt page's markup equals its recording apart from the named differences.
2. **No financial row written.** Migration 148 and the application change write no receipt, charge, payment or counter value. The release checks, inside its transaction, that the receipts' digest (numbers, amounts, voids) and the counter are unchanged.
3. **Same numbers.** After 148, for the same counter value, clock and prefix « EH », the number equals what the 122 body gives; the function's text differs from 122's only in the prefix lines.
4. **One series per centre.** Once a receipt exists the prefix cannot change, for any role or path; a change and an issue serialise on the counter row; the historical series and its guard are unchanged.
5. **Stored, not recomputed.** Every output prints the stored number and stored amounts; no output builds a number from the prefix.
6. **Nothing from an identity or settings that have not loaded.** No PDF, printout or e-mail is made while either is loading or unreadable: the browser shows the French message; the function raises before contacting the provider, leaving the e-mail `failed` and retryable.
7. **A second centre shows only itself.** With a synthetic second identity and settings, no output contains English Hills' name, tagline, address fragments, logo or « EH- ».
8. **The settings' boundary.** One row; row-level security on, no policy, no privilege for `PUBLIC`, `anon`, `authenticated` or `service_role`; read only through `get_receipt_settings()`; changed only through `set_receipt_settings` (director, `PT409`, one journal row) or by the operator; `anon` executes no function of 148.
9. **One template.** The function's copy of the template is byte-identical to the application's.
10. **The ratchet.** No file under `src/` or `supabase/functions/` contains the centre's name, tagline, an address fragment, the logo file name or a typed « EH- » prefix, outside the pinned allow-list.
11. **Untouched.** The online module, the Content-Security-Policy, the identity record and its functions, the receipts table and its other triggers and guards, the counter table, the delivery rules, the rendering rule of [ADR-022](../decisions/ADR-022-prebuilt-pages-and-the-query.md).
12. **Text stays in its place.** In the PDF a centre text too long for its box is set smaller, then cut; it never overlaps another part.

# Test strategy

| Test | Proves |
| --- | --- |
| `scripts/record-receipt-template-baseline.mjs` and `scripts/fixtures/receipt-template-baseline.json` | The recordings of the base commit (the shapes of the contract); re-runnable by a reviewer |
| `scripts/test-receipt-template.mjs` | Invariants 1 (PDF, bulk PDF, file names, page markup), 5, 7, 9 and 12; the derivation table; the logo box; `pdfPrintable`; the second identity, including long values and a JPEG logo |
| `scripts/test-receipt-email-function.mjs` | Invariants 1 (e-mail), 6 and 7 for the function: the base and the new function code run in Node with recorders for the provider and the REST calls; an unreadable identity or settings sends nothing and records `failed` |
| `scripts/test-receipt-settings-148.sql` | Invariants 3, 4 and 8: privileges, director-only change, `PT409`, the checks, the prefix lock, the number for counter values 1, 99999 and 100000 and across 31 December 23:30 UTC, the missing-row refusal with the counter unchanged, `guard_receipt_number` unchanged, the pinned difference of `set_receipt_number` against 122 |
| `scripts/test-receipt-settings-148-upgrade.mjs` | Invariants 2 and 3: a 147 database with synthetic receipts and counter N, then 148: receipts' digest and counter equal, the next number `EH-<year>-<N + 1>`, the starting row, the catalogue difference limited to 148's objects; the restore script, both parts |
| `scripts/test-receipt-prefix-concurrency.py` | Invariant 4 with two sessions, in both orders |
| `scripts/test-receipt-template-browser.mjs` | Invariant 6 in the browser (loading, unavailable); the card (director edit, the lock sentence, read-only for other staff); the receipt page with the identity; the PDF file name |
| The extended ratchet | Invariant 10 |
| Existing suites, unchanged | Invariant 11 and the rest: finance and receipts, the historical numbering test, rendering rule, identity, anonymous privileges, catalogue labels, middleware |

# Release sequence and owner gates

| Step | Owner gate | Action |
| --- | --- | --- |
| R0 | Approval of this plan with D1–D10 answered | — |
| R1 | (same approval) | Implementation of the first pull request of the [split](#suggested-split-into-pull-requests); CI with the 147 → 148 rehearsal; independent review launched by the owner. Not merged |
| R2 | « Approve the read-only pre-checks » | On Production, read-only, counts and digests only: ledger exactly 001–147 with the recorded MD5s; no object with a name 148 creates; the bodies of `set_receipt_number()` and `guard_receipt_number()` at the 122 digests; the catalogue against a clean build at 147, its known Production-only items explained; the counter value, the number of receipts and the largest main-series suffix (expected equal to the counter); the number of receipts whose number matches neither `EH-YYYY-NNNNN…` nor `EH-HIST-2026-NNNN` (expected 0); delivery results of receipts created since v20 was deployed on 2026-11-26, by status (counts only); the e-mail function's version and `verify_jwt` false; the names of its secrets, never their values: the provider key (`RESEND_API_KEY`) and the sending address (`RESEND_FROM_ADDRESS`) must be set, the second keeping English Hills' sender unchanged; the identity record's name, short name, tagline, city and logo digest compared with the 147 starting values (the centre's own public values, no personal data), since receipts will draw them from the release on. **The owner,** signed in as usual, downloads the PDF of one existing receipt and keeps it for R6 |
| R3 | « Approve the backup » as D9 says | D9 = B: the operator exports the current body of `set_receipt_number()` and the counter row to the owner's private folder. D9 = A: full dump proved through `restore_all.sh` ([recipe](../../ai/WORKFLOWS.md#production-backup-and-restore-proof)), the wrapper rehearsed on the restored copy, the copy destroyed the same day |
| R4 | « Approve release 148 » | [Guarded wrapper](../../ai/WORKFLOWS.md#guarded-release-wrapper), outside any online test window: fresh read-only re-check; dry run ending in `DRYRUN_OK`; one real run, which first locks the counter row (lock timeout 5 s, so no receipt is issued during the apply, well under a second); post-checks: ledger 001–148; the table with row security on, no policy, no grant; the functions with the reviewed privileges; the starting row; `set_receipt_number()` at its new expected digest and the guard unchanged; counter and receipts' digest equal to the values read under the lock; a probe inside a sub-block that always ends in an error, so nothing is kept: the real numbering function, attached to a temporary table (no receipt, no e-mail request), gives `EH-<year>-<counter + 1>`, and afterwards counter, receipt count and the e-mail request queue are unchanged (since migration 122 a rolled-back issue gives its number back); `anon` privileges unchanged |
| R5 | Same gate as R4 | Merge of the first pull request within minutes after R4, then the deployment; then `sendReceiptEmail` redeployed from the merge commit with `--no-verify-jwt`; checks: the new version active, `verify_jwt` false, a call without the secret and one with a wrong secret answered 401 by the function |
| R6 | — (owner's own check) | As director: open an existing receipt (the same page, D5 aside); download its PDF and compare it with the one kept at R2 (layout, logo, wording, file name); a bulk PDF's file name; Paramètres › « Reçus » shows « EH » locked and the two lines; optionally, at a quiet moment (a receipt printed in that minute would carry the test text), change line 2, see it on a PDF, change it back, two journal entries. The next real receipt with an e-mail: its delivery shows « sent » and the e-mail looks as before; until then it is recorded as not observed |
| R7 | Owner's merge approval | Second pull request (old logo file, D8); deployment; `/eh-logo.png` no longer served; PDFs still carry the logo |
| R8 | — | Closeout record in the next pull request that goes to an independent review |

No Supabase project setting, Auth template, secret or deployment variable changes in any step.

# Recovery, and what becomes irreversible when

- **A wrong line under the logo:** the director corrects it in the card.
- **Application:** revert the first pull request. The previous build ignores 148's objects and draws its typed values; numbers are identical either way.
- **E-mail function:** redeploy it from the commit before the merge with `--no-verify-jwt`; e-mails marked `failed` meanwhile are sent again with « Réessayer l’email ».
- **Database:** `scripts/rollback/148_receipt_template_settings_restore.sql`, only on the owner's approval, in two parts. **Part A** puts back the 122 body of `set_receipt_number()` (digest-checked); it can run at any time, since nothing else depends on that body. **Part B** drops the guard, the two functions and the table, after exporting the settings row; it runs only after part A, the application revert and the function's redeployment, because the new build and the new function read the settings.
- **Irreversible:** nothing at English Hills: 148 writes no receipt and numbers are unchanged. For a client centre, receipts issued with its prefix are permanent, as every receipt is.

# Stop conditions

- An output with the seed differs from its recording in anything other than the named differences.
- A recording cannot be made from the base commit's own code (for the e-mail: by running the base function code with recorders), or jsPDF cannot fix the creation time and file identifier and no equivalent comparison of every other byte is possible.
- The current body of `set_receipt_number()` or `guard_receipt_number()` is not the 122 one (locally or at R2).
- At R2: a receipt number outside English Hills' two patterns; the largest main-series suffix different from the counter; an object with a name 148 creates; a catalogue difference that cannot be explained; the function's provider key or sending address not set; failed deliveries since 2026-11-26 that are not explained; an identity value used by receipts (name, short name, tagline, city, logo) different from its starting value, which the owner then either accepts on receipts or sets back before R4.
- Any need to change: the identity record or its functions; `src/lib/centre/**` (it may be imported, not edited); the receipts table, its columns, its other triggers or guards; the counter table; the delivery workflow; an existing migration; the online module; the Content-Security-Policy or `next.config.mjs`; the middleware in the first pull request; `supabase/config.toml` or `supabase/templates/**`; `scripts/release-kit/**`.
- An existing suite needs an expectation changed other than the named edits of the manifest.
- The jsPDF version in the lockfile changes during the work.
- Any guard failure or surprise in the wrapper, or a real receipt e-mail failing after the redeployment (then the function is redeployed from the previous commit and the owner is told).

# Suggested split into pull requests

| PR | Tier | Content | Database |
| --- | --- | --- | --- |
| **1 — the template and the prefix** | 3 (finance, numbering, external delivery) | Migration 148 and its restore script; the template and its copy in the function; the PDF, the receipt page, the bulk file name, the portals' calls; the export order patterns; the e-mail function; the « Reçus » card; the baseline recorder and fixture; the tests of the test strategy; the ratchet extended | 148, released before the merge |
| **2 — the old logo file** (if D8 = A) | 3 (it changes the middleware's matcher) | `public/eh-logo.png` removed; its exemption removed from the middleware's matcher; the tests that read or name it read a copy under `scripts/fixtures/`, compare with the pinned digest, or assert the new rule; the ratchet's last logo entry removed. Merged at least one day after the first, so that pages opened before the first deployment have been reloaded | None |

Between R4 and R5 English Hills sees no difference: the old build and the old function draw the same values the new ones do.

# Relation to the other outcomes

- **Item 4 (« new center » script)** must, before anyone records a payment: set the receipt settings (prefix and lines) and refuse to finish while the prefix is « EH » in a database that is not English Hills'; it should also create `receipts_number_required` in a new centre's database (finding 5), with the historical-numbering test adjusted in the same change.
- **Item 3(b):** its approved plan expected 3(c) to remove `public/eh-logo.png` ([relation section](branding-contacts.md#relation-to-the-other-outcomes)); that is D8.
- **Item 3(d)** (editable lists) is unaffected: receipts already show the catalogue's French labels.
- **Pilot checklist:** legal identifiers on receipts (D7); a font for Arabic script (D10); harmonising finding 1's wording if D4 = A.
- **Online:** not touched.

# Documentation to update

At implementation: [SECURITY_RULES](../../ai/SECURITY_RULES.md) (the receipt settings, the prefix guard, the function's reads), [PRODUCT_RULES](../../ai/PRODUCT_RULES.md) (who changes the receipt settings; the prefix fixed at the first receipt; reprints and the identity; the identity section's « receipts stay English Hills' until item 3(c) »), [ARCHITECTURE](../../ai/ARCHITECTURE.md), the [receipt model](../../receipt-financial-model.md), [ADR-012](../decisions/ADR-012-gap-free-receipt-numbering.md) (a pointer to ADR-023), [ADR-023](../decisions/ADR-023-receipt-template-and-prefix.md) (status), the [feature index](../FEATURE_INDEX.md) and this plan's implementation record. At closeout: [CURRENT_STATE](../../ai/CURRENT_STATE.md), [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md), the [plans index](README.md) and the [ledger](../../ai/SAAS_LEDGER.md).

# Owner decisions required

Each: the question, the options, what follows, the recommendation, what it blocks.

**D1 — May the number prefix change once the centre has issued receipts?**
- **A (recommended): no.** The prefix is chosen before the first receipt, by the director in Paramètres or by the « new center » script, and is fixed from the first receipt on, for everyone, the operator included. A centre's receipts form one series for life; English Hills stays « EH ». A centre that truly needs another prefix later (a new company, say) needs its own plan.
- **B: yes, the counter continuing.** For example « EH-2026-00480 », then « NEW-2026-00481 ». Unique and gap-free, but a centre's receipts then carry two prefixes, and an accountant may read the switch as a new book.
- **C: yes, each prefix with its own counter from 1.** Two receipts can share year and suffix; going back to an old prefix needs rules; the most complex change to numbering.
- Blocks implementation.

**D2 — Who sets the receipt settings, and where?**
- **A (recommended): the director, in a « Reçus » card in Paramètres** (the prefix only while no receipt exists; the two lines at any time), each change journalled, other staff read-only; the item 4 script sets them for a new centre. Same rule as the identity (D2 of item 3(b)).
- **B: the operator only, by script, with no card.** Less to build, but a director cannot correct the lines under the logo, after a move for example, without an operator step.
- Blocks implementation.

**D3 — The two lines under the logo.**
- **A (recommended): two receipt settings starting with today's text** (« Language Center », « Centre Almaz, Casablanca »); a centre may leave them empty. English Hills identical.
- **B: derived from the centre's record:** the part of the full name after the short name, then the city. English Hills' receipts would read « Language Center · Casablanca » (« Centre Almaz » disappears) on everything printed or reprinted after the release. One fewer setting.
- Blocks implementation.

**D4 — The small wording differences between the receipt page, the PDF and the e-mail (finding 1).**
- **A (recommended): keep each exactly as today,** written once in the template's wording table, so English Hills' receipts stay identical; aligning them later is a small, separate decision.
- **B: align them now on the PDF's wording and amount format.** The page's « Mode : » becomes « Mode de paiement »; the e-mail's « Prix brut », « Déjà payé » and « Mode » become the PDF's labels; one discount sign; two decimals in the e-mail. English Hills' page and e-mails change slightly from the release on.
- Blocks implementation.

**D5 — The phone on the receipt page (finding 2).**
- **A (recommended): show it in the national form,** as the PDF does and as the rule of 2026-11-26 says for every screen and printed receipt. It is the only change English Hills would see on the page; the PDF, its printout and the e-mail do not change.
- **B: keep the page identical** and fix it later in a small change of its own.
- Blocks implementation.

**D6 — After the director changes the centre's identity, what does a reprinted old receipt show?**
- **A (recommended): today's identity** (name, logo, tagline, lines) around the receipt's stored number, date, learner and amounts, which never change. Simple, and the same as certificates and report cards since item 3(b).
- **B: the identity at the time of issue.** Each new receipt would store its own copy of the centre's parts (new columns on receipts, written once at issue and guarded like the number); receipts issued before the release would show today's values. A larger change to how issued records are stored, needed mainly if legal identifiers are printed (D7 = B).
- Blocks implementation.

**D7 — Legal identifiers (ICE, IF, RC, patente) on receipts.**
- **A (recommended): not in this item.** The brief does not ask for them and English Hills' receipts carry none. Whether a client centre's receipts must show them is a question for its accountant, put on the pilot checklist; adding them later is a small migration and a template line.
- **B: four optional fields now** in the receipt settings, printed under the footer only when filled (English Hills: empty, so identical). D6 = B then becomes advisable, because a changed identifier must not appear on receipts issued before the change.
- Blocks implementation (scope).

**D8 — The old logo file `public/eh-logo.png`.**
- **A (recommended): remove it in a second pull request** once the first has been live for a day, with its exemption in the middleware and the listed test changes, as the approved plan of item 3(b) expected. Nothing in the repository links to it after the first pull request; a link from outside the application, if one exists, would stop showing the picture (none is known).
- **B: keep it for now.** Nothing reads it after the first pull request; a later clean-up removes it.
- Blocks the second pull request only.

**D9 — Backup before migration 148.**
- **A: a full dump proved by a private restore,** as before 147. The kit's privilege scripts still miss two items found at 147 (an open follow-up).
- **B (recommended): no new dump.** Export the one function the migration replaces and the counter row to your private folder, as the guarded wrapper's standard says for a release that deletes and drops nothing; the proved full dump of 2026-12-15 stays the latest full backup. Migration 148 rewrites no row, so a new dump would recover nothing the restore script cannot.
- Blocks steps R3 and R4; can still change at release time.

**D10 — Characters the PDF cannot print (finding 6).**
- **A (recommended):** the two receipt lines refuse them; the « Reçus » card warns the director when the centre's name, short name, tagline or city contain them; no font is added. English Hills is unaffected.
- **B:** also refuse them in the centre's record. That changes the database checks of item 3(b)'s record, a change to migration 147's objects.
- **C:** nothing; such characters print as wrong signs.
- Blocks implementation.

# Approval record

**APPROVED, ARCHITECTURE ONLY.** Written by the plan's author on the coordinator's instruction; the owner's words and the review verdict are as the coordinator recorded and relayed them ([ledger](../../ai/SAAS_LEDGER.md), entries of 2026-12-17 and 2026-12-18). This commit adds the record, the bound review notes and the status lines only; the design, the invariants, the manifest and the release steps are the reviewed text.

- **Approver and date:** Maroine (owner), 2026-12-18.
- **Revision and exact head:** RTP-r1 at `2ef040d5d52c20a836068f30cdc3559f9c5fbad2` (Verify run 50120710815 green).
- **Independent review:** READY FOR FINAL REVIEW on that head (2026-12-17), launched by the owner, with four notes and test gaps and no blocking finding. The reviewer ran on Opus 5.5: Fable 5.2 was unavailable to the owner, and running on Opus was the owner's choice.
- **Owner's words:** « Approve as recommended ».
- **Answers: D1–D8 and D10 = A, D9 = B**, each the recommended option: **D1** the prefix is fixed once the centre has issued a receipt; **D2** the director sets the receipt settings in a « Reçus » card in Paramètres, other staff read-only, the item 4 script sets them for a new centre; **D3** two settings for the lines under the logo, starting with today's text; **D4** the wording differences between the receipt page, the PDF and the e-mail are kept as today; **D5** the receipt page shows the phone in the national form; **D6** a reprint shows today's identity around the stored number, date, learner and amounts; **D7** no legal identifiers in this item; **D8** `public/eh-logo.png` is removed in a second pull request, at least one day after the first; **D9** before migration 148, an export of the replaced function and the counter row, the proved full dump of 2026-12-15 staying the latest full backup; **D10** characters the PDF cannot print are refused in the two receipt lines and warned for the identity's values, no font added.
- **D9 can still change:** the backup is step R3, with its own gate; the owner may answer differently at release time, and the release record then says so.
- **Bound to the implementation:** the four [review notes](#review-notes-carried-into-the-contract) below, carried into the contract without changing the design.
- **Scope of the approval:** architecture only, at the reviewed head. Implementation may start from this plan once this pull request is merged. **Not approved:** the merge of this pull request, any implementation before that merge, the merge of any implementation pull request, the read-only pre-checks (R2), the backup (R3), the release of migration 148 (R4), the function's redeployment (R5), any other Production read or data step; each still needs the owner's own explicit approval.

## Review notes carried into the contract

From the independent review of 2026-12-17 at the approved head. They bind the implementation and do not redesign the plan.

1. **The prefix guard covers every way of changing the row.** Once a receipt exists, the guard on `receipt_settings` refuses an insert, a delete and a truncate of the settings row as well as an update of the prefix (a statement-level trigger for truncate), so a delete-and-reinsert cannot change the prefix either. The 148 SQL test covers each case. The design's « the database owner included » is narrowed to what a trigger can guarantee: the guard binds every role and session that runs with triggers enabled; a superuser who disables triggers or changes `session_replication_role` is outside what any trigger can stop, as for the number guard.
2. **One lock order.** Every change of the settings takes the counter row lock before the settings row: operator changes go through `set_receipt_settings`, or take the counter lock first in the same transaction. The guard, which also takes the counter lock, then never waits in the opposite order.
3. **Where the e-mail proof stops.** The byte-for-byte e-mail comparison runs the function's code on Node 22, while the function runs on Deno in Production (number formatting with `toLocaleString('fr-MA')` may differ between the two). Production proof of the e-mail rests on step R6: the next real receipt e-mail after the redeployment is observed and compared with an earlier one; until then it is recorded as not observed.
4. **Test gaps closed.** The tests add: a parent and a student reading `get_receipt_settings()`; the refusals for a pending account and for `anon`; one PDF download from a family portal in the browser test; and the delete-and-reinsert case of note 1.

## IMPLEMENTATION CONTRACT

Written for D1–D8 and D10 = A and D9 = B, the answers of the [approval record](#approval-record). The four [review notes](#review-notes-carried-into-the-contract) are part of this contract: prerequisites, invariants, acceptance and stop conditions below are read with them. Implementation starts only after the approval is recorded above and this plan's pull request is merged.

### Scope

The two pull requests of the [split](#suggested-split-into-pull-requests), both Tier 3; the second only if D8 = A.

### Prerequisites

1. `origin/main` freshly fetched; latest migration 147 and none unreleased; 148 free.
2. The approval record names the answers D1–D10.
3. On a clean local database at 147: confirm that `set_receipt_number()` and `guard_receipt_number()` are the 122 bodies and record their digests; re-count the receipt lines of the inventory (12) and the PDF callers (7); record any difference in the implementation record.
4. **Recordings first.** In the first commit, before any receipt file changes, add the recorder and record from the base commit's own code, for these synthetic shapes, each with and without the logo where it applies: a full receipt (discount, E.164 phone, e-mail, reference, school year, level, service, balance due); a paid-in-full receipt; a legacy receipt without a programme; the family projection (`is_legacy`, no contact snapshot); a voided receipt; a six-digit number; an `EH-HIST-2026-` receipt; long values that wrap; a bulk PDF of three receipts; the e-mail for the first four shapes with and without a school year, level and discount. The e-mail is recorded by running the base function's code in Node 22 (type stripping) with recorders standing in for `Deno.env`, `Deno.serve`, the REST calls and the provider package; never from a hand-made copy.
5. Check that the installed jsPDF (4.2.1) fixes the creation time and file identifier (`setCreationDate`, `setFileId`) in the test harness only; otherwise stop and report.
6. `export HILLS_LOCAL_STACK=<project_id>` before any database suite; synthetic data only; external e-mail disabled.

### Module manifest

| Kind | Paths |
| --- | --- |
| New | `supabase/migrations/148_receipt_template_settings.sql`, `scripts/rollback/148_receipt_template_settings_restore.sql`, `src/lib/receiptTemplate.mjs`, `supabase/functions/sendReceiptEmail/receiptTemplate.mjs` (byte-identical copy), `src/lib/receiptSettings.mjs` (validation and read helper), `src/components/settings/ReceiptSettingsCard.jsx`, the recorder, the fixture and the tests named in the test strategy |
| Changed (PR 1) | `src/lib/receiptPdf.js`; `src/app/(admin)/receipts/[id]/print/page.jsx`; `src/app/(admin)/receipts/page.jsx`; `src/app/(admin)/parent-portal/page.jsx` and `src/app/(admin)/student-portal/page.jsx` (their PDF calls only); `src/lib/receiptFinance.js` (the two sort patterns); `supabase/functions/sendReceiptEmail/index.ts`; `src/app/(admin)/settings/page.jsx` (the card); `scripts/test-centre-identity-ratchet.mjs`; the receptionist function classification fixture (two entries) and the locked-items suite (one entry); `.github/workflows/verify.yml` for the new suites. **Named test edits:** `scripts/test-receipt-a5-layout.mjs`, `scripts/test-receipt-phone.mjs` and `scripts/render-synthetic-receipt-pdf.mjs` pass the seed branding to `buildReceiptPDF`; `scripts/test-receipt-client-regressions.mjs` replaces its `/eh-logo.png` fetch assertion by the identity logo's |
| Changed (PR 2) | `src/middleware.js` (the matcher's logo exemption only); `scripts/test-middleware-security.mjs` (the logo path is no longer exempt); `scripts/test-centre-documents.mjs`, `scripts/test-centre-identity-147-upgrade.mjs`, `scripts/test-centre-identity-unit.mjs`, `scripts/test-receipt-a5-layout.mjs`, `scripts/render-synthetic-receipt-pdf.mjs` (read the logo copy under `scripts/fixtures/`); the ratchet (its middleware entry); `scripts/fixtures/centre-documents-baseline.json` only if its comparison needs it |
| Removed (PR 2) | `public/eh-logo.png` |
| Forbidden | Every online path; `src/lib/centre/**` (import only); migrations 001–147; the receipts table, its columns, triggers and guards other than `set_receipt_number()`; `receipt_number_counters`; `supabase/functions/sendReceiptEmail/deliveryWorkflow.mjs`, `receiptState.mjs` and `programmeLabels.mjs`; `next.config.mjs`; `src/middleware.js` in PR 1; `supabase/config.toml` and `supabase/templates/**`; `scripts/release-kit/**` |

### Invariants

The twelve [invariants](#invariants), each with a test.

### Acceptance

1. All tests of the test strategy pass in CI on the exact head.
2. Existing suites pass with no expectation edited, apart from the named edits of the manifest.
3. The pull request shows the comparison with the recordings, shape by shape: equal, or one of the named differences.
4. The 147 → 148 rehearsal and both parts of the restore script pass; the pinned difference of `set_receipt_number()` against 122 is shown.
5. The second-identity run is shown (PDF pages, page markup, e-mail) with synthetic values.
6. The browser walk-throughs are recorded with synthetic data.
7. The concurrency test passes in both orders.
8. Review notes 1, 2 and 4 are each shown met by a named test; note 3's limit is stated in the pull request and the implementation record.

### Stop conditions

The [stop conditions](#stop-conditions), plus: any need for a path outside the manifest; any need for a Production read by the implementation task.

### Docs and status reporting

Update the documents listed under « Documentation to update » for the implementation state. Hand off with the fields of [AGENTS](../../../AGENTS.md#implementation-handoff).

## Implementation record — pull request 1 (#262)

Branch `feat/receipt-template-148`, from `origin/main` `b1028af` (the merge of this plan). Local only: no Production access of any kind; migration 148 applied only to a private local stack; `sendReceiptEmail` run only in Node and on that stack. Not merged, not released. The independent review is launched by the owner.

**Prerequisites.**
- **1.** Latest migration 147 on `origin/main`; 148 free.
- **3.** On a clean local database at 147, `set_receipt_number()` and `guard_receipt_number()` are the 122 bodies: MD5 of `prosrc` `05713de75008fb6a7506b02d68c9884d` and `c0df0a97c1b6a861c2700bead3480277`. The receipt lines of the inventory are 12 and the PDF callers 7, as the plan counts.
- **4.** The first commit (`f1a4568`) adds the recorder `scripts/record-receipt-template-baseline.mjs` and the fixture `scripts/fixtures/receipt-template-baseline.json`, recorded from `b1028af`'s own code before any receipt file changed: the eight shapes of the contract with and without the logo, the bulk PDF of three receipts, the receipt page, and the e-mail of the base function run in Node 22 with recorders for `Deno.env`, `Deno.serve`, the REST calls and the provider package.
- **5.** jsPDF 4.2.1 (unchanged in the lockfile) fixes the creation time and the file identifier in the harness. jsPDF writes that time with the machine's UTC offset, so the harness pins a fixed +01 zone (`Etc/GMT-1`, the offset the recordings were made at); without it CI's UTC runners wrote other bytes for identical drawing calls.

**Built.**
- **Migration 148** (`148_receipt_template_settings.sql`): the one-row `receipt_settings` table seeded `EH` / `Language Center` / `Centre Almaz, Casablanca`, with row security on, no policy and no privilege for `PUBLIC`, `anon`, `authenticated` or `service_role`; `receipt_line_ok()`; the guard `finance_security.guard_receipt_prefix()` on three triggers; `get_receipt_settings()` for every real role and the service role, refused for a pending account, a missing profile and `anon`; `set_receipt_settings(jsonb, timestamptz)`, director only, `PT409` on a stale version, one `activity_log` row; `set_receipt_number()` = the 122 body with only the prefix lines changed (new MD5 `4b294f53ec0dfbab2139ad417a3a98fb`). The restore script has two parts (A: the 122 body back, digest-checked; B: the settings row printed, then 148's objects dropped).
- **The template** `src/lib/receiptTemplate.mjs` (no imports): the wording table, the derivation of every centre part from the identity and the settings, the file names, the logo box, `pdfPrintable`, `fitText`, the e-mail. Its copy `supabase/functions/sendReceiptEmail/receiptTemplate.mjs` is byte-identical.
- **`src/lib/receiptSettings.mjs`**: the query, the field rules, the change set, the identity characters the PDF cannot print, the refusals.
- **The three outputs.** The PDF (`receiptPdf.js`), the receipt page, the bulk PDF of the receipts list and the two portals' buttons draw from the template; nothing is built while the identity or the settings are loading or unreadable (the French message). The e-mail function reads `get_centre_identity` and `get_receipt_settings` with the service key at each send and raises before the provider is contacted when either fails; the e-mail is then recorded `failed`, so « Réessayer l’email » works later.
- **The « Reçus » card** in Paramètres, next to « Informations du centre »: the prefix with its form, or the lock sentence once a receipt exists; the two lines; the D10 warning for identity values the PDF cannot print; the conflict message and reload on `PT409`; read-only for other staff.
- **The export order** patterns of `receiptFinance.js` accept any prefix of the settings' form.
- **The ratchet** scans `supabase/functions/` too and catches a typed `EH-<year>`; the receipt entries are gone; the help guide's example and the middleware entry stay.

**Review notes, each met by a named test.**
1. **The guard covers every way of changing the row.** `scripts/test-receipt-settings-148.sql`: once a receipt exists, an insert, a delete, a truncate of the row and an update of the prefix are each refused, and the delete-and-reinsert case is refused at its delete; the lines still change. The narrowing to sessions that run with triggers enabled is kept as the note says.
2. **One lock order.** `scripts/test-receipt-prefix-concurrency.py`, two and three sessions in both orders: an issue against `set_receipt_settings`; an owner `UPDATE` and a delete-and-reinsert against an issue; a no-row `UPDATE`. The SQL test pins the order inside `set_receipt_settings`. **Design detail:** a direct `UPDATE` or `DELETE` locks the settings row before any row trigger runs, so a row-level guard alone would take the counter lock second. Migration 148 therefore adds a statement-level trigger `receipt_settings_counter_lock` (before insert, update or delete) that takes the counter row lock before the statement touches the row. With it disabled, the race test fails at its fourth case (checked once by hand).
3. **Where the e-mail proof stops.** `scripts/test-receipt-email-function.mjs` runs the function's own code on **Node 22**. Production runs it on **Deno**, where `toLocaleString('fr-MA')` may format amounts differently. The byte-for-byte e-mail proof is therefore a Node proof. The Production proof is step R6: the next real receipt e-mail after the redeployment, observed and compared; until then it is recorded as not observed.
4. **Test gaps closed.** A parent and a student read `get_receipt_settings()`, a pending account and `anon` are refused (SQL test); one PDF download from the parent's « Paiements » (`scripts/test-receipt-template-browser.mjs`); the delete-and-reinsert case (SQL and race tests).

**Results (local, synthetic data).**
- `scripts/test-receipt-template.mjs`: with the seed, the PDF of the eight shapes with and without the logo and the bulk PDF are **byte for byte the recordings** (bytes, drawing calls, file names). The receipt page equals its recording apart from the named differences: the logo element (and its preload link, the same element announced ahead) and the phone in national form (D5). A synthetic second centre with a JPEG logo and the prefix `ATL` shows only its own values; long texts are set smaller, then cut, inside their boxes; stored numbers are printed as stored; the function's copy is byte-identical.
- `scripts/test-receipt-email-function.mjs`: the e-mail of every recorded shape equals its recording (sender, recipients, subject, HTML, idempotency key, status). The one named difference is the fallback sender when the sending address is missing: the neutral « Espace en ligne » name of `src/lib/email.js` instead of the English Hills name, on the same provider address. Seven unreadable identity or settings cases send nothing and record `failed`.
- `scripts/test-receipt-settings-148.sql`, `scripts/test-receipt-settings-148-upgrade.mjs` (147 → 148 with synthetic receipts and the counter at 467: digests and counter unchanged, next number `EH-<year>-00471`, both restore parts, a re-apply, a clean reset equal to the upgraded database) and `scripts/test-receipt-prefix-concurrency.py` pass.
- `scripts/test-receipt-template-browser.mjs` passes on the built app: the card, the receipt page with the identity's logo, the lines and the national phone, `recu-english-hills-<number>.pdf`, the loading and unreadable settings, the administrator's read-only card, the parent portal download.
- The receptionist classification fixture gains its two entries (`get_receipt_settings()` manual and open to her; `set_receipt_settings` locked). The locked-items suite passes **unchanged**: `set_receipt_settings` already refuses her with 42501 and DELETE removes nothing from the new table, so the « one entry » the manifest foresaw was not needed.
- Lint, build, `npm test`, the ratchet, the client regressions, the phone test, the centre documents and catalogue labels tests pass.

**Deviations from the plan.**
1. **Labels written in `receiptPdf.js` (coordinator decision of 2026-12-18, option B).** *The plan* puts the wording of every line in the template's table. *The existing test* `scripts/test-receipt-client-regressions.mjs`, which the manifest does not allow to change beyond its logo assertion, requires `receiptPdf.js` to contain « Montant payé aujourd’hui » and « Solde restant ». *What was done:* the eight labels that are the same in all three outputs (Session, Année scolaire, Niveau, Service, Remise, Prix net, Montant payé aujourd’hui, Solde restant) stay written in `receiptPdf.js`; every label that differs between outputs, and every page and e-mail label, comes from the table. `scripts/test-receipt-template.mjs` fails if a label written in `receiptPdf.js` and the same label in the table drift apart. *The recordings prove the output identical.* The coordinator chose this on 2026-12-18; the owner is informed; the independent reviewer judges it.
2. **Bound actions.** The pages take bound actions from `receiptPdfActions(identity, settingsQuery)` instead of passing the branding as a second argument at each call, so the existing tests' call texts (`downloadReceiptPDF(receipt).catch(showReceiptPdfError)`, `downloadReceiptsPDF(rows)`) hold unchanged. `buildReceiptPDF(doc, receipt, { logoData, branding })` takes the branding as the plan says.
3. **E-mail inputs.** `index.ts` passes `school_year_snapshot` explicitly to the template (`schoolYear: receipt.school_year_snapshot`), so the client regressions' check of that literal in the function still holds.
4. **Settings messages.** The settings' loading and unreadable states reuse the identity's two French messages; the plan names no other wording.
5. **A third guard trigger** (review note 2, above): the statement-level counter lock.
6. **The footer's box** is the blue band: width × 0.72 minus the margin and 2 mm.

**Not verified.** Deno formatting of amounts (note 3; step R6). Safari/WebKit for the new browser test (Chromium only, as the identity walk-through). Any Production fact: R2's read-only checks are not done. `scripts/test-receipt-a5-layout.mjs` fails at its first label check (`labels.includes(session)`) at `b1028af` already, before and after its named edit; it is not run by Verify (follow-up).

## Release record — migration 148 (R2–R6, R8 closeout)

Steps R2–R6 were run on 2026-12-19, each on the owner's own approval as the coordinator relayed it ([ledger](../../ai/SAAS_LEDGER.md), entries of 2026-12-19): R2 « Yes, start the check »; R3 « Small backup (planned) » (D9 = B, as approved); R4 and R5 « Yes, release »; R6 done by the coordinator at the owner's request. This record is written from the coordinator's relayed facts; private evidence stays in the owner's private release kit, outside the repository. It holds counts and digests only, no personal data.

- **R2 — read-only pre-checks (2026-12-19): all PASS, no stop condition.** Ledger exactly 001–147 with the recorded MD5s; no object with a name 148 creates; `set_receipt_number()` and `guard_receipt_number()` at the 122 digests (`05713de7…`, `c0df0a97…`); the catalogue matches a clean 147 build, its known Production-only items explained; counter `EH` = 486, equal to the largest main-series suffix; 377 receipts; 0 numbers outside both English Hills patterns; deliveries of receipts created since `sendReceiptEmail` v20 (2026-11-26): 1 sent, 15 skipped, 0 failed; `sendReceiptEmail` v20 with `verify_jwt` false; both secrets set (`RESEND_API_KEY`, `RESEND_FROM_ADDRESS`; names only); the identity values receipts use unchanged from the 147 starting values.
- **R3 — backup, D9 = B (10:49:37 UTC).** The bodies of `set_receipt_number()` (`05713de7…`) and `guard_receipt_number()` (`c0df0a97…`) and the counter row (486) exported to the owner's private kit. No new full dump; the proved dump of 2026-12-15 stays the latest full backup.
- **R4 — release.** The guarded wrapper was first rehearsed on a private local stack carrying Production's recorded ledger. On Production: fresh re-check identical to R2; dry run `DRYRUN_OK`; one real run, 148 committed 10:57:56–59 UTC (`M148_COMMITTED` in 123 ms). The rolled-back probe gave `EH-2026-00487` (counter + 1) and kept nothing: counter 486 and 377 receipts unchanged. Post-checks pass: ledger 001–148; `receipt_settings` with row security on, no policy and no grant; the three guard triggers; the starting row; the reviewed privileges; `set_receipt_number()` at `4b294f53…`, the guard unchanged.
- **R5 — merge and redeployment.** #262 squash-merged at the reviewed head `f8f5ed7e` as `48dc8dd` at 10:59:01 UTC; Production deployment success at 11:00:28 UTC. `sendReceiptEmail` v21 deployed at 11:00:49 UTC from the merge commit with `--no-verify-jwt`; `verify_jwt` false; a call without the function secret and one with a wrong secret were both answered 401.
- **R6 — on-screen check,** done by the coordinator at the owner's request, read-only: a receipt page with the centre's logo, the two lines, the tagline and the footer as before; its A5 PDF built in the page; Paramètres › « Reçus » showing « EH » locked and the two lines. **Not observed yet:** the first real receipt e-mail recorded « sent » after the redeployment (review note 3; it stays the only Production proof of the e-mail on Deno). **No before/after PDF was kept,** so the R6 comparison with a PDF downloaded at R2 was not made; the page and PDF were judged by eye.
- **R7** is pull request 2 below; its merge and deployment are still to come (then: `/eh-logo.png` no longer served, PDFs still carry the logo).
- **R8 — this closeout,** carried by pull request 2.
- **Not done:** a restore (`scripts/rollback/148_receipt_template_settings_restore.sql` never run on Production); the optional line-2 change at R6.

## Implementation record — pull request 2 (#263)

Branch `claude/feat-receipt-template-pr2-5af2ca`, from `origin/main` `48dc8dd` (the merge of pull request 1). Tier 3, as the [split](#suggested-split-into-pull-requests) says (it changes the middleware's matcher; the receipt page is a finance surface). No migration, no Production access, no Supabase setting, secret or function deployment. Merged at least one day after pull request 1 only if the owner approves the merge.

**D8 / R7 — the old logo file.**
- `public/eh-logo.png` is removed. A byte-identical copy lives at `scripts/fixtures/eh-logo.png`; `scripts/test-centre-identity-unit.mjs` pins it to the digest migration 147 seeds (`8cc7c060…1619`).
- `src/middleware.js`: the matcher no longer exempts `eh-logo.png`; `/eh-logo.png` now goes through the middleware like any other path (and has no file behind it). `scripts/test-middleware-security.mjs` asserts it is no longer exempt.
- The tests and scripts that read the file read the fixture copy: `test-centre-documents.mjs`, `test-centre-identity-147-upgrade.mjs`, `test-centre-identity-unit.mjs`, `test-receipt-a5-layout.mjs`, `test-receipt-phone.mjs`, `render-synthetic-receipt-pdf.mjs` and the recorder `record-receipt-template-baseline.mjs` (its `logoBytes()`; its extraction of the base commit still takes the file from that commit's history). The recordings in `receipt-template-baseline.json` and `centre-documents-baseline.json` keep their `/eh-logo.png` text: they record the base commits and are compared through the named logo difference.
- The ratchet's middleware entry is removed.
- **Proof that nothing loads it:** no file under `src/` or `supabase/functions/` names it (the ratchet's `eh-logo` marker, now with no allowed line); the receipt browser test asserts the page has no `/eh-logo.png`; the build marker test (`test-centre-identity-build.mjs`) keeps refusing `eh-logo.png` in the built output; PDFs and e-mails take the logo from `/api/branding/logo/<digest>` since #262 (the recordings and the template tests prove it).

**Review note 1 of #262 — the receipt page while the centre's parts are not loaded.** While the identity or the receipt settings load or cannot be read, the page draws **no receipt sheet**; it shows the PDF button's French message in its place (`IDENTITY_LOADING_MESSAGE` or `IDENTITY_UNAVAILABLE_MESSAGE`, the same `receiptPdfActions` refusal), so a browser print in that state prints the message, not a receipt without the centre's parts (invariant 6). With both loaded the markup is unchanged (the eight recorded shapes still equal the recordings apart from the named differences). Tests: `scripts/test-receipt-template.mjs` (four states: no `<article>`, no stored number, the right message) and `scripts/test-receipt-template-browser.mjs` (settings held back and refused: the message visible and no sheet, logo, line or number, on screen and with print media emulated; « PDF A5 » still refused).

**Review note 2 of #262 — the format hint.** The « Reçus » card's hint is `prefixFormatHint(prefix)` in `src/lib/receiptSettings.mjs`: the centre's own prefix, or the neutral « PRÉFIXE » when it is empty, never « EH ». The ratchet now also catches a typed `EH-` followed by letters (`EH-AAAA`, `EH-HIST`) and a string holding only « EH »; run against `48dc8dd`'s card and settings module it reports both old lines. The help guide's example stays its one allowed line.

**Edited test expectations (each required by the scope above).**
1. `scripts/test-receipt-template.mjs`: the refusal states asserted « the stored number is still shown »; they now assert no receipt sheet and the French message (note 1).
2. `scripts/test-receipt-template-browser.mjs`: section 3 waited for the stored number; it now waits for the refusal message and asserts no sheet on screen and in print (note 1).
3. `scripts/test-centre-identity-ratchet.mjs`: it asserted that `EH-AAAA-00001` matches no marker; it now asserts the opposite and that look-alikes (`'EHX'`, `EHA-2026`, `THE-AAAA`) match none (note 2).
4. `scripts/test-middleware-security.mjs`: `/eh-logo.png` moves from the exempt list to the gated list (D8).

**Not verified.** The browser walk-through was not run locally for this pull request (CI's browser job runs it on the exact head). The card's hint with an empty, unlocked prefix is covered by a unit test of `prefixFormatHint`, not in a browser. After the merge: `/eh-logo.png` no longer served in Production (R7's check) is not observed. `scripts/test-receipt-a5-layout.mjs` still fails at its first label check, as at `b1028af` (unchanged, not run by Verify; follow-up of pull request 1).
