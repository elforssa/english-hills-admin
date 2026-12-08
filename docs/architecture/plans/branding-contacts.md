> **Status: APPROVED AT BRC-r3, ARCHITECTURE ONLY — CORRECTION BRC-r4 PROPOSED, NOT APPROVED** (2026-12-08). The implementation of BRC-r3 stopped on a stop condition: pages rendered at each request return their address, query included, so the one-time code of an e-mail link would be written into the page. The [correction](#correction-brc-r4-proposed) withdraws rendering at each request and proposes how pages get the centre's identity instead; it adds one owner decision, D11. **Nothing in BRC-r4 is approved**, and the withdrawn parts of BRC-r3 must not be built. Approval of BRC-r3: (Maroine, 2026-12-07, at head `a5d42e55c69c1d743244ed000a5661e617538e91`, in the owner's words « Approve as recommended », D1–D10 = A; see the [approval record](#approval-record)). **Not implemented;** no merge, Production read, backup, data step or release is approved. Revision **BRC-r3** (2026-12-07), re-reviewed READY FOR FINAL REVIEW: BRC-r2 answered the independent review of BRC-r1, and BRC-r3 corrects wording only after the re-review ([review corrections](#review-corrections-brc-r2), [second round](#review-corrections-brc-r3)). Owner: Maroine. Risk tier: **3** (a settings record that pages shown before sign-in and outgoing e-mails read; a file upload; a migration on Production that re-creates four existing security functions; a new privileged server-side read). Baseline: `origin/main` `e8b9c6e6f664e754653f44d03ccf63232ee6efcf` (PR #254), latest migration 146 on `main` and, as the [ledger](../../ai/SAAS_LEDGER.md) records, on Production; next free number **147** (re-verify at implementation). Architecture only: no application code, no migration file and no Production access were made for this plan. Beyond the architecture, nothing here is approved: not an implementation's merge, not a Production read, backup or release. Planned, implemented, merged, deployed and Production-verified are distinct states.

# Owner summary

**Branding and contacts from settings.** This is item 3(b) of the SaaS queue, the second « Essentiel » outcome of your [brief](../../saas-decisions-brief.md). Today the centre's name, tagline, logo, address, phones, e-mail and website are typed into the code in about fifty places across some thirty files. After this work they come from one record that the director edits in Paramètres, so a second centre never shows « English Hills ».

## What will change

- **The card « Informations du centre » becomes the real source.** Today it saves its fields, but almost nothing reads them: only the e-mail address, as the reply address of staff e-mails and as a « contact the office » link in the portals. Every page, printed document and e-mail repeats the values from the code instead.
- **One record per centre** holds the name, a short name, the tagline, the contact details and the logo. The sign-in page, the activation pages, the menu, the page titles, the certificate, the report card, the e-mails written by the platform and the family portal's « Accueil » label all read it.
- **The logo is uploaded from Paramètres** by the director (decision D4) instead of being a file in the code.
- **Nothing changes at English Hills on release day, except what you accept beforehand.** The record starts with what the pages show today and today's logo. One field can be in doubt: the e-mail address, the only one that is read from the card today (decision D10). The release includes a read-only comparison that shows you, field by field, « on the pages today », « in the card » and « after the release », with the screens and e-mails that would change, before anything is applied. Nothing is applied while a difference is neither removed nor accepted by you.

## What staff/users will be able to do

- **Director:** change the centre's name, tagline, contacts and logo in Paramètres, without a developer. Each change is written in the activity log.
- **Everyone else:** nothing new. They see the same screens, with the centre's own name and logo.
- **A future client centre:** shows its own name, logo and contacts everywhere from its first day.

## What remains restricted

- Only the director changes these settings (decision D2). Today the admin role could also write them in the database, although the screen offers the button to the director only; that gap closes.
- A visitor who is not signed in sees only what the sign-in and information pages already show today: name, tagline, logo, address, public phone, e-mail, website (decision D5). Nothing else about the centre is readable without an account.
- The receipt (its layout, its footer, its e-mail and the « EH- » number prefix) is not changed here: that is item 3(c) (decision D6).
- Colours are not a setting in this step (decision D3).
- The online classroom is not touched.

## UI impact

- Paramètres › « Informations du centre »: the same card with three more fields (short name, WhatsApp number, opening hours shown to the public) and a logo picker with a preview on a light and on a dark background, as the sign-in page will show it. The read-only list « Programmes & services » under it is untouched (it belongs to item 3(d)).
- Everywhere else: no visible change at English Hills.
- If a centre has no logo, its name is shown as text where the logo would be.

## Database impact

- **One migration (147).** It adds two small tables (the identity record and the logo), five functions and two internal helpers, and it **re-creates four existing functions** of the family portal so that they read the centre's name and e-mail domain from the record instead of having « English Hills » written inside them. Their behaviour at English Hills stays identical.
- It deletes nothing and rewrites no existing row. The old settings row stays in place, unused, so the previous version of the application keeps working during the release.
- The logo is stored in the database, not in file storage, so that it is inside every backup.

## Important security decisions

- **No new door for anonymous visitors into the database.** The pages shown before sign-in are filled in on the server; the browser of a visitor never asks the database for the centre's record. The rule of migration 143 (« the anonymous role can do nothing ») stays untouched.
- **The logo cannot carry a program.** Only PNG and JPEG pictures are accepted (decision D4), checked by their content and not by their file name, with a size limit. SVG files are refused because they can contain scripts.
- **What the director types is treated as untrusted text** wherever it is reused: in pages, in e-mail subjects and sender names, in links. A website address must start with `https://`.
- **Reading the record never decides access.** If it cannot be read, pages still work and show a neutral text instead of the name. It never shows another centre's name.

## Risks / owner review points

1. **Invitation and password e-mails are a separate system.** They are sent by Supabase from four templates stored in each centre's Supabase project, not by the application. They cannot read the settings. The plan keeps them as they are at English Hills and prepares a script that writes them for a new centre (decision D7). Consequence: if a director renames his centre later, those four e-mails keep the old name until the operator re-applies them.
2. **The stored card may differ from what the pages show today.** The card was never the source, so nobody had a reason to keep it right; its default phones are placeholders. The record therefore starts from the pages, not from the card, with one exception to decide (the e-mail address, D10) and three fields that exist only in the card (second phone, Facebook, Instagram), which keep what you typed. The release's read-only comparison (step B2) lists every difference and what it would change. For each one you either correct the card before the release or accept it in writing; the release checks exactly that list.
3. **This migration is not purely additive,** unlike 146: it re-creates four existing functions. The rebuilt texts differ from the current ones only by the two fixed values, and a test proves it. This is why the plan recommends a fresh proved backup before 147 (decision D9). The latest proved backup is still the kit of 2026-11-30, three releases ago.
4. **The help guide stays English Hills'.** Its two name mentions follow the settings, but its 33 screenshots show English Hills' screens and its text describes English Hills' way of working (decision D8). A guide for client centres is its own item before the pilot.
5. **A few « English Hills » remain on purpose, none visible to a client centre's users:** the receipt (item 3(c)); the CRM's technical label sent to Meta (the CRM is off in client copies); the online classroom's observer label, inside the online database functions (not touched; to settle before online is offered to a client); internal technical names that no screen shows.
6. **Pages are prepared at each visit instead of once when the application is built.** Today the sign-in page and the frames of the other pages are built once per deployment. To show a name that the director can change, they are prepared on the server at each visit, with the record kept in memory so that the database is not asked each time. The implementation measures the difference and stops if a delay is visible.
7. **A new centre's database starts with English Hills' values** until the « new center » script (item 4) replaces them, exactly as for the module switches. That script must set the identity, the logo and the e-mail templates before anyone signs in.

---

# What the brief asks for

From the [SaaS decisions brief](../../saas-decisions-brief.md) (owner, 2026-11-28): order of work, step 3, « module on/off switches; **branding and contacts from settings**; one receipt template with the prefix as a setting; programmes, levels, age bands and terms as editable lists »; goal « Each center's director changes their own settings without code edits »; architecture « One separate database per center (own Supabase project, own address), same code » and « English Hills and clients differ by settings only »; « Morocco only: Casablanca time, MAD and Moroccan phone formats stay ».

The [module switches plan](module-switches.md#relation-to-the-other-essentiel-outcomes) left two notes for this item: the weaknesses of the `app_config` table, and « several pre-login pages need the centre's name without a session ».

# Verified current state

## Baseline and evidence limits

- **Code:** read at `origin/main` `e8b9c6e` on 2026-12-07, by searching `src`, `public`, `supabase/functions`, `supabase/templates`, `supabase/config.toml`, `supabase/migrations`, `.env.example` and `next.config.mjs` for the centre's name, domain, address, phones, tagline, logo file and the two brand colour codes, then reading each file found.
- **Earlier inventory:** section 3 of the [SaaS readiness audit](../../saas-audit.md) (read at `fb834e0`, migrations 001–142). It was re-checked against the baseline: still accurate for sub-sections a, b, c, g, h, j and m, apart from the payroll screens removed since and a few moved line numbers. This plan uses the audit's detailed lists and does not repeat them.
- **Database:** read from the migration files, taking the latest definition of each function and policy. Not read from a live catalogue; the implementation re-measures on a clean local database (prerequisite 3).
- **Production:** not read. In particular, **the values stored today in Production's `center_info` row are unknown to this plan.** Step B2 reads them.
- **Not verified:** how Next.js's shared server cache behaves on this deployment, and the exact request-time marker of the installed version (the design names the intent, a fallback and a measurement; prerequisite 5 checks the framework's own documentation); the journal behaviour of `app_config` writes (the table is not in the trigger list of migration 012; no later attachment was found).

## What exists today

**Storage.** `public.app_config` is a key/value text table (migration 001). The card « Informations du centre » saves one row, key `center_info`, whose value is a JSON text with `name`, `tagline`, `email`, `phone1`, `phone2`, `address`, `website`, `facebook`, `instagram` and a `programs` list. Migration 001 also seeded five older rows (`center_name`, `center_email`, `center_phone`, `center_address`, `center_tagline`) that no code reads.

**Who can write.** Policy « appconfig admin all » (latest form in migration 124): **admin and director**, every key, by direct table access. The settings page shows « Modifier » to the director only (`src/app/(admin)/settings/page.jsx`), so the admin's write right has no button but exists. There is no command, no validation of the JSON, no version check, and no activity-log entry was found for this table.

**Who can read.** Policy « appconfig auth read » (123, 124): every signed-in account with a real role. The restrictive policy `receptionist_deny` (077, 124) **refuses reception entirely**. `anon` has no privilege (143). So reception, pending accounts and visitors cannot read the centre's record at all.

**Who actually reads it.** Three places only:

| Reader | What it takes | Note |
| --- | --- | --- |
| The settings card itself | all fields | Falls back to defaults typed in the page, and keeps a copy in the browser (`eh_center_info`) |
| `src/lib/centerInfo.js`, used by the three portal pages | `email` | The pages show it as a « contact the office » mail link in their empty-state notice. The helper also builds a label « Administration (name) », but no page renders it. Falls back to an address typed in the file |
| `src/app/api/email/send/route.js` (`officeAddress`) | `email` | Reply-To of staff e-mails; read with the privileged server client because reception has no read. **With no stored row, or a stored address that is not valid, staff e-mails carry no Reply-To at all** (`staffEmailOptions` in `src/lib/emailSender.mjs`) |

Everything else shows values typed in the code. So « what is shown today » has not one source per field: the e-mail address is live from the card on two surfaces and from the code on the pages; three fields (second phone, Facebook, Instagram) are shown nowhere but in the card; every other field is live from the code only.

## Inventory of the centre's identity fixed in code

Counted at the baseline. « Shown » means a person can see it on a screen, a printed page or an e-mail.

| Group | Where (count) | What is fixed | Shown to | In this plan |
| --- | --- | --- | --- | --- |
| A. Pages before sign-in | `login`, `auth/confirm` (2 files), `inscription-compte`, `inscription`, `privacy`, `unauthorized`, root `layout` — 8 files | Name (long and short), tagline, logo, address, one public phone and its WhatsApp link, opening hours, e-mail, website, page titles; the privacy text names the centre as data controller | Anyone | Yes |
| B. Application shell | `Sidebar` (logo, « Retour au site » link), `dashboard` (address line), `AdmissionsCalendar` (header), `helpdesk` (title and one heading), settings defaults — 6 files | Name, logo, address, website, defaults of the card | Signed-in people | Yes |
| C. Printed documents | `certificates` page, `ReportCardPrint` — 2 files | Name, logo, address, e-mail, signatory « Direction … », two colour codes | Families | Yes (colours: D3) |
| D. Receipts | `receipts/[id]/print`, `receiptPdf.js`, `receipts/page.jsx`, the edge function `sendReceiptEmail` — 4 files, three copies of the layout | Name, tagline, « Centre Almaz, Casablanca », logo, colours, file names, the « EH- » series | Families | **No — item 3(c)** (D6) |
| E. E-mails written in the browser | `certificates`, `communications`, `notifications`, `dismissal`, `PlacementTestModal`, `StudentTestDialog` — 6 files | Subject prefix « [short name] », signature, address | Families | Yes |
| F. E-mails written on the server | `emailSender.mjs` (portal notice: subject, body, sender name), `email.js` (fallback sender) — 2 files; the sending address itself is the deployment variable `RESEND_FROM_ADDRESS` | Short name; fallback sender name | Families, teachers | Yes (the address stays a deployment setting, item 4) |
| G. Supabase Auth e-mails | 4 templates in `supabase/templates`, 4 subjects in `supabase/config.toml` | Name, city | Invited people | Prepared, not changed at English Hills (D7) |
| H. Database functions | 123: `portal_message_recipients`, `portal_send_message`, `portal_my_messages` (« Accueil … » label and a fallback name), `portal_security.check_family_address` (refuses the centre's e-mail domain) — 4 functions | Short name; e-mail domain | Families, teachers | Yes (re-created) |
| I. Online classroom | No file under `src/components/online`, `src/lib/online`, `src/app/(admin)/online`, `src/app/api/online` contains the name, the logo or a brand colour. One database label, « Équipe … », in `online_security.evaluate_join` (117) | Observer label seen in a lesson by its participants | Lesson participants | **Listed only, not changed** |
| J. Assets | `public/eh-logo.png` (one file, 10 references, one exemption in the middleware matcher); no favicon and no web manifest exist; 33 guide screenshots in `public/helpdesk` | Logo | Everyone | Logo yes; screenshots no (D8) |
| K. Colours | Brand variables in `src/app/globals.css`; the two brand colour codes typed directly 49 times in 15 files (dashboard, finance, settings, sign-in pages, printed documents, the receipt e-mail) | Blue and red of English Hills | Everyone | No (D3) |
| L. CRM and schedulers | Meta constant « … CRM » in `crm/lifecycle/adapter.mjs` and in the guard functions of migrations 101–106 and 119; scheduler addresses in 100 and 114; a runbook link in `LeadIntakePanel` | Technical values | Nobody, or the director only | No (CRM is English Hills only; addresses are item 4) |
| M. Internal names | Browser storage keys, a placeholder origin in `roleAccess.mjs` and `navigation.mjs`, the import namespace in `studentImport.mjs` (changing it changes derived identifiers), `eh-` prefixes, database setting names, the package name | Nothing shown | Nobody | No, on purpose |
| N. Morocco rules | Phone formats, MAD, Casablanca time, the law cited in the privacy text | Country rules | — | No (the brief keeps them) |
| O. Public form endpoints | `api/public/crm-inquiry`, `api/public/inscription` | Nothing: their answers are fixed generic texts and carry no name, logo or contact (the second answers 410 since migration 127) | Website visitors | Nothing to change |

In total: 35 files under `src` contain the name (86 lines), and groups A, B, C, E, F and H, the ones this plan changes, are 23 application files, 4 database functions and one image.

## Three findings

**Finding 1 — the card is not the source.** A director who edits the card today changes two things only, both through the e-mail field: the reply address of staff e-mails and a contact link in the portals. The card's default phones are placeholders, while the public page `/inscription` shows a real number typed in its own file. What Production's row holds is unknown until step B2.

**Finding 2 — the name is needed where no account exists.** Seven paths are public (`PUBLIC_PATHS` in `src/middleware.js`), and the Auth e-mails are sent before any account is active. `anon` can read nothing since migration 143, and that rule must hold. Reception cannot read `app_config` either.

**Finding 3 — the name is also inside the database.** Four functions of the family portal carry it, plus one rule that refuses « a centre address » as a family account by comparing with English Hills' domain. In a second centre that rule would protect the wrong domain.

# Scope and non-goals

**In scope:** the identity record and the logo, their commands and server-side reads; the settings card; groups A, B, C, E, F and H of the inventory; the two name mentions of the help guide; a script that writes the four Auth templates from a centre's identity (output for English Hills identical to today's files); a test that fails when the name, domain, address, tagline or logo file reappears in code; tests; the release steps.

**Non-goals:**

- Receipts in any form (group D), the receipt number prefix, legal identifiers on documents: item 3(c). This plan gives 3(c) the source to read.
- Programmes, levels, age bands, terms, the « Programmes & services » list of the card, and the other `app_config` keys: item 3(d).
- Colours and themes (D3).
- The online classroom: no file under the four online paths and no online database object changes. Its observer label is listed in the inventory and left as it is.
- The CRM's Meta constant, scheduler addresses, deployment variables (sending address, site address): English Hills only, or item 4.
- Internal names (group M) and the Morocco rules (group N).
- Changing English Hills' Auth templates in Production, or any Supabase project setting.
- The guide's screenshots and content (D8).
- Removing the old `app_config` rows: they stay, unread (see [recovery](#recovery-and-what-becomes-irreversible-when)).

# Options considered

## Where the identity lives

| Option | For | Against |
| --- | --- | --- |
| **1. A dedicated one-row table reached only through functions (recommended)** | Typed and validated fields; director-only command with a version check and a journal entry; no direct table access by anyone; database functions can read it; the pattern of `center_modules` (146) | One migration |
| 2. Keep the `center_info` JSON row in `app_config` | No new table | Admin can write every key; every signed-in role except reception reads every key and reception none; free text without validation; no version check; database functions would parse JSON text; fixing those points means changing the policies of a table that other features use |
| 3. Deployment environment variables | Nothing in the database | A developer and a redeploy for every change, against « the director changes their own settings »; database functions cannot read them |
| 4. A configuration file per centre in the repository | Simple | Against « one repository, no fork, differ by settings only » |

## How pages before sign-in get the name

| Option | For | Against |
| --- | --- | --- |
| **1. Read on the server and placed in the page (recommended)** | The visitor's browser never queries the database; `anon` gets no grant, so the migration-143 ratchet is unchanged; one read serves signed-in and signed-out pages; can be cached | A privileged server-side read (of public fields only) on page rendering |
| 2. A database function that `anon` may execute | Simple for browser code | Opens the first anonymous read since 143 and widens its ratchet; every visitor's browser calls the database |
| 3. Values fixed at build time | No read at all | A redeploy for every change |

## Where the logo is stored

| Option | For | Against |
| --- | --- | --- |
| **1. In the database, served by the application (recommended)** | Inside every database backup (the backup recipe dumps the database; storage files are a separate system); no storage bucket, no storage policy, no public bucket; changed by the same kind of command as the text | A picture of up to 500 KB in a database row; one serving route |
| 2. A public storage bucket | Standard | A new public bucket and its policies; not in the database dump; an address on another domain in pages and PDFs |
| 3. A file in the repository per centre | Today's way | A code change per centre |

# Design

## The record (migration 147)

File `supabase/migrations/147_centre_identity.sql` (number re-verified at implementation). One transaction.

- **Table `public.centre_identity`,** exactly one row (a fixed boolean key with a check). Columns: `name` (official name), `short_name` (used in subjects, titles and labels), `tagline`, `email`, `phone1`, `phone2`, `whatsapp`, `address` (several lines allowed), `city`, `hours_text` (free text shown on the public information page), `website`, `facebook`, `instagram`, `staff_email_domain`, `updated_at`, `updated_by`. Checks: lengths; no control character in any field except line breaks in `address`; `email` has the shape of an address; the three link fields are empty or start with `https://`; phones are empty or accepted by the existing `public.phone_e164` (139); `name` and `short_name` are not blank. **Each check is one small immutable predicate function** in `centre_security`, called by the column check, by the command and by the seed, so that the three can never disagree.
- **Table `public.centre_logo`,** at most one row: `bytes`, `mime` (`image/png` or `image/jpeg`), `width`, `height`, `sha256`, `has_alpha`, `updated_at`, `updated_by`. Checks: at most 512 000 bytes; the first bytes are a PNG or JPEG signature matching `mime`. `has_alpha` is computed by the database from the bytes, never supplied: true only for a PNG whose header declares a transparency channel (colour type 4 or 6).
- **Both tables:** row-level security on, no policy, every privilege revoked from `PUBLIC`, `anon`, `authenticated` and `service_role` (the pattern of `center_modules`).
- **`public.get_centre_identity()`** returns the text fields, `updated_at` and the logo's `sha256`, `mime`, `width`, `height`, `has_alpha` (never the bytes, never `staff_email_domain`). Security definer, fixed `search_path`. Executable by **`service_role` only**.
- **`public.get_centre_logo()`** returns the bytes and `mime`. Executable by `service_role` only.
- **`public.set_centre_identity(p_data jsonb, p_expected_updated_at timestamptz)`**: executable by `authenticated` only; refuses every role but the director (D2); accepts only the known keys (`staff_email_domain` is not one of them); validates as the checks do; refuses a stale version with `PT409`, hint `centre.stale` ([ADR-009](../decisions/ADR-009-conflicts-never-retryable.md)); writes one activity-log row naming the fields changed with old and new values.
- **`public.set_centre_logo(p_bytes bytea, p_mime text, p_width int, p_height int, p_expected_updated_at timestamptz)`** and **`public.clear_centre_logo(p_expected_updated_at timestamptz)`**: same caller rule and version check; the database re-checks size and signature whatever the server route already checked; one activity-log row each, without the bytes.
- **Schema `centre_security`** with two helpers, `short_name()` and `staff_email_domain()` (stable, security definer, executable by no API role), for database functions.
- **`staff_email_domain` has no command.** It is a security rule (which addresses may not open a family account), set by the seed and later by the « new center » script, changed otherwise only by the operator on the owner's approval. Empty means the rule does not apply.
- **Four functions re-created from their latest definitions (all in migration 123, not re-created since):** `public.portal_message_recipients()`, `public.portal_send_message(…)`, `public.portal_my_messages(…)` and `portal_security.check_family_address(text, text)`. The only change in each body: the literal « Accueil English Hills » becomes `'Accueil ' || centre_security.short_name()`, the fallback sender name becomes `centre_security.short_name()`, and the domain literal becomes `centre_security.staff_email_domain()` with the test skipped when it is empty. Signature, owner, security mode, `search_path` and grants are kept exactly. Before replacing, the migration compares each current body's digest with the expected one and stops on any difference.
- **Seed.** One identity row, built inside the migration by a fixed rule per field. The rule follows which source is live today (written for D10 = A; D10 decides the e-mail line):

  | Fields | Live today from | The seed takes |
  | --- | --- | --- |
  | `name`, `tagline`, `address`, `website`, `phone1` | The code (the card stores them, but nothing except the card reads the stored value) | The value the pages show today |
  | `short_name`, `whatsapp`, `city`, `hours_text`, `staff_email_domain` | The code (the card does not store them) | The value the code shows today |
  | `email` | The card, for the Reply-To of staff e-mails and the portals' contact link; the code, on the pages, documents and e-mail signatures | **D10.** Under A: the stored value when it is usable, otherwise the pages' value |
  | `phone2`, `facebook`, `instagram` | The card only: no page shows them | The stored value when it is usable, otherwise empty. Never the card's built-in defaults |

  **Usable** means all of: the `center_info` row exists; its text reads as a JSON object; the field is a JSON text; it is not blank once trimmed; it is not a placeholder; and it passes the same predicate function as the column's check. **Placeholder** means a value equal to the card's built-in default for that field (`CENTER_INFO_DEFAULT` in `src/app/(admin)/settings/page.jsx` at the baseline) where that default is not a value the pages show: the two phone defaults, which hold letters in place of digits and are refused by `phone_e164` in any case, and the two social links. The list is fixed in the migration as literals and re-checked against the file in prerequisite 3.

  **The seed cannot abort the migration.** Every stored value goes through the predicate before it is chosen, so no value that the column check would refuse reaches the `INSERT`. Any other stored shape (text that is not JSON, a number, a list, `null`, a value that is too long, a control character, an `http://` link) counts as not usable. The logo row is seeded from a copy of `public/eh-logo.png` embedded in the migration as a hexadecimal literal, whose digest a test compares with the file.

  **Known differences on release day,** which depend on what Production stores and which step B2 measures and names: (a) the card shows the record, so for a field of the first line it shows the pages' value where the director had typed another one, and it no longer shows its built-in placeholder defaults; (b) `email`, when the stored address is usable and differs from the pages': under D10 = A the pages, documents and signatures take the card's address; (c) `email`, when no usable address is stored: staff e-mails gain a Reply-To (the pages' address) where they have none today. None of them is applied silently: see step B2 and invariant 1.
- **`app_config` is not changed:** no row, policy or grant.

## Reading it in the application

- **One server reader** (`src/lib/centre/server.js`, server-only): calls `get_centre_identity()` with the existing privileged server client and returns a plain object of public fields. Its result is kept in the framework's shared server cache under one tag, refreshed when the director saves and at most five minutes old otherwise.
- **Rendered at request time, never at build time.** Today `src/app/layout.jsx` exports a fixed `metadata` object and calls nothing that depends on the request, and no page under `src/app` declares a rendering mode (only API routes do), so the framework prepares the root layout and pages such as `/privacy` once, during the build. With the identity in the root layout, that would mean a database read during the build, or the neutral fallback written into the built pages. The design therefore marks the read as request-time: the reader waits for the framework's request-time marker (`connection()` of `next/server` in the installed 15.5 line; confirmed in prerequisite 5) before it reads, and the root layout builds its title in a function, not in a fixed object. Consequences, stated plainly: every route under the root layout is rendered on the server at each request instead of being served as a prebuilt file; the build makes no database request and passes with the database unreachable, as it does today; no file under the build's prerendered output (the prerendered pages: their HTML and page data) contains a centre's name, a contact or the fallback. Timed regeneration of prebuilt pages was considered and refused: a build without the database would publish the fallback until the first regeneration, and a build with the database breaks the rule above.
- **A failed read is never kept.** The cached function throws when the read fails, so nothing is stored; the fallback is applied outside the cache, for that one render; the next request reads again.
- **Server components and page titles** call the reader. The root layout builds the title from the short name and passes the object to one client provider.
- **Client components** read it from that provider (`useCentre()`), signed in or not. No client code queries the database for identity; `src/lib/centerInfo.js` and the browser copy `eh_center_info` are removed.
- **Server routes** that write e-mail (`/api/email/send` for the Reply-To and the portal notice) call the same reader.
- **Database functions** use the `centre_security` helpers.
- **The edge function `sendReceiptEmail`** is not changed in this item (D6); it will call `get_centre_identity()` with its service key under 3(c).
- **If the read fails:** pages render with a neutral fallback (« Espace en ligne », no logo, contact lines omitted) and the failure is logged. It never blocks a page and never shows a stored English Hills value from the code.
- **The middleware does not read identity.** No extra read per page there.

## What an anonymous visitor may see

Exactly the fields the public pages render: name, short name, tagline, logo, address, city, phones, WhatsApp, opening hours text, e-mail, website and the two social links. These are a centre's public contact details. They are delivered inside the page; no route or function returns the record as data to an anonymous caller. `staff_email_domain`, `updated_by` and the activity log are never sent to a browser.

## The logo

- **Upload:** from the card, director only, through a new server route that refuses cross-origin calls, limits the request size before reading it, checks the picture by its first bytes, reads its dimensions from its header, and then calls `set_centre_logo` **with the director's own session**, so the database decides who may write.
- **Rules (D4):** PNG or JPEG; at most 500 KB; between 64 and 2 000 pixels on each side. SVG and every other type are refused.
- **On the dark sign-in pages (D4, written for A).** The three pages before sign-in (`login`, `auth/confirm`, `inscription-compte`) turn the logo white with a filter (`brightness-0 invert`). That filter turns a picture without transparency, every JPEG included, into a plain white rectangle. So the filter is applied only when `has_alpha` is true, which is English Hills' case today; any other logo is shown there in its own colours on a small white plate. The header cannot tell a transparent background from a filled one inside a PNG that declares a transparency channel, so the card previews the logo on the dark background exactly as the sign-in page will show it, before the director saves.
- **Serving:** `GET /api/branding/logo/<digest>` returns the bytes with the stored type, `X-Content-Type-Options: nosniff` and a long cache lifetime (the address changes when the logo changes). It answers anyone, like the current file. It sits under `/api`, which the middleware does not gate, so no public path is added to the middleware. **It answers 404, not cached, for any digest that is not the current logo's** (malformed, unknown or a previous logo's), so an old or guessed address never serves a picture. A page that still carries the previous digest, for the cache's lifetime at most, shows the short name as text in the logo's place, as when there is no logo.
- **Cost of that route.** The middleware creates its Supabase client and calls `getUser()` before its early return for `/api/` paths (`src/middleware.js`), so a logo request that the browser has not cached costs one Supabase Auth call for a signed-in visitor, where the present file is exempt through the matcher. The long cache lifetime limits it to one request per browser and logo version. The implementation measures it with the identity read. The middleware stays a forbidden path: if the measured cost is not acceptable, that is a stop and a question, not an edit.
- **Uses:** every place that shows `/eh-logo.png` today except receipts; pictures are sized by height with their proportions kept, since a centre's logo has its own shape. With no logo, the short name is shown as text.
- **The file `public/eh-logo.png`** and its exemption in the middleware matcher stay until item 3(c) moves the receipts off it.

## The settings card

The existing card, for the director: the nine current fields plus short name, WhatsApp and public opening hours, and the logo with a preview, « Remplacer » and « Retirer ». Saving goes through one server route that calls `set_centre_identity` with the director's session and then refreshes the server cache. A conflict shows the existing French refresh message. Other roles that open Paramètres see the card read-only, as today.

## E-mails

- **Written in the browser (group E):** subject prefix and signature are built from the provider's values. With the seed, each e-mail is character-for-character today's.
- **Portal notice (group F):** subject, body and sender name use the short name. The sending **address** stays the deployment variable.
- **Fallback sender** in `email.js`: a neutral name.
- **Supabase Auth e-mails (group G, D7):** a script `scripts/render-auth-templates.mjs` writes the four templates and four subjects from a centre's identity. A test proves that its output for the seed equals the files in `supabase/templates` and the subjects in `supabase/config.toml` byte for byte. Nothing is applied to any Supabase project in this item; the « new center » script (item 4) will use it.

## Defaults: English Hills looks the same

Three proofs, all in the implementation:

1. With the seed, the rendered text of each page of groups A, B and C, each e-mail of groups E and F, and each output of the four functions equals the baseline's.
2. The seeded logo's digest equals the file's.
3. Step B2 lists, on Production and read-only, for each field: what the pages show today, what the card stores and whether it is usable, which source the seed picks, and which surfaces would change. The release proceeds only on an empty list of changes or on the owner's written acceptance of each one.

## Caching

One cached server read, refreshed on save, five minutes at most otherwise; the logo cached by its digest. A director's change is visible to everyone at their next page load after the refresh. If the shared cache is not available on the deployment, the reader does one small read per page render instead; the implementation measures both and records the cost. The measurement covers three things: the identity read, cached and uncached; the change from prebuilt pages to pages rendered at each request, on the sign-in page and on one inside page; and an uncached logo request, with its middleware Auth call.

# Security review points

Against [SECURITY_RULES](../../ai/SECURITY_RULES.md):

- **Anonymous role (143).** No grant to `anon` or `PUBLIC` on the new tables or functions; each new function revokes `EXECUTE` from `public` and `anon` in the migration; `scripts/test-anon-privileges.sql` must pass unchanged.
- **Authorization is not the screen.** The director rule is in the database commands; the server routes call them with the caller's session, not with the privileged client. The privileged client is used only for the two read functions, server-side.
- **Security definer functions:** explicit role check, fixed `search_path`, restricted grants, for the five new ones; the four re-created ones keep theirs exactly.
- **Receptionist surface.** The three new commands are classified locked for her in `scripts/fixtures/receptionist-function-classification.json` and refused in `scripts/test-receptionist-locked-items.sql`; her policy manifest does not change. Two existing entries of that fixture, `portal_message_recipients()` and `portal_send_message(…)`, are classified by hand (`gate: manual`, `receptionist: not_staff`) and pinned by the md5 of their body; re-creating them changes the md5, so both pins are re-recorded and the `not_staff` classification is re-confirmed by reading the new bodies (the role tests are untouched; only the stated literals differ). `portal_my_messages(…)` is classified by its role gate and carries no pin; `portal_security.check_family_address` is not in the fixture.
- **Untrusted text.** Identity values are escaped wherever placed: React pages (default escaping; no raw HTML insertion), e-mail sender names (through the existing `sanitizeDisplayName`), subjects (no line break can exist, by the database check), `mailto:`, `tel:` and `https://` links (built from validated values only), page titles.
- **Upload.** Type by content, size before reading, dimensions, no SVG, fixed response type, `nosniff`, served from the application's own origin. The Content-Security-Policy is not changed, on any path.
- **Family-account rule.** `staff_email_domain` keeps the existing refusal at English Hills and cannot be changed from a screen.
- **Module switches.** Unchanged. The portal functions keep working whatever the switches say, as today.
- **No secret** is stored in the record; the sending address and keys stay deployment secrets.
- **Not a tenant boundary.** Each centre has its own database; this record is that centre's own.
- **Online.** `test-receptionist-online-pinned.mjs` and the online header test must pass unchanged.

# Invariants

1. With the seed, every page, printed document, platform e-mail (headers included) and portal label is identical to the baseline, **except the differences that step B2 listed and the owner accepted, field by field and surface by surface, in the approval of step B5**. In the tests, where the stored card is under control: with a stored row equal to the code's values, nothing differs; with no stored row, the only difference outside the settings card is the Reply-To of staff e-mails (difference (c) of the seed), pinned by a test. The settings card itself is excluded from this comparison: it changes by design (the record's values in place of its built-in defaults, so the pages' phone and empty social links instead of placeholders, the three new fields of D1 and the logo picker) and has its own tests.
2. With another identity and logo set, no page, document or e-mail in scope shows « English Hills », its domain, its address, its tagline or its logo.
3. `anon` holds no privilege on any new object, and no anonymous request returns the record as data.
4. Only the director changes the identity or the logo; every change is journalled.
5. A failed identity read never blocks a page and never changes who may open it.
6. Outside the four named functions, migration 147 changes no existing object; for those four, only the stated literals differ.
7. No online file and no online database object changes.
8. No receipt rendering, receipt number or receipt e-mail changes.
9. The build makes no database request and passes with the database unreachable; no file under the build's prerendered output (the prerendered pages: their HTML and page data) contains a centre's name, a contact or the neutral fallback; a failed identity read is never kept in the cache. This is about prerendered pages, not about code: the receipt files keep the name in browser code until item 3(c) (D6), and the fallback text lives in server code.

# Test strategy

- **SQL suite for 147:** privileges on both tables and every function for each role and `anon`; director sets, admin, reception, teacher, parent and learner are refused; unknown key, invalid value, `https` rule, control characters, stale version; one journal row per change; logo size and signature checks; the two helpers.
- **Equivalence of the four functions:** on a database with the seed, their outputs for a teacher, a parent and a learner equal those of the 146 bodies; with a second identity, the label and the domain rule follow it; with an empty domain the rule is skipped and the other refusals stay.
- **Upgrade rehearsal 146 → 147:** apply; digest of every pre-existing object unchanged except the four functions, whose difference is pinned; second apply refused by the ledger guard; the previous application build works against 147; the restore script returns the four functions to their 146 digests and drops the new objects.
- **Seed rule:** rehearsed on four shapes: no `center_info` row; a row with real values (equal to the pages', then different); a row with placeholders; **a row with invalid values** (text that is not JSON, an e-mail without the shape of an address, an `http://` link, the card's default phones, a control character, a value over the length limit, a number, a list and `null` in place of a text). In each shape the migration applies, the row passes every column check, and each field holds the value the seed table states.
- **Function classification fixture:** `scripts/test-receptionist-function-classification.mjs` passes with exactly two md5 values changed in `scripts/fixtures/receptionist-function-classification.json`, those of `portal_message_recipients()` and `portal_send_message(…)`, their `not_staff` classification unchanged, plus the three new entries; no other line of the fixture changes.
- **Build and rendering:** `next build` with the Supabase address pointing at a closed port completes and makes no database request; in the build output, every route that shows identity is marked dynamic and no file under the build's prerendered output contains the seed's name, the fallback text or a contact; a unit test makes the first read fail and the second succeed, and the second render shows the real values at once.
- **Logo presentation:** a transparent PNG is shown white on the dark pages, as the baseline; a JPEG and a PNG without a transparency channel are shown in their own colours on the plate, never as a white rectangle; the route answers 404 for a malformed digest, an unknown digest and the previous logo's digest after a replacement.
- **Unit tests:** validation, the neutral fallback, sender-name sanitising, link building, the template renderer (byte equality with today's files).
- **Identity ratchet** (`scripts/test-centre-identity-ratchet.mjs`): fails when the name, domain, address fragments, tagline or the logo file name appear in `src`, with an explicit allow-list for the receipt files (until 3(c)), the CRM constant and the internal names of group M.
- **Browser tests on synthetic data:** signed out, the six public pages with the seed equal the baseline's text; as director, change the name, tagline and logo, then the sign-in page, the menu, the page title, a certificate, a report card and a portal notice (mocked sending) show the new values and « English Hills » appears in none of them; a non-director cannot save; an SVG, an oversized file and a renamed text file are refused.
- **Existing suites unchanged:** anonymous privileges, capability parity, module parity, receptionist classification (apart from the two re-pins and three new entries named above), the portal browser suite (`scripts/test-portal-readiness-browser.mjs`, whose « Accueil … » labels must stay as they are with the seed), middleware security, online pinned and header tests, e-mail links.

# Release sequence and owner gates

| Step | Owner gate | Action |
| --- | --- | --- |
| B0 | Approval of this plan with D1–D10 answered | — |
| B1 | (same approval) | Implementation on the pull requests of the [split](#suggested-split-into-pull-requests); CI with the 146 → 147 rehearsal; independent review launched by the owner. Not merged |
| B2 | « Approve the read-only pre-checks » | On Production, read-only: ledger ceiling 146; no object with the names 147 creates; digests of the four function bodies equal to the expected ones; catalogue comparison with a clean build at 146, differences explained; and the **identity comparison**, one line per field: what the pages show today; what the card stores; the state of the stored value (absent, blank, placeholder, refused by its check and why, or usable); which source the seed picks; the value the record would hold; and **the surfaces that would change on release day** (none, or their list, from the three known differences of the seed). The centre's public contact details are shown to the owner; the repository record gives per field only the state, the source picked and « equal » or « differs » |
| B3 | Owner's own choice for **each** line of B2 that shows a change | Either he removes it: he corrects the field in the current card (Paramètres), which takes effect at once for the reply address and the portals' link, and B2's comparison is re-read. Or he accepts it in writing, naming the field and the surfaces. A line that is neither removed nor accepted blocks step B5 |
| B4 | « Approve the backup » (if D9 = A) | Full dump proved through `restore_all.sh` ([recipe](../../ai/WORKFLOWS.md#production-backup-and-restore-proof)); rehearsal of the wrapper on the restored copy; the copy destroyed the same day |
| B5 | « Approve release 147 » | [Guarded wrapper](../../ai/WORKFLOWS.md#guarded-release-wrapper): fresh read-only re-check, which recomputes the identity comparison and stops if it differs from the one the owner approved (a card edited in between), dry run ending in `DRYRUN_OK`, one real run, read-only post-checks (ledger 001–147; the two tables with row security on, no policy and no grant; the functions with the reviewed privileges; **the identity row equal, field by field, to the values of the comparison the owner approved, and the list of surfaces that change equal to the list he accepted, no more and no fewer**; the logo digest and `has_alpha`; the four functions at their new expected digests; every other pre-existing object unchanged; `anon` privileges unchanged) |
| B6 | Same gate as B5 | Merge of the first pull request within minutes, **after** B5; deployment |
| B7 | — (owner's own check) | Signed out: the sign-in page and `/inscription` as before. As director: menu, dashboard, page title, a certificate and a report card as before; change the tagline, see it on the sign-in page, change it back; check the two journal entries. In a family or teacher account if one is at hand: the « Accueil » recipient label as before |
| B8 | Owner's merge approval | Second pull request (no database change); deployment |
| B9 | — | Closeout record in the next pull request that goes to an independent review |

No Supabase project setting, Auth template, edge function or deployment variable changes in any step. No step runs during an online test window.

# Recovery, and what becomes irreversible when

- **A wrong value:** the director corrects it in the card. Nothing else is needed.
- **Application:** revert the pull request. The previous build reads the old `app_config` row, which was never changed, and its own typed values; the new tables stay unused.
- **Database:** `scripts/rollback/147_centre_identity_restore.sql` returns the four functions to their 146 bodies (digest-checked), then drops the five new functions, the two tables and the `centre_security` schema. Only on the owner's approval. It can run before or after the application revert: the new build falls back to neutral text without the tables, and the old build never reads them. Identity edits made since the release are lost with the tables; the operator exports the row first.
- **Irreversible:** nothing. Migration 147 deletes and rewrites no existing row.
- **Left in place:** the six old `app_config` rows (`center_info` and the five of migration 001), unread after the release. Deleting them is proposed for the migration of item 3(d), which reworks that table.

# Stop conditions

- A page, e-mail or function output with the seed differs from the baseline in anything other than the differences listed at B2 and accepted by the owner; or, in the tests, in anything other than the pinned Reply-To difference and the settings card, which invariant 1 excludes.
- The identity comparison recomputed just before the release differs from the one the owner approved, or a line showing a change is neither removed nor accepted.
- A stored value makes the seed fail in any rehearsal shape.
- The current body of one of the four functions is not the expected one (locally or at B2).
- Any need to edit an online file or object, a receipt file, the Content-Security-Policy or the middleware's public paths.
- The build needs database access, or a file under the build's prerendered output (the prerendered pages: their HTML and page data) contains a centre's name, a contact or the fallback.
- A failed read is found kept in the cache.
- The identity read, the change to rendering at each request, or the logo request adds a visible delay in the implementation's measurement.
- The embedded logo is refused by the repository's checks: stop and report; the alternative (the operator loads the logo before the merge) is a change to the release steps and needs the owner.
- B2 finds an object with a name 147 creates, or a digest difference that cannot be explained.
- Any guard failure or surprise in the wrapper.

# Suggested split into pull requests

Two, because one would touch about forty files across sign-in pages, e-mail sending and the database.

| PR | Tier | Content | Database |
| --- | --- | --- | --- |
| **1 — the source and what visitors see** | 3 | Migration 147 and its restore script; the server reader, the provider, the logo route and the save routes; the settings card; the root layout and page titles; the pages before sign-in (group A); the menu (logo and site link); the three portal pages' use of the old reader; the two re-pins of the classification fixture; the SQL, upgrade, equivalence, seed, build and browser tests | 147, released before its merge |
| **2 — inside the application** | 3 (it changes e-mail sending) | Dashboard, admissions calendar, help-guide mentions (group B); certificate and report card (group C); the six browser-written e-mails (group E); the portal notice and fallback sender (group F); the Auth template script; the identity ratchet turned on | None |

Between the two merges English Hills sees no difference, since both sources hold the same values.

# Relation to the other outcomes

- **3(c) receipts** reads `get_centre_identity()` and the logo for its one template, adds the receipt prefix and any legal identifier fields as its own settings, deploys the edge function, and then removes `public/eh-logo.png`.
- **3(d) editable lists** reworks `app_config` (term, year) and can delete its six unread identity rows and the card's « Programmes & services » list.
- **Item 4 (« new center » script)** must: replace the identity row, the logo and `staff_email_domain`; render and apply the Auth templates and subjects; set the deployment's sending address and site address.
- **Online:** the observer label « Équipe … » in `online_security.evaluate_join` should read `centre_security.short_name()` when online is next opened for change; recorded as a follow-up, not done here.
- **Help guide for client centres:** its own item before the pilot (D8; also D11 of the module switches plan).

# Documentation to update

At implementation: [SECURITY_RULES](../../ai/SECURITY_RULES.md) (the identity record, who writes, the anonymous rule, the upload rules), [ARCHITECTURE](../../ai/ARCHITECTURE.md) (centre identity and its server read), [PRODUCT_RULES](../../ai/PRODUCT_RULES.md) (what a director may brand), [FEATURE_INDEX](../FEATURE_INDEX.md), [ADR-021](../decisions/ADR-021-centre-identity.md) (status), this plan's implementation record. At closeout: [CURRENT_STATE](../../ai/CURRENT_STATE.md), [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md), the [plans index](README.md), the [ledger](../../ai/SAAS_LEDGER.md).

# Owner decisions required

Each: the question, the options, what follows, the recommendation, what it blocks.

**D1 — Which details can the director edit?**
- **A (recommended): the nine fields of today's card (name, tagline, e-mail, website, two phones, address, Facebook, Instagram) plus three:** a short name (« English Hills », used in e-mail subjects and titles, next to the full name « English Hills Language Center »), a WhatsApp number, and the opening hours shown on the public information page.
- **B: the nine current fields only.** The short name is then cut automatically from the full name, and the WhatsApp number and hours leave the public page.
- Blocks implementation.

**D2 — Who may change them?**
- **A (recommended): the director only,** as the button already is today; the admin's hidden right in the database closes. Same rule as the module switches.
- **B: admin and director.**
- Blocks implementation.

**D3 — Are colours a setting?**
- **A (recommended): no, not in this step.** Every centre keeps the platform's blue; a centre's identity is its name and logo. The colours are typed in 49 places and a free colour choice needs readability checks on every screen.
- **B: one main colour per centre,** as a later item of its own, once a client asks for it.
- **C: one main colour now.** A larger change across the whole interface, with a visual check of every screen at English Hills.
- Blocks implementation (scope).

**D4 — Logo rules.**
The sign-in pages show the logo in white on a dark background. That works only for a picture with a transparent background; a JPEG, or a PNG with a filled background, would become a plain white rectangle.
- **A (recommended): one logo, PNG or JPEG, at most 500 KB, uploaded by the director. A PNG with transparency is shown in white on the dark pages, as today; any other picture is shown there in its own colours on a small white plate.** English Hills' logo is a transparent PNG, so nothing changes for it. The card shows a preview on the dark background before saving. No SVG.
- **B: PNG with transparency only.** JPEG and PNG without transparency are refused with a message. The simplest rule; a centre that has only a JPEG must have its logo redone before it can upload it.
- **C: two logos (one for light and one for dark backgrounds).** The best result for any logo; one more field and upload for every centre.
- Not offered: accepting every picture and always turning it white (the white rectangle above).
- Blocks implementation.

**D5 — What does the sign-in page show to someone not signed in?**
- **A (recommended): what it shows today:** logo, full name, tagline, and the address at the bottom.
- **B: logo and name only.** A small visible change at English Hills.
- Blocks implementation.

**D6 — Receipts: now or with item 3(c)?**
- **A (recommended): with 3(c).** The receipt exists in three copies (PDF, print page, e-mail) that 3(c) replaces by one template; changing them twice touches financial documents twice. Until 3(c) is released, receipts still say « English Hills », which matters only for a second centre.
- **B: now.** The three copies read the settings in this item, and the receipt e-mail function is redeployed; 3(c) then changes them again.
- Blocks implementation (scope).

**D7 — Invitation and password e-mails** (sent by Supabase, not by the application; they cannot read the settings).
- **A (recommended): each centre's four e-mails are written once from its identity when the centre is created,** by a script. English Hills' e-mails do not change. If a centre is renamed later, the operator re-applies them.
- **B: one neutral text for every centre, without the centre's name.** No operator step ever; English Hills' four e-mails lose its name, and that is a change in Production's Supabase settings.
- **C: the application sends these e-mails itself.** They follow the settings at once; a much larger change to the sign-in machinery (its own Tier 3 item).
- Blocks implementation of the template script only.

**D8 — The help guide.**
- **A (recommended): its two name mentions follow the settings; the screenshots and the text stay English Hills'.** A guide for client centres is its own item before the pilot.
- **B: hide the guide in a centre that is not English Hills,** by a setting, until that item is done. One more setting to design.
- Blocks implementation (scope).

**D9 — A backup before migration 147.**
Migration 147 deletes nothing, but unlike 146 it re-creates four existing functions. The latest proved backup is the kit of 2026-11-30, before releases 144, 145 and 146.
- **A (recommended): a full dump proved through `restore_all.sh` first,** and the wrapper rehearsed on the restored copy.
- **B: no backup for this release.**
- Blocks step B4 only.

**D10 — Where the record's first values come from, when the card and the pages disagree.**
The card was never the source, so its stored values may differ from what the pages show. Only one field is in real doubt: the **e-mail address**. Today the pages, the documents and the e-mail signatures show the address typed in the code, while the replies to staff e-mails and the « contact the office » link in the portals use the address saved in the card. After the release there is one address for all of them. For every other field the record starts with what the pages show (or, for the second phone and the two social links, which only the card holds, with what you typed there). Whether the two addresses differ at English Hills is not known until step B2; if they are equal, this decision changes nothing.
- **A (recommended): the card's address, when the card holds a valid one; otherwise the pages' address.** The address in use for replies stays in use. If B2 shows that it differs from the pages', you choose then: correct the card first, or accept that the pages, documents and signatures show the card's address from release day.
- **B: the pages' address, always; the card is ignored.** If B2 shows a difference, replies to staff e-mails and the portals' link switch to the pages' address on release day, unless you correct the card first.
- **C: the card wins for every field where it holds a valid value,** not only the e-mail. For a director who kept the card right; wherever the card differs, the pages change on release day.
- In every option, one more case is shown at B2 and needs your word: if the card holds no valid address at all, staff e-mails have no reply address today and would get the centre's address from release day.
- Blocks implementation (the seed rule of migration 147).

# Review corrections (BRC-r2)

Independent review of BRC-r1 at head `7f4ddeb52ef88cf4744ec72739baf631d58bf3df` (2026-12-07, launched by the owner): **CHANGES REQUIRED**. No blocking finding; three important findings, one test gap, three notes. The inventory, the security design and the release 146 closeout record were confirmed and are unchanged. Each finding was re-checked against the code at the baseline before the correction.

| Finding | Checked | Resolution in BRC-r2 |
| --- | --- | --- |
| **I1** — the seed rule (stored value first) contradicted « nothing changes on release day », invariant 1 and the first stop condition; step B3 let the owner accept a difference that invariant 1 forbade while B5's post-check still passed | Confirmed. « What is shown today » has no single source per field. One correction to the finding, with evidence: only the stored **e-mail** is live. The stored name is not: `getOfficeRecipient()` builds « Administration (name) », but the three portal pages use only its `email` (their contact link), and the portals' recipient label « Accueil … » comes from the database function. BRC-r1's own table said the same wrong thing and is corrected | The seed is defined per field by the source that is live today ([the record](#the-record-migration-147)); the e-mail precedence is the new owner decision **D10**; the three possible differences are named, including one the review did not list (no stored address: staff e-mails gain a Reply-To); invariant 1 and the first stop condition read « identical except what the owner accepted at B2 »; B2 reports per field the state, the source and the surfaces that change; B3 requires a removal or a written acceptance per line; B5 re-computes the comparison and its post-check compares the row and the accepted list exactly |
| **I2** — a stored value failing the new column checks had no defined outcome and could abort migration 147; « placeholder » was not defined | Confirmed: `public.phone_e164` (139) returns null for any character outside digits and `+(). /-`, so the card's default phones are refused | One predicate function per check, shared by the column, the command and the seed, so that no refused value reaches the insert; « usable » and « placeholder » defined; any other stored shape counts as not usable; a fourth rehearsal shape with invalid values; B2 reports whether each stored value passes |
| **I3** — the root layout and pages such as `/privacy` are prerendered, so identity would be read at build time or the fallback baked in; a failed read could be cached | Confirmed: `src/app/layout.jsx` has a fixed `metadata` object and no request-time call; no page under `src/app` declares a rendering mode | Identity-showing routes are rendered at request time (request-time marker before the read); the consequence, every route under the root layout rendered per request, is stated to the owner (risk 6) and measured; timed regeneration refused with its reason; a failed read is never kept; new invariant 9, three new tests and acceptance checks 6 and 7 |
| **T1** — two md5 pins of the receptionist function classification fixture change when the functions are re-created; the plan named only three new entries | Confirmed in `scripts/fixtures/receptionist-function-classification.json`: `portal_message_recipients()` and `portal_send_message(…)`, both `manual` / `not_staff` with an md5. `portal_my_messages(…)` has a role gate and no pin; `check_family_address` is not in the fixture | Both re-pins named in the security points, the test strategy, the manifest and acceptance 2, with the `not_staff` re-confirmation; nothing else in the fixture may change |
| **Note a** — an opaque logo becomes a white rectangle under the sign-in pages' white filter | Confirmed on three pages (`login`, `auth/confirm`, `inscription-compte`) | Made an owner's choice in **D4** (three options); the design is written for A: the filter only for a PNG with a transparency channel (`has_alpha`, computed by the database), a plate otherwise, and a dark-background preview in the card |
| **Note b** — the logo route should answer 404 for a digest that is not the current logo's | Agreed | Stated in [the logo](#the-logo), with a test |
| **Note c** — the middleware calls `getUser()` before its `/api/` early return, so an uncached logo request costs an Auth call | Confirmed in `src/middleware.js` | Stated in [the logo](#the-logo) and added to the measurement; the middleware stays forbidden, so an unacceptable cost is a stop and a question |

No finding was rejected. Scope, the design's security model, the split and the release 146 closeout are otherwise as in BRC-r1. The owner decisions are now D1–D10: D4 is reworded and D10 is new.

# Review corrections (BRC-r3)

Re-review of BRC-r2 at head `08532eee5f409e99a85387f41665e2c6d03f8251` (2026-12-07, launched by the owner): **CHANGES REQUIRED, wording only.** I1, I2, I3, T1 and notes a–c were found resolved. No design change was asked and none is made.

| Point | Checked | Correction in BRC-r3 |
| --- | --- | --- |
| **I4** — invariant 9, acceptance 6, one stop condition and ADR-021 point 3 forbade the centre's name or the fallback in « any built file ». That cannot be met: receipts stay out of scope (D6), so `src/lib/receiptPdf.js` (browser code) and the receipt print page keep the name in built code, and the fallback text has to live in server code | Confirmed in both receipt files | The wording of the test strategy is used in those four places and in the design sentence that repeated it: « no file under the build's prerendered output », meaning the prerendered pages (HTML and page data). Browser code is already covered by the identity ratchet, with its receipt allow-list |
| Note — invariant 1's test with no stored row said « the only difference is the Reply-To », while the settings card also changes | Agreed | The settings card is excluded from that comparison by name, in invariant 1 and in the first stop condition |
| Note — two status lines still said « D1–D9 » and « a portal label » | Confirmed in CURRENT_STATE and the plans index | Both corrected: D1–D10, and a contact link in the portals |

Decisions D1–D10 are unchanged.

# Approval record

**APPROVED, ARCHITECTURE ONLY.** Written by the plan's author on the coordinator's instruction; the owner's words and the review verdict are as the coordinator recorded and relayed them ([ledger](../../ai/SAAS_LEDGER.md), entries of 2026-12-07). This commit adds the record and the status lines only; the design, the invariants, the manifest and the release steps are the reviewed text.

- **Approver and date:** Maroine (owner), 2026-12-07.
- **Revision and exact head:** BRC-r3 at `a5d42e55c69c1d743244ed000a5661e617538e91` (Verify run 47863229491 green).
- **Independent review:** READY FOR FINAL REVIEW on that head (2026-12-07, third round), launched by the owner, no blocking or important finding and no test gap; after CHANGES REQUIRED on BRC-r1 at `7f4ddeb52ef88cf4744ec72739baf631d58bf3df` ([review corrections](#review-corrections-brc-r2)) and CHANGES REQUIRED, wording only, on BRC-r2 at `08532eee5f409e99a85387f41665e2c6d03f8251` ([second round](#review-corrections-brc-r3)).
- **Owner's words:** « Approve as recommended ».
- **Answers: D1–D10 = A**, each the recommended option: **D1** the nine fields of today's card plus short name, WhatsApp number and public opening hours; **D2** the director only; **D3** colours are not a setting in this step; **D4** one logo, PNG or JPEG, at most 500 KB, no SVG, a PNG with transparency shown in white on the dark pages as today and any other picture in its own colours on a white plate; **D5** the sign-in page shows what it shows today; **D6** receipts with item 3(c); **D7** each centre's four Supabase Auth e-mails written once from its identity by a script, English Hills' unchanged; **D8** the help guide's two name mentions follow the settings, its screenshots and text stay English Hills'; **D9** a full dump proved through `restore_all.sh` before migration 147; **D10** the record's e-mail address starts with the card's address when the card holds a valid one, otherwise the pages' address.
- **D9 can still change:** the backup is step B4, with its own gate; the owner may answer differently at release time, and the release record then says so.
- **Scope of the approval:** architecture only, at the reviewed head. Implementation may start from this plan once this pull request is merged. **Not approved:** the merge of this pull request, the merge of any implementation pull request, the read-only pre-checks (B2), the owner's choices on B2's lines (B3), the backup (B4), the release of migration 147 (B5), any other Production read or data step; each still needs the owner's own explicit approval.

## IMPLEMENTATION CONTRACT

Written for D1–D10 = A. If the owner answers otherwise, the contract is revised before implementation starts. Implementation starts only after the owner's approval is recorded above and this pull request is merged.

### Scope

Two pull requests as in the [split](#suggested-split-into-pull-requests), both Tier 3.

### Prerequisites

1. `origin/main` freshly fetched; latest migration is 146 and no migration is unreleased; 147 is free.
2. The approval record names the answers D1–D10.
3. On a clean local database at 146: confirm that the four functions' latest definitions are those of migration 123, record their digests, and re-count the inventory groups A, B, C, E, F; compare the placeholder list of the seed with `CENTER_INFO_DEFAULT`; record differences in the implementation record.
4. `export HILLS_LOCAL_STACK=<project_id>` before any database suite; synthetic data only; external e-mail disabled.
5. Check in the installed framework version's own documentation, before using them: the request-time marker that keeps a layout out of the build's prerendering; how the shared server cache and its refresh-on-save work; and that a function that throws stores nothing in that cache. Record the choices. If the installed version cannot do one of the three, stop and report.

### Module manifest

| Kind | Paths |
| --- | --- |
| New | `supabase/migrations/147_centre_identity.sql`, `scripts/rollback/147_centre_identity_restore.sql`, `src/lib/centre/**` (server reader, provider, validation, formatting), `src/app/api/branding/logo/**`, `src/app/api/admin/centre-identity/**`, the card component under `src/components/settings/`, `scripts/render-auth-templates.mjs`, the tests named in the test strategy |
| Changed | `src/app/layout.jsx`, `src/app/providers.jsx`, the files of inventory groups A, B, C, E and F, `src/app/(admin)/settings/page.jsx`, the three portal pages (removal of the old reader), `src/app/api/email/send/route.js` (Reply-To and portal notice read the new source), `src/lib/emailSender.mjs`, `src/lib/email.js`, the classification fixture (three new entries, and the md5 of exactly two existing ones: `portal_message_recipients()` and `portal_send_message(…)`) and the locked-items suite (three entries), `.github/workflows/verify.yml` for the new suites |
| Removed | `src/lib/centerInfo.js` |
| Forbidden | Every online path; every receipt file (`src/app/(admin)/receipts/**`, `src/lib/receipt*.js`, `supabase/functions/sendReceiptEmail/**`); `public/eh-logo.png`; `src/middleware.js`; `next.config.mjs`; `supabase/templates/**` and `supabase/config.toml` (the renderer must reproduce them, not edit them); any existing migration; any database object other than the four named functions; `scripts/release-kit/**` |

### Invariants

The nine [invariants](#invariants), each with a test.

### Acceptance

1. All tests of the test strategy pass in CI on the exact head.
2. Existing suites pass with no expectation edited to make them pass, apart from the two md5 re-pins named in the manifest; any other changed assertion is a stop.
3. The browser walk-throughs are recorded in the pull request with synthetic data, including the second-identity run of invariant 2.
4. The 146 → 147 rehearsal and the restore script pass; the pinned difference of the four functions is shown in the pull request.
5. The measured costs are recorded: the identity read, cached and uncached; a page rendered at each request against the prebuilt page of the baseline; an uncached logo request with its middleware Auth call.
6. `next build` with the database unreachable completes, and its output is recorded: every identity-showing route dynamic, no file under the build's prerendered output (the prerendered pages: their HTML and page data) with a centre's name, a contact or the fallback.
7. The four seed rehearsal shapes pass, and the pull request shows, for each, the resulting row against the seed table.

### Stop conditions

The [stop conditions](#stop-conditions), plus: any need for a path outside the manifest; any need for a Production read by the implementation task.

### Docs and status reporting

Update the documents listed under « Documentation to update » for the implementation state. Hand off with the fields of [AGENTS](../../../AGENTS.md#implementation-handoff).
