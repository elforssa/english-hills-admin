> **Status: APPROVED, ARCHITECTURE ONLY** (Maroine, 2026-12-23, at head `5b521d6416bf6d1439193d0d9e73d720129a018e`, in the owner's words « Approve as recommended », D1–D15 = A; see the [approval record](#approval-record)). Revision NCS-r3, reviewed READY FOR FINAL REVIEW on that head after two rounds of corrections (what changed [in NCS-r2](#what-changed-in-ncs-r2) and [in NCS-r3](#what-changed-in-ncs-r3)); six review notes are bound to the implementation ([review notes](#review-notes-carried-into-the-contract)). Written from `origin/main` `0430f79f684b65ef3087a786ec7eb50dacdde45f` by the architecture session. **Pull request 1 implemented** (migration 150, the mark and the receipt rule) in [PR #271](https://github.com/elforssa/english-hills-admin/pull/271), not yet reviewed, merged or released ([implementation record](#implementation-record--pull-request-1-migration-150)); pull requests 2–4 not started. The owner approved starting the build on 2026-12-24 (« Start both », building only); no merge, release of migration 150, enrolment, Production read, backup, account, purchase or creation of a centre is approved: each still needs the owner's own explicit approval.

# Owner summary

**Two scripts: one that prepares a new centre, one that updates every centre.** This is item 4 of the SaaS queue in the [SaaS decisions brief](../../saas-decisions-brief.md), the last step before the pilot. Items 3(a) to 3(d) made the application read each centre's own switches, identity, receipt settings and lists from its own database. What is still missing is the way to **create** such a database for another centre without ever touching English Hills, and the way to **send the same update to every centre** once there is more than one. Today both would be done by hand, from memory, by a session that rewrites its tools for each release. After this work they are two reviewed scripts with fixed refusals, tested on synthetic centres, and a written list of the few things that stay in your hands.

## What will change

- **A « new center » script.** From a filled-in sheet (the centre's name, contacts, logo, receipt prefix, programmes, levels, age bands, terms, opening hours), it builds the centre's database from the same migrations as English Hills, replaces every English Hills starting value, switches off everything a client centre does not have, sets the e-mail texts and the receipt e-mail function, and then **proves** the centre is ready before anyone can sign in. It refuses to finish while anything of English Hills is left: the prefix « EH », a programme the centre did not choose, the name on a page.
- **An « update all centers » script.** For each release it checks every centre first without changing anything, then applies the migration to one centre after another in a fixed order: a demonstration centre with invented data, then English Hills, then each client. It stops at the first failure. Only when every centre has the new database is the code merged, and the merge then reaches every centre at once.
- **A register of centres** that says which centres exist and where. It holds no secret and no personal data, and it lives in your private folder, not in the repository (D4).
- **A mark inside each database** that says which centre it is and whether it is « being set up » or « in use » (D5). It is what lets the database itself refuse the « new center » script once a centre is in use. English Hills' database is marked « in use » from the first minute.
- **The release tools enter the repository.** The checks that compare a database with a clean build, and the file that wraps a migration in its guards, have so far been rewritten by each release session. They become reviewed files, as the backup tools did in November.
- **Nothing changes for English Hills' staff.** No screen changes. English Hills' database receives one small migration (the mark, and one safety rule on receipts that today exists only in Production).

## What staff/users will be able to do

- **You (the supplier):** prepare a centre in an afternoon by following a checklist where the script does the long part and tells you, step by step, what it is waiting for; see on one page the state of every centre (which version, any difference); release an update to all centres with the same approvals as today.
- **A new centre's director:** receives one e-mail with a link, chooses a password, and arrives in an application that already carries the centre's name, logo, receipt prefix, programmes and opening hours. The first receipt is number 00001 of the centre's own series.
- **English Hills' staff and every other user:** nothing new.

## What remains restricted

- **The « new center » script can never write to English Hills or to a centre in use.** Several independent barriers, any one of which is enough. At every moment: the access key it runs with reaches only the new project; the register entry must say « being set up »; and each write in the database first checks, inside the database and in the same transaction, that it is where it should be (a write to the platform's settings cannot share a transaction, so it reads the mark just before instead). While the database is being built, that check is « no account exists and the list of applied migrations is exactly the beginning of the repository's », which no database in use can pass. From the moment the build is finished, a fourth barrier is added that the database enforces by itself: its mark must say « being set up » for the same centre, and it refuses to enter that state unless it is empty. These barriers stop a script that is pointed at the wrong place; they are not a lock against the owner of the database acting on purpose.
- **Once a centre is handed over, the script is finished with it for good.** Later changes are made by the director in Paramètres, or by a release. After a restore from a backup, or when a platform setting has drifted, a separate repair command puts the platform settings and the receipt function back; it has its own approval.
- **No secret and no personal data enters the repository, the register, a log or a conversation.** Keys stay in the platforms' own protected stores. The director's e-mail address is typed by you, once, in the Supabase dashboard; no script reads it.
- **You keep the acts that cost money or create an identity:** the Supabase plan, creating a project, the hosting project and its secret settings, the domain, the e-mail sender, the director's account (D3).
- **A client centre has no CRM and no online classes.** The CRM switch is off and cannot be turned on by the director; the online keys are simply not installed. The menu entry « Cours en ligne » would still be drawn, leading to pages that cannot work: item 3(a) left that to be settled before the first client, and it is decision D15. The CRM could not work for a client today in any case: two of its scheduled jobs accept only English Hills' address (finding 6).
- **One codebase, one version.** There is no per-centre branch and no per-centre patch. A centre that differs from the others in anything but its settings is an error the status page reports.
- **The online classroom is not touched.**

## UI impact

None in the application. The scripts are command-line tools for the operator.

## Database impact

- **One small migration (150, next free number at implementation), in every centre including English Hills** (D5, D12): a one-row table that holds the centre's mark, with a guard that allows only « set up » → « in use » and refuses to open a database that already holds accounts or records; and the rule « every receipt has a number », which Production already has since October and which no migration creates. It rewrites and deletes no row.
- **In a new centre's database only**, while it is empty and being set up, the script replaces the starting rows the migrations write for English Hills (identity, logo, receipt settings, lists, old settings rows), sets the eight module switches, puts the receipt counter at zero so the first receipt is 00001 (D11), stops the CRM's scheduled job, publishes the opening hours, stores the address and the token of the centre's own receipt function, and records each completed step in the mark.
- **Nothing else.** No change to payments, receipts, roles or any rule.

## Important security decisions

- **The database says what it is.** A script never trusts a file alone to know its target. Before every write in a database, in the same transaction, it checks the database itself and stops unless it is the expected one: its mark must name the expected centre in the expected state, or, while an empty database is still being built and has no mark yet, it must be blank. A write to the platform around the database (the sign-in settings, the e-mail texts, the receipt function) cannot share a transaction with anything: there the script reads the mark through the same project reference immediately before, and reads the result back after. That check is close to the write but not one act with it.
- **Dry run first, wherever a write can be cancelled.** Every step that writes in a database exists in two forms: one that does everything and then cancels, and one that keeps the result. The second runs only after the first has passed on the same target. Two exceptions, both named. Building an empty database is rehearsed on a local copy instead, because each migration needs the one before it and an empty project that fails is simply deleted. Writes to the platform (the sign-in settings, the e-mail texts, the receipt function and its secrets) cannot be cancelled by the platform: they are sent only after the target check above, compared with what is read back, and can be sent again without harm.
- **Wherever the director has a command, the script uses that same command** (the lists, the identity, the receipt settings, the hours), so the same checks apply as on the screens. They are entered in the first director's name at the handover, from the sheet the centre approved, and written in the centre's activity log (D6). Direct writes are kept for the few values that have no command by design.
- **A client centre's keys exist only in its live deployment.** In the hosting they are entered for « Production » only, and a client's project builds nothing but `main`: a pull-request branch never runs with a client's keys.
- **Each centre has its own secrets, never copied from English Hills.** A copied value is not only a mistake: with English Hills' receipt address, another centre's receipt e-mails would be sent through English Hills' function.
- **The first director's password is known to nobody.** The account is created without a usable password; the director sets one through the link.
- **A database change reaches clients only after it has passed on invented data and on your own centre.** A code change with no database change reaches every centre at the merge (risk 2).

## Risks / owner review points

1. **The 149 migrations have only ever been applied, one by one over two years, to one hosted project.** That the whole chain builds a correct database on a new hosted project today is likely but unproven: the platform's versions, extensions and rights have moved. The first real run is on a demonstration centre with invented data (D7); any difference from English Hills' structure stops the work before a client exists.
2. **A code change reaches every centre at the same moment** (D8). The merge deploys all centres together, as it deploys English Hills today. A bug you would have seen alone is now seen by clients too. The remedy is the hosting's instant rollback, per centre. The alternative, holding clients back and promoting them by hand, is described and not recommended now.
3. **One centre can hold back everybody's release.** The code is merged only when every centre has the new database. If one centre's data stops a migration, the others wait. The script therefore checks every centre before changing the first one.
4. **Costs** (D9), read in the public price pages on 2026-12-23: Supabase Pro is 25 USD a month for the organisation, which covers English Hills' database; each further centre adds about 10 USD a month. The brief's « about 10 USD per centre » is confirmed. Hosting for commercial use needs Vercel's paid plan, 20 USD a month for all centres together. Three centres (English Hills, the demonstration centre, one client) come to about 65 USD a month, plus 20 USD when the e-mail volume outgrows the free tier.
5. **Supabase Pro's daily backup does not cover everything.** It keeps seven days, restores a database in place while the centre is offline, and **does not contain uploaded files** (learners' documents, portfolios). Your manual backup does not contain them either. That gap exists at English Hills today; it is recorded here and is not solved by this item.
6. **The first settings are written in the first director's name** (D6). The centre's activity log will show « programmes added, hours published » at the handover time, under the director's name, before the director's first sign-in. It is the truth of whose settings they are, and the handover note says so; the alternative needs new database rules.
7. **Three things are proven only by the first real use in each centre:** the e-mail key in the hosting, the e-mail key of the receipt function, and the director's access e-mail arriving. The script proves that each setting exists and that everything around it works; it cannot send a real e-mail to nobody. The demonstration centre proves the procedure end to end with your own mailbox.
8. **The scripts drive the platforms through their command-line tool, which is changing.** The installed version is 2.121; the public documentation now describes version 3, with other option names and a confirmation question before each remote write. The tool's version is pinned and checked; changing it is a reviewed change.
9. **Editable lists are not finished.** The « new center » script can be built once pull request 2 of item 3(d) is merged, and no centre, not even the demonstration one, is created before pull request 3 is released: until then the screens still show English Hills' typed lists whatever the database holds.
10. **Still open and needed before the first client, not before the implementation:** the product's name and domain (D2), and what staff of a client centre see in place of « Cours en ligne » (D15).

---

# What the brief asks for

The coordinator's brief for item 4: an architecture plan, documents only, for a « new center » script and an « update all centers » script. It must collect in one table the requirements the released plans left to item 4, each with its source and its proof; verify each against the code; and settle or put to the owner: what is automated and what stays manual; where the register lives; how the script can never write to English Hills or to a centre in use; how migrations and Edge Functions reach every centre; how a centre is proved ready; the running cost, checked in current public documentation; the split into pull requests, whether a migration is needed, tiers, gates, recovery and stop conditions; and an implementation contract. No Production access, no account or paid resource, no change to the online module, and no real name, e-mail, phone number or project identifier.

From the [brief](../../saas-decisions-brief.md), which is authoritative: one separate database per centre, the same code (Architecture 1); one repository, no fork, settings only (2); Morocco only (3); Supabase Pro with backups before the first client (4); clients onboarded and billed by hand at first (5); version 1 is « Essentiel » only, the CRM stays English Hills', online is a later add-on; after item 4 comes a pilot with one centre.

## What changed in NCS-r2

The independent review of NCS-r1 returned CHANGES REQUIRED: one blocking point and five important ones, all corrections to the text; the architecture stands. Each was checked against the code and accepted.

| Finding | Answer | Where |
| --- | --- | --- |
| B1 — the target check cannot work while the database is being built | Accepted. The mark does not exist before migration 150, so the build has its own precondition, « blank », checked in each file's transaction; what a re-run must find is defined; the build has no cancelled form on the target and says why; invariants 1 and 4 and the barriers sentence are reworded | [How a script chooses and checks its target](#how-a-script-chooses-and-checks-its-target), [the build](#the-build-n2), invariants 1 and 4, owner summary |
| I1 — the tests that insert an unnumbered receipt are miscounted | Accepted. Recounted over inserts made with the numbering trigger disabled **and** inserts made with all triggers off: four tests run by CI at the current ceiling, one fixture, one old generator; the 148 upgrade test was wrongly listed | Finding 7, R8, PR 1 manifest, acceptance 1 |
| I2 — the repair mode writes in the database | Accepted. Repair is its own command, with its own handshake and approval, and one named write: the two vault entries | [Backups per centre](#backups-per-centre), invariant 11 |
| I3 — preview deployments and the scope of the hosting settings | Accepted. Settings for « Production » only; a client's project builds only `main`; both checked | N8, security point 10, D1 |
| I4 — the guard described as stronger than a trigger can be | Accepted. `ENABLE ALWAYS`; what it protects against is stated; the bypass attempt and the kit's restore are in acceptance 1 | [The mark](#the-mark-in-each-database-migration-150), security point 2 |
| I5 — the online menu entry in a client centre | Accepted. New decision D15 and a pilot-checklist line | Finding 5, D15 |
| Note — invariant 9 names a commit the mark does not hold | Each completed step records the repository commit | The mark, invariant 9 |
| Note — a centre still being set up when a release goes out | Covered | [A centre being set up during a release](#a-centre-being-set-up-during-a-release) |
| Note — the server keeps the identity for five minutes | The address is attached only after the script has seen the centre's own name served | N10–N11 |
| Note — sub-addresses of one domain share a site for cookies | Added | Security point 11 |
| Test gaps | A named test for the blank precondition; the trigger-off attempt in acceptance 1 | Local tests, acceptance 1 and 3 |
| Sources | Each price and platform fact carries its page and the date read | [Running cost](#running-cost), finding 10 |

D1–D14 are unchanged in substance (D1 gains the « Production only » rule). D15 is new.

## What changed in NCS-r3

The second independent review, of NCS-r2, returned CHANGES REQUIRED with no blocking point: one important finding and two notes, again corrections to the text. Each was checked and accepted. Because two rounds found the same kind of defect, a general sentence that the steps did not support, the author then checked every step that writes (N1–N14, U0–U9, `centres repair`, `centres status`, the enrolment of English Hills) against every « every », « no », « never », « always » and « one exception » sentence of the plan and of ADR-025. No decision D1–D15 and no part of the architecture changes.

| Finding | Answer | Where |
| --- | --- | --- |
| I1 — platform writes have no dry run and no in-transaction check, but the plan said every write has both | Accepted. Platform writes are the second named exception; their precondition is defined (explicit reference, scoped token, register state, a read of the mark immediately before, a read-back after) and said not to be atomic with the write; each of the four has a named target-check test | [Platform writes](#platform-writes); owner summary; security point 1; invariants 4 and 13; refusals; contract; ADR-025 decision 3 |
| Note 1 — the hosting credential is not named | One access token per centre, limited to that centre's hosting project, used for reads only; the supplier's page was read: it offers the project scope and no read-only token, so the limit to reads is the scripts' own and is tested | Target rule 1, N8, N14, security point 6, invariant 14, stop condition 7 |
| Note 2 — the fixture of the 149 upgrade test | Accepted: it is loaded at ceiling 148 and the test applies 149 from a folder that holds nothing later, so it never meets the rule. Removed from the count and from the manifest | Finding 7, R8, the mark, PR 1 manifest |

Other mismatches found by the author's pass, and corrected:

| Sentence that claimed too much | What the steps say | Correction |
| --- | --- | --- |
| The readiness proof is « read-only », and `centres status` uses « the same list » | One part writes invented rows in a transaction that is cancelled | That part runs only in `centres new`, on a centre in `setup`, under the handshake; `centres status` never runs it. [The readiness proof](#the-readiness-proof), N12 |
| The readiness proof reads the hosting « anonymously » | « Ready on the expected commit » needs the hosting token | Split in two lines |
| « Every step … does nothing when the result is already as wanted » | N7 cannot read a secret back | A re-run of N7 replaces the token in both places together |
| « After an interruption the script reads the mark's list of completed steps » | There is no mark before the opening; no step can be added to it after the seal | The build's own rule before N3; N14 is recorded in the state record. The step record is itself a database write with handshake and dry run |
| A centre in set-up catches up with a release by « the build step run again » | The database is no longer blank, so the build's precondition cannot hold | Catching up is the release's wrapper pair with the handshake expecting `setup`. [A centre being set up during a release](#a-centre-being-set-up-during-a-release) |
| Drift is corrected by « a re-run of the reviewed step » | `centres new` refuses a `live` centre | A reviewed release for the database, `centres repair` for the platform |
| `centres repair` « runs its dry form first » | Only its vault write can be cancelled; it must also put a new token in the function's secrets | Stated part by part. [Backups per centre](#backups-per-centre) |
| N10 is « the last write before the seal » | The step records and the seal follow | « the last write of settings » |
| « The script … reads none » (secrets) | It runs with two access tokens | It reads no secret of a centre back; the tokens come through the environment and are never written |
| « A release reaches clients only after it has passed on invented data and on your own centre » | A change without migration reaches all centres at the merge (release rule 4) | Limited to database changes |
| The enrolment of English Hills is « one line » at gate G1 | It is a write to Production with no described check | A reviewed file pair with its own handshake and dry run. [The mark](#the-mark-in-each-database-migration-150), PR 1 manifest |
| A failure in `centres update` « leaves the failed centre exactly as it was » | True for U4–U6 only; U9 cannot be cancelled | « A failure at U9 » added; the restore script named as a database write |
| « Nothing else » in the database impact | The vault entries and the step records are also written in a new centre | Added |

# Verified current state

## Baseline and evidence limits

- Baseline: `origin/main` `0430f79f684b65ef3087a786ec7eb50dacdde45f` (migration 149 merged and released; pull requests 2 and 3 of item 3(d) not merged).
- Everything below about the database comes from reading the migrations, their latest definitions, and the test scripts. **No database was run and Production was not read.** What Production holds is quoted from [CURRENT_STATE](../../ai/CURRENT_STATE.md) and [WORKFLOWS](../../ai/WORKFLOWS.md) as recorded evidence, not verified here.
- Prices and platform capabilities were read on the suppliers' public pages on 2026-12-23 ([sources](#running-cost)). Nothing was signed into or created. Two points could not be read and are marked.
- The Supabase command-line tool installed on the owner's computer is 2.121.0; the public reference describes version 3.

## What a database built from the migrations contains

A database built from migrations 001–149 alone (no seed file exists; `supabase/config.toml` names `./seed.sql`, which is absent, and CI resets with `--no-seed`) is not empty of English Hills:

| Content | State after 149 | Source |
| --- | --- | --- |
| Identity record | English Hills' name, short name, tagline, e-mail, phone, address, website, `staff_email_domain` | [147](../../../supabase/migrations/147_centre_identity.sql) seed |
| Logo | English Hills' logo, stored as bytes in `centre_logo` | 147 |
| Receipt settings | Prefix `EH` and English Hills' two lines | [148](../../../supabase/migrations/148_receipt_template_settings.sql) |
| Receipt counter | One row, series key `EH`, **value 1** (finding 1) | [026](../../../supabase/migrations/026_drop_dead_backend_and_receipt_numbering.sql), [122](../../../supabase/migrations/122_finance_corrections_numbering_guardrails.sql) |
| Programmes, levels, age bands, terms | 11 programmes (7 of English Hills, 4 system lines), 37 level names, 4 bands, 4 terms | [149](../../../supabase/migrations/149_editable_lists.sql) |
| Module switches | Eight rows, **all available and enabled**, the CRM included | [146](../../../supabase/migrations/146_module_switches.sql) |
| Old settings | Seven `app_config` rows of migration 001: `current_term`, `current_year` and five identity rows | 001 |
| Opening hours | **None.** `crm_followup_policies` is empty | [136](../../../supabase/migrations/136_crm_one_next_action.sql) |
| Prices | None | 140 |
| Scheduled jobs | Four; `crm-intake-primary` **active**, failing every five minutes without its secrets; two CRM jobs inactive; `online-evidence-purge` active and harmless | [095](../../../supabase/migrations/095_crm_intake_pg_cron_scheduler.sql), [100](../../../supabase/migrations/100_crm_lifecycle_scheduler.sql), [114](../../../supabase/migrations/114_crm_meta_insights_live_sync.sql), [130](../../../supabase/migrations/130_online_session_evidence.sql) |
| CRM provider contract | One append-only row naming English Hills' CRM | 106 |
| People, learners, groups, receipts | None | — |

## What lives outside the database, per centre

| Where | What | Today at English Hills |
| --- | --- | --- |
| Hosting (Vercel) | Five settings the application cannot run without: the database address and public key (fixed **when the application is built**, so one build serves one centre), the privileged database key, the e-mail key and the sending address. Optional: error reporting. About twenty more belong to the CRM and the online module only | One project, deployed from `main`, region `dub1` fixed in the shared `vercel.json` |
| Supabase Auth settings | Site address, allowed return addresses, custom e-mail server, sending limits, four e-mail templates and subjects | Set by hand in the dashboard; values recorded in [SECURITY_RULES](../../ai/SECURITY_RULES.md) and CURRENT_STATE |
| Supabase function | `sendReceiptEmail`, with its own e-mail key, sending address and call token; deployed with the « no JWT check » setting, which is not written in the repository | Deployed by hand at each release that changes it |
| Database vault | The address and token the receipt trigger uses to call that function; the CRM's scheduler secrets | Stored by hand |
| Supabase API settings | Row limit 1000, exposed schemas | As `supabase/config.toml` |

`scripts/render-auth-templates.mjs` (item 3(b)) writes the four templates and subjects from an identity file and applies nothing; its test proves the output for English Hills equals the committed files byte for byte.

## What exists for releases today

- The [guarded release wrapper](../../ai/WORKFLOWS.md#guarded-release-wrapper): preconditions, the migration verbatim, the ledger row, postconditions, a dry run ending in `DRYRUN_OK` and a rollback, then the apply. It runs through `supabase db query --linked --project-ref <ref> -f <file>` as `postgres`.
- The [backup and restore proof](../../ai/WORKFLOWS.md#production-backup-and-restore-proof) and its reviewed tools in [`scripts/release-kit/`](../../../scripts/release-kit/README.md).
- The [local stack guard](../../ai/WORKFLOWS.md#local-stack-guard-follow-ups-142), which refuses a script whose target is not the session's own local stack.
- The closest rehearsal of a second centre: `scripts/test-lists-second-centre.sql` builds another centre's lists through the director's commands, in a transaction that is rolled back. It does not cover the identity, the logo, the prefix, the switches, the hours, the scheduled job, the old settings rows or the online programmes.

## Findings

**Finding 1 — a new centre's first receipt would be number 00002.** Migration 026 leaves the old sequence at 1 « already used » in an empty database, and migration 122 seeds the counter from it, so the counter starts at 1 and the first receipt takes 2. The walk-through of item 3(a) on a fresh local database recorded exactly that (`EH-2026-00002`, [implementation record](module-switches.md#browser-walk-throughs-private-local-stack-synthetic-data-2026-12-05)). The counter has no command and no guard. The series key stays `EH` in every centre: it is an internal key written into the numbering function of 148, not the printed prefix, and must not be renamed. → D11.

**Finding 2 — the release tools are not in the repository.** The wrapper's two files and the nine « catalog digest » queries (functions, relations, columns, constraints, policies, triggers, indexes, schemas) have been written again by each release session; only their results are recorded. The backup tools had the same weakness until plan TPF-r1 copied them into `scripts/release-kit/`. An « update all centers » script cannot rest on tools that exist only in a session's memory.

**Finding 3 — opening hours need an author who is a person.** [Item 3(a)](module-switches.md#what-happens-in-a-centre-that-starts-with-the-crm-off) asks item 4 to publish default opening hours, because booking a placement test and creating a prospect both fail without them. The hours are published by `crm_create_followup_policy`, director only; each version records its author as a mandatory link to a profile, versions can never be changed, and that profile can then never be deleted. The « Horaires du centre » card cannot publish the first version either: it draws only after reading the current hours, which raises when there are none. So the hours cannot be published while the centre has no account. → D6.

**Finding 4 — no command can retire the two online programmes.** [Item 3(d)](editable-lists.md#relation-to-the-other-outcomes) asks item 4 to « retire the two online programmes unless the centre has the online add-on ». `catalogue_save_programme` refuses every change on an online line except « Proposé aux prospects ». The guard on the table protects only the code and the system role, so a direct write by the operator works. The requirement can be met, but not through a command.

**Finding 5 — « online » is not a module switch.** The switches table has eight keys and none is the online module, which is opened by deployment settings (`ONLINE_LEARNING_LIVE_ENABLED` and the video keys) and stays closed when they are absent. « Online off » for a client centre therefore means: those settings do not exist in its hosting, and its two programmes are retired. One thing stays visible: the menu draws « Cours en ligne » for staff, teachers and parents whatever the settings (`Sidebar.jsx`), and [item 3(a)'s decision D8](module-switches.md#owner-decisions-required) left it « to be settled before the first client centre ». This plan does not touch the online module, so it cannot settle it. → D15. *(Settled by [CRF-r2](client-readiness-fixes.md), migration 151, implemented on PR #281, not applied as of 2026-12-28: a ninth switch `online`, which N4 sets from the sheet's `online` field, off for every version 1 client.)*

**Finding 6 — the CRM cannot be turned on for another centre without a migration.** The lifecycle and insights scheduler functions of migrations 100 and 114 accept exactly one address, English Hills'. For another centre the correct address is refused. This agrees with the brief (the CRM is English Hills' only) and is recorded so that nobody makes the CRM « available » to a client by a setting alone.

**Finding 7 — `receipts_number_required` and its tests.** As [item 3(c)](receipt-template.md#findings) found, the rule `check (receipt_number is not null)` exists only in Production (data step D1 of Batch E, `supabase/manual/batch_e_d1_historical_receipt_numbers.sql`) and in every catalog comparison since as « the Production-only constraint ». A check is enforced even when triggers are off, so two kinds of insert produce an unnumbered receipt that the rule would refuse: an insert made after disabling the numbering trigger, and an insert without a number made with all triggers off (`session_replication_role = replica`). Counted on both kinds at the baseline, with a scan of every script: **four tests that CI runs on the full database at the current ceiling** (`scripts/test-finance-batch-e.sql`, `scripts/test-finance-batch-e-concurrency.py`, `scripts/test-enrollment-at-payment.sql`, `scripts/test-enrollment-group-consistency.sql`); and one old generator, `scripts/generate-payment-tracking-sql.mjs`, whose output already cannot run in Production. The upgrade tests that stop at an older ceiling (119, 122, 126, 143, 147–148, 148–149) never reach 150 and are not affected. That covers `scripts/test-receipt-settings-148-upgrade.mjs`, listed in NCS-r1, and the fixture `scripts/fixtures/lists-149-synthetic-rows.sql`, listed in NCS-r2: only the 149 upgrade test loads it, at ceiling 148, and that test applies 149 from a folder holding the migrations up to 149 and nothing later. Other inserts made with triggers off supply their own number. The implementer repeats the scan, because the count moves with every new test. → D12.

**Finding 8 — the old settings rows are still read.** `current_term`, `current_year` and `center_info` are read by the settings page until pull request 3 of item 3(d) replaces the « Terme actuel » tab. The script must not remove them from a centre built before that release.

**Finding 9 — the region is not a free choice.** `vercel.json` is shared by every hosting project of the repository and fixes the functions' region to `dub1`, chosen to sit beside English Hills' database in Ireland. A new centre's Supabase project must be created in the same region (`eu-west-1`), or every page pays a longer round trip.

**Finding 10 — two Auth settings that a script would get wrong by default.** A custom e-mail server set through the platform's API keeps the built-in limit of two e-mails an hour until the limit is set too; set in the dashboard it becomes thirty. And pushing the repository's `supabase/config.toml` to a hosted project would send local addresses and English Hills' subjects. The script sets named values one by one and never pushes that file. (Source for the limit: `supabase.com/docs/guides/auth/auth-smtp`, read 2026-12-23.)

**Finding 11 — uploaded files are in no backup.** Supabase's daily backups and `supabase db dump` both cover the database only; the objects of the `documents` and `portfolios` buckets are not included. Recorded as an owner review point and a follow-up; not solved here.

**Finding 12 — sign-ups are open at English Hills' Auth,** as recorded at the release of the e-mail links in November (« sign-ups ON, confirm e-mail ON »). A new account gets a « pending » profile with no access. A new centre is set the same way, because it is what the application was verified with; whether to close sign-ups is a pilot-checklist question, not decided here.

No finding contradicts the brief. Findings 3, 4 and 7 correct the wording of three released plans without changing their intent.

# Requirements collected from the released plans

Each line was checked against the code at the baseline. « Proof » is what the script reads before it agrees to finish; the one proof that writes, the receipt number, does so in a transaction that is always cancelled ([the readiness proof](#the-readiness-proof)).

| # | Requirement | Source | Verified in the code | How the script meets it | Proof before the handover |
| --- | --- | --- | --- | --- | --- |
| R1 | Module `available` and `enabled` set per centre | [module-switches](module-switches.md#relation-to-the-other-essentiel-outcomes) (« Item 4 … sets `available` and `enabled` per centre »; « `available` has no command ») | Yes: 146 seeds eight rows on/on; `available` has no command, no trigger; table owner writes directly | Direct write: every switch not on the sheet gets `available = false, enabled = false`; version 1 clients: all eight off. From 151 (CRF-r2): nine rows, the ninth `online` from the sheet's add-on field | The eight rows equal the sheet; `crm` is off. From 151: the nine rows equal the sheet, `online` its add-on field |
| R2 | Default opening hours published | module-switches, risk 1 and « What happens in a centre that starts with the CRM off » | Yes, with finding 3: needs a director profile as author | At the handover, through `crm_create_followup_policy` in the first director's name (D6) | A current policy exists; a booking check in a cancelled transaction passes |
| R3 | The CRM intake job left unscheduled | module-switches, same section | Yes: 095 schedules it active; no migration unschedules | `cron.unschedule('crm-intake-primary')`; the two other CRM jobs stay inactive | Job list equals the expected list for the centre's switches |
| R4 | Identity, logo and `staff_email_domain` replaced | [branding-contacts](branding-contacts.md#relation-to-the-other-outcomes) | Yes: 147 seeds English Hills' values; `staff_email_domain` has no command by design; the logo is a row, not a file | `staff_email_domain`: direct write. Identity and logo: `set_centre_identity`, `set_centre_logo` at the handover | No field equals English Hills' seed; the logo's fingerprint equals the sheet's file |
| R5 | Auth e-mail templates and subjects rendered and applied | branding-contacts, same line; D7 there | Yes: `scripts/render-auth-templates.mjs` renders, applies nothing | Rendered from the sheet; the four templates and four subjects set through the platform's Auth settings | Read back and compared byte for byte with the rendering; no « English Hills » in any |
| R6 | The deployment's sending address and site address set | branding-contacts, same line and inventory rows F and L | Yes: `RESEND_FROM_ADDRESS`; the site address is Supabase Auth's « Site URL », which every e-mail link uses | Site address and return addresses set in Auth; sending address set by the owner in the hosting and in the function's secrets (manual, D3) | Auth settings read back; the hosting's setting names listed; the public pages answer on the address |
| R7 | Receipt prefix and lines set before the first payment; refuse to finish on « EH » | [receipt-template](receipt-template.md#relation-to-the-other-outcomes), risk 3 | Yes: prefix `^[A-Z][A-Z0-9]{1,5}$`, locked by the guard once a receipt row exists | `set_receipt_settings` at the handover | Prefix equals the sheet's and is not `EH`; zero receipts; a number drawn in a cancelled transaction is `<prefix>-<year>-00001` |
| R8 | `receipts_number_required` exists in a new centre | receipt-template, finding 5 (« it should also create … with the historical-numbering test adjusted ») | Yes, with finding 7: four tests, not one | Migration 150 (D12), so every database has it | The constraint exists and is valid |
| R9 | Lists replaced while the database is empty | [editable-lists](editable-lists.md#relation-to-the-other-outcomes), risk 7 | Yes: 149 seeds English Hills' lists; the commands refuse an item in use, and nothing is in use | The director's own commands (`catalogue_add_*`, `catalogue_save_*`, `catalogue_delete_*`) at the handover, as `scripts/test-lists-second-centre.sql` does | Each list equals the sheet's exactly, apart from R10 |
| R10 | The four system lines kept | editable-lists, same line | Yes: `Other`, `Legacy`, `Online`, `Online One-to-One`, and the history level `CECRL`; the guards refuse their deletion | Never touched, except R12 | The four lines and `CECRL` present with their roles |
| R11 | Default programme and current term chosen | editable-lists, same line | Yes: exactly one of each, checked at commit; `catalogue_add_programme` cannot set the default, `catalogue_save_programme` can | Added, then marked, then English Hills' former default deleted | One default programme and one current term, both the sheet's |
| R12 | The two online programmes retired unless the centre has the add-on | editable-lists, same line | Finding 4: no command | Direct write `active = false` on the two lines; never for a centre whose sheet says « online » | Both inactive; the hosting has no `ONLINE_*` setting (finding 5) |
| R13 | The old `app_config` rows removed | editable-lists D13 | Finding 8: still read until pull request 3 of item 3(d) | Direct delete of the seven rows, **only** when the code at the release being installed no longer reads them | No row of the seven left |
| R14 | Refuse to finish while a list holds an English Hills item the centre did not choose | editable-lists, same line | — | The proof compares with the sheet, not with a list of English Hills' names | As R9 |
| R15 | First receipt is 00001 | Finding 1 (new) | Counter starts at 1 | Direct write of the counter to 0, guarded: zero receipts and value 1 (D11) | As R7 |
| R16 | Each centre's own secrets, none copied | Finding in « outside the database » (new) | The receipt trigger reads its address and token from the vault | A new random token generated for the centre; the address built from the centre's own project | The stored address contains the centre's own project reference (compared, not shown) |

# Scope and non-goals

**In scope:** the two scripts and their tests; the register's form; the mark in each database (migration 150); the release tools as reviewed files; the operator's checklist of manual steps; the rule that ties a database release to the shared code.

**Not in scope:** creating any centre, project, domain or account; choosing the pilot centre; the product's name, domain and price; billing; any screen; the help guide for another centre; making the CRM or the online module work for another centre; closing sign-ups; a backup of uploaded files; a dashboard across centres (the brief accepts having none); moving a centre from one project to another; deleting a centre.

# Options considered

## One hosting project per centre, or one for all (D1)

The application takes its database address when it is built, in a public setting. One build therefore serves one database. Serving several centres from one deployment would mean choosing the database from the request's address in the middleware and in every server and browser client, which the [audit](../../saas-audit.md) rated as real work and which would put every centre's privileged key in one process. Vercel's documentation names both models and confirms that settings are scoped by environment, not by domain. One project per centre, all connected to the same repository (up to 150 projects per repository on the paid plan), needs no code change and keeps each centre's keys apart. **Chosen: one project per centre.**

## Where the mark of « which centre, what state » lives (D5)

- *A file on the operator's computer only.* The script would know its progress, the database would not. A wrong register line would be caught only by counting rows, and after the first account exists an « empty » test can no longer tell a centre being set up from one in use. Rejected as the only barrier.
- *A row in `app_config`.* That table is the weak one the earlier items moved away from. Rejected.
- *A one-row table without any API access, with a guard that the database itself enforces.* **Chosen.** It costs one migration.

## How the first settings are entered (D6)

- *Direct writes as the operator for everything.* The lists' commands carry rules that the tables alone do not (how a code is made from a name, names that differ only by accents, the bookkeeping of level names). Copying those rules into a script would create a second source for them. Rejected for anything that has a command.
- *New « operator » commands in the database.* A second door to every setting, to review and keep in step for ever. Rejected.
- *Letting the operator pass the director check during set-up.* Needs the director check of the lists re-created and the hours' mandatory author made optional in a CRM table whose versions are immutable. Possible; more database surface for a cosmetic gain (option B of D6).
- *The director's own commands, called in the first director's name once that account exists.* This is what the existing second-centre test does. **Chosen.**

## How the migrations reach a new, empty project

- *`supabase db push`.* The standard tool, but it selects its target from the checkout's linked state and a database password, and [AGENTS](../../../AGENTS.md) forbids running it automatically against a linked project. Its ledger rows also have another shape than the wrapper's, so a centre built with it could not be compared row by row with the repository.
- *The wrapper's own method, file by file.* Each migration in one transaction with its ledger row holding the file's exact text, through the same transport as every release since migration 117. Every row of a new centre's ledger can then be compared with the file's fingerprint for ever. **Chosen**, with a test that a local database built this way has the same nine digests as one built by the CLI, and a stop if any migration cannot run this way.

## How the code follows the database (D8)

Described under [the release rule](#the-release-rule-for-a-shared-codebase).

# Design

## The parts

| Part | What it is | Where |
| --- | --- | --- |
| Register | One private file listing the centres | Owner's private folder, outside the repository (D4) |
| Centre sheet | One private file per centre with everything the script enters, and the logo file | Same private folder |
| State record | One private file per centre written by the scripts after each verified step: ledger fingerprints, the nine digests, the function's version, fingerprints of the Auth templates | Same private folder |
| Mark | One row in each database: centre key and state | `centre_security.deployment` (migration 150) |
| Reference settings | The platform settings every centre must have, with no secret: Auth values, API values, the names of the hosting settings that must exist and those that must not | Repository |
| Release tools | The nine digest queries, the wrapper generator, the target guard, the transport | Repository, `scripts/centres/` |
| `centres status` | Read-only report on every centre | Repository |
| `centres new` | The « new center » script | Repository |
| `centres update` | The « update all centers » script | Repository |

## The register and the centre sheet (D4)

**The register** holds, per centre: a short neutral key (lower-case letters and digits, for example `c03`; English Hills is `home`, the demonstration centre `demo`); its kind (`home`, `demo`, `client`); its state (`planned`, `setup`, `live`, `suspended`, `closed`); the Supabase project reference; the hosting project's name; the centre's address on the web; whether it has the online add-on; the date it was created. **It holds no key, password or token, no person's name, e-mail or phone number, and not the centre's commercial name** (that is in the sheet). The repository holds its schema, a validator and a synthetic example. The scripts read its path from an environment variable and refuse a register that sits inside a git checkout.

**The centre sheet** holds what the centre told you: name, short name, tagline, the centre's public e-mail, phones and address (a company's contact details, as printed on its receipts), the staff e-mail domain, the receipt prefix and two lines, programmes with their levels and rules, age bands, terms, the default programme and the current term, the opening hours for each weekday, and the switches. The repository holds the schema and a synthetic example. The sheet's fingerprint is written in the mark at the first step, so a sheet changed between two runs is noticed and refused.

**The director's e-mail address is in neither file.** The owner types it once in the Supabase dashboard.

**Secrets** stay where the platforms keep them: the hosting's protected settings, the function's secrets, the database vault, and the owner's password manager for the originals. The one secret the script creates itself, the token between the receipt trigger and the function, is generated on the operator's computer, sent to its two destinations and never written to a file, a log or the screen. A test runs every step with marker values in place of secrets and fails if any appears in the output.

## The mark in each database (migration 150)

One table, `centre_security.deployment`, one row, no API privilege, row security on:

- `centre_key` (empty until set, then fixed for ever);
- `state`: `live` or `setup`;
- `sheet_sha256`, `steps` (for each completed set-up step: its name, the time, and the repository commit the script ran from), `opened_at`, `sealed_at`.

The migration inserts the row as **`live` with no key**: a database is « in use » unless it has been explicitly opened for set-up. A guard on every update, delete and truncate of the row, declared `ENABLE ALWAYS` so that it also fires when a session has switched ordinary triggers off, allows only:

1. **Enrol:** give a key to a `live` database that has none. Used once, for English Hills (`home`).
2. **Open:** `live` without key → `setup` with a key, **only if the database is empty**: no row in `auth.users`, `profiles`, learners, groups, enrollments, charges, receipts, and the receipt counter at 0 or 1. The guard itself counts.
3. **Progress:** while `setup`, add a completed step.
4. **Seal:** `setup` → `live`, once. There is no way back.

Nothing else: no delete, no truncate, no change of key, no `live` → `setup` for a database that has a key or any data. The application does not read this table; nothing on screen depends on it.

**The enrolment of English Hills** is a write to Production and is treated as one: a reviewed file pair in PR 1 (`supabase/manual/centre_mark_enrol.sql`, the key given as a variable, no name in the file), whose transaction starts with its own handshake (the mark is `live` with no key and the ledger is at 150), run dry first, then real, under gate G1 with the existing guarded procedure. It is used once.

**What the guard is for, and what it is not.** It stops a script, or a person following a script, that is pointed at the wrong database: the operator's ordinary session cannot make a forbidden change, with triggers on or off. It is not a lock against the owner of the database: the operator role owns the table and could disable or drop the guard with a deliberate command. No script contains such a command, and a test fails if one appears. An insert is not guarded: the row's fixed key allows only one row and its deletion is refused, so the only insert that can ever succeed is the one that loads the row into an empty copy, which is what the release kit's restore does with triggers off.

The same migration adds `receipts_number_required` where it is missing (D12), written as Production's own definition, `check (receipt_number is not null)`, validated. In Production it exists already and the migration leaves it as it is; the pre-check of the release reads its definition first, and a different definition stops the release. The four tests of finding 7 are adjusted in the same pull request, each in the way that keeps what it tests: the two Batch E tests, which rehearse the historical numbering itself, drop the rule inside their own transaction and put it back before the end; the two enrollment tests give their historical rows a number in a series of their own, which changes nothing they assert. The old generator is marked as not runnable since Batch E, or removed, as the implementer finds it used or not.

## How a script chooses and checks its target

Every remote call names the project reference explicitly, taken from the register line of the centre named on the command line; nothing is ever read from the checkout's linked state. Then:

1. **Credential.** `centres new` runs with a Supabase access token limited to the one new project (the dashboard offers tokens scoped to chosen projects). With that token English Hills is out of reach whatever the script does. `centres update` runs with a token limited to the projects of the centres named in the approval. The hosting is only ever read by the scripts, with one access token per centre limited to that centre's hosting project (security point 6); a token that reaches another project is refused in the same way.
2. **Register.** `centres new` accepts only a line of kind `demo` or `client` in state `setup`; it has no code path for `home`. It refuses a reference that appears on two lines.
3. **A check in the database, in the same transaction as the write.** Every file that writes in a database starts with a block that raises unless the database is in the expected state. From the opening on, that state is read from the mark: the centre's key and `setup` for `centres new`, the centre's key and `live` for `centres update` and `centres repair`. Before the mark exists, during the build, the expected state is « blank », defined [below](#the-build-n2).
4. **The database's own guard** (above), from the opening on. It holds even if the three others fail. It does not exist yet during the build, which is why the build has its own precondition.
5. **The operator types the centre's key** to confirm each step that writes, in a database or on the platform.
6. **Local targets** go through the existing local stack guard and are named `local:<stack>`; a local name can never resolve to a remote project and the reverse.

### Platform writes

Rules 3 and 4 above are about writes in a database. Four writes are not made in a database but through the platform's interface, and neither rule can apply to them: such a call cannot be cancelled, so it has no dry form, and it cannot share a transaction with a read of the mark. They are the second named exception to « dry run first » (the first is [the build](#the-build-n2)), and their target check is defined here.

| Write | Command | Mark expected just before | Target-check test |
| --- | --- | --- | --- |
| N5: Auth and API settings, the four e-mail templates | `centres new` | the centre's key, `setup` | `platform-target-n5` |
| N7: deployment of the function, its call token in the function's secrets | `centres new` | the centre's key, `setup` | `platform-target-n7` |
| U9: redeployment of the function in a release, English Hills included | `centres update` | the centre's key, `live`; the centre named in the approval | `platform-target-u9` |
| Repair: the platform settings again, the function and a new call token | `centres repair` | the centre's key, `live`; the centre named in its own approval | `platform-target-repair` |

A platform write is sent only when all of this holds, in this order:

1. the call names the project reference of the register line, never a default;
2. the token is the scoped one, and the script has verified in this run that it reaches no other project;
3. the register line is in the state the command expects;
4. **immediately before the call,** the script reads the mark through the same project reference with the same token, and it shows the expected key and state;
5. the operator has typed the centre's key.

After the call the script reads the setting, or the function's version, back and compares it with what it sent. A difference is a stop.

**This check is not atomic with the write.** Nothing holds the database between the read of the mark and the call. The reference is the same value in both and the token reaches nothing else, so what remains is a change of the mark itself in that interval, for instance a seal run from a second terminal. The procedure has one operator per centre at a time; no lock enforces it. The consequence of the worst case is bounded by what these calls can do: they set values and replace a function, they do not delete data, and each can be sent again; a half-finished one is found by the read-back.

**Tests.** The calls themselves cannot run locally, but the check can. For each of the four, the platform transport is replaced by a recorder and the mark is read on a private local stack; with a mark of another key, a mark in the wrong state, a register line in the wrong state, or a token reported as reaching a second project, the test passes only if **no platform request was recorded**. The three of `centres new` and `centres repair` are in `scripts/test-centres-new-local.mjs`, the one of `centres update` in `scripts/test-centres-update-local.mjs`.

## The « new center » script

Steps in order. « Dry » means the step has a form that does everything and cancels, ending in the sentinel `DRYRUN_OK`, which runs first. Every step that writes in the database has it except the build (N2); the [platform writes](#platform-writes) (N5 and the first half of N7) have none. A script step can be run again: it first reads what is there and does nothing when the result is already as wanted, except N7, which cannot read a secret back and so replaces the call token in both places together. From the opening (N3) to the seal (N13), each completed step, the owner's included, is recorded in the mark by a one-row update, which is itself a database write (handshake, dry, then real), and after an interruption the script continues from that list. Before the opening the build's own rule applies; N14, after the seal, is recorded in the state record only.

| Step | Who | What | Confirmed by |
| --- | --- | --- | --- |
| N0 | Owner | Fills the sheet with the centre; chooses the key | The validator accepts the sheet; no English Hills value in it |
| N1 | Owner | Creates the Supabase project in `eu-west-1` in the organisation on the Pro plan; adds the register line in state `setup`; creates the scoped token | `centres new check`: the project answers, its reference equals the register's, the token reaches only it, the extensions the migrations need are available, the vault exists |
| N2 | Script | Builds the database: migrations 001 to the current ceiling, one transaction each, each starting with the « blank » check, ledger rows in the wrapper's form ([details](#the-build-n2)). No cancelled form on the target | Ledger equals the repository file by file; the nine digests equal a clean local build at the same ceiling; every difference explained or stop |
| N3 | Script, dry then real | Opens: mark → `setup` with the key and the sheet's fingerprint | The guard accepted (the database was empty) |
| N4 | Script, dry then real | Operator-only values, one transaction: the eight switches (R1); `staff_email_domain` (R4); the counter to 0 (R15); `crm-intake-primary` unscheduled (R3); the online programmes retired (R12); the old settings rows deleted when allowed (R13) | Read back |
| N5 | Script, platform write (no dry form; [target check](#platform-writes)) | Platform settings from the reference file: API row limit and schemas; Auth site address, return addresses, sign-up and confirmation settings, sending limits; the four templates and subjects rendered from the sheet (R5, R6) | Read back and compared |
| N6 | Owner | E-mail: verifies the sending address at the e-mail supplier, creates a sending-only key for this centre, enters the e-mail server in Supabase Auth | The script reads back that a custom server is set and the limit is the reference value (finding 10); it never reads the key |
| N7 | Script (a platform write, then a database write, dry then real), then owner | Deploys `sendReceiptEmail` with the « no JWT check » setting and puts a new call token in the function's secrets: platform writes, no dry form, under their [target check](#platform-writes). Then stores the same token and the centre's own function address in the vault (R16): one transaction that starts with the handshake, dry then real. The owner enters the function's e-mail key and sending address | The function's version is read back and recorded; the vault address contains the centre's reference; the secret names exist |
| N8 | Owner | Hosting: creates the project from the repository; sets it to build only the `main` branch, so that no pull-request branch is ever built in a client's project; enters the five settings as protected values **for the « Production » environment only** (the keys copied from this centre's Supabase project, never from another project); creates an access token limited to this one hosting project, which the scripts use for reads only; deploys | `centres new check-hosting`: the hosting token is refused on any other project; each required name exists for Production and for no other environment; none of the forbidden names (`CRM_*`, `ONLINE_*`) exists; the project lists no preview deployment and its rule for other branches is set; the deployment is Ready on the current `main` commit |
| N9 | Owner | Creates the first director's account in the Supabase dashboard, **without sending an e-mail** and with a password nobody keeps | The script counts exactly one account and one « pending » profile; it never shows the address |
| N10 | Script, dry then real | The handover settings, one transaction: promotes that profile to director; then, in the director's name, through the director's commands: identity and logo (R4), receipt settings (R7), lists with default programme and current term (R9–R11, R14), opening hours (R2). Then it waits until the hosting serves the centre's own name: the server keeps the identity for up to five minutes and a save made outside the application does not refresh it, so the script reads the technical address until the name is the centre's, or the owner redeploys | Read back; the activity log holds the entries; the technical address shows the centre's name and logo |
| N11 | Owner | Attaches the centre's address to the hosting project, only after N10's confirmation | The public pages answer on the address |
| N12 | Script, keeps nothing | The readiness proof (below); its one writing part is a transaction that is always cancelled, under the handshake | Every line passes |
| N13 | Script, dry then real | Seals: mark → `live`; the register line → `live` | From now on `centres new` refuses this centre |
| N14 | Owner | Sends the director the access e-mail from the dashboard; revokes the two scoped tokens | The director confirms the first sign-in |

The address is attached (N11) only after the script has seen the centre's own name served (N10), so nobody can see « English Hills » on the new address. Between N8 and N10 the hosting's own technical address, which is published nowhere, would still show the starting identity; the centre's address does not exist yet. Between N9 and N14 the director's account cannot sign in: it has no known password and has received no link.

### The build (N2)

The build is the one step that runs before the mark exists, since the mark's table is created by migration 150, the last file. Its target check is therefore defined on its own.

**« Blank »** is a state the build verifies inside the database, at the start of each file's transaction, before the file's first statement:

1. `auth.users` holds no row;
2. the migration ledger is absent or empty, or its rows are exactly the first files of the repository, in order, each row's stored text having the fingerprint of its file, and the last row is the file just before the one being applied;
3. the mark's table is absent; or, for the files from 150 on, it holds the starting row: no key, `live`.

A database in use fails the first line. English Hills fails the first line and, being at the ceiling, has no file left to apply. A project that was built by other means fails the second. The scoped credential and the register line apply as for every step.

**After an interruption** the build is run again. It must find a blank database whose ledger is an exact beginning of the repository and whose nine digests equal a clean local build stopped at that same file; it then continues with the next file. Anything else (a half-applied state is impossible, each file being one transaction; a ledger that is not a beginning; a digest that differs) is a refusal, and the project is deleted and created again.

**No cancelled form on the target.** Each file needs the previous one committed, so the chain cannot be rehearsed file by file and cancelled, and one transaction for the whole chain would not be the way the real build runs. The rehearsal of the build is the same chain, built by the same code, on a private local stack (the build-equivalence test), followed on the target by the read-only check of N1. This is the first of the two exceptions to « dry run first » (the other is the [platform writes](#platform-writes)), and it is acceptable for one reason: the target is blank, so a failed build loses nothing and is undone by deleting the project.

Once the build is complete the script opens the centre (N3); the opening's own transaction starts with the blank check, the ledger now at the ceiling. From then on every write in the database is under the mark.

### A centre being set up during a release

`centres update` handles `live` centres only. If a release goes out while a centre is in `setup`: the update leaves it aside and says so; at the merge its hosting project deploys the new code like the others, which nobody can reach since the centre has no usable account; and every later step of `centres new` refuses to continue (« the centre is not at the fleet's ceiling ») until the centre has caught up. Catching up is not the build, since the database is no longer blank: it is the release's own wrapper pair, the one `centres update` runs, with the handshake expecting the centre's key and `setup` instead of `live`, dry run first, then real, then the digests compared. The readiness proof always requires the fleet's ceiling, so a centre cannot be handed over behind the others.

**Refusals of `centres new`,** each tested: the register line is not `setup`, or is of kind `home`; the reference appears twice; the Supabase token or the hosting token can reach another project; the mark is `live` with a key, or `setup` with another key; the database is not empty at the opening; the sheet's fingerprint differs from the mark's; the sheet contains the prefix `EH` or any of English Hills' seed values; the ceiling of the repository checkout is not the one every `live` centre is at; during the build, the database is not blank, or its ledger is not an exact beginning of the repository; a hosting setting exists for an environment other than Production, or the project has a preview deployment; the CLI's version is not the pinned one; for a step that has a dry form, its dry run on the same target has not passed in this run; before a platform write, the mark read just before does not show the centre's key and `setup`; more than one account exists at N10.

**When set-up goes wrong** beyond a simple re-run, the centre is not repaired by hand. Nothing real is in it: the owner deletes the project and starts again at N1.

## The readiness proof

Repeatable, and it keeps nothing. Every part is a read except one, which writes invented rows inside a transaction that is always cancelled; that part exists only in `centres new`, runs only on a centre in `setup`, and starts with the handshake. `centres status` uses the reading parts of the same list for drift and never runs that transaction. It answers one question: can this centre be handed over?

- **Database:** ledger at the fleet's ceiling and equal to the repository; nine digests equal to a clean build; every line R1–R16 of the [requirements table](#requirements-collected-from-the-released-plans); exactly one director, one account, no other profile; zero business rows; no value anywhere equal to English Hills' seed identity, logo fingerprint, prefix or lines.
- **In a transaction that is cancelled,** with invented data: a learner, a group, an enrollment with a payment, and its receipt, whose number must be `<prefix>-<year>-00001`; a placement-test booking inside the opening hours. This proves the rules work on the centre's own lists. Nothing is kept; the counter is unchanged afterwards, which the proof also checks. No e-mail leaves: the receipt's call to the function is queued inside the same transaction and is cancelled with it, which the local test asserts.
- **Platform:** Auth settings and the four templates equal the rendering; the function deployed at the recorded version with the « no JWT check » setting; the vault address is the centre's own; the scheduled jobs are the expected ones.
- **Hosting, anonymously over the web:** the sign-in page answers on the centre's address and shows the centre's name and logo (which the server reads with the privileged key, so this also proves that key belongs to this project); a protected page redirects to the sign-in page; the security headers are present; the three CRM scheduler addresses answer « skipped, module off ».
- **Hosting, with the centre's hosting token (reads):** the deployment is Ready on the expected commit; the settings exist for Production only; there is no preview deployment.
- **Not proven, and said so in the report** (risk 7): the two e-mail keys and the delivery of the access e-mail.

## What is tested with synthetic data on local stacks only

Everything a script does inside a database is tested on private local stacks, never on a hosted project:

- **Build equivalence:** a private stack built file by file has the same nine digests as one built by the CLI.
- **A whole new centre:** steps N2–N4, the vault write of N7, N10, N12 and N13, with their step records, on an empty private stack with the synthetic sheet, then the existing second-centre checks and a browser walk-through (sign-in, a learner, a payment, the receipt PDF, no English Hills value on any page).
- **Interruption:** the run is killed after each step in turn and started again; the end state is the same.
- **Every refusal** listed above, including a stack that holds the usual test fixture (« in use »), a stack already sealed, and a stack marked `home`.
- **The blank precondition of the build** (`scripts/test-centres-new-local.mjs`, cases named `blank-*`): a stack with one account; a stack whose ledger has a foreign row, a missing row, or a row whose text is not its file's; a stack built by the CLI (other ledger shape); a build killed between two files and run again; a build run a second time on a finished stack (nothing applied).
- **The mark's guard** as plain SQL: every forbidden transition, as the operator, with triggers on and again with `session_replication_role = replica`; and the release kit's restore of a dump that contains the mark, which must pass its proof.
- **`centres update`:** three private stacks one migration behind; a clean run; a run where the second centre fails its pre-check (nothing is changed anywhere); a run where the second centre fails at the apply (the first stays upgraded, the second is unchanged, the third untouched, the script says so and stops); a second apply (refused by the ledger guard); a centre changed by hand (reported as drift, the run refused).
- **No secret in any output** (marker values).
- **The platform calls** (Auth settings, function deployment, hosting checks) cannot run locally. Their request bodies are built by pure functions tested against recorded shapes, with no network. Their first real execution is on the demonstration centre, as an owner-approved operation. What is tested locally for each of them is its target check ([platform writes](#platform-writes)).

## The « update all centers » script

`centres update` generalises the guarded wrapper: one pair of files, generated once per release from the reviewed migration by the reviewed generator, run against each centre. Because every centre is at the same ceiling with the same structure, the same preconditions and digests apply to all.

| Step | What | Changes anything? |
| --- | --- | --- |
| U0 | `centres status` on every centre: ledger, digests, mark, function version, comparison with each state record. Any centre behind, ahead or different: stop | No |
| U1 | The release's own data pre-checks on **every** centre (counts only), so that a centre whose data would stop the migration is found before the first one changes | No |
| U2 | Backups as the [rule](#backups-per-centre) says | No |
| U3 | Rehearsal on private local stacks: dry run, apply, second apply refused | Local only |
| U4 | The demonstration centre: dry run (`DRYRUN_OK`), apply, post-checks, state record | Yes |
| U5 | English Hills, inside the approved window: the same | Yes |
| U6 | Each client centre in register order: the same. **Stop at the first failure** | Yes |
| U7 | `centres status` again: every centre at the new ceiling, no difference | No |
| U8 | The merge, as the owner's approval says; then, per centre, the deployment is Ready on the merged commit (read with that centre's hosting token) and the anonymous checks pass | Code |
| U9 | The function, when the release changes it: redeployed per centre in the same order, before or after the merge as the release's plan says. Each is a platform write with no dry form, under its [target check](#platform-writes): the centre's key and `live`, the centre named in the approval. The version is read back and recorded | Function |

**One approval names** the release, the migration's fingerprint, the window and the centres by key. The script refuses a centre that is not named.

**A failure at U4–U6** leaves the failed centre exactly as it was (one transaction, cancelled), the centres before it upgraded and working with the current code, and the centres after it untouched. The merge waits. What happens next (correct and continue, or put the upgraded centres back with the release's prepared restore script) is the owner's decision, each with its own approval. The restore script is a database write like the apply: handshake, dry run, then real.

**A failure at U9** cannot be cancelled. The script reads the function's version back, says whether the centre runs the previous version or the new one, and stops; the step is sent again once the cause is known.

**Version drift** means any of: a ledger that is not the fleet's ceiling; a digest that differs from a clean build; a ledger row, function version or Auth template that differs from the centre's state record; a scheduled job that should not exist. Drift is never corrected by hand in a centre. `centres status` reports it and `centres update` refuses to start; the correction is a reviewed release for the database, or `centres repair` for the platform settings and the function, each with its own approval. `centres new` is never the tool: it refuses a `live` centre.

## The release rule for a shared codebase

All hosting projects build from `main`. A merge therefore reaches every centre within minutes. The rule that keeps this safe is the one the releases already follow, now made binding:

1. **Database first, everywhere.** A change that needs a migration is merged only after `centres update` has brought every `live` centre to the new ceiling (U7).
2. **The running code must work on the new database,** since each centre runs the old code on the new database between its own apply and the merge. A migration that cannot satisfy this is split in two releases.
3. **A migration must be right for any centre's data.** No migration may assume English Hills' rows, names or counts. Its data-dependent guards are written as pre-checks that run per centre (U1), and it is tested on the synthetic second centre as well as on the usual fixture.
4. **A change without a migration** reaches all centres at the merge. After it, U8's checks run for every centre.

## Backups per centre

- **Before the first client:** the organisation is on Supabase Pro, which gives every project a daily backup kept seven days (brief, Architecture 4). It is the net for accidents between releases. Its limits are in risk 5.
- **Before a release that deletes data or drops objects,** your rule stays as it is and applies to every centre that holds real data: a full dump with the reviewed kit and a restore proof (D10). The script runs the kit per centre into a private folder per centre; nothing in the recipe changes.
- **Before any other release:** the objects to be replaced are identical in every centre (the digests prove it), so one export from the repository's clean build serves all; the daily backup is the second net.
- **A restored project** (a restore in place, or Supabase's « restore to a new project », which copies neither the function, nor the Auth settings, nor the keys, and gives the project another address) is brought back to working order by a separate command, `centres repair`, never by `centres new`. It makes platform writes, each under its [target check](#platform-writes) with the mark at the centre's key and `live`: it re-applies the platform settings (N5) and redeploys the function with a new call token in its secrets. It then makes **one named write in the database**: the two vault entries of the receipt trigger, the function's address and its token, in one transaction that starts with the handshake (the centre's key and `live`). It touches no table of the application. The vault write runs its dry form first; the platform writes have none. The command needs its own approval naming the centre and ends with the readiness proof's platform part. The same command corrects a platform setting or a function version that `centres status` reports as drift. After a « restore to a new project » the owner also re-enters the hosting's keys by hand and the register line gets the new reference; the scheduled jobs, which the platform restarts at once, are checked against the expected list first.

## Running cost

Every row was read on the supplier's public page named in its last column on 2026-12-23; nothing here is from memory. USD, before tax.

| Item | Price | Source |
| --- | --- | --- |
| Supabase Pro, per organisation | 25 a month, including 10 of compute credit, which covers one smallest (« Micro ») database | `supabase.com/pricing` |
| Each further project, Micro | 0.01344 an hour, about 10 a month | `supabase.com/docs/guides/platform/manage-your-usage/compute` |
| Disk | 8 GB included per project, then 0.125 per GB a month | `supabase.com/docs/guides/platform/manage-your-usage/disk-size` |
| Storage, traffic, active users | Shared by all projects of the organisation: 100 GB files, 250 GB traffic, 100 000 users included | `supabase.com/pricing`, `…/platform/billing-on-supabase` |
| Daily backups on Pro | Last 7 days; database only, no uploaded files; restore in place, project offline meanwhile | `supabase.com/docs/guides/platform/backups` |
| Point-in-time recovery (optional) | About 100 a month **per project**, and it replaces the daily backups | `…/manage-your-usage/point-in-time-recovery` |
| Free plan | No backup, paused after a week without activity, two projects: not usable for a client | `supabase.com/pricing` |
| Vercel Pro | 20 a month per developer seat, with 20 of usage included; unlimited projects, 150 connected to one repository, each commit deploying all of them. The free plan is for non-commercial use only | `vercel.com/pricing`, `vercel.com/docs/limits`, `vercel.com/docs/monorepos`, `vercel.com/legal/terms` |
| Resend | Free: 3 000 e-mails a month, 100 a day, 3 sending domains. Pro: 20 a month for 50 000, 10 domains. Keys can be limited to sending from one domain | `resend.com/pricing`, `resend.com/docs/api-reference/api-keys/create-api-key` |

| Situation | Supabase | Hosting | E-mail | Per month |
| --- | --- | --- | --- | --- |
| English Hills alone, on Pro | 25 | 20 | 0 | about 45 |
| + demonstration centre | 35 | 20 | 0 | about 55 |
| + one client | 45 | 20 | 0 to 20 | about 65 to 85 |
| Each further client | +10 | 0 | 0 | +10 |

Not read and to confirm at the time: whether Supabase's daily backups include sign-in data (the « restore to a new project » page says accounts are copied); which plan each of the owner's accounts is on today. With Supabase's spending cap on (the default), passing a shared quota blocks that usage for **every** centre of the organisation until the next month; the quotas are far above what a few centres use.

# Security review points

1. **Wrong target.** The worst error is a write to English Hills or to a live client. Barriers for every write: scoped credential, register state, typed confirmation. For a write in a database, also: a check in the database in the same transaction (« blank » during the build, the mark afterwards), the database's own guard from the opening on, and a dry run first for every step but the build. For a [platform write](#platform-writes), which can have neither: a read of the mark through the same reference immediately before, and a read-back after; that check is not atomic with the write. Reviewed as a whole: no write in a database may skip its in-transaction check; no platform write may be sent without its read of the mark; during the build, when the guard does not exist yet, the blank check is the database-side barrier. A wrong platform write on a `live` centre is the most visible failure a client could see (a wrong site address breaks every e-mail link), which is why U9 and `centres repair` each have a refusal test of their own.
2. **The mark's guard is security code.** It runs as the definer on a table with no API access; it refuses by default, counts emptiness itself, fires `ALWAYS`, and has no setting that switches it off. It protects against a script on the wrong target. It does not protect against the table's owner disabling it on purpose, and the plan does not claim so.
3. **Acting in the director's name.** N10 sets the request's identity to the first director's inside one transaction on the operator's connection. It is limited to that transaction, to that one profile, to a database in `setup`, and it is the last write of settings before the seal. The same technique is never available on a `live` centre: the handshake refuses.
4. **Secrets.** None in the repository, the register, the sheet, the state record, a log or the session. The script creates one (the receipt token) and reads no secret of a centre back. It runs with two access tokens that the owner gives it through the environment for the run; it never writes or prints them. Keys are never copied between centres; the proof compares the vault address with the centre's reference without showing either.
5. **Personal data.** The scripts print counts and fingerprints only. The director's address is typed by the owner in the dashboard. Backups of a client's data are the client's data: private folder per centre, never mixed, destroyed at the retention date.
6. **The access tokens.** A Supabase token that can create projects or reach every project is not needed by either script and must not be used; the owner creates projects by hand. The hosting is only read by the scripts (the names and environments of the settings, the deployments, the branch rule), with one access token per centre limited to that centre's hosting project. Vercel's page on access tokens (`vercel.com/docs/accounts/access-tokens`, read 2026-12-23) describes a project scope, « Limited to a single project within a team », and no read-only token: such a token could write. The limit to reads is therefore the scripts' own, and a test fails if the hosting transport contains anything but read requests. The page does not say on which plans the project scope exists; if the owner's plan lacks it, stop condition 7 applies. Each token is given an expiry and revoked after the run.
7. **A client centre's Auth is open to sign-ups,** as English Hills' is (finding 12): a stranger can create a « pending » account with no access. Unchanged by this plan; recorded for the pilot checklist.
8. **Supplier access.** After the handover the supplier holds no account in the centre. He still holds the platform: the database, the keys and the backups of every centre. That is inherent to the model and belongs in the contract with each client, outside this plan.
9. **The release tools are Tier 3 files.** A change to the digest queries, the generator, the guard or the transport is a reviewed change of release tooling, as for the release kit.
10. **Preview deployments.** Every hosting project connected to the repository would otherwise build each pull-request branch, and settings entered for all environments would give unreviewed code a client's privileged key. A client's project has its settings for Production only and builds only `main`; `check-hosting` verifies both at set-up and `centres status` at every run. English Hills' own project keeps its previews as today; what they can reach is outside this plan.
11. **Sub-addresses of one domain (D2 = A) are one « site » for browsers.** A cookie set for the whole domain would be sent to every centre, and a page of one centre is « same-site » for another. The application's session cookies must stay bound to the exact address (no domain attribute); the readiness proof reads the cookie attributes on the sign-in answer and fails otherwise. The strict-transport header already covers sub-addresses. Registering the product domain so that browsers treat each sub-address as its own site is a pilot-checklist line.

# Invariants

1. `centres new` writes in a database only if it is blank (no account, a ledger that is an exact beginning of the repository, no mark or the starting mark), for the build and the single opening, or if its mark is `setup` with the key of the register line it was given. Its platform writes follow invariant 13.
2. A database that holds an account or a business row can never enter `setup`.
3. A sealed centre never returns to `setup`; a key never changes.
4. No script writes in a centre's database before a dry run of the same step has passed on that centre in the same run. Two exceptions, named: the build of a blank database, rehearsed on a local stack instead; and platform writes, which cannot be cancelled (invariant 13).
5. Every `live` centre is at the same ledger ceiling with the same nine digests as a clean build, except during a release between its own apply and the last centre's.
6. Code that needs a migration is merged only when every `live` centre has it.
7. A centre differs from another only by its rows, its platform settings of the reference list, and its secrets.
8. No secret and no personal data in the repository, the register, the state records or any output.
9. A centre is handed over only with a passing readiness proof run from the repository commit that the seal then records in the mark, with the sheet whose fingerprint the mark holds.
10. English Hills' behaviour, screens, receipts and data are unchanged by this item.
11. `centres repair` writes nothing in a database but the two vault entries of the receipt trigger, and only under the handshake of a `live` centre named in its own approval.
12. A client centre's keys exist in its hosting for Production only, and its project builds only `main`.
13. A platform write (N5, N7, U9, those of `centres repair`) is sent only with an explicit project reference, a scoped token, the register line in the expected state, and a read of the mark through the same reference immediately before that shows the expected key and state; its result is read back. This check is not atomic with the write.
14. The scripts never write to the hosting; they read it with a token limited to one project.

# Test strategy

As listed under [what is tested on local stacks](#what-is-tested-with-synthetic-data-on-local-stacks-only), plus, for migration 150: the usual upgrade test from 149 (the mark is `live` without key on a database with the fixture and on an empty one; `receipts_number_required` is added where missing and left alone where present and identical; a different definition raises); the restore script puts 149's state back, keeping the receipt rule; the policy manifest, the anonymous-privileges ratchet and the receptionist classification fixtures gain the new table with no access for any API role; the release kit's restore proof is run once on a local dump that includes the mark. CI runs the SQL and unit parts; the suites that need several private stacks are run locally by the implementer and their output recorded, as for earlier rehearsals.

# Suggested split into pull requests

| PR | Tier | Content | Database | Waits for |
| --- | --- | --- | --- | --- |
| **1 — the mark** | 3 (migration on Production; a rule on receipts) | Migration 150 and its restore script; its tests; the four adjusted tests of finding 7; the enrolment file; fixtures | 150, released to English Hills with the existing wrapper, then the one-line enrolment as `home` | Nothing in item 3(d): pull requests 2 and 3 there carry no migration |
| **2 — the release tools and `centres status` / `centres update`** | 3 (release tooling) | The nine digest queries, the wrapper generator, the target guard, the transport, the register and state-record schemas with validators and synthetic examples, `centres status`, `centres update`, their tests | None | PR 1 merged |
| **3 — `centres new`** | 3 (set-up of a database that will hold payments; Auth settings; a deployed function) | The sheet's schema and validator, the reference settings, steps N1–N14, the readiness proof, their tests and the walk-through | None | PR 2; **pull request 2 of item 3(d) merged** (the walk-through needs screens that read the lists). Step R13 and the final acceptance wait for **pull request 3 of item 3(d)** |
| **4 — the operator's guide and closeout** | 3 by consequence (release instructions) | [WORKFLOWS](../../ai/WORKFLOWS.md): the two procedures and the release rule; [SECURITY_RULES](../../ai/SECURITY_RULES.md); the manual-steps checklist; the records of the operations below | None | The operations |

A migration **is** needed (D5, D12). If D5 = B and D12 = B, there is none, PR 1 disappears, and the barriers of `centres new` are reduced to the first three.

# Release sequence and owner gates

Each line is its own approval. None is given by approving this plan.

| Gate | What | Notes |
| --- | --- | --- |
| G0 | Approval of this plan with D1–D15 answered | Architecture only |
| G1 | PR 1: independent review, then the release of 150 on English Hills (pre-checks, dry run, apply, post-checks), the merge, and the enrolment of English Hills as `home` — **done 2026-12-25** ([release record](#release-record--migration-150-and-gate-g1)) | 150 deletes nothing and drops nothing: no full backup is required by the standing rule; the pre-check reads the existing constraint's definition |
| G2 | PR 2: independent review, merge. Then `centres status` on English Hills, read-only | First use of the reviewed digest queries on Production: their result must equal the last release record's |
| G3 | PR 3: independent review, merge | After pull request 2 of item 3(d) |
| G4 | Supabase Pro for the organisation; Vercel's paid plan if not already | Owner, by hand; paid |
| G5 | The demonstration centre: N1–N14 with the synthetic sheet and the owner's own mailbox | After pull request 3 of item 3(d) is released. First real run; proves risk 1 |
| G6 | One release through `centres update` on the two centres (the next real migration, or a rehearsal migration if none is due) | Proves U0–U9 on hosted projects |
| G7 | PR 4, closeout | Records G1–G6 |
| — | The first client centre | Its own decision, with the pilot (item 5); needs D2 |

# Recovery, and what becomes irreversible when

- **Migration 150** is undone by its restore script, which drops the mark table and leaves the receipt rule in place (Production had it before 150, and nothing is lost by keeping it elsewhere). Nothing in the application depends on the mark.
- **A centre being set up** is recovered by re-running a step or by deleting the project. Nothing is irreversible before N13.
- **N13 (seal)** is irreversible by design. **N10** fixes two things for good once the centre works: the author of the first opening hours, and, at the first receipt, the prefix.
- **A failed update** of the database changes nothing in the failed centre. Centres already upgraded are put back only with the release's own restore script and approval.
- **A failed platform write** (N5, N7, U9, repair) cannot be cancelled: it is read back and sent again. In a centre being set up nothing depends on it yet; on a `live` centre the script reports which version or value is in place.
- **A bad deployment** is undone per centre with the hosting's instant rollback, which needs no rebuild.
- **A lost register** is rebuilt from the platforms' project lists and each database's mark; this is why the key is in the database.

# Stop conditions

Stop and report, without correcting by hand, when:

1. A migration of the chain cannot be applied file by file to an empty hosted project, or needs a right the hosted operator role lacks.
2. The nine digests of a new hosted project differ from a clean local build in anything not explained by the platform's own version.
3. Any handshake, guard, dry run, or target check or read-back of a platform write fails, on any centre.
4. `centres status` shows drift on any centre.
5. The existing `receipts_number_required` in Production is not exactly the expected definition.
6. A step would need a secret to pass through the script, a file or the conversation, other than the one token the script creates.
7. A step would need a Supabase or hosting token that reaches more than the named centres, or the hosting offers no token limited to one project on the owner's plan.
8. The pinned CLI version cannot do a step (for example the scoped token is refused by a command), or the platform's behaviour differs from what the reference settings assume.
9. The readiness proof finds any English Hills value in a new centre.
10. Anything would require changing the online module, a payment function or a screen.

# Relation to the other outcomes

- **Item 3(d), pull requests 2 and 3** (being built in another session): their end state is taken as [editable-lists](editable-lists.md) describes it. PR 1 and PR 2 here do not depend on them. PR 3 here waits for their pull request 2; step R13 and gate G5 wait for their pull request 3.
- **Items 3(a)–3(c):** every requirement they left is in the [table](#requirements-collected-from-the-released-plans).
- **CRM:** off for clients; finding 6 records why a setting is not enough.
- **Online:** not touched; finding 5 records how « off » is obtained.
- **Pilot checklist (item 5), added by this plan:** the product's name and domain (D2); the contract's clause on supplier access and backups; a backup of uploaded files (finding 11); closing sign-ups (finding 12); the help guide for another centre (already listed by items 3(a) and 3(b)); error reporting per centre (D14); the « Cours en ligne » entry (D15); the product domain registered so that each sub-address is its own site for browsers (D2 = A).

# Documentation to update

By the implementation pull requests, not by this plan: [WORKFLOWS](../../ai/WORKFLOWS.md) (the two procedures, the release rule, the per-centre backup), [SECURITY_RULES](../../ai/SECURITY_RULES.md) (the mark, the target rule, secrets per centre), [ARCHITECTURE](../../ai/ARCHITECTURE.md) (one project per centre), [CURRENT_STATE](../../ai/CURRENT_STATE.md) and [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md) at each gate, the [feature index](../FEATURE_INDEX.md), and `scripts/release-kit/README.md` if the kit gains a per-centre folder rule. This plan changes only itself, [ADR-025](../decisions/ADR-025-one-project-per-centre-and-fleet-releases.md) and their two index lines.

# Owner decisions required

Each is open. « Blocks » says what cannot start without the answer.

**D1 — One hosting project per centre.**
- **A (recommended): one Vercel project per centre, all from the same repository.** No code change; each centre's keys stay apart. A client's project holds its keys for « Production » only and builds only `main`, so a pull-request branch is never built with a client's keys. Cost: nothing more on the paid plan; a few minutes of your hands per centre.
- B: one deployment for all centres. Needs the application rewritten to choose its database from the address; all keys in one place.
- Blocks PR 3.

**D2 — The centres' addresses.**
- **A (recommended): each centre gets a sub-address of one product domain you own** (for example `<centre>.<product domain>`). You control the DNS once; e-mails are sent from one verified domain; a centre is online the same day.
- B: each centre brings its own domain. Their DNS, their delays, one verified sending domain each (the e-mail supplier's free tier allows three).
- Needs the product's name and domain, still open in the brief. Blocks the first client, not the implementation; the demonstration centre can use a sub-address of a domain you already own.

**D3 — What stays in your hands.**
- **A (recommended): you create, the script configures and checks.** By hand: the plans, the Supabase project, the scoped token, the hosting project and its five protected settings, the address, the e-mail sender and keys, the director's account and the access e-mail. By script: everything inside the database, the Auth settings and templates, the function, every check. Cost: about an hour of your attention per centre, guided step by step.
- B: the script also creates the projects and copies the keys through the platforms' interfaces. Saves that hour; needs a token that can create paid resources and read every key, on the computer where sessions run.
- Blocks PR 3.

**D4 — Where the register lives.**
- **A (recommended): a private file in your own folder, outside the repository,** next to the release kits; the repository holds only its form and an invented example. Cost: you keep a copy safe; a change to it is not reviewed, which is why the database's own mark exists.
- B: in the repository, with neutral keys and project references only. Reviewed and versioned; but the list of your clients' addresses then lives in the code repository and in every copy of it.
- Blocks PR 2.

**D5 — A mark inside each database (migration 150).**
- **A (recommended): yes.** The database itself refuses the « new center » script once in use, and a lost or wrong register cannot mislead it. Cost: one small migration released to English Hills.
- B: no migration. The script relies on its register, its credential and a count of rows; after the first account exists, nothing in the database distinguishes « being set up » from « in use ».
- Blocks PR 1.

**D6 — In whose name the first settings are entered.**
- **A (recommended): the first director's, at the handover,** through the same commands as the screens, from the sheet the centre approved. The activity log shows them under the director's name; the handover note says so. No database change.
- B: as « the supplier », with no person's name. Needs the director check of the lists re-created and the hours' author made optional in a CRM table: more to migrate and review.
- C: the director enters everything after the first sign-in. The centre opens with English Hills' lists and no hours, and the hours card must be repaired first (finding 3).
- Blocks PR 3.

**D7 — A permanent demonstration centre.**
- **A (recommended): yes,** with invented data only. It is the first target of every update and of the « new center » script itself, and you can show it to a prospect. Cost: about 10 USD a month.
- B: no. English Hills is the first target of every update, and the first client is the first real run of the « new center » script.
- Blocks G5.

**D8 — How the code reaches the centres.**
- **A (recommended): the merge deploys every centre at once,** after the database is ready everywhere. One version, nothing to track. Cost: a fault in the code is seen by clients at the same time as by you; the remedy is the instant rollback.
- B: clients' deployments wait for a manual promotion, so English Hills runs each change first. Cost: a promotion per centre for every change, and every migration must then work with two versions of the code for as long as you hold clients back.
- Blocks PR 4 (the written rule). Can be revisited at the pilot.

**D9 — Supabase plan and organisation.**
- **A (recommended): one organisation on Pro for all centres, smallest database size, no point-in-time recovery.** 25 USD a month plus about 10 per further centre.
- B: add point-in-time recovery for chosen centres: about 100 USD a month each.
- C: a separate organisation per client: 25 USD a month each instead of 10, with separate invoices.
- Blocks G4.

**D10 — The manual backup rule for client centres.**
- **A (recommended): the same rule everywhere.** Before a release that deletes data or drops objects, a full dump and restore proof for every centre with real data, run by the script. Cost: minutes per centre per such release, and clients' data in your private folder until the retention date.
- B: the manual dump for English Hills only; clients rely on the platform's daily backup. Less handling of clients' data; the daily backup cannot be downloaded or proved without restoring a project.
- Blocks the first release of that kind after the first client, not the implementation.

**D11 — A new centre's first receipt number (finding 1).**
- **A (recommended): 00001.** The script puts the counter at zero in the empty database, guarded.
- B: leave it; the first receipt is 00002 and the centre is told why.
- Blocks PR 3.

**D12 — The rule « every receipt has a number » (finding 7).**
- **A (recommended): in migration 150,** so every database has it and Production stops being a special case in every comparison.
- B: the « new center » script adds it to new centres only; every centre then has a rule that no migration records.
- C: leave it out of new centres. The numbering trigger still numbers every receipt; the second safety is missing.
- Blocks PR 1.

**D13 — The order of centres in an update.**
- **A (recommended): the demonstration centre, then English Hills, then clients.** Your own centre takes the change before a paying client does.
- B: the demonstration centre, then clients, then English Hills.
- Blocks PR 2.

**D14 — Error reports from client centres.**
- **A (recommended): one separate error-reporting project for all client centres,** apart from English Hills'. Reports are not mixed with yours; a client's errors are not lost.
- B: none for clients at first. Errors are known only when a client calls.
- C: the same project as English Hills. Nothing in a report says which centre it came from.
- Blocks nothing; needed at the first client.

**D15 — The « Cours en ligne » menu entry in a client centre (finding 5).** Item 3(a) decided « no switch for online in this step. Its menu entry stays for everyone … To be settled before the first client centre ». A client centre has no online keys, so its staff, and later its teachers and parents, would see an entry that leads to pages that cannot work. This plan does not touch the online module.
- **A (recommended): a small separate item before the first client,** the option B that item 3(a) described: a switch that only hides the menu entry and closes the pages, written in the shared menu and route files, with no change to any online file. The « new center » script then sets it off like the eight others (one more line in R1). Cost: one small reviewed change of its own, with its own plan line; nothing in item 4 waits for it.
- B: leave it for the pilot. The pilot centre's staff see « Cours en ligne » and a page that says the classroom is not available.
- C: make it part of item 4. Rejected by this plan's limits: it changes application files, and item 4 is scripts only.
- Blocks the first client, not the implementation. The demonstration centre can be created without it.

# Approval record

**APPROVED, ARCHITECTURE ONLY.** Written by the plan's author on the coordinator's instruction; the owner's words and the review verdicts are as the coordinator recorded and relayed them ([ledger](../../ai/SAAS_LEDGER.md)). This commit adds the record, the bound review notes and the status lines only; the design, the invariants, the manifest and the release steps are the reviewed text.

- **Approver and date:** Maroine (owner), 2026-12-23.
- **Revision and exact head:** NCS-r3 at `5b521d6416bf6d1439193d0d9e73d720129a018e` (Verify run 51439083999 green).
- **Independent review:** launched by the owner. NCS-r1 at `df144fc6905202bcff265898e6f913c386b4835d`: CHANGES REQUIRED, one blocking finding and five important ones ([what changed](#what-changed-in-ncs-r2)). NCS-r2 at `56ad277fcf4693b8a749c4c8d25d74d2a7991b1e`: CHANGES REQUIRED, no blocking finding, one important one and two notes ([what changed](#what-changed-in-ncs-r3)). NCS-r3 at the approved head: READY FOR FINAL REVIEW, notes only.
- **Owner's words:** « Approve as recommended », in answer to « Approve the new-centre plan with all 15 recommended choices? ».
- **Answers: D1–D15 = A**, each the recommended option: **D1** one hosting project per centre from the same repository, a client's keys for Production only and only `main` built; **D2** each centre gets a sub-address of one product domain the owner holds; **D3** the owner creates, the script configures and checks; **D4** the register is a private file outside the repository; **D5** a mark inside each database, by migration 150; **D6** the first settings are entered in the first director's name at the handover; **D7** a permanent demonstration centre with invented data; **D8** the merge deploys every centre at once, after the database is ready everywhere; **D9** one Supabase organisation on Pro, smallest database size, no point-in-time recovery; **D10** the same manual backup rule for every centre with real data; **D11** a new centre's first receipt is 00001; **D12** the rule « every receipt has a number » enters migration 150; **D13** the order demonstration centre, English Hills, clients; **D14** one separate error-reporting project for the client centres; **D15** the « Cours en ligne » entry is hidden in a client centre by a small separate item before the first client, which this approval does not start.
- **Still open, and not blocking the implementation:** the product's name and domain (D2 fixes the form of the addresses, not the name); the paid plans (gate G4) and every backup (D10) are decided again at their own gates, and a different answer then is written in that gate's record.
- **Bound to the implementation:** the six [review notes](#review-notes-carried-into-the-contract) below, carried into the contract without changing the design.
- **Scope of the approval:** architecture only, at the reviewed head. Implementation may start from this plan once this pull request is merged. **Not approved:** the merge of this pull request, any implementation before that merge, the merge of any implementation pull request, migration 150 and its release, the enrolment of English Hills, any Production read, any backup, the upgrade to Supabase Pro or any other purchase, the creation of any project, token, account, domain or centre, any release through the scripts, the separate item of D15; each still needs the owner's own explicit approval (gates G1–G7).

## Review notes carried into the contract

From the review of NCS-r3 at the approved head. They bind the implementation pull request named on each line and do not redesign the plan; the sections above are the reviewed text and are read with them.

1. **Catching up a centre in `setup` has a named command (PR 3).** The plan says such a centre catches up with « the release's own wrapper pair … with the handshake expecting the centre's key and `setup` », and names no command: `centres update` handles `live` centres only and the later steps of `centres new` refuse. The command is `centres new catch-up <centre>`. It runs the wrapper pair generated for that release by the reviewed generator, unchanged but for the expected state, dry first, then real, then compares the nine digests and the ledger with the fleet's ceiling. It is covered by the release's own approval when that approval names the centre by key with the state `setup`, and otherwise needs an approval of its own. `scripts/test-centres-new-local.mjs` gains the cases `catch-up-*` (a stack in `setup` one migration behind catches up; refused on a `live` stack, on another key, on a blank stack, and on a stack already at the ceiling), and PR 3's acceptance gains the line: the wrapper with `setup` expected applies, then the digests equal a clean build.
2. **The actor of the readiness proof's cancelled transaction (PR 3).** That transaction (N12) creates a learner, a payment and a receipt through the application's own commands, which need a staff identity. It acts in the first director's name, exactly as N10 does: inside that one transaction, for that one profile, on a database in `setup`, under the handshake, and it is always cancelled. Security point 3 is read as covering N10 and this transaction and nothing else; the technique stays unavailable on a `live` centre. The local test asserts that the proof's transaction is refused on a sealed stack and leaves no row and no activity-log entry.
3. **The credentials of each command (PR 2 for `centres status` and `centres update`, PR 3 for `centres new` and `centres repair`).** Security point 4's « two access tokens » describes `centres new`. For the others: `centres status` and `centres update` run with one Supabase token limited to the projects of the centres they are given, and one hosting token per centre; `centres repair` runs with a Supabase token limited to the one project and that centre's hosting token. Each command's guide page names them. For `centres update` the refusal is not « the token reaches a second project », since its token legitimately reaches several: it is « the token reaches a project that is not one of the centres named in the approval », and `platform-target-u9` is written with that wording.
4. **The enrolment is a file pair (PR 1).** Where the split table says « the one-line enrolment » it means the reviewed pair of [the mark's section](#the-mark-in-each-database-migration-150): a dry form and a real form. The manifest's `supabase/manual/centre_mark_enrol.sql` is either one file holding both forms, chosen by a variable, or two files of that name with `_dryrun` and `_apply`; the implementation record says which.
5. **Source for Supabase's scoped tokens (PR 2, at the first use).** `supabase.com/docs/guides/platform/personal-access-tokens`, read 2026-12-23: access tokens can be limited to chosen projects. The page does not state on which plans, nor how mature the feature is. A refusal of such a token by the platform or by a command of the pinned CLI is stop condition 7 or 8, not a reason to use a wider token.
6. **The seal and the last step's record in one update (PR 1).** The guard's rule 4 (« Seal: `setup` → `live`, once ») must accept an update that both adds the record of the last completed step and seals, so that N13 is one write and no step record is attempted after the seal. `scripts/test-centre-mark.sql` tests that update, and that a step record alone is refused once the mark is `live`.

## IMPLEMENTATION CONTRACT

Written for D1–D15 = A, the answers of the [approval record](#approval-record). The six [review notes](#review-notes-carried-into-the-contract) are part of this contract: the manifest, the invariants, the acceptance lines and the stop conditions below are read with them. Implementation starts only after this plan's pull request is merged. Each pull request is Tier 3, has its own independent review of its exact head, and gives no release approval.

### Scope

Pull requests 1 to 4 of the [split](#suggested-split-into-pull-requests): migration 150; the release tools, `centres status` and `centres update`; `centres new` with its readiness proof; the operator's guide and closeout. Nothing else.

### Prerequisites

1. This plan approved, with the answers recorded in the approval record and in OWNER_DECISIONS.
2. A fresh `origin/main`; the migration number is the next free one at that moment (150 is assumed here).
3. For PR 3: pull request 2 of item 3(d) merged. For step R13 and gate G5: pull request 3 of item 3(d) released.
4. No Production access for any implementation pull request. Each gate G1–G6 has its own approval.

### Module manifest

| PR | Files (new unless marked) |
| --- | --- |
| 1 | `supabase/migrations/150_centre_deployment_mark.sql`; `scripts/rollback/150_centre_deployment_mark_restore.sql`; `scripts/test-centre-mark.sql`; `scripts/test-centre-mark-150-upgrade.mjs`; `supabase/manual/centre_mark_enrol.sql`; changed: `scripts/test-finance-batch-e.sql`, `scripts/test-finance-batch-e-concurrency.py`, `scripts/test-enrollment-at-payment.sql`, `scripts/test-enrollment-group-consistency.sql`, `scripts/generate-payment-tracking-sql.mjs` (marked or removed), any other script the repeated scan of finding 7 finds, the policy-manifest, anonymous-privileges and receptionist-classification fixtures, `scripts/lib/upgrade-ceiling.sql` as the upgrade tests require |
| 2 | `scripts/centres/README.md`; `scripts/centres/digests/*.sql` (nine); `scripts/centres/make-wrapper.mjs`; `scripts/centres/lib/target.mjs`, `transport.mjs`, `register.mjs`, `state.mjs`; `scripts/centres/schema/register.schema.json`, `state.schema.json`, `register.example.json`; `scripts/centres/status.mjs`; `scripts/centres/update.mjs`; `scripts/test-centres-tools.mjs`, `scripts/test-centres-update-local.mjs` |
| 3 | `scripts/centres/new.mjs`, `scripts/centres/repair.mjs` and `scripts/centres/steps/*`; `scripts/centres/schema/sheet.schema.json`, `sheet.example.json`; `scripts/centres/reference-settings.json`; `scripts/centres/proof.mjs`; `scripts/test-centres-new-local.mjs`, `scripts/test-centres-new-browser.mjs`, `scripts/test-centres-secrets.mjs`; `scripts/render-auth-templates.mjs` unchanged and called as it is |
| 4 | `docs/ai/WORKFLOWS.md`, `docs/ai/SECURITY_RULES.md`, `docs/ai/ARCHITECTURE.md`, `docs/ai/CURRENT_STATE.md`, `docs/ai/OWNER_DECISIONS.md`, `docs/architecture/FEATURE_INDEX.md`, this plan's records |

Not to be changed by any of them: any file under `src/`, any existing migration, `supabase/functions/`, `supabase/config.toml`, `supabase/templates/`, `vercel.json`, the online module, any payment function, and the files of `scripts/release-kit/` unless the closeout adds the per-centre folder rule to its README.

### Invariants

The fourteen [invariants](#invariants) above, and: migration 150 rewrites and deletes no row; no script contains a project reference, an address, a key or a centre's name; no script has an option that skips the handshake, the target check of a platform write, the typed confirmation, or the dry run of a step that has one; the scripts run only with the pinned CLI version; every refusal has a test.

### Acceptance

1. **PR 1:** on a database with the fixture and on an empty one, after 150 the mark is `live` without key; every forbidden transition is refused as the operator, **with triggers on and with `session_replication_role = replica`**; opening is refused when any counted table has a row; `receipts_number_required` exists and is valid in both; the restore script returns the 149 digests plus the receipt rule; the scan of finding 7 was repeated and its result is in the implementation record; every adjusted test passes and none checks less than before; no API role has any privilege on the new table; the release kit's `restore_all.sh` restores a local dump that contains the mark and its proof passes; no file of the repository disables or drops the guard.
2. **PR 2:** the nine digests of two private stacks built from the same ceiling are equal, and differ after a hand-made change, which `centres status` reports; the generated wrapper for a past migration equals, statement for statement, the wrapper's description in WORKFLOWS (preconditions, verbatim body, ledger row, postconditions, sentinel); the four `centres update` scenarios of the [local tests](#what-is-tested-with-synthetic-data-on-local-stacks-only) behave as written; a register inside a git checkout is refused; a local name cannot reach a remote and the reverse; `platform-target-u9` records no platform request when the mark, the register line or the token's reach does not match; the hosting transport contains read requests only.
3. **PR 3:** build equivalence holds; `platform-target-n5`, `platform-target-n7` and `platform-target-repair` record no platform request when the mark, the register line or the token's reach does not match; the proof's cancelled transaction is refused on a sealed stack and sends no e-mail call; every `blank-*` case behaves as written; `check-hosting` refuses a setting present outside Production and a project with a preview deployment; `centres repair` on a sealed local stack changes the two vault entries and nothing else, and is refused on a stack in `setup` or with another key; the proof fails on a cookie set for a whole domain; a synthetic centre is built from the example sheet to a passing readiness proof; killing the run after each step and restarting gives the same end state; every refusal listed for `centres new` has a passing test; the cancelled-transaction receipt is `<prefix>-<year>-00001` and the counter is unchanged after it; the browser walk-through shows no English Hills value; no marker secret appears in any output; the requirements table R1–R16 is covered line by line by a named check.
4. **PR 4:** the procedures in WORKFLOWS match the scripts' steps one for one; the records of G1–G6 hold counts, fingerprints and times only.

### Stop conditions

The ten [stop conditions](#stop-conditions) above. Also stop and return to the owner if the implementation needs: a file under `src/`; a change to an existing migration or to the release kit's restore; a new route; a second migration; any step in a real centre; or a decision D1–D15 answered otherwise than recorded.

### Docs and status reporting

Each pull request adds its implementation record to this plan (what was built, deviations, changed assertions in existing tests and whether any now checks less, rehearsal outputs as counts and fingerprints) and reports with the [implementation handoff](../../../AGENTS.md#implementation-handoff) fields. Planned, implemented, merged, released and verified stay distinct states; a gate's record is written only after its own checks.

## Implementation record — pull request 1 (migration 150)

**State:** **RELEASED 2026-12-25** ([release record below](#release-record--migration-150-and-gate-g1)). Implemented in [PR #271](https://github.com/elforssa/english-hills-admin/pull/271), branch `claude/feat-centre-mark-150-1346ad`, based on `origin/main` `d1b7dd3463406de025d4176a2291bcceb54a3744`; the text below is the record as written before the review and the release, when 150 had been applied to private local databases only.

### What was built

- `supabase/migrations/150_centre_deployment_mark.sql` — in one transaction:
  - **Preconditions:** schema `centre_security` exists (from 147); table `centre_security.deployment` and both functions are absent; the counted tables exist. An existing `receipts_number_required` must be exactly `CHECK ((receipt_number IS NOT NULL))` and validated, otherwise 150 stops.
  - **Receipt rule (D12):** when the rule is missing, `public.receipts` is locked and unnumbered receipts are counted. If there is any, the migration raises `Migration 150: N receipt(s) without a number; nothing was changed` (SQLSTATE 55000, with a hint); otherwise it adds the check. No row is rewritten or deleted.
  - **The mark (D5):** a single-row table `centre_security.deployment` with `centre_key`, `state` (`live`/`setup`), `sheet_sha256`, `steps` (JSON array), `opened_at` and `sealed_at`. RLS is on with no policy, and every privilege is revoked from `public`, `anon`, `authenticated` and `service_role`. The starting row is `live` without a key.
  - **The guard:** `centre_security.guard_deployment()` (security definer, fixed `search_path`), with a helper `centre_security.step_ok(jsonb)`. Two triggers, a row trigger before update or delete and a statement trigger before truncate, both **`ENABLE ALWAYS`**, so they also fire under `session_replication_role = replica`.
  - **Allowed transitions:**
    - enrol: `live`, no key → `live` with a key;
    - open: `live`, no key → `setup` with key, sheet digest and no step, only on an empty database;
    - progress: exactly one appended step;
    - seal: → `live` with zero or one new step (**note 6:** the last step and the seal in one update).
  - **Refused:** everything else, including delete, truncate, a change of id, key, sheet or opening time, a change or removal of a recorded step, two steps at once, and a step record alone once `live`. Every message starts with « centre mark: ».
  - **Emptiness check:** it counts `auth.users`, `profiles`, `students`, `groups`, `enrollments`, `charges`, `receipts`, and any receipt counter whose `last_value` is above 1. The refusal names every busy item.
  - **Post-conditions:** the starting mark, two triggers in state `A`, the rule, and no API privilege.
- `scripts/rollback/150_centre_deployment_mark_restore.sql`:
  - **Refuses** a partly present mark, a mark in `setup`, and a table carrying any other trigger.
  - **When nothing is left** of the mark, it is a no-op with a notice.
  - **Otherwise** it prints the mark, then drops the table and both functions.
  - **It keeps** the schema (147's) and `receipts_number_required` (Production had the rule before 150, from Batch E D1; the restore returns 149 plus the rule, as the contract requires). It leaves ledger row 150 in place, as earlier restores do.
- `supabase/manual/centre_mark_enrol.sql` — **note 4: one file holding both forms**, selected by `centre_mark.dry_run` (`on` = dry form, ends with `DRYRUN_OK centre mark enrolment key=home state=live` and rolls back; `off` = real form). The key parameter must be `home`: the file enrols English Hills only. Its handshake checks:
  - the ledger ceiling is 150 and row 150 is present;
  - the mark is exactly the starting row;
  - the guard has two ALWAYS triggers;
  - the rule is present.
  A second run is refused by the handshake.
- `scripts/test-centre-mark.sql` — a rollback-only CI suite (sql-and-concurrency shard), in five sections:
  - A: catalogue and privileges.
  - B: the rule, including an unnumbered insert with the numbering trigger off, refused in both modes.
  - C: the starting mark.
  - D: every refusal on the starting mark, including opening with a row in each of the eight counted items.
  - E: every path (enrol; open → progress → seal with the last step; seal without a step) and every refusal after each, run once with triggers on and once with `session_replication_role = replica`.
- `scripts/test-centre-mark-150-upgrade.mjs` — the 149 → 150 rehearsal (CI shard `upgrades-from-129-to-141`, after the 149 lane), in three parts:
  - **Repository scan.**
  - **Empty database (A1–A4).**
  - **Database with rows (B1–B4).**
  Its results are listed under Rehearsal below.
- **Wiring:**
  - `.github/workflows/verify.yml`: one step in the upgrade shard, and one line at the head of the rollback-only regression step.
  - `package.json`: `test:centre-mark-upgrade-local`.
- `scripts/test-anon-privileges.sql` gains section G:
  - no privilege for `public`, `anon`, `authenticated` or `service_role` on the schema, the table, its columns or either function;
  - `anon` and `authenticated` selects are refused.

### Deviations from the plan's text

1. **Schema reused.** `centre_security` already exists from migration 147 (identity helpers, no API privilege). 150 adds into it and does not create it. Its precondition checks that the schema is present and that the new objects are absent.
2. **The 147 restore is refused while the mark exists.** Its plain `drop schema centre_security` fails, because the mark depends on the schema. Restores run newest first, so this is the intended order. The rehearsal (A2) proves the refusal, with the catalogue unchanged.
3. **The 150 restore drops the mark as a whole** (table and both functions). The scan exempts that file by name; no other file may drop or alter the guard.
4. **The restore refuses `setup`:** a half-built centre is never silently reduced to 149.
5. **The guard stamps `opened_at` and `sealed_at` itself** (`now()`); the caller cannot choose them.
6. **Step record form:** exactly `{name, at, commit}`. The name is 1–40 characters of `[A-Za-z0-9_.-]`, `commit` is 40 lowercase hexadecimal characters, and `at` is a time.
7. **Counter item:** the emptiness check counts every receipt-number series whose `last_value` is above 1, whatever its prefix.
8. **Concurrency test:** a committed bare receipt cannot exist under a validated rule. Around each such insert the test drops the rule, then re-adds it `NOT VALID`; new unnumbered rows are still refused. It validates the rule again in its clean-up.
9. **Kit comparison:** a dump restored through `restore_all.sh` gives an explicit owner-only ACL back as `NULL`, which is equivalent. The kit picture normalises both with `acldefault`, and a separate check proves no API privilege after the restore. The kit itself is unchanged.
10. **Unchanged after checking:**
    - the policy-manifest and receptionist-classification fixtures: the mark adds no policy and no public function executable by `authenticated` (classification still 225 functions, 63 policies);
    - `scripts/lib/upgrade-ceiling.sql`: it reads the ceiling from the repository.
11. **Outside the manifest:**
    - `docs/ai/OWNER_DECISIONS.md` gains the item 4 approval line with D1–D15, which was missing, as the brief asked (placed after the « Each still needs » line, so that it does not touch the line #270 adds);
    - `package.json` gains one script line.
12. **Follow-up, not changed:** `supabase/manual/batch_e_d1_reverse.sql` (Batch E D1's reverse) drops `receipts_number_required` and nulls the EH-HIST numbers. After 150 that would remove a rule the migration now owns. It is outside the manifest; the owner should decide whether to retire it or mark it « before 150 only ». **Closed:** the owner chose « Retire it » (2026-12-24); the file was removed by #272 (merged 2026-12-25).

### Scan of finding 7, repeated

Inserts into `public.receipts` without `receipt_number` while the numbering trigger is off or triggers are off:

- **At the current ceiling, fixed:**
  - `scripts/test-finance-batch-e.sql` (historical-numbering block);
  - `scripts/test-finance-batch-e-concurrency.py` (bare receipts);
  - `scripts/test-enrollment-at-payment.sql` (historical receipts);
  - `scripts/test-enrollment-group-consistency.sql` (C5 setup).
- **Retired, comment added:** `scripts/generate-payment-tracking-sql.mjs`. It already exits at start, since Batch E.
- **Older ceilings, not affected:**
  - `scripts/fixtures/lists-149-synthetic-rows.sql` (loaded at 148);
  - `scripts/test-egc-upgrade.mjs` (119);
  - `scripts/test-enrollment-at-payment-upgrade.mjs` (126);
  - `scripts/test-receipt-settings-148-upgrade.mjs` (147 → 148).
- **Not affected, numbering trigger on:**
  - `test-desk-payments.sql`, `test-receipt-charge-payments.sql`;
  - the `test-premium-retirement-*` suites;
  - `test-receipt-prefix-concurrency.py`, `test-receipt-school-year-migration.sh`, `test-receipt-settings-148.sql`;
  - `rollback/125`.
- **Manual file:** `supabase/manual/batch_e_d1_reverse.sql` (deviation 12; since retired by #272).

### Changed assertions in existing tests

Each edit only supplies a receipt number, or lifts the rule for a sanctioned historical insert and puts it back. None removes or weakens an assertion. Each `main` version fails at 150, and each edited version passes locally.

| Test | Edit | `main` at 150 |
| --- | --- | --- |
| `test-finance-batch-e.sql` | drop the rule before the historical-numbering insert, re-add it after the sanctioned delete | fails, check violation at line 168 |
| `test-finance-batch-e-concurrency.py` | drop / re-add `NOT VALID` around each bare insert; validate in clean-up | fails on the first bare insert |
| `test-enrollment-at-payment.sql` | historical receipts get `EAP-TEST-HIST-0001…0006` | fails at line 473 |
| `test-enrollment-group-consistency.sql` | C5 receipt gets `EGC-TEST-HIST-0001` | « expected P0001 /C5…/, got 23514 » |
| `generate-payment-tracking-sql.mjs` | comment only | (retired) |
| `test-centre-identity.sql` (147) | **owner-approved changed expected value:** the count « eleven centre_security functions » becomes the exact list of thirteen names, the eleven of 147 plus `guard_deployment` and `step_ok` of 150. The owner's words (2026-12-24, as the coordinator recorded them): « Allow the change », in answer to « Allow this one test change, from 11 functions to 13? ». The checks that refuse every API role every function of the schema are unchanged. | « FAIL: eleven centre_security functions » (Verify run 51553567951, shard sql-and-concurrency) |

### Rehearsal (private local stack, synthetic data only)

Catalogue fingerprints are the entry count plus the first 16 hexadecimal characters of the SHA-256 of the sorted picture:

| Database | Catalogue |
| --- | --- |
| 149, empty | 2981 entries, `627f129e457cb2dc` |
| 150, empty | 2995 entries, `62557b0d18dd2070` (14 added = the manifest, 0 removed, 0 changed) |
| after the 150 restore | 2982 entries, `0d785bcc076e76c5` = 149 plus the rule |
| 149 with rows and Production's rule | 2982 entries, `0d785bcc076e76c5` |
| 150 with rows | 2995 entries, `62557b0d18dd2070`; public rows of 90 tables unchanged; the existing rule kept, same object |
| release kit, before dump / after `restore_all.sh` | 2931 `f5903c1b0080b4e2` / 2934 `7bce12410e27ec17`; 3 differences, all storage triggers of a database-only stack, none of 150 |

All of the following pass locally:

- **The repository scan (979 tracked files):** no statement disables the guard, re-enables it without ALWAYS, or replaces or drops it, apart from the 150 restore.
- **A1:** another definition, or a `NOT VALID` rule, stops 150 and changes nothing.
- **A2:** apply, then a second apply refused; the 147 restore refused.
- **A3:** restore, restore again (a no-op), re-apply, and a clean reset all give the same catalogue.
- **A4:** the restore refuses a mark in `setup`.
- **B1:** one unnumbered receipt stops 150 with « 1 receipt(s) without a number; nothing was changed ».
- **B2:** opening is refused with all eight busy items listed, and deletion is refused, with triggers on and with replica.
- **B3:** the enrolment's dry form, the refusal of another key, the real form (`home|live|0`), and the refused second run.
- **B4:** the kit restore, the proof, the same mark, the guard still ALWAYS and refusing.
- **The suites:**
  - `test-centre-mark.sql` on a fresh 150, both modes;
  - the four adjusted tests and `test-anon-privileges.sql`;
  - the receptionist classification;
  - the premium-retirement 112 → current lane, which now migrates through 150.
  - **the whole `sql-and-concurrency` shard**, after Verify found the `test-centre-identity.sql` count (which my first local runs had not included): every one of its 99 commands, in `verify.yml`'s order, on a fresh full private stack (seeded reset, PostgREST v16.3, ports and container remapped to the private stack in a scratch copy only), with the approved edit applied. All 99 passed (about 5 minutes in all); no other failure at 150.

### Plan index

The item 4 row of the [active plans index](README.md) is left as on `main`: its neighbouring row (item 3(d)) changes in #270, which merges first, and the two edits would conflict. The row is updated at the closeout of gate G1 (done with pull request 3, below).

### Not verified

- Production and the hosted platform: never touched.
- The enrolment file's documented transport (`supabase db query --linked`): run with `psql` locally only.
- The remaining shards are left to GitHub Verify on the exact head.
- The first real run of 150 (gate G1) and the enrolment of English Hills: not approved.

## Release record — migration 150 and gate G1

**RELEASED 2026-12-25: MIGRATION 150 APPLIED, #271 MERGED AND DEPLOYED, ENGLISH HILLS ENROLLED AS `home`.** Source: the coordinator's record ([SaaS ledger](../../ai/SAAS_LEDGER.md), 2026-12-25), written into the repository by the pull request 3 session, which had no Production access. Counts, fingerprints and times only.

- **Approval:** the owner approved gate G1 (« Approve the release », in answer to « Approve the release of the new-centre database mark? ») with the steps listed: repeat the checks, trial run, apply once and check, merge #271 and check the live application, enrol English Hills (trial, then real). No new backup (150 deletes and drops nothing; standing rule); the restore file was not approved and not used.
- **Pre-checks:** read-only, 8 of 8 PASS on 2026-12-24 (12:36Z), repeated 8 of 8 on 2026-12-25 15:34:39–15:34:48Z: ledger at 149, the preconditions of 150 met, the receipt rule as expected and validated, no receipt without a number.
- **Apply:** trial run `DRYRUN_OK`, then the real run sent once, `M150_COMMITTED`, 15:35:09–15:35:12Z. Post-checks PASS: ledger 001–150 with the file's text (MD5 `063735098171d20b8319be2afd74a7f0`); 13 catalogue entries added, none removed or changed; the receipt rule unchanged; no API privilege on the mark; the mark `live` without a key; receipt count and counter as before.
- **Merge and deployment:** #271 squash-merged as `14731ea` from reviewed head `cb58bdfad242aeaa08fc261eda42aea2b05a7f0d` (main's tree equals that head merged on `02e355e`); GitHub `Production` deployment `8845905088` `success` 15:39:32Z; live application probed: normal.
- **Enrolment:** trial `DRYRUN_OK` 15:40:21Z, the real form sent once 15:40:31Z: the mark `home`, `live`, one row. After-checks PASS: ledger 150, catalogue unchanged since the apply, receipts unchanged, no API privilege.
- **Evidence:** in the private release kit outside the repository; the coordinator verified its checksums (105 of 105 after the apply, 133 of 133 after the enrolment).
- **Open after G1:** none for 150. The old undo script of Batch E D1 was retired by #272 (deviation 12 above).

## Implementation record — pull request 2 (release tools, `centres status`, `centres update`)

**State:** implemented on branch `claude/feat-centres-tools-7bc474`, rebased on `origin/main` `2aec18bb8779d587963ced8f3cbc552149b18bfe`, which contains pull request 1 (#271, merged), #270 and #272. Pull request #273; independent review round 1 (CHANGES REQUIRED, one blocking and four important findings, at `ccf254ed`) is answered below. Migration 150 is applied on Production (the coordinator's information; not checked by this session, which has no Production access). The enrolment of the home centre is in progress and not yet confirmed. The temporary commit with #271's content was dropped at the rebase; the tools' files are unchanged by it. Not merged or released. Nothing was run against a hosted project: no Production access, no hosted project of any kind, no real token, reference, address, key or centre name in any file.

### What was built

- **`scripts/centres/digests/01_schemas.sql` … `09_default_acl.sql`** — nine read-only catalogue digests. Each file's first statement is `set transaction read only;`, its second `set local search_path = pg_catalog, pg_temp;` (round 1, B1: the names the catalogue functions print no longer depend on the session's path); each prints one JSON line: name, the path it ran under, count, MD5 of the sorted `key=definition` lines, and the keys. `status` refuses a digest read under another path (`digest-path`); the wrapper sets the same path around its embedded queries and puts the transaction's own path back after them. They cover the application schemas: every schema except `pg_*` and the platform's own (`auth`, `storage`, `extensions`, `realtime`, `vault`, `cron`, `net`, `supabase_migrations` and the others listed in each file); extension members are left out. What each covers (round 1 widened all but `constraints`, `policies` and `default_acl`):
  - **schemas:** owner, privileges, the publications that take the whole schema; and each type of the schema (enum labels in order; a domain's base type, not-null, default and collation; a composite's attributes; a range's subtype, collation, operator class and functions). Domain constraints are in `constraints`.
  - **functions:** the full arguments (names, modes, **defaults**), result, body (source, **SQL-standard body**, object file), owner, privileges, security mode, settings, volatility, **parallel safety**, leak-proofness, strictness, cost, rows, support function, language, kind; an aggregate's functions, state type and initial values.
  - **relations:** kind, owner, privileges, row security on and forced, persistence, **options** (`security_invoker`, `security_barrier`, `check_option`, storage parameters: the record said « options » before round 1, and they were not read), replica identity, parents, partition key and bound, the publications holding it (column list, row filter), a view's definition, a **sequence's parameters** (type, start, increment, bounds, cache, cycle) and owning column, never its current value, a foreign table's server and options.
  - **columns:** type, not-null, default or generation expression, privileges, identity, generation, collation, column options.
  - **constraints:** kind, full definition (actions, `NO INHERIT`), validated, deferrable, initially deferred.
  - **indexes:** full definition (method, columns, expressions, predicate, storage options), valid, replica identity.
  - **policies:** command, permissive, roles, both expressions, on application tables **and `storage` tables**.
  - **triggers:** definition and enabled state, application triggers on platform tables included; rules (not a view's own select rule); event triggers whose function is the application's.
  - **default_acl:** default privileges, global or for an application schema.
  - **Not covered**, said in the guide too: extensions and their versions (the platform's; they differ between a local and a hosted build), publication definitions themselves (only which application tables and schemas they hold), roles, role memberships and role- or database-level settings (cluster-wide, the platform's), operators, casts, collations, text-search configurations, foreign servers, statistics objects, comments, sequence current values and table data. Scheduled jobs are compared separately.
- **`scripts/centres/make-wrapper.mjs`** — the generator of the guarded wrapper pair (dry run and apply) from one migration of the repository, with `{{CENTRE_KEY}}` as the one per-centre value. Sections: `begin`, `lock_timeout` 5 s, a `statement_timeout`; the handshake `R2_PRE_MARK` (the mark names the centre, `live`; `setup` only with `--expect setup`, for pull request 3); `R2_PRE_LEDGER` (count and maximum), `R2_PRE_LEDGER_ROWS` (every version and name), `R2_PRE_LEDGER_MD5` (the previous row holds its whole file), `R2_PRE_ABSENT` (the schemas, relations and functions the post-image adds are absent), nine `R2_PRE_DIGEST`; the body verbatim without its own `begin`/`commit`; the ledger row `statements = array[<file text>]` with `created_by` copied from the previous row where the ledger has that column; `R2_POST_LEDGER`, `R2_POST_MD5`, `R2_POST_CREATED_BY`, `R2_POST_MARK`, nine `R2_POST_DIGEST`; the release's probes (they must raise `R2_POST_*` and hold no transaction statement); `DRYRUN_OK all <v> guards passed; centre=<key>` and `rollback`, or `commit`. A manifest records the migration's MD5 and git blob, the previous ceiling and the pair's SHA-256; reading a pair back refuses files that differ from it.
- **`scripts/centres/lib/register.mjs`, `lib/state.mjs`** and **`schema/register.schema.json`, `state.schema.json`, `register.example.json`** — the register (one home, one demonstration, keys and references unique, a local stack never with a hosting project or address) and the state records (fingerprints, digests, jobs, function, Auth templates' fingerprint, setting names; never a value), both only in a folder outside any git checkout with modes `600`/`700`; atomic writes. The example uses synthetic values only.
- **`scripts/centres/lib/target.mjs`** — the target guard: `local:<stack>` and 20-letter references never overlap; a local stack must be named by the session (`HILLS_LOCAL_STACK`, several separated by commas), found by its `project_id` in the checkout or in `CENTRES_LOCAL_ROOTS`, and pass the existing local stack guard; the pinned CLI `2.121.0`; the token's reach, with review note 3's wording for `centres update`; the mark; the register line; the typed key.
- **`scripts/centres/lib/transport.mjs`** — database (local: `psql` on the stack's own port after the guard, reads in one read-only transaction; hosted: `supabase db query --linked --project-ref <ref> --output-format json -f <file>` from an empty folder, with the pinned CLI and the token from the environment); platform (reads of the project list, the function and the Auth settings, cut down at once to what is compared; the one write, U9's deployment with `--no-verify-jwt`); hosting (**`GET` only**: any other method is refused at run time, and the source is scanned); web (anonymous `GET`, no redirect followed, selected headers only).
- **`scripts/centres/status.mjs`** — `centres status` (per centre: mark, ledger against the repository and the state record, nine digests against a clean build, jobs, and for a hosted centre the platform, hosting and web checks), `baseline` (the first state record of a centre without drift) and `digests` (the reference file of a local clean build). Exit 0, 3 (refused), 4 (drift).
- **`scripts/centres/update.mjs`** — `centres update` with one approval file: `check` (U0, U1), `rehearse` (U3), `apply` (U0–U2 again, the rehearsal record, then U4–U6 per centre: mark, dry run, typed key, apply, the clean build after, state record; stop at the first failure with « upgraded / not touched »; exit 5), `verify` (U7), `after-merge` (U8, reads), `function` (U9), and `source` (the function's reviewed source, for the approval). Every `live` centre must be named. Round 1 added: « correct and continue » (`upgraded` in the approval, I3), the backup record of each folder (I4), the reviewed source of the function (I2), the pre-check's first statement, and one list of the projects the token must reach for every command.
- **`scripts/centres/README.md`** — the guide page: files, the private folder, **the credentials of each command** (review note 3), the source and the stop rule for scoped tokens (review note 5), the steps, the two routes after a failure, the backup records, the function's reviewed source, what the digests cover and do not, exit codes, the tests, and what is not proven on a hosted project. The credentials table is checked against `COMMAND_CREDENTIALS` in `status.mjs` (I1).
- **Tests:** `scripts/test-centres-tools.mjs` (no database, no network; in Verify's app job) and `scripts/test-centres-update-local.mjs` (three private stacks; local only, see below).
- **Wiring:** `package.json` gains `test:centres-tools` and `test:centres-update-local` (placed away from the lines #270 and #271 change); `.github/workflows/verify.yml` gains one app-job step, `npm run test:centres-tools`, after the Auth templates step, and one step near the end of the `sql-and-concurrency` shard (before its last step, which must stay last), `npm run test:centres-update-local` with the test starting its own three database-only stacks (away from the upgrade, rollback-only and browser steps that #270 and #271 change). No job, shard name or `required` contract changed; `scripts/ci/test_verify.py` passes unchanged.

### Acceptance line 2, test by test

| Acceptance item | Test |
| --- | --- |
| Nine digests of two stacks from the same ceiling are equal | `test-centres-update-local` L1 (all nine compared, count and MD5) |
| … and differ after a change of any attribute that changes behaviour (round 1) | L1: inside rolled-back transactions, one MD5 changes, in the digest that covers it and no other, for a view option (`security_invoker` off), a policy expression, a trigger's enabled state, a column default, a sequence parameter, an argument default, parallel safety, an SQL-standard body, an enum label and a rule; the same MD5s under another session search path (file and embedded forms), while the bare queries under that path differ; a read under another path refused (`digest-path`) |
| … and differ after a hand-made change, which `centres status` reports | L1 (one hand-made function: only the functions digest differs, the object is named); L4 (`status` exit 4, « DRIFT home: digest functions differs from the clean build … 1 added (…centres_hand_made…) ») |
| The generated wrapper for a past migration equals WORKFLOWS statement by statement | `test-centres-tools` T5 (migration 150: begin, `lock_timeout`, `statement_timeout`; handshake; ledger count, maximum, rows, previous MD5, absent objects, nine digests; verbatim body; ledger row; post-checks; probes; `DRYRUN_OK` and `rollback` / `commit`; the two files equal up to the ending; only the key differs between centres; WORKFLOWS still holds each phrase); run for real in L2, L6 and L7 |
| The four `centres update` scenarios | L6 then L6b: the first centre applied, the run stopped at the second, then « correct and continue » applies the other two; L5 the second centre fails its pre-check, nothing changed anywhere; L6 the second centre fails at the apply (the first upgraded, the second unchanged at 150, the third untouched, exit 5 with « upgraded: demo; not touched: c01 »); L7 second apply refused by U0 and by the wrapper's own `R2_PRE_LEDGER`; L4 a centre changed by hand, reported as drift, the run refused |
| A register inside a git checkout is refused | T1; L3 (also an approval and a digests file inside a git checkout, and an approval readable by others) |
| A local name cannot reach a remote and the reverse | T3 (parse and resolve both ways, the platform refuses a local reference); L3 (a stack the session did not name); L2 (a rehearsal or reference on a hosted name refused) |
| `platform-target-u9` records no platform request when the mark, the register line or the token's reach does not match | L8: the function's source not the approved one (a changed byte, an extra file, another fingerprint, an unknown commit) → none; mark of another key → none; the mark changing between the two reads → the reach and version reads only, no deployment; mark in `setup` → none; register line `suspended` → none; token reaching another project → only the reach read itself (`GET /v1/projects`), no other request; wrong typed key → no deployment; mark of another key at the second centre → the first deployed, the second received nothing, exit 5; local stacks have no platform |
| The hosting transport contains read requests only | T4 (any non-`GET` refused at run time; source scan); L9 (every recorded hosting request was `GET`) |
| Every refusal has a test | T1–T7 and L2, L3, L8, L9 (each refusal code asserted by name) |

### Deviations from the plan's text

1. **The ninth digest is default privileges.** WORKFLOWS names eight areas (functions, relations, columns, constraints, policies, triggers, indexes, schemas); its privilege snapshot adds default privileges, which become the ninth digest.
2. **Scope of the digests:** application schemas, plus the `storage` policies and the triggers whose function lives in an application schema. Platform schemas differ between a local and a hosted project by the platform's own version (stop condition 2 refers to them); they are left out.
3. **The ledger is compared with the repository by version and name, not by text** (kept by the coordinator, 2026-12-24). **Accepted by the owner on 2026-12-25:** « Accept all three », in answer to « Accept these three differences from the plan? » (deviations 3, 5 and 8, relayed by the coordinator). The owner was told: the ledger is compared between centres by version and name, not by text; each centre's text is still checked against its own state record; the first record has nothing to be compared with. A row applied by the CLI holds the file split into statements (a one-statement file gives a one-part row that is not the file's text), so « one part » does not mean « whole file ». The text is checked where it matters: every row's fingerprint against the state record, and the wrapper's `R2_PRE_LEDGER_MD5` on the previous row. `status` reports how many rows hold their whole file. **The first baseline takes the ledger rows' text on trust:** a centre's first state record stores the fingerprints of the rows its ledger holds at that moment, and nothing then compares those texts with the repository's files. What limits that: `baseline` refuses a centre with any drift, so the mark, every row's version and name against the repository, and the nine digests against a clean build (the schema itself, whatever the ledger's text says) are proved at that moment; from then on any change of a row's text is drift against the state record; before each release the wrapper's `R2_PRE_LEDGER_MD5` compares the previous row's whole text with the repository's file, and every row a wrapper writes holds its whole file (`R2_POST_MD5`), so the trusted part shrinks with each release. A centre **without a state record** is reported as drift, « no state record for this centre: its ledger rows' text, jobs and settings were NOT compared (not a pass; take its baseline first) », never as a pass, and `centres update` refuses to start (L3, T2).
4. **`created_by`:** a ledger built by the local CLI has no `created_by` column (only `version`, `statements`, `name`); the hosted one has it. The wrapper inserts the row without it, then copies `created_by` from the previous row, and `R2_POST_CREATED_BY` checks it, only when the column exists. L2 adds the column to the rehearsal stack and proves the copy.
5. **U2 verifies, it does not take the backups.** **Accepted by the owner on 2026-12-25:** « Accept all three », in answer to « Accept these three differences from the plan? » (deviations 3, 5 and 8, relayed by the coordinator). The owner was told: backups are taken with the existing kit procedure, and the tool refuses to continue without them; proof of the right centre, the date and a tested restore was requested (the round-1 correction I4 below, part of what was accepted). The approval names the backup folders (`export`: one folder; `full`: one per centre holding real data, the demonstration centre may have none) and `max_age_hours` (1–720; the plan sets no limit). The script checks that each folder is private and that its files match its `SHA256SUMS`, and since round 1 (I4) it ties each folder to its centre: the release kit's folders do not record which centre, when, or the restore proof, so each folder carries `BACKUP.json` beside `SHA256SUMS`, written and signed off by the operator (`kind`, `centre`, `supabase_ref`, `ceiling`, `taken_at`, `restore_proved`, `sums_sha256`, `signed_off_by`). U2 refuses a missing or malformed record, a record for another centre or project or another clean build, a record that vouches for another `SHA256SUMS`, a date in the future or beyond the limit, a full dump whose restore is not recorded as proved after it was taken, and one folder named for two centres. An upgraded centre in a continuation needs none (nothing is written to it). Taking the dumps and proving the restore stay the release kit's work; the kit's files are not changed. The record is the operator's statement, not a proof the script can make itself.
6. **U3 is its own command** (`rehearse --stack local:<s>`), writing a rehearsal record keyed by the wrapper pair's SHA-256; `apply` refuses a pair never rehearsed. The rehearsal stack must not be a centre of the register.
7. **The approval must name every `live` centre** (the merge waits for all, release rule 1), and a centre being set up is reported as « left aside ».
8. **Order of U9's target check** (kept by the coordinator, 2026-12-24, as a named deviation). **Accepted by the owner on 2026-12-25:** « Accept all three », in answer to « Accept these three differences from the plan? » (deviations 3, 5 and 8, relayed by the coordinator). The owner was told: U9 runs all the same checks, with the centre's identity (register line, then mark) before the token's reach. The check: the register line, then the mark through the centre's own reference, then the token's reach, the version read, the mark again immediately before, the typed key. The plan lists the reach before the register line and the mark; checking those two first means a mismatch there sends no platform request at all. For the token's reach the reach read is itself a request; the test proves it is the only one. Round 1: a test where the mark changes between the two reads (no deployment), and one list of the projects the token must reach, the same for `function` and every other command (the named centres that have a platform).
9. **Refusal wording (review note 3):** « the token reaches a project that is not one of the centres named in the approval (N such project(s)) ».
10. **Hosting expectations are written in `status.mjs`** (the five required setting names, no `CRM_*`/`ONLINE_*`, Production only, no preview deployment, branch `main`, a rule that stops other branches) until pull request 3's reference settings exist.
11. **Several local stacks:** `HILLS_LOCAL_STACK` accepts a comma list and `CENTRES_LOCAL_ROOTS` names their folders; each stack still goes through the unchanged local stack guard.
12. **In the local test:** the tools run from a scratch copy of the repository to which a synthetic migration 151 is added (a table, a function, and a check on `app_config` that a row can violate); ledger row 150 is rewritten to the wrapper's form (as Production has it after gate G1); the post-image is read from 151 applied inside a transaction on a clean stack and rolled back; the apply failure at the second centre is produced by a row that arrives between its dry run and its apply (at the typed key).
13. **Found and fixed during the local test:** the wrapper's PL/pgSQL variable `v` collided with the digests' column `v` (« column reference "v" is ambiguous »); the variable is now `v_digest`. The unit test could not see it; the three-stack test did. The same generator writes the pair for any migration, so this mattered before any hosted use.
14. **The three-stack test runs in Verify** (coordinator, 2026-12-24): a seventh job was not possible without changing the pinned job list that `test_verify.py` checks, so it is one step in the `sql-and-concurrency` shard (6.3 minutes in a recent run; the longest shard took 24). The test starts its own three database-only stacks (`CENTRES_TEST_START_STACKS`, project ids `ncscia`–`ncscic`, ports 253xx–255xx below Linux's ephemeral range, `supabase/templates` copied because the config names them) and stops and removes them at the end; the shared stack is not touched. It can only be proven once the pull request is open; Verify uses CLI 2.116.0, the local runs 2.121.0.
15. **The local test follows the repository's ceiling:** the synthetic migration is the ceiling plus one (151 while the ceiling is 150), so a real 151 does not break it.
16. **Still nine digests** (round 1): types, rules and event triggers are folded into `schemas` and `triggers` rather than added as a tenth digest, so the plan's and WORKFLOWS' count holds.
17. **« Correct and continue » is an approval field, `upgraded`** (round 1, I3): the plan names the route and gives it its own approval; the field, the read-only proof and the refusals are this pull request's design. In the local test it replaces rebuilding the demonstration stack: after L6, L6b continues, and L7 checks the fleet after the continuation (verify, status, the second apply refused). The three centres are therefore never applied together in one run any more; each is applied once, the first in L6 and the other two in L6b.
18. **The function's reviewed source** (round 1, I2): the approval's `function` names `commit` and `source_sha256`; `update.mjs source --slug` prints them. The fingerprint covers the function's folder on disk, the files of `supabase/functions` it imports by a relative path, an import map or Deno file of `supabase/functions`, and the function's section of `supabase/config.toml`; an import outside `supabase/functions` is refused (the deployment's input would not be known).
19. **The pre-check's read-only statement must be the first** (round 1): line comments and blank lines aside; a block comment before it, or a second statement on its line, is refused.

### Changed assertions in existing tests

None. No test that exists on `main` was changed. Within this pull request's own new tests, round 1 changed: T6 (three statements per digest file instead of two: the fixed search path), T7 (`--slug`, and the read-only git flags of the source check, in the list of `update.mjs`'s options), L3 (backup cases with `max_age_hours`; « a client without its backup » is now « a centre with data without its backup »), L6–L7 (the continuation in place of rebuilding the demonstration stack; one typed key per centre written to). `test-local-stack-guard.mjs` (unchanged) required that the new tests carry no literal of the shared stack's port and reset only through `resetLocalDatabase`; the new tests were written that way.

### Local runs (private stacks, synthetic data only)

Three database-only stacks of this session (own `project_id`s and ports, folders outside the checkout), each built from migrations 001–150.

- Digests at 150, equal on two stacks (round 1 form): schemas 13 / `546ae8c5…` (no type of its own in the application schemas yet), functions 677 / `d0d09382…`, relations 101 / `feeaefa9…`, columns 1189 / `6a597edf…`, constraints 858 / `efc4ba23…`, indexes 289 / `5f46405f…`, policies 133 / `3197d959…`, triggers 178 / `a05f32b3…`, default privileges 6 / `5bdfcddc…`. After 151: functions 678 / `c7597ef2…`, relations 103. (Before round 1: functions 677 / `24ad9e09…`; the MD5s changed with the coverage and the fixed path, the counts did not.)
- Ledger row 151 after the apply: one part, MD5 = the file's (`e1b89b0c…`), `created_by` copied where the column exists.
- U9 recorder, happy path: per centre `list`, `version`, `DEPLOY`, `version`; version 20 → 21 recorded in each state record.
- No marker value, token or key in any state or rehearsal file or in the output.

### What was run, exactly

Round 1, on `origin/main` `2aec18bb`:

- `node scripts/test-centres-tools.mjs` — PASS (T1–T11).
- `CENTRES_TEST_START_STACKS=ncsci HILLS_LOCAL_STACK=ncscia,ncscib,ncscic npm run test:centres-update-local` — PASS (L1–L9 with L6b, and the secret scan: 11 parts), 228 s; the log ends with the three `supabase stop --no-backup` lines and « no container or volume of theirs is left ».
- `python3 scripts/ci/test_verify.py` — OK (15 tests, unchanged); `npm test` — PASS.

Before round 1:

- `node scripts/test-centres-tools.mjs` — PASS (T1–T8, at the time).
- `CENTRES_TEST_ROOTS=… HILLS_LOCAL_STACK=… npm run test:centres-update-local` — PASS (L1–L9 and the secret scan, 10 parts), 152 s.
- `CENTRES_TEST_START_STACKS=ncsci HILLS_LOCAL_STACK=ncscia,ncscib,ncscic npm run test:centres-update-local` (the Verify form, stacks started and removed by the test) — PASS, 215 s; no container or volume left.
- **On the new main `14731ea2`** (after the rebase): the Verify form of the three-stack test — PASS, 220 s, no container left; `test-centres-tools`, `scripts/ci/test_verify.py`, `npm test`, lint (one existing warning) and build — PASS. The wrapper's fingerprint differs on every generation by design (its file dollar-quote tag is random), so it is not a fixed value.
- `python3 scripts/ci/test_verify.py` — OK (15 tests); `node scripts/test-local-stack-guard.mjs` and `node scripts/test-script-portability.mjs` — PASS.
- `npm test` — PASS (includes `test-script-portability` and `test-local-stack-guard`).
- `npm run test:middleware` — PASS (16294 checks).
- `npm run build` with the app job's environment (placeholders, empty Sentry values) — PASS.
- `npm run lint` in a plain clone of the branch (a worktree inside the main checkout picks up the parent's ESLint configuration) — PASS, one existing warning in `src/`.

### Independent review, round 1 (at `ccf254ed`, CHANGES REQUIRED): corrections

Each finding was checked against the code first; all five and the smaller points were found right. The owner accepted deviations 3, 5 and 8 on 2026-12-25: « Accept all three », in answer to « Accept these three differences from the plan? »; that covers those three only. Deviations 16–19 were added in this round to carry out the corrections and have not been put to the owner.

| Finding | Correction | Test |
| --- | --- | --- |
| **B1** the digests miss real drift: no relation options (a view's `security_invoker`), no argument defaults or parallel safety, no sequence parameters; the triggers MD5 depended on the session's search path | `relations` gains options, replica identity, parents, partitioning, publications, sequence parameters and owning column, foreign-table options; `functions` the full arguments with defaults, parallel safety, leak-proofness, cost, rows, support, the SQL-standard body, object file, aggregate details; `schemas` types (enum, domain, composite, range) and schema publications; `columns` column options; `indexes` validity and replica identity; `triggers` rules and event triggers. Every file fixes `search_path = pg_catalog, pg_temp` for its transaction (second statement) and reports the path; `status` refuses another path; the wrapper sets it around its embedded queries and restores the transaction's own. What is not covered is listed in the record and the guide | L1: one MD5 changes, in the right digest only, for a view option, a policy, a trigger's enabled state, a column default, a sequence parameter, an argument default, parallel safety, an SQL body, an enum label, a rule (rolled back); equal MD5s under another session path, file and embedded forms; bare queries under that path differ; `digest-path` refusal. T6: the opening statements and the path field |
| **I1** the guide's credentials table was wrong: `check`, `apply`, `verify` and `function` need `CENTRES_HOSTING_TOKEN_<KEY>` | The table now says, per command, « required and read » or « required, not read » (`function`); the same list is `COMMAND_CREDENTIALS` in `status.mjs` | T9: the table parsed and compared with `COMMAND_CREDENTIALS`; a hosted centre without its hosting token refused (`token-missing`), with it accepted |
| **I2** U9 deployed whatever was in the checkout | The approval's `function` names `commit` and `source_sha256`; `function` refuses before any platform call if the source's files are changed, untracked or ignored (`function-source-dirty`), if the fingerprint differs (`function-source`), or if the commit is unknown or holds another source (`function-commit`); `update.mjs source --slug` prints the values | T10 (a scratch repository: right source; a changed byte uncommitted, committed, in a shared import; an extra untracked or ignored file; the wrong and an unknown commit; the config section counted, other sections not; an import outside the functions refused); L8 (changed byte, extra file, other fingerprint, unknown commit: no platform request) |
| **I3** no way to continue after a partial failure | `upgraded` in a new approval: each named centre is proved read-only (new ceiling, the approved text in its ledger row, the clean build after, the mark, a state record of this release that agrees) and skipped, never written to; every other centre must be at the previous ceiling; another text received → `continue-text-differs`; every centre named → nothing to apply. The guide explains both routes | L6b (replaces rebuilding the demonstration stack): the old approval stops (demo ahead); naming a centre still behind stops; a state record of another step stops; another text refused; an unknown centre refused; the continuation applies home and c01, demo unchanged and its state record untouched; L7 then verify, status, second apply refused, all-upgraded refused |
| **I4** deviation 5: tie each backup to its centre | `BACKUP.json` beside `SHA256SUMS`, written and signed off by the operator (the kit is not changed); `max_age_hours` in the approval; refusals for a missing or stale record, another centre, project or clean build, a date in the future or too old, no restore proof after the dump, one folder for two centres. Deviation 3 now says what the first baseline takes on trust and what limits it. Deviations 3, 5 and 8 were accepted by the owner on 2026-12-25 (« Accept all three »); the acceptance covers these three only, I4 included in 5 | T11 (every refusal by name; an upgraded centre needs no backup); L3 (a centre with data without a backup, the export given as a full backup, an age limit of 0) |
| Smaller: the mark changing between U9's two reads | — (the code already stopped; now tested) | L8: no deployment, only the reach and version reads |
| Smaller: the pre-check's `set transaction read only;` anywhere in the file | It must be the first statement (comments and blank lines aside) | T11; L3 (read-only on the second line refused) |
| Smaller: `function`'s allowed projects differed from `assertApprovalReach`'s | One list for both: the named centres that have a platform | L8 (its expectations unchanged) |
| Smaller: print the removal of the three stacks and check none is left | The test prints each `supabase stop --no-backup` and checks that no container or volume of the three is left (exit 1 otherwise) | the Verify and local logs |

Shared files changed in round 1 that pull request 3 builds on: `scripts/centres/digests/01_schemas.sql` … `09_default_acl.sql` (all nine) and, under `scripts/centres/lib/`, none. `status.mjs` (`DIGEST_PATH`, `digestSelects`, `COMMAND_CREDENTIALS`, the path check), `make-wrapper.mjs` (the path around the digests) and `update.mjs` changed too.

### Not verified

- **Anything hosted:** the output form of `supabase db query --linked --output-format json`, the platform's and the hosting's paths and answers, scoped Supabase tokens with the pinned CLI, and hosted digests against a clean local build. All are built from the suppliers' documentation and tested with recorded answers; their first use is a gate with its own approval.
- The widened digests on a hosted project: an attribute the platform sets there (an option, a publication, a replica identity) would show as a difference from a clean local build; that is stop condition 2's gate, not tested here.
- `BACKUP.json` is this tool's format, written by hand by the operator; nothing in the release kit writes it yet, and the script cannot check the statement « restore proved » beyond its form and dates.
- The function's deployment input is taken from the CLI's documented behaviour (it bundles the function's folder and what it imports); the CLI's own bundling is not inspected.
- The other database shards are left to Verify on the exact head.
- `centres update after-merge` was exercised only through its refusals (it needs a hosting project).

## Implementation record — pull request 3 (`centres new`, `centres repair`, the readiness proof)

**State:** implemented on branch `claude/feat-centres-new-7ba166`, rebased on `origin/main` `d1230080766aa0202a85a0ea146c7055d531ef20` (pull request 2 merged as #273); the temporary first commit that held pull request 2's earlier tree is dropped, and a diff against `main` shows only this pull request's files (no file of pull request 2 or of `main` reverted). Started before pull request 2's review with the owner's approval. Draft pull request; not reviewed, merged or released. Nothing was run against a hosted project; no real token, reference, address, key, person or centre name is in any file; no e-mail was sent. Pull request 2's files are edited for one change only, the owner-approved fix of deviation 12 (`update.mjs`, `status.mjs`'s credentials list, `test-centres-update-local.mjs`, `README.md`).

### What was built

- **`scripts/centres/reference-settings.json`** — the reference the steps write and the proof compares: API settings, Auth settings (return paths, sign-up off, no automatic confirmation, `smtp_max_frequency` 60, hourly e-mail limit 30), the function (`sendReceiptEmail`, JWT check off, secret `FUNCTION_AUTH_TOKEN`, 32-byte token), the two vault names, the hosting expectations (five required settings for Production only, `CRM_`/`ONLINE_` forbidden, branch `main`), the eight module switches (CRM never on in version 1), the scheduled jobs (intake unscheduled; the two other CRM jobs inactive), the two online programmes, the CRM policy offsets, R13's seven old settings with `removable: true` since #270 is released (it was `false`, with the reason, until the rebase), and the proof's pages and headers.
- **`scripts/centres/schema/sheet.schema.json`, `sheet.example.json`** — the centre sheet (synthetic example: centre `c03`, prefix `CX`, three programmes with their levels, two age bands, two terms, opening hours, five modules, `online: false`, logo `logo.jpg` beside the sheet).
- **`scripts/centres/steps/`** — `sheet.mjs` (loading and every sheet refusal: form, centre, online, home prefix, home seed value, system line, duplicate, default programme, current term, hours, logo by SHA-256, type and size), `sql.mjs` (the SQL builders: blank precondition, handshake, build file, opening, operator settings, step record, vault, handover, the proof's cancelled transaction, seal; every file ends with `DRYRUN_OK <label>; centre=<key>` and `rollback`, or `commit`; step times are always an exact UTC timestamp, never a word such as `now`), `database.mjs` (mark and ledger reads, the build N2 with its resumption, the one transport that carries a secret: psql standard input locally, the body of one HTTPS request to the platform's query interface for a hosted project), `platform.mjs` (Auth and API request bodies, the Auth templates rendered by `scripts/render-auth-templates.mjs` called unchanged, the platform transport, the target check of a platform write, the read-back), `hosting.mjs` (`check-hosting`, the technical address, the wait for the centre's name, whole-domain cookies).
- **`scripts/centres/new.mjs`** — `centres new <command> <centre>`: `check` (N1), `build` (N2), `open` (N3), `operator` (N4), `platform` (N5), `email` (N6), `function` (N7), `hosting` (N8), `account` (N9), `handover` and `served` (N10), `address` (N11), `proof` (N12), `seal` (N13), `handed-over` (N14), `next`, and `catch-up` (review note 1). Every database write: register line and fleet ceiling, mark read, the handshake inside the file, dry form, typed key, real form only after its dry form passed in this run. Every platform write: the target check, then the read-back.
- **`scripts/centres/proof.mjs`** — the readiness proof: one read of the facts (the vault compared inside SQL, never shown), a named check for each of R1–R16, the cancelled transaction (review note 2; counter, rows, activity log and e-mail queue compared before and after), the web checks (sign-in page with the centre's name, logo, protected page, security headers, no whole-domain cookie, the CRM schedulers answer « module off »), the hosting checks, and the line « NOT PROVEN (risk 7) » for the e-mail keys and the access e-mail.
- **`scripts/centres/repair.mjs`** — `centres repair <centre> --approval <file>`: a sealed centre at the fleet's ceiling, under an approval naming the centre (`live`) and the function's reviewed source (deviation 13); on a hosted project the platform settings again (templates from the identity in the centre's database), the function, a new call token, read back; then the two vault entries under the `live` handshake, dry then real; R16 checked; state record step `repair`.
- **Tests:** `scripts/test-centres-new-local.mjs` (two private stacks, recorded platform, hosting and web fakes), `scripts/test-centres-secrets.mjs`, `scripts/test-centres-new-browser.mjs` (full private stack, built app, Chromium).
- **Wiring:** `package.json` gains `test:centres-new-local` (the local test and the secrets test, on stacks given by the caller) and `test:centres-new-browser`, next to pull request 2's entries and away from the lines #270 and #271 change. `.github/workflows/verify.yml` gains one step at the end of the `upgrades-from-097-to-105` shard (coordinator, 2026-12-24): `node scripts/test-centres-new-local.mjs` with `CENTRES_TEST_START_STACKS=ncsnew`, the test starting its own two database-only stacks (`ncsnews`, empty migrations folder, ports 256xx; `ncsnewr`, the clean build, ports 257xx; `supabase/templates` copied because the config names them), running `test-centres-secrets.mjs` on them, then stopping and removing them; the shared stack is not touched. That shard took 10–12 minutes in recent pull-request runs (`sql-and-concurrency` 6–7 minutes before pull request 2 adds about 4; the longest shard 21–25); the step adds about 5 minutes. No job, shard name, `scripts/ci/test_verify.py` or `required` contract changed; `test_verify.py` passes unchanged. **Proven in Verify on the pull request: run 51859550707 at `947e9004070f70eb51d4bfbeb6bf0da703b863d1`, the shard green (14 minutes).**

### Acceptance line 3, test by test

| Acceptance item | Test |
| --- | --- |
| Build equivalence holds | `build-equivalence` (ledger equals the repository file by file, nine digests equal a CLI build), `blank-second-run` |
| `platform-target-n5`, `-n7`, `-repair` record no platform request on a wrong mark, register line or reach | `platform-target-n5`, `platform-target-n7`, `platform-target-repair` (mark of another key, register line in another state, token reaching a second project, mark state checked immediately before, wrong typed key: no write recorded) |
| The proof's cancelled transaction is refused on a sealed stack and sends no e-mail call | `proof-refused-on-sealed` (no row, no activity-log entry, no queued call) |
| Every `blank-*` case | `blank-account`, `blank-ledger-foreign`, `blank-ledger-missing`, `blank-ledger-text`, `blank-cli-built`, `blank-killed`, `blank-second-run`, `blank-resume-digests` |
| `check-hosting` refuses a setting outside Production and a preview deployment | `check-hosting:outside-production`, `check-hosting:preview` (and `:reach`, `:forbidden`, `:missing`, `:branch`, `:ignore-rule`, `:deployment`, `check-hosting-pure`) |
| `centres repair` on a sealed local stack changes the two vault entries and nothing else; refused in `setup` or with another key | `repair-vault-only` (every table's MD5 compared; only the token entry differs, the address is the same value), `repair-refused-setup`, `platform-target-repair` (another key), `repair-platform` |
| The proof fails on a whole-domain cookie | `proof-cookie-domain` |
| A synthetic centre from the example sheet to a passing proof | `whole-centre` (recorded platform: all thirteen steps); the browser test's set-up (local steps, full stack) |
| Killing after each step and restarting gives the same end state | `interruption` (killed at each step's typed key, then re-run twice; end state equals Flow A: settings, lists, switches, policy, counter, vault address, ledger, digests, jobs, mark), `interrupt-n7-after-platform`, `blank-killed`, seal killed between the database and the register line |
| Every refusal listed for `centres new` | 82 refusal codes are raised by the new scripts; each is asserted by name in a test (checked by a scan: no code without a test). Cases include `refuse-in-use-fixture`, `refuse-mark-live` (sealed), `refuse-register-home`, the sheet, register, fleet, reach, typed key, dry run, order, platform, hosting, approval and SQL-form refusals |
| The cancelled receipt is `<prefix>-<year>-00001`, counter unchanged | `proof-cancelled-receipt` |
| The browser walk-through shows no English Hills value | `test-centres-new-browser` (ten pages, see below) |
| No marker secret in any output | `test-centres-secrets` S1–S5 |
| R1–R16 covered line by line | `requirements-R1` … `requirements-R16`: each needs an `OK` line of the proof named for it (R4 also `R4.logo`); R13 is `OK` since `removable` is set (below) |
| « then the existing second-centre checks » (local tests) | `second-centre-checks` (below) |

Review note 1's cases: `catch-up-setup-behind` (the wrapper with `setup` expected applies, then the nine digests equal a clean build and the set-up continues), `catch-up-live`, `catch-up-other-key`, `catch-up-blank`, `catch-up-at-ceiling`, and also `catch-up-not-open`, `catch-up-behind-refusal`, `catch-up-wrong-expect`, `catch-up-ceiling`, `catch-up-pre`, `catch-up-post`, `catch-up-step-failed` and the approval refusals.

### The existing second-centre checks on the new centre

`second-centre-checks` (coordinator, 2026-12-24) runs on the sealed centre built from the example sheet the checks of `scripts/test-lists-second-centre.sql`, which is **not changed**: the test reads that file at run time and runs its head (helpers), its synthetic staff, section 2 (what is offered) and section 3 (the rules on the new values) in one transaction that is rolled back; the table of every business row is compared before and after (unchanged).

- **Left out, because they depend on the home centre's seed lists in the database:** the check « the starting rows » (7 programmes, 36 levels, 4 bands, 4 terms in the database), and all of section 1 (the director builds the lists through the commands and takes the home items out, with « every English Hills programme, band and term taken out » and « no Yearly offered »): on a new centre the scripts built the lists, and R9 and R14 compare them with the sheet.
- **Fed from elsewhere:** the table of home items the checks compare with is filled from the recorded home lists (`scripts/fixtures/english-hills-lists.json`) instead of the database; each home programme, band and term counts as taken out « by deletion », since it never existed in this centre and a reference to it is refused by its link (the payment in `Yearly` and the group term `Sept–Déc` are refused with `23503`).
- **One expectation adapted, for R12:** « the system lines that are offered » expects `Online`, `Online One-to-One` and `Other` in the home database; a centre without the online add-on has its two online lines retired (R12), so the variant expects `Other` alone. The test also runs the unadapted text and asserts that it stops exactly at that check.
- **Everything else runs as written:** the three programmes, levels, bands and terms offered, the current term, the default programme; the default programme as the column default, `category_ages`, the learner rule, a level of another programme refused, the « enfant » rule and its message naming the new band's ages, a parent invitation, a payment recording the enrollment with its receipt, a payment in a home programme refused, course dates, a course of one, a home term on a group refused, and the year close. No other check failed.

### Requirements R1–R16

| Line | Named check of the proof |
| --- | --- |
| R1 | the eight switches equal the sheet's, CRM off and unavailable (from 151, CRF-r2: the nine switches, « online » from the sheet's add-on field) |
| R2 | one current opening-hours policy, the sheet's hours, written by the director (and a booking inside the hours in the cancelled transaction) |
| R3 | the scheduled jobs equal the expected list (intake unscheduled, the two CRM jobs inactive) |
| R4 | identity and staff domain equal the sheet, no field equals the home seed; `R4.logo` the logo's fingerprint |
| R5 | the Auth templates and subjects read back equal the rendering, no home-centre name (recorded platform; `SKIP` on a local stack) |
| R6 | site and return addresses read back; the hosting's setting names; the public pages on the address (recorded platform and hosting; `SKIP` on a local stack) |
| R7 | prefix and lines equal the sheet, prefix not `EH`, zero receipts |
| R8 | `receipts_number_required` exists and is valid |
| R9 | programmes with levels, age bands and terms equal the sheet exactly |
| R10 | the four system lines and the history level `CECRL` |
| R11 | one default programme and one current term, the sheet's |
| R12 | the two online programmes inactive; no `ONLINE_*` hosting setting |
| R13 | `OK`: no row of the seven old settings left after N4; `new.mjs` refuses `removable: true` while a source file names a key (`refuse-old-settings-removable`) |
| R14 | no list holds an item the centre did not choose |
| R15 | the counter at 0 before the first receipt; with the cancelled transaction, the first receipt is `00001` |
| R16 | the vault holds the centre's own function address (compared in SQL) and a 32-byte token |

### Deviations from the plan's text

1. **Order of a platform write's target check:** register line, mark, the token's reach, the mark again immediately before, typed key — the order of pull request 2's U9, kept there by the coordinator as a named deviation.
2. **Local steps.** A local stack has no platform, hosting or address: its steps are N3, N4, N7, N9, N10, N12, N13 (N7 writes only the vault). With recorded platform fakes the local test takes all thirteen steps on a local stack.
3. **Local addresses** end in `.local.invalid` (the Auth site address and the vault's function address), so a local stack can never call anything.
4. **`catch-up` takes an approval of its own only** (`kind: "catch-up"`, the release, the migration's MD5, the wrapper folder and SHA-256, the two clean-build digest files, the centre with state `setup`). Review note 1 also allows the release's own approval when it names the centre with `setup`; that form is not accepted, which is stricter, and pull request 2's approval format stays as it is (coordinator, 2026-12-24, kept as a named deviation).
5. **`centres repair` renders the Auth templates from the identity in the centre's database** (a repair has no sheet).
6. **State record step names** are `new:N13`, `new:N14` and `repair` (the state schema's pattern). The seal writes the state record before the register line, so a seal stopped between the two is completed by running `seal` again.
7. **Hosting expectations are written twice:** in `reference-settings.json` and, from pull request 2, in `status.mjs`, which this pull request does not edit. `hosting-expectations-parity` reads `status.mjs` as text and fails as soon as the two differ (required settings, forbidden prefixes, production branch, Production only, the CRM scheduler addresses) (coordinator, 2026-12-24).
8. **The proof's cancelled transaction** inserts the learner directly as the director (`save_receptionist_student` requires the receptionist role), asks for the receipt e-mail with a synthetic address so the queued e-mail call is proved and then cancelled, and reads `academic_security.today()` and the business date as the owner before acting (not callable as `authenticated`).
9. **The example sheet writes its e-mail with `\u0040`**, and the tests build addresses at run time, because pull request 2's T8 scan refuses an e-mail pattern under `scripts/centres/`.
10. **Two refusal branches are preceded by another check:** a missing logo file is refused by the private-path check (`private-path-absent`) before `sheet-logo` « cannot be read »; the SQL builder's logo-bytes check cannot fail on a validated logo. Both are kept as defence; `sheet-logo` is tested by its other branches.
11. **The pinned CLI is checked for a hosted centre only**, as pull request 2's transports do (`cli-version` before anything else for a hosted line, tested for `centres new` and `centres repair`); a local stack uses the runner's CLI, so the local test runs in Verify, whose CLI is 2.116.0.
12. **An apply stopped between its commit and its state record (`centres update`, pull request 2's files).** Owner, 2026-12-25: « Add the fix », in answer to « Add the crash fix to #274 before its review? ». Review note d of #273's re-review: a stop after a centre's apply has committed but before its state record left a centre that neither a first run nor `upgraded` accepted. For a centre the approval names in `upgraded`, `update.mjs` now accepts a record that is exactly the old clean-build record (the previous ceiling, the digests of the clean build before, every other field equal to what is read now) only when the database proves the release: the ledger row holds the approved text in one part, the nine digests equal the clean build after, the mark is unchanged and every other check of the centre passes. `check` reports it and writes nothing; `apply` writes the record it would have written (function, Auth and hosting fields kept) and sends nothing to the centre. A missing record, a record of another release or ceiling, or any other difference stays refused. Test L10 of `test-centres-update-local.mjs` (a new part; L1–L9 unchanged): the stop itself, then continuing to a normal end with `verify` passing; `check` writes nothing; a refusal for no record, an altered old record, old digests not the clean build before, a record of another release, a digest that differs, a changed mark (another key, another state) and another text; no command is run on that centre after the stop. Test L11 (a new part): a stop on the last of three centres and in a fleet of one; the approval then names every centre in `upgraded`, and `apply` writes the proven record with no backup check, rehearsal check, dry run, apply or typed key (« U2–U3 not needed », « nothing applied; 1 state record(s) completed »), nothing is run on any centre, `verify` passes and a second `apply` is refused as « nothing to apply » (the `approval-upgraded` refusal of L7 is unchanged when no record is pending). The guide gains « An apply stopped between its commit and its state record ».
13. **`centres repair` deploys only the approved source of the function** (review B1 of #274, stricter than the plan's text, put to the owner). The plan's « Platform writes » asks for the target check before the repair's writes but names no source check. As U9's approval does (deviation 18 of pull request 2, accepted by the owner), the repair approval names `function`: `slug`, `commit` and `source_sha256`, printed by `node scripts/centres/update.mjs source --slug sendReceiptEmail`. For a hosted centre, before any platform request (so before the settings too), the repair runs pull request 2's `assertFunctionSource` against those approved values, never against a fingerprint computed in the same run. An approval without them is refused (`approval-form`), another function too (`approval-function`). A local stack deploys nothing and its repair writes the vault only. Test `refuse-function-source-repair`.

### Changed assertions in existing tests

None on `main`. Within this pull request's own tests: the repair approvals now carry the function's reviewed source, direct calls of `build` answer the typed key (`test-centres-new-local.mjs`, `test-centres-secrets.mjs`, `test-centres-new-browser.mjs`), and `blank-second-run` also asserts that no key is asked.

### Local runs (private stacks, synthetic data only)

Three stacks of this session, own `project_id`s and ports, folders outside the checkout: `ncs3a` (database only, empty migrations folder: a reset leaves a blank database), `ncs3b` (database only, migrations 001–150: the clean build), `ncs3c` (full stack with Auth and the API gateway, empty migrations folder, for the browser test). The default stack of the checkout was not touched.

- Build on a blank stack: 150 files in about 10 s; ledger equals the repository; nine digests equal the clean build.
- `whole-centre` with recorded platform, hosting and web: all thirteen steps, every R line `OK` (R13 included), « NOT PROVEN (risk 7) » printed.
- Cancelled transaction: learner, group, payment recording the enrollment, receipt `CX-<year>-00001`, the e-mail call queued, a booking inside the hours; afterwards counter 0, rows, activity log and queue unchanged.
- Browser (`ncs3c`, app built with the stack's keys and `NEXT_PUBLIC_SENTRY_DSN` empty, served on `localhost`, every request to another host aborted): the scripts set up and seal the example centre; the director signs in; the dashboard shows the sheet's address and the menu the sheet's logo; the learner form offers only the sheet's programmes and age bands; a desk payment records the enrollment and prints `CX-2026-00001`; « PDF A5 » downloads a PDF named after it; no home-centre identity value, receipt line or `EH-` number on `/login`, the dashboard, `/students/new`, `/receipts/new`, the receipt page, `/settings`, `/students`, `/receipts`, `/groups`, `/placement-tests`; no queued e-mail call.

### What was run, exactly

- `CENTRES_TEST_START_STACKS=ncsnew HILLS_LOCAL_STACK=ncsnews,ncsnewr node scripts/test-centres-new-local.mjs` (the Verify form: two stacks started, used and removed by the test, with `test-centres-secrets.mjs` on them) — PASS, 129 results (128 tests, and the secrets test with its 5 checks counted as one), on the head with the corrections of #274's review; no container left. `CENTRES_TEST_START_STACKS=ncsu3 node scripts/test-centres-update-local.mjs` (pull request 2's test with its new parts L10 and L11) — PASS, 13 parts; no container left.
- Before that, on this session's stacks `ncs3a` and `ncs3b`: the local test (117 at the time) and `node scripts/test-centres-secrets.mjs` — PASS.
- `python3 scripts/ci/test_verify.py` — OK; `node scripts/test-local-stack-guard.mjs`, `node scripts/test-script-portability.mjs` — PASS.
- `node scripts/test-centres-new-browser.mjs` (`ncs3c`, reference `ncs3b`, app on port 3177) — PASS, 5 checks; run again after the rebase and the R13 change (N4 now deletes the seven rows) on 2026-12-25, with the application rebuilt from the rebased tree: PASS, 5 checks; and on 2026-12-26 with the build's typed key (the same application build, no file of `src/` changed): PASS, 5 checks.
- `node scripts/test-centres-tools.mjs` (pull request 2's T1–T8, whose T7/T8 scans now cover this pull request's files: 33 files) — PASS.
- `npm test` — PASS (includes `test-script-portability` and `test-local-stack-guard`).
- `npm run build` with the private stack's keys and empty Sentry values — PASS.
- `npm run lint` in a plain clone of the branch — PASS, one existing warning in `src/`.

### Not run, and why

- **The browser walk-through in Verify** stays local. The runner has the memory for a second stack with Auth, the API and the gateway beside the shared one, but the walk-through also needs the application built with that stack's keys (they are inlined at build time) and served: in a browser shard a second build would replace the `.next` folder that the shard's running application serves, and in a database shard the stack, the build, Chromium and the walk-through add about ten minutes to a shard already at 10–12. Running it in Verify needs a build arrangement of its own (a later change), not a step.
- `npm run test:middleware` and the database shards: no file they test was changed; left to Verify on the exact head.

### Not verified

- **Anything hosted:** the platform paths and answers (`PATCH /v1/projects/{ref}/config/auth`, `PATCH …/postgrest`, `GET`/`POST …/secrets`, `POST …/database/query`, `GET /v1/projects/{ref}`), the function deployment with the pinned CLI, scoped tokens, `set local role authenticated` on a hosted project, and the build on a fresh hosted project. All are built from the suppliers' documentation and tested with recorded answers; their first use is a gate with its own approval.
- **The e-mail keys and the access e-mail** (risk 7): printed as not proven by the proof.

### After the rebase on pull request 2's final form

- **Digests:** pull request 2's digests now run under a fixed search path and refuse another (`digest-path`); every read of this pull request goes through `readDigests`/`observeDatabase`, unchanged; the test's post-image of the synthetic release uses `digestSelects()` (the path set first). The nine widened digest files are `main`'s.
- **The function's reviewed source (N7):** before any platform request, N7 runs pull request 2's `assertFunctionSource` against the commit the run records: the checkout must hold exactly that commit's source of the function, nothing changed, added or ignored. `refuse-function-source-n7` (a commit whose function source differs) records no platform request.
- **`BACKUP.json` and `upgraded`:** they belong to `centres update`'s approval and are not used by `centres new`, `catch-up` (its own approval, deviation 4) or `centres repair`; nothing to adapt.
- **R13 done:** #270 is released and no file of `src/` names the seven keys, so `reference-settings.json` sets `removable: true` (the plan's condition). N4 deletes the seven rows, the proof's R13 line is `OK` (no row left), and `refuse-old-settings-removable` now proves the refusal with a synthetic source folder that still names a key, then that the real `src/` passes.
- **The final acceptance and gate G5** wait for this pull request's review and the owner.

### Coordinator decisions (2026-12-24)

1. `catch-up` keeps an approval of its own only (deviation 4).
2. The existing second-centre checks run as a variant inside the local test, the SQL file unchanged (section above).
3. The local suites run in Verify as one step with self-started stacks; the browser walk-through stays local (reasons above).
4. Deviation 7 is guarded by `hosting-expectations-parity`.

### Independent review of `c0fd36d` (CHANGES REQUIRED): corrections

- **B1 (blocking):** deviation 13 above.
- **I1 (important), the build's typed key (plan rule 5, security point 1; no deviation):** `build` asks for the centre's key once per run, after every blank and resumption check and before the first file is sent; with nothing left to apply it asks nothing and writes nothing. Tests `refuse-typed-key-build` (a first build: no ledger) and `refuse-typed-key-build-resume` (a build stopped after 60 files: the ledger stays at 60); `blank-second-run` now also asserts that no key is asked.
- **Note 1, the token's reach:** every command of `centres new` that writes, in the database or on the platform, runs the existing `supabaseReach` first, in its own run (N2–N13 and `catch-up`; N1 already did). Test `refuse-supabase-reach-every-step`: for each, a token reaching a second project is refused with the reach as the only request, no typed key asked and nothing written. `centres repair` checks the reach inside its platform target check, as before.
- **Note 2, the vault's dry run:** the secret transport returns the dry run's sentinel alone (« DRYRUN_OK <label>; centre=<key> », fixed text, never the file's output, which holds the token), and N7 and the repair match the label (`N7`, `REPAIR_VAULT`) and the key as `dryOk` does. Tests `refuse-vault-sentinel-n7` and `refuse-vault-sentinel-repair`: another key, another label, a longer key and no sentinel are refused, the real form never sent.
- **Note 3, business tables:** every table of the public schema is now either in `BUSINESS_TABLES` (67, grouped) or in `NOT_BUSINESS_TABLES` (23, each with its reason: settings and lists, two seeded CRM system rows, the director's profile, N10's activity-log entries and command journal, two request counters). Test `business-tables-complete` reads the clean build at the ceiling and fails for a table in neither list, in both, or listed but absent. Running it found `crm_command_requests` written by N10's commands: it is an exception (the journal of those commands), not a business row. The facts query builds that count from a `values` list (more than 100 arguments do not fit `json_build_object`).
- **Note 4:** CURRENT_STATE names `150_centre_deployment_mark.sql`.
- **Note 5:** OWNER_DECISIONS records deviation 12 (« Add the fix », 2026-12-25).
- **Also, from the sweep:** N7 now reads the mark again between the deployment and the secret, as the repair does; N7's source check now comes before the reach check, so a refused source still records no platform request.

**Barriers, write by write** (checked in the code, step by step; « — » where the plan names an exception or the write is a local file):

| Write | Where | Register line | Token reach | Mark / handshake | Dry run | Typed key | Source check |
| --- | --- | --- | --- | --- | --- | --- | --- |
| N2 build, one file per transaction | database | `setup` | yes (first) | « blank » in each file (no mark yet) | — (named exception: local rehearsal) | once per run, after the blank checks | — |
| N3 open | database | `setup` | yes | no mark key; blank account and ledger read; handshake in the file | yes | yes | — |
| N4 operator | database | `setup` | yes | mark `setup` + key + sheet; handshake | yes | yes | — |
| N5 settings and templates | platform | `setup` | yes | mark read just before (target check) | — (named exception) | yes | — |
| N5–N12 step records | database | `setup` | yes | handshake | yes | yes | — |
| N7 deployment, then the call token | platform | `setup` | yes | mark before each call | — (named exception) | yes | the commit the run records, before any platform request |
| N7 vault | database | `setup` | yes | handshake | yes, label and key matched | yes | — |
| N10 handover | database | `setup` | yes | handshake; one account | yes | yes | — |
| N12 cancelled transaction | database | `setup` | yes | handshake; always cancelled | is the dry form | — (keeps nothing) | — |
| N13 seal | database, then two local files | `setup` | yes | handshake; proof from the same commit | yes | yes | — |
| N14 | local file only | `live` | — | mark `live` read | — | — | — |
| `catch-up` | database | `setup` | yes | mark `setup` + key; clean build before; handshake in the wrapper | yes, version and key matched | yes | — |
| repair: settings, deployment, call token | platform | `live` | yes (target check) | mark before each call | — (named exception) | yes | approved values (deviation 13) |
| repair: vault | database | `live` | yes (with the platform part) | handshake `live` | yes, label and key matched | yes | — |

N7's source check compares the checkout with the commit the run records, not with an approval: `centres new` has no approval and the plan names none for N7; reported, not changed.

### Still open

- None from the review notes: review note 3 is done with the fix of deviation 12. The guide's credentials table names `centres new` and `centres repair`, `COMMAND_CREDENTIALS` lists them, and T9 keeps the two equal; `credentials-new-and-repair` checks that a hosted centre's transports need both tokens.
- Observed, not changed (`src/` is out of scope): the menu entry « Cours en ligne » shows in a centre without the online add-on.

## Implementation record — hosted database transport (2026-12-26)

Tier 3, its own pull request ([#275](https://github.com/elforssa/english-hills-admin/pull/275)), from `main` at `0a76b638`. A correction of the hosted branch of `databaseTransport` (`scripts/centres/lib/transport.mjs`); no migration, no `src/`, no Edge Function, no change to the online module. The owner's decision: « Yes, start the fix », to « Start the fix so the check works with the limited key? » ([OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md)).

### What happened

On 2026-12-26 the owner ran the first hosted use of the tools (rest of gate G2), `status.mjs baseline --centre home`, with a Supabase token limited to the one project (Read only on Projects (account-wide), Database, Edge Functions, Auth config). The reach check passed (`GET /v1/projects` listed exactly that project). The next step, the first database read through `supabase db query --linked`, stopped with `REFUSED read-failed: a read on <ref> failed`, exit 3, cause hidden. Nothing else was reached; nothing was written.

### Evidence, without contacting any project

- **Supabase's API description** (`api.supabase.com/api/v1-json`, read 2026-12-26): `POST /v1/projects/{ref}/database/query/read-only`, « Run a sql query as supabase_read_only_user », body `{query, parameters?, disable_statement_timeout?}`, « All entity references must be schema qualified », Beta, FGA permission `database_read`; `POST /v1/projects/{ref}/database/query`, « Run sql query », body `{query, parameters?, read_only?, disable_statement_timeout? (default true)}`, Beta/experimental, FGA permission `database_read` or `database_write`; both answer 201 with no schema given; `POST /v1/projects/{ref}/cli/login-role` needs `database_write`.
- **Supabase's token page** (`supabase.com/docs/guides/platform/personal-access-tokens`, read 2026-12-26): scoped tokens start with `sbp_fc`; « Read only query » and « Run a query » under Database Read only, « Run a query » and « Create login role » under Read and write.
- **Supabase's roles page** (`supabase.com/docs/guides/database/postgres/roles`): `supabase_read_only_user` reads every table through `pg_read_all_data`, bypasses row security and starts every transaction read-only.
- **The pinned CLI's source** (tag `v2.121.0` of `supabase/cli`): `db query --linked` exists only in the TypeScript port (`apps/cli/src/commands/db/query/query.handler.ts`); it sends `POST /v1/projects/{ref}/database/query` with exactly `{"query": <sql>}`, treats any status but 201 as a failure and prints the body as JSON rows; its access token passes first through `^sbp_(oauth_|v0_)?[a-f0-9]{40}$` (`apps/cli/src/auth/access-token.ts`, also in the Go part), refused otherwise before any request. The login-role request belongs to other commands. So the most likely cause of the stop is the CLI's token-format check; a missing permission is not excluded. **Not proven** either way.
- **A private local stack** (image at PostgreSQL 17.11, migrations 001–150): the role exists as documented (`rolbypassrls`, `default_transaction_read_only=on`, member of `pg_read_all_data` and `pg_monitor`). As that role, logged in, each read sent as one simple query (the form the interface receives): the nine digests, `MARK_SQL`, `LEDGER_SQL`, `JOBS_SQL`, the mark, the ledger rows, the account count, the ceiling, the extensions, the vault's schema, N9's counts, the identity and the proof's snapshot equal the reads as `postgres`, also with an empty search path. `factsSql` stops with `42501 permission denied for function _crypto_aead_det_decrypt` (the role may not decrypt the vault). Looked for on purpose: a role with `pg_read_all_data` and read-only start but **without** the row-security bypass reads the mark as absent, 0 accounts and no scheduled job, **with no error**, while the nine digests stay identical.

### What was built

- **Reads** go straight to the read-only form over HTTPS with `SUPABASE_ACCESS_TOKEN`, one request per file, body `{"query": <file>}`; each file keeps its own `set transaction read only;` and a read without it is refused before anything is sent. **Before its first read, each hosted transport proves the role** (`ROLE_SQL`): `supabase_read_only_user`, bypass of row security, member of `pg_read_all_data`, read-only start, the read in one read-only transaction. Any other answer stops the command (`read-role`), so the silent case above cannot pass as a clean read or as drift. An answer other than 201 with a list of rows stops the read; so does an empty list (every read of the tools selects one row; an empty answer would read as « nothing there »).
- **The proof's facts** (`proof.mjs`, `repair.mjs`) go through a third form, `readVault`: the general form with `{"query": <file>, "read_only": true}`. This is the documented alternative of the brief: the read-only form cannot decrypt the vault. The effect of `read_only: true` is not described by Supabase; the file's own read-only transaction stays. Both callers run with a write token anyway (their commands write).
- **Writes** (`run`: wrappers of `centres update`, step files of `centres new`, catch-up, the proof's cancelled transaction) go to the general form with exactly the body the pinned CLI sent, so the request, the role (`postgres`), the statement timeout (the body leaves `disable_statement_timeout` at its default, as the CLI did) and the size of a request are those of every release since 117. One request holds one file with its own transaction. The database's message reaches `stderr` decoded, so the sentinel and the guard's name still reach `dryOk`, `stopName` and `guardName`; a platform refusal reaches them as « platform: <cause> ». **A lost answer** (timeout, connection cut after sending, interrupted answer) is reported as « the outcome is unknown » and is never sent again; the callers already read the state and stop (`update.mjs` compares with the clean builds, `new.mjs` refuses the step).
- **A write succeeds only on 201 with a list of rows** (`writeProblem`, for `run` and for `runSecretSql`): any other status, a 2xx other than 201, a 201 holding a database error or anything but rows, and a lost answer are failures, never a success. A failure's text puts « the outcome is unknown » first, so that the callers' 80-character cut (`stopName`) keeps it.
- **The request** is sent once by a child process (`lib/platform-request.mjs`), so that the transport stays synchronous for its callers. The token is in the child's environment only; the child refuses any address that is not the query interface, follows no redirect, and classifies a failure as « unreachable » only when the request certainly never left (name not found, connection refused).
- **Refusals name their cause:** key refused (401), permission missing (403), not found (404), rate limited (429), server error (5xx), a database error's SQLSTATE with its first line only for classes whose messages hold names and never values (42, 25, 0A, 57, 53, 54, 3D, 3F), an unreadable answer, or no complete answer. Never a token, a query result or an answer body. `runSecretSql` gives the same causes for a platform refusal (it gave « error »), and its unreachable message says the outcome is unknown. The codes `read-failed`, `transport-output`, `token-missing` and `platform-unreachable` are kept.
- **`deployFunction`** is unchanged (report only, as the brief asks): it still goes through the pinned CLI's `functions deploy`, whose token-format check may refuse a scoped token before any request, and which needs Edge Functions Read and write.

### Deviations from the plan's text (for the owner)

1. **The database transport of a hosted project is no longer `supabase db query --linked`** (named in pull request 2's record, risk 8 and the guide), but Supabase's query interface called directly: the read-only form for reads, the general form for writes and for the vault read. The CLI remains pinned for the function's deployment only. Reason: the first hosted use stopped at the first read, and the CLI's own source shows it adds nothing to the request but a token-format check.
2. **The proof's facts read through the general form with `read_only: true`**, not the read-only form, because the read-only role may not decrypt the vault (shown locally). It runs as `postgres` (assumed; the interface does not say) inside the file's own read-only transaction.
3. **New refusals:** `read-role` (the role proof), `read-empty` (an empty answer), `transport-read-form` (a read without its read-only first statement). Each stops where the old transport would have read on.

### Tests

- `scripts/test-centres-transport.mjs` (no network; run by `npm run test:centres-tools`, Verify's app job): H1 a read leaves only through the read-only form (the test fails otherwise), the vault read and writes through the general form with the documented bodies, local and hosted names never cross; H2 the role proof; H3 read answers — success, several statements, 401, 403, 404, 429, 5xx, a database error, a non-JSON body, an empty result, an interrupted connection, a lost answer; H4 write answers — the sentinel and the guard reach the matchers, a lost answer is never sent again, no token or body in any refusal; H5 `runSecretSql`/`sentinelOf` with a hosted-shaped error answer (the open note of #274's last review); H6 the request process.
- `scripts/test-centres-read-role-local.mjs` (one database-only stack of its own, ports 258xx; Verify's `sql-and-concurrency` shard): the hosted read path end to end against the stack, each request run as the role its form names; status's observation and 21 reads equal as `supabase_read_only_user` and as `postgres`, also under an empty search path; the facts refused (SQLSTATE 42501) by the read-only form and equal through the vault form; the role without bypass stopped before any read. Local run on 2026-12-26: all passed, about 27 seconds including the stack's start.

### Changed assertions in existing tests

- `scripts/test-centres-tools.mjs:360` (T7): the expected list of quoted CLI options of `transport.mjs` becomes exactly `['--no-verify-jwt', '--project-ref', '--workdir']` (`--linked` and `--output-format` leave it, because the database transport no longer calls the CLI); its message and every other assertion are unchanged. **Allowed by the owner on 2026-12-26:** « Allow the change », in answer to « Allow this one test line to change? », as the coordinator recorded it. No other expected value of an existing test changed.

### Limits of one request

- **Size.** Supabase's API description gives the `query` field no maximum length, and no request limit is documented. The largest request the tools can send is the build file of migration 139: 475,794 bytes of JSON (the migration's text is in it twice, as the ledger row and as the body); a wrapper of the same migration is of the same order. Not proven on a hosted project; the first new centre (gate G5) sends it.
- **Time.** The body leaves `disable_statement_timeout` at its default (true: « role-based or global timeout still apply »), as the CLI did; each file sets its own `statement_timeout` (a wrapper 60 s by default, a build file 300 s). The tools wait at most 600 s (the request process gives up at 570 s). Supabase's timeouts page says « Dashboard and Client queries have a max-configurable timeout of 60 seconds »; whether that cap applies to this interface is not documented. If it does, a file running longer loses its answer: reported as « the outcome is unknown », never sent again.

### Not verified

- Everything listed in the guide's « Not proven on a hosted project »: the read-only form on a hosted project (permissions, role, several statements in one transaction, the answer's shape), the general form with a scoped token, `read_only: true`, the size limit of a request, `functions deploy` with a scoped token. The owner's next run proves or refuses them, and a refusal now names its cause.
- An update pre-check (`update.mjs`, release-specific) is a read: it runs as the read-only role. Its text must qualify every name and must not decrypt the vault; the role proof makes a hidden row impossible, not a refused function.

## Implementation record — known trigger difference and follow-ups of #275 (2026-12-27)

Tier 3, its own pull request ([#276](https://github.com/elforssa/english-hills-admin/pull/276)), from `main` at `f7e0fcf6` (#275 merged). No migration, no `src/`, no Edge Function, no change to the online module, no hosted request. The owner's decisions of 2026-12-27, as the coordinator recorded them: « Merge #275 », in answer to « Merge #275 and accept its three differences from the plan? »; « Yes, start it », in answer to « Start one follow-up fix for these remaining points? ». The decision that « Yes, start it » answered was the coordinator's proposal to accept exactly these three rules as a known difference and still stop for anything else (corrected 2026-12-27 by #277: this record first gave the proposal as the owner's words).

### What happened

On 2026-12-27 at 13:20Z the owner ran `status.mjs baseline --centre home` again, with #275's transport and the same limited token. The limited token, the read-only form, its role proof and the text answers work on the hosted project. Read and equal: the mark, the ledger 001–150, eight of the nine digests, the function's version (22), the 30 hosting setting names, the web checks. One difference, exit 3, no state record: « digest triggers differs from the clean build: 181 vs 178; 3 added (storage.buckets.receptionist_no_truncate, storage.buckets_analytics.receptionist_no_truncate, storage.objects.receptionist_no_truncate), 0 removed ». Migration 077 creates that trigger on every table of `public` and `storage` on which `authenticated` holds TRUNCATE; the home centre's platform granted that on three storage tables when it received 077, today's local image on none (checked by the coordinator on a database-only stack, a full stack and the shared one; on this pull request's private stack a clean build holds the guard on 17 `public` tables and none on `storage`). The difference is recorded at 144, 146 and in `scripts/release-kit/restore_post.sql`. The triggers are wanted and never removed. **Found by Verify on this pull request:** the fresh stack of Verify's `sql-and-concurrency` shard (2026-12-27) does grant TRUNCATE on those storage tables to `authenticated`, so its clean build holds the three guards (R6's first run stopped on « trigger … already exists »). Which form a clean build has thus depends on the local image the operator's CLI pulls. Both forms are handled: against a clean build with the three, the home centre equals it exactly and no known line is printed (the rule renders `v_known := false` in the wrapper), and a client built from such a stack gets them too, which the same clean build then expects. R6 now records the stack's own form (guards and grants), tests the home case from a stack without them, and puts the form back exactly.

### The known difference: one rule, one place

`scripts/centres/lib/known-differences.mjs` holds it; every comparison takes it from there, and the wrapper's SQL is rendered from it:

- **Exactly these three entries**, each with its exact definition as `pg_get_triggerdef` prints it under the digests' search path (read on a private stack after creating the trigger as 077 does): `CREATE TRIGGER receptionist_no_truncate BEFORE TRUNCATE ON storage.<table> FOR EACH STATEMENT EXECUTE FUNCTION role_security.block_receptionist_truncate()` for `buckets`, `buckets_analytics` and `objects`, enabled state `O`. The trigger digest now prints its sorted entries beside its count, MD5 and identities (unchanged); the entries must be exactly what the count and MD5 were taken over (`digest-form` otherwise). The comparison removes the three entries only when all three are there exactly, and compares the rest with the clean build (count and MD5).
- **Reported on its own line** (`KNOWN home: digest triggers holds the three storage TRUNCATE guards of migration 077 … a known difference (owner, 2026-12-27); everything else equals the clean build`), never silently.
- **Everything else stays a drift:** another trigger, one of the three disabled or altered, only one or two of the three, another digest's difference; each named (« 2 of the three … present, 2 exact », « accepted only for the home centre »).

Decisions asked of this pull request:

- **(a) Tied to the centre of kind `home`.** The home centre is the only centre that received 077 from that platform; a client and the demonstration centre are built by `centres new` from the repository and must equal the clean build exactly, so their check is not weakened at all. If a new hosted project's platform grants TRUNCATE to `authenticated` again, the build creates the three there and stops at stop condition 2 with the note « accepted only for the home centre »: the owner then decides (an extension of the rule is a new decision, never the tool's).
- **(b) A real change by a release is caught.** The wrapper's R2_PRE_DIGEST records the form it found (`centres.known_triggers`, a setting of the transaction) and R2_POST_DIGEST refuses another form (« the known difference is not in the form it had before the migration »), or any other difference. `centres update` does the same in JavaScript: the form read before the dry run is required after the dry run and after the apply (`sameAs`). Shown on a real catalogue (R6): a release that drops one, all three, disables one, or adds one more trigger is refused; a release that creates them on a centre without them too.
- **(c) A loss after the state record is a drift.** The state record keeps the digest as read (with the three): losing or disabling one is « digest triggers differs from the state record », besides the difference from the clean build.
- **(d) A table where `authenticated` holds TRUNCATE without the guard** is visible with one more read (`UNGUARDED_SQL`, through the read-only form): it is a drift on every centre (« authenticated holds TRUNCATE on <table> and no enabled receptionist_no_truncate trigger guards it (migration 077) »), never accepted, because it is the very gap 077 closes. The second hosted run cannot say whether such a table exists there: the next run may show such a line.

| Place of comparison | How the known difference is treated | Test |
| --- | --- | --- |
| `status` (`checkCentre`) | accepted for `home` only, whole and exact; its own `KNOWN` line; an unguarded table is a drift | K2; R6 |
| `status baseline` | as `status`; the record then holds the three | K2 (record with the three; loss is a drift) |
| state record comparison (`status`, U0, U7) | the digest as read: a loss, a disabled or a fourth trigger differs from the record | K2; R6 |
| `centres update` U0 (`check`, `apply`) | as `status` (`checkCentre`, the centre's kind) | K1, K2 (same function) |
| U3 rehearsal | the private stack is a clean build: plain equality (`sameAs(…, false)`) | existing L-tests of `test-centres-update-local` |
| U4–U6 before/after the dry run and the apply | the form read just before the dry run is required after the dry run and after the apply | K3 |
| the wrapper's R2_PRE_DIGEST / R2_POST_DIGEST | rendered from the module: compared without the three when all three are there exactly; the form found before is required after | K4 (text); R6 (on a real catalogue) |
| U7 `verify` | as `status` against the clean build after, and the record written by the release | K2 |
| the « upgraded » completion (a stopped apply) | the record before is the clean build before plus the three, from the pre-image's entries (a pre-image without entries: `reference-entries`) | K3 |
| `centres new` build (N2), its resumption, `catch-up`, the proof | the same call with the centre's kind: never accepted (`centres new` refuses the home centre) | K1 (client and demonstration refused) |

**Digest text, reference file.** The trigger digest's text changed (it also prints its entries); its count, MD5 and identities did not. A digests file taken before still serves `status`, `baseline`, the wrapper and the build. Only the completion of a stopped apply on the home centre needs a pre-image taken since. **The private reference file need not be rebuilt for the next `status`/`baseline` run**; taking it again after this merge is harmless and gives it the entries.

### Typed answers (review I1 of #275)

The interface returns values typed. `lastValue` gives a value as psql prints it (a number as its digits, a json column as its JSON text, null as nothing; never « [object Object] »), except a boolean, which reads « true »/« false ». `isTrue` takes both forms; `scripts/centres/new.mjs` (N1's vault check, which compared with `'t'` only) and `exists()` use it. Every other read was checked: the counts go through `Number`, the JSON reads through `JSON.parse` (text in both forms), the mark and the ledger are text, and a release's pre-check (a json column is possible) is parsed from its JSON text. Tests: H8 (recorded typed answers; `centres new check` passes, and fails with the old line — checked by putting it back), R5 (answers typed by the stack's own column types, `\gdesc`).

### The vault form proved first (review I2 of #275)

`proveFactsReadable` reads, through the vault form, the role and the read-only state (`VAULT_ROLE_SQL`) and then the proof's facts, and prints « the vault form reads the proof's facts as <role>, read-only ». It runs before any write of N7 (platform and vault), before any platform request of `centres repair` (after the mark and ceiling checks), and as the proof's facts read (before its cancelled transaction). A refusal (`facts-unreadable`) comes first, nothing written, and names the alternatives — a write-capable read, or a new database function — as the owner's decision; none is chosen.

### The function's deployment with a limited token (report; not implemented)

Established from public sources only (no project contacted):

- The pinned CLI v2.121.0 runs `functions deploy` in its TypeScript port. **With Docker running (its default), it bundles the function locally in the edge-runtime image** and uploads the bundle (`PATCH`/`POST /v1/projects/{ref}/functions[/{slug}]`, body `application/vnd.denoland.eszip`), after listing the functions; **without Docker, or with `--use-api`, it sends one multipart `POST /v1/projects/{ref}/functions/deploy?slug=…`** (metadata `name`, `verify_jwt`, `entrypoint_path`, `import_map_path`, `static_patterns`; the source files), bundled by Supabase. Its token check (`^sbp_(oauth_|v0_)?[a-f0-9]{40}$`) runs before any request.
- Supabase's API description documents `POST /v1/projects/{ref}/functions/deploy` (multipart, `edge_functions_write`, 201 with `version`, `verify_jwt`, `ezbr_sha256`, `source_sha256`) and `GET /v1/projects/{ref}/functions/{slug}` (`edge_functions_read`). Size limits: 20 MB bundled by the CLI, 5 MB bundled by Supabase. Scoped tokens « start with `sbp_fc` »; their length is not documented: `sbp_fc` and 38 hexadecimal characters would pass the CLI's pattern, anything longer would not.
- **A direct deployment is documented but is not the same result as the CLI's default**: Supabase would bundle the source instead of the edge-runtime image on the operator's computer (another bundler, another size limit; whether the bundle is identical is not established). That is a design question, so it is not implemented here.

Options, for the owner: (1) **recommended:** keep the pinned CLI and the check now in place; the next run that deploys shows whether the limited token passes. If it is refused, decide then between (2) a direct multipart deployment by the tools (the reviewed source of `assertFunctionSource` uploaded file by file, `verify_jwt` false, the version and `verify_jwt` read back), accepting server-side bundling, in its own reviewed pull request; or (3) the CLI with `--use-api`, the same server-side bundling through the CLI, which still needs a token of the CLI's form. A wider token is never an option. **What is implemented:** `deployCheck()` (the pinned CLI and the token's form, no request) before the first write of U9 (before any request to the first centre), N7 and `centres repair` (before the platform settings): `deploy-token-form`, nothing written, the token never shown.

### Smaller corrections

- `runSecretSql` sends with `redirect: 'error'`, as the request process: a redirect answer is a failure with the outcome unknown, sent once (H9).
- The wrapper's form check uses `v_known::text`: a CASE inside an IF condition stops plpgsql's scan at its first THEN (found by R6 on the stack before any push).

### Deviations from the plan's text (for the owner)

1. **The known difference** (owner, 2026-12-27) is a reviewed exception to « every digest equals the clean build », for the home centre only, exactly three entries, on its own line; the guide, WORKFLOWS and the wrapper generator say so.
2. **A new drift:** a table of `public` or `storage` on which `authenticated` holds TRUNCATE without an enabled guard. Stricter than before; the next hosted run may show it.
3. **The trigger digest prints its entries** (its count, MD5 and identities unchanged): one more field in a digest's answer, so that the known difference is recognised entry by entry.
4. **The vault form's role is read and printed at run time**, not documented by Supabase; an unreadable answer stops before any write. No alternative read is chosen.
5. **`functions deploy` is not replaced**; a token the CLI cannot use is refused before any write (`deploy-token-form`). Options above.

### Tests

- `scripts/test-centres-known.mjs` (new, no stack; in `npm run test:centres-tools`): K1 the rule; K2 status (own line, client refused, loss after the record, disabled, unguarded table, forged entries); K3 update's forms and the stopped-apply record; K4 the wrapper's text.
- `scripts/test-centres-transport.mjs`: H8 typed answers and `centres new check` on them; H9 no redirect in `runSecretSql`; H10 the deploy token's form.
- `scripts/test-centres-read-role-local.mjs`: R5 typed answers backed by the stack; R6 the known difference on a real catalogue (the three created as 077 does; the wrapper's two digest blocks in rolled-back transactions; a loss after the record; an unguarded grant), from whichever form the stack's platform gives (Verify's: with the three; the operator's local image: without).
- `scripts/test-centres-new-local.mjs`: two new cases, N7 and `centres repair` refused before any write by `deploy-token-form` and by `facts-unreadable`. `scripts/test-centres-update-local.mjs`: one new case, U9 refused before any request by `deploy-token-form`.

### Changed assertions in existing tests

None. Two recorded platforms of existing tests gained a `deployCheck()` that passes (`test-centres-new-local.mjs` `fakePlatform`, `test-centres-update-local.mjs` `recorder`), so that their existing cases reach the step they test; no expected value changed. The stack-backed platform of R1–R4 still answers as text (its equalities with psql are unchanged); the typed one is R5's.

### Not verified

- On a hosted project: the known difference accepted on its own line (shown on a local stack only); whether `authenticated` holds TRUNCATE on another storage table there; the vault form's role and its right to decrypt; typed answers other than text; `functions deploy` with the limited token; the write form with a limited token; the limits of one request. The owner's next run proves or refuses them.

## Implementation record — the known difference on a centre of any kind (2026-12-27)

Tier 3, its own pull request ([#277](https://github.com/elforssa/english-hills-admin/pull/277)), from `main` at `6d58feda` (#276 merged and deployed; the owner's read-only check of English Hills then ended with result 0 and saved its first state record). No migration, no `src/`, no `supabase/`, no Edge Function, no hosted request. The owner's decision of 2026-12-27, as the coordinator recorded it: asked « Accept the three storage rules on new centres too, and start that fix? », the owner answered « Yes, start it ». It approves the build only: no merge, no purchase, no creation of a centre, no Production access.

### Why

Whether a platform grants TRUNCATE on storage tables to `authenticated` depends on the platform, not on the centre: the hosted platform did when English Hills received 077, Verify's fresh stack does, the operator's local image of 2026-12-27 does not. A client or the demonstration centre built by `centres new` on a hosted project that grants it gets the three guards from 077, exactly as English Hills has them. With #276's rule (home only) such a build would have stopped at its first comparison after 077, although nothing was wrong. Decision (a) of #276 is replaced; (b), (c) and (d) stand.

### The rule

`scripts/centres/lib/known-differences.mjs` stays the one rule. What changed:

- **`kinds` is every kind the register knows**: `home`, `demo`, `client`. The list stays, so that a centre without a kind, or with a kind the register does not know, is never accepted (its refusal names it: « accepted only for a centre of a known kind (home, demo, client) »). `knownAllowed` stays the one call every comparison makes.
- **Nothing else of the rule changed**: exactly the three entries, each exact and enabled (`O`), all three or none, everything else of the trigger digest equal to the clean build, every other digest compared exactly, on its own line. A centre without them equals the clean build. One or two of them, one disabled or altered, a fourth table, another trigger, another digest's difference: a named difference, on every kind.
- **The KNOWN line is printed wherever the rule accepts the three**: `status` and `baseline` (as before), `centres update` U0 and U7 (`fleetCheck` printed nothing for them before), U4 (as before), the build of `centres new` at its ceiling and at a resumption, its catch-up, and its proof (in the line « nine digests equal a clean build … apart from the known difference »).
- **`centres new`'s catch-up keeps the form**: the form found before the catch-up is required after it (`catch-up-post`), as `centres update` does; the wrapper's R2_POST_DIGEST already refused another form.
- **The wrapper is unchanged**: its digest blocks were never tied to the home centre (#276's review note 1); with this rule the text and the rule now say the same.

### Where it is applied, and the test of each

| Place of comparison | How the known difference is treated | Test |
| --- | --- | --- |
| `status`, `status baseline` (`checkCentre`) | accepted on every known kind, whole and exact; its own `KNOWN` line; unknown kind refused; an unguarded table is a drift | K2 (home, client, demo, unknown); R6 (home, client, demo, unknown, on a real catalogue); L12 (client, local stack) |
| state record (baseline, seal, update) | the digest as read: a loss, a disabling or a change after the record is a drift, on every kind | K2 (lost, disabled, altered, each kind); R6 (each kind); L12 (disabled); Flow E (disabled after the seal) |
| `centres update` U0 | as `status`, `KNOWN` line printed | L12 |
| U3 rehearsal | a private clean build: plain equality (unchanged) | L2; L12 (its own rehearsal) |
| U4–U6 | the form before the dry run required after the dry run and the apply | K3; L12 (a guard lost during the run stops the apply at R2_PRE_DIGEST and is reported « DIFFERS ») |
| wrapper R2_PRE_DIGEST / R2_POST_DIGEST | unchanged: rendered from the module, not tied to a kind | K4; R6 |
| « upgraded » completion | the record before computed with the three from the pre-image's entries, on any kind | K3; L12 (a client's apply stopped after its commit, completed) |
| U7 `verify` | as `status` against the clean build after, `KNOWN` line printed | L12 |
| `centres new` build (N2), at the ceiling | the centre's kind (a client): accepted, `KNOWN` line | Flow E |
| build resumed at a stopped ceiling | before 077: no guard on either side, plain equality; after 077: the rule, two of three refused | Flow E (stopped before 077, and after 077) |
| `catch-up` | accepted before and after; the form before required after; `KNOWN` line | Flow E |
| the proof (N12) | accepted in its digest line, named | Flow E |
| the seal and its state record | the record holds the digest as read, with the three | Flow E |

On a stack whose platform grants TRUNCATE on the three tables (Verify's image), the clean build holds the three: the cases above then pass by plain equality and print no `KNOWN` line, and the tests check exactly that (Flow E and R6 read the form of the stack they run on; L12 first brings its stacks to the form without the grants and takes its own clean builds, wrapper and rehearsal from it).

### Deviations from the plan's text (for the owner)

1. **The known difference is accepted on every kind** (owner, 2026-12-27), not on the home centre only: a client or the demonstration centre built on a platform that grants TRUNCATE on the three storage tables holds the three guards and passes every comparison, on its own line.
2. **`centres update` U0 and U7 print the `KNOWN` line**, as `status` does (they printed nothing for it before). One more output line; no decision changes.
3. **`centres new`'s build, catch-up and proof print the known difference**, and the catch-up refuses a form after it that is not the form before (stricter; the wrapper already refused it).
4. **A clean build that holds the three while the centre does not is still a difference** (unchanged from #276): the rule accepts the three added to a clean build, never missing from it. A clean build taken on a granting platform and a centre on a platform that does not grant would stop; that case is reported, not accepted.

### Tests

- `scripts/test-centres-known.mjs` (no stack): K1 the rule on home, client and demo (accepted; one, two, disabled, altered, a fourth table, another trigger, another digest refused on each); an unknown or missing kind refused. K2 `status` on each kind (own line; the clean build without it; lost, disabled, altered after the record; an unguarded table); an unknown kind refused.
- `scripts/test-centres-read-role-local.mjs` R6: home, client and demo accepted on a real catalogue, an unknown kind refused; a loss after the record on each kind.
- `scripts/test-centres-update-local.mjs` L12 (new): a client holding the three, a whole `centres update` run: baseline, status, U0, a guard lost during the run (the apply stopped and reported, the others upgraded), the run continued and stopped after the client's commit, the record completed with the three, U7, status, a guard disabled after the record.
- `scripts/test-centres-new-local.mjs` Flow E (new): a client on a database whose platform grants TRUNCATE on the three tables (the grants given on the private subject stack before the build): the build stopped before 077 and after 077 and resumed (two of three refused at the resumption), on that centre, open, operator and the catch-up (the three kept); then a second centre built the same way, through every step, the proof and the seal and its record (the proof compares the ledger with the repository, so it runs at the repository's own ceiling); a guard disabled after the seal is a drift.

### Changed assertions in existing tests

Only those that asserted the home-only refusal itself (listed in the pull request, old and new):

- `scripts/test-centres-known.mjs`: `KNOWN_TRIGGERS.kinds` equal to `['home']` becomes `['home', 'demo', 'client']`; `knownAllowed` false for a client and the demonstration centre becomes true (false stays for an unknown or missing kind); the two cases « the three on a client / on the demonstration centre » refused with « accepted only for the home centre » become accepted (and every other case now runs on each kind); the `compareDigests` drift that ended « a known difference accepted only for the home centre » now ends « … accepted only for a centre of a known kind (home, demo, client) » (taken with an unknown kind); K2's client refused with « accepted only for the home centre » becomes accepted, and an unknown kind is refused instead.
- `scripts/test-centres-read-role-local.mjs` R6: the client refused with « accepted only for the home centre » becomes accepted (with home and demo), and an unknown kind is refused with the new note.

### Not verified

- On a hosted project: a new centre built there (no centre is created by this change); whether a new hosted project's platform grants TRUNCATE on exactly these three storage tables, on more, or on none. A fourth table would stop every comparison: that is reported, never accepted by widening the rule.
- The `KNOWN` line in U0 and U7 on a hosted project (shown on local stacks only).
