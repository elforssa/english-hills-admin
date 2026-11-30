# SaaS work queue — coordinator ledger

Working ledger of the master coordinator session for the SaaS-readiness queue. It records the queue, the state of each item, the owner's decisions, pull requests and what is waiting on the owner, so that a fresh coordinator session can resume from this file alone. It is a tracking record, not an authority: [AGENTS.md](../../AGENTS.md), [CURRENT_STATE](CURRENT_STATE.md) and [OWNER_DECISIONS](OWNER_DECISIONS.md) win on any conflict.

- **Last updated:** 2026-11-30 (item 2b plan TPF-r1 and the Release B closeout record written on PR #243 by the architecture session; next gate is the owner-launched review of that PR). Entries of that session are marked « architecture session »; everything else is the coordinator's.
- **Where this ledger lives:** working copy on branch `docs/saas-ledger-catch-up` (pushed, no PR), kept current between reviewed PRs; a copy is added to each PR that goes to an independent review (first: Release A, PR #236). PR #234 held the first version; it was closed unmerged on 2026-11-29 as superseded by PR #236.
- **`origin/main` when last read:** `659ec91` (PR #242, online, no migration; read by the architecture session). Latest migration on main and in Production: **144**. Next free number: **145** (proposed for item 2b, not taken).

## Standing rules from the owner (2026-11-28)

- Separate sessions, each in its own worktree and branch from fresh `origin/main`.
- Models: Fable 5.2 for Tier 3 architecture plans and every independent review; Opus 5.5 for implementation from an approved plan, searches, counts, docs and test runs.
- Reviews: the owner launches every Tier 3 review, as AGENTS.md says (owner, 2026-11-28, replacing the first instruction). The coordinator prepares the review request each time with **only** the PR link, the exact head SHA, the tier and the [review template](templates/REVIEW_TASK.md): no summary of the change, no view on what is risky or safe, no author reasoning (owner, 2026-11-28). The owner launches the reviewer as a fresh session, never a fork, and reads its verdict directly. The coordinator never reviews.
- **Ledger and decision records (owner, 2026-11-28):** no standalone ledger PRs. Ledger and OWNER_DECISIONS updates are folded into the next PR that already goes to an independent review (plan, Release A, Release B), added before the review request so the reviewed head stays valid. Between reviewed PRs the coordinator keeps the ledger current on its branch (`docs/saas-ledger-catch-up`, pushed, no PR) without asking. The catch-up content goes into the Release A PR.
- One database change at a time: no new migration while another is unreleased. Read-only work may run in parallel.
- No merge or release during an online test window; **none is scheduled yet** (owner, 2026-11-28). The online module is not touched.
- The coordinator stops for the owner at: a Tier 3 architecture plan, any Production release (including a backup or data step), any merge, and any owner decision not already in the brief.

## Sources read

| Source | State |
| --- | --- |
| `CLAUDE.md`, `AGENTS.md` (main, including the coordinated Tier 2 flow of PR #229) | Read |
| `docs/ai/CURRENT_STATE.md`, `docs/ai/OWNER_DECISIONS.md` (main) | Read: head, Premium retirement, migration 143, roadmap sections |
| [Premium retirement plan](../architecture/plans/premium-retirement.md) (PR-r4) | Read: database design D4, data step D5, sequence, recovery |
| [SaaS readiness audit](../saas-audit.md) | Read. Committed on this branch 2026-11-28 (measured at `fb834e0`, migrations 001–142; its `anon` remark is closed by 143) |
| [SaaS decisions brief](../saas-decisions-brief.md) | Read. Pasted by the owner 2026-11-28 and saved verbatim on this branch |

## Queue

| # | Item | State | Next step | Waiting on |
| --- | --- | --- | --- | --- |
| 1 | Migration 143 (PR #232) | **Done.** Merged `ff8fb55` 2026-11-28 20:09 UTC, 143 applied 20:08 UTC, deployed; release record PR #233 merged `ad62fc3` | None for this queue | Owner's on-screen check (a real sign-in, the finance page's referral breakdown) is still open in CURRENT_STATE; it belongs to the 143 release, not to this queue |
| 2 | Remove four unused features (Premium leftovers, payroll, learning-style assessments, leave requests) | **Release A MERGED AND DEPLOYED** (#236 squash `5cc9138`, 2026-11-29 09:40 UTC; Production deployment `8143212298` success 09:42 UTC; no database change). Owner's on-screen check done 2026-11-29 from the director account (portal tabs not checked). **Release B RELEASED 2026-11-30: 144 applied 09:12 UTC, PR #237 merged `cb675d3` 09:14 UTC, deployed 09:15 UTC.** Before that: **PR #237 reviewed READY FOR FINAL REVIEW at `e26a7e7`** (2026-11-30; migration `144_unused_features_removal.sql`; **144 not applied**, not merged; no other migration is unreleased) | Owner-launched independent review of #237 → Production steps B2–B9, each with its own approval (pre-checks, backup, rehearsal on the restored copy, student step, homework files, 144, merge). **The one-working-day gap applies to the Production release of 144 (not before 2026-11-30), not to the implementation** | B10 closeout record written on PR #243 (2026-11-30); it reaches `main` when that PR is merged |
| 2b | Teacher pay fields: remove `taux_horaire`, `salaire_mensuel` and `iban` from `teachers`; keep `contract_type` | **Plan TPF-r1 written, PROPOSED, NOT APPROVED** (PR #243, 2026-11-30; [plan](../architecture/plans/teacher-pay-fields-removal.md)). Scheduled by the owner (2026-11-28) as the next small step after Release B. Tier 3 (migration on Production data). Production counts of 2026-11-30: 10 teachers, 1 hourly rate, 0 monthly salary, 0 IBAN (10 empty texts). Would take migration 145 | Owner-launched independent review of PR #243 → owner's approval with D1–D6 → implementation | Owner: launch the review |
| S | Sign-in reliability (found through CI, outside the brief; owner approved it as its own item on 2026-11-29): (S1) test-side diagnostics in the browser scripts, Tier 2; (S2) app-side retry of the profile read after sign-in and a loading state during the sign-in reload, Tier 3, needs its own architecture plan | **S1 merged** (#239 squash `3431af3`, 2026-11-30 00:04 UTC, on the owner's « Merge #239 »). **S2 not started**; it waits for what S1's logging shows in CI | S1 PR → owner-launched review (Tier 2) → merge decision. Then the S2 plan (Fable 5.2) | — |
| 3 | Step 1 of the brief, Essentiel modules, each its own outcome: (a) module on/off switches, (b) branding and contacts from settings, (c) one receipt template with the prefix as a setting, (d) programmes, levels, age bands and terms as editable lists | **Not started** | Starts after item 2; (a) first | — |
| 4 | « New center » script and « update all centers » script | Not in the coordinator's queue yet (brief, order of work 4) | — | — |
| 5 | Pilot with one center | Not in the coordinator's queue yet (brief, order of work 5) | — | — |

## Clean-up data steps named in the brief — listed only, not approved, not run

| Step | What the brief says | State |
| --- | --- | --- |
| DS-1 | Test data created 2026-11-21 by an account that is now a parent: 2 students, 3 receipts, 3 placement tests, 2 attendance rows | Listed. The 3 receipts are issued financial records: removing or voiding them is a Tier 3 finance step with its own plan and approval |
| DS-2 | One attendance row with a future session date | Listed |

## Production facts read on 2026-11-28 (read-only, counts only, at the owner's request)

One read-only query through the Supabase CLI (`transaction_read_only` = on). No names or contact data were read.

- Students with plan Premium: **1**.
- Charges with plan Premium: **2, both settled** (not voided, paid in full, balance zero, Yearly, not legacy). Receipts with plan Premium: **2**.
- Under the owner's decision these 2 charges and 2 receipts are **not written**; only the student moves to Standard.
- Rows in `payroll`: **0**; in `leave_requests`: **0**; in `learning_assessments`: **0**. If this still holds at release time, no export is needed for them.

## Item 2 — working plan (coordinator's proposal, nothing approved)

Risk tier: **Tier 3** (finance records, permissions, a destructive migration on Production data). Flow: architecture → owner approval → implementation → independent review → owner release approval → release → closeout.

1. **Architecture (one plan, one session).** Revise the Premium retirement plan to a new revision and extend it to the three other features, or write one new plan that supersedes its Release B. It must contain:
   - the exact path by which `plan_type` leaves `students`, `charges` and `receipts`: every function, view (`charge_balances`), constraint (`charges_yearly_formula_check` and the two plan checks), list command (`p_plan`) and immutability guard that reads it, rebuilt from its latest definition; proof that no amount, receipt number, receipt text or balance changes (before and after digests);
   - the 1 student still marked Premium moves to Standard; the 2 Premium charges and 2 Premium receipts are settled or issued and are not written;
   - payroll, learning-style assessments and leave requests: tables, policies, functions, capabilities (`manage_payroll`, `view_leave_requests`, `decide_leave_requests`), activity-log and notification references, rollback scripts and test fixtures that name them;
   - what is kept: `teachers` and the directory, portfolios, dismissal, authorized adults;
   - export, backup and recovery; the catalogue scan that proves nothing still names a removed object.
2. **Release A — application and code, no database change.** Pages, routes, navigation, portal sections, report sections and help-guide passages for the four features. One pull request unless the plan shows a reason to split.
3. **Release B — database.** One migration (provisionally 144) after a verified backup, an export of the removed tables, the Premium data step and the storage clean-up. Closeout documents after Production verification.

Facts already established on main (`ad62fc3`):

- Application code holds no `premium` or `plan_type` reference any more (Release A of 2026-10-09). What remains of Premium is database only, plus test scripts and rollback scripts.
- `plan_type` is named in 24 migrations, the latest being 139, 140 and 141; the finance command was last rebuilt in 125.
- Payroll, learning-style assessments and leave requests are still live in the application: 3 pages, 1 API route (`api/admin/payroll`), sidebar and navigation entries, sections in the parent, student and teacher portals and in reports, and 3 capabilities that exist in both the JavaScript list and the SQL list (a parity test compares them).
- `teachers` carries pay columns (`salaire_mensuel` and others in migration 001).

## Review of plan UFR-r1 (PR #235, head `16cd5ce`) — notes to carry

Verdict READY FOR FINAL REVIEW; no blocking finding. The reviewer's notes, to be bound into the approval record and the implementation briefs:

- **N1 (Release B):** the plan's sentence that no function reading `charge_balances` uses a row type or `*` is wrong: `public.crm_reserve_without_payment` declares `charge_balances%rowtype` and selects `*`. No behaviour consequence found. Correct the sentence and add to the 143 → 144 rehearsal a call of that function after 144, including from a session opened before it.
- **N2 (Release B):** migration 144 takes its starting finance digests before any lock, so a payment committed meanwhile makes it refuse (fail-closed, no data risk). Lock `charges`, `receipts`, `receipt_number_counters` and `financial_requests` before the first digest with a lock timeout, or run B8 in a quiet moment.
- **N3 (Release B tests):** `scripts/test-receptionist-browser.mjs` and `scripts/test-portal-readiness-browser.mjs` insert rows into removed tables; they need a Release B edit as well as the Release A one.
- Evidence limits stated by the reviewer: the rolled-back experiment (dropping `plan_type` rewrites no row) was not re-run; Production was not read.

## Review of Release A (PR #236, head `497d105`) — notes to carry

Verdict READY FOR FINAL REVIEW (2026-11-29); no blocking or important finding. Notes:

- **R1:** OWNER_DECISIONS said « the item 2 plan is not yet written or approved » next to the approval bullet. Corrected on the ledger branch; reaches `main` with the next reviewed PR (Release B).
- **R2:** stale ledger rows (PR #234 open, PR #235 proposed, a separate ledger PR), a six-cell row in a five-column table, and the first-message row on the 2 charges without a marker. Corrected on the ledger branch; reaches `main` with Release B.
- **R3:** the PR description did not mention the coordinator's documents commit. Corrected in the description on 2026-11-29 (no change of head).
- **R4:** the plan record says no guide picture shows an open « Enseignants » menu; `q12-enseignants.jpg` shows it open with only « Liste des enseignants ». Conclusion unchanged; wording to correct with Release B.
- **R5:** the untracked `docs/saas-audit.md` in the main checkout differs from the committed one and blocks a pull of `main` after the merge (see W0).
- The reviewer notes that the roadmap decisions in OWNER_DECISIONS can only be confirmed as worded by the owner.

## Release B pre-checks (step B2, 2026-11-30, read-only, counts only)

Seven read-only query files (`transaction_read_only` = on each time) and a read-only backup listing. Nothing written; 144 not run, not even as a dry run.

- **Matches the plan:** ledger ceiling 143; 1 Premium student (254 Standard), no Premium dates, no workshop membership; 2 Premium charges, both settled and not voided; 2 Premium receipts, not voided; `payroll`, `leave_requests`, `learning_assessments` and the five workshop tables all hold 0 rows.
- **Homework:** 0 registry rows, 0 bindings, 0 files; 0 unregistered objects in `documents`; 0 `premium_homework` notifications. **Step B7 is not needed.**
- **Exports (B5):** only the two the plan always takes: the Premium student set (1 student row, 0 membership rows) and the `id`/`plan_type` files for charges and receipts.
- **Other counts:** charges 338, receipts 361, `financial_requests` 146, 0 activity-log rows for the eight tables; teachers 10, of whom 1 has an hourly rate, 0 a monthly salary, 0 a real IBAN.
- **Finance digests** (as 144 computes them; full values in the release session's private notes): charges `338:58d16f88…`, receipts `361:63150823…`, balances `338:d48b4907…`, receipt counter EH = 470.
- **144's preconditions:** all match (the 12 function bodies, the `charge_balances` view, the storage checks, one `search_students_page` signature).
- **Backups:** Production offers none (empty list, no point-in-time recovery). The manual dump of B3 is the only way back after B8.

## Release B backup and rehearsal (steps B3 and B4, 2026-11-30)

- **B3 backup:** full dump taken 00:14–00:16 UTC with `supabase db dump`, about 16 MB, in the owner's private release-kit folder `2026-11-30-pre-144` (outside the repository; checksums in its `SHA256SUMS`; retention D5). Proven by two from-scratch restores into a private database: 132 tables restored, the 91 application tables and the sign-in data with Production's exact row counts, privileges equal to Production (101 tables, 625 functions, 19 column grants, default privileges). Production only read.
- **Finding on the backup method:** the dump files alone do not restore the migration ledger, the table/function/column privileges (a bare restore gives `anon` broad access again), the sign-up trigger that creates profiles and three storage triggers. The kit's `restore_all.sh` adds them and is the proven path. Earlier kits compared row counts only and likely share the gap. **Follow-up:** update the written backup recipe (docs, own review). *Done on PR #243 (architecture session, 2026-11-30): [WORKFLOWS](WORKFLOWS.md#production-backup-and-restore-proof).*
- **B4 rehearsal on the restored copy, all as expected:** exports (1 student row, 0 memberships; 338 charges and 361 receipts, 2 Premium each; checksum compared by hand); student step 1 changed then 0 on a second run; restore script works before 144; 144 dry run clean, apply committed, no guard refused; finance digests equal before and after and equal to B2; row versions of `charges` and `receipts` unchanged; the 4 Premium finance rows untouched; catalogue scan clean; second apply refused; permanent suite passes. **Locks on `charges` and `receipts`: about 0.22 s.** The copy and its exports were destroyed; the dump, scripts, counts and checksums are kept.
- **For B8:** the wrapper removes 144's own `begin`/`commit`, wraps the body in its transaction with a ledger guard first and ledger row 144 before commit; the dry run ends with a `DRYRUN_OK` sentinel; no export declaration needed (every removed table is empty).
- **For B6 — decided 2026-11-30:** the owner chose the wrapper variant (« Prepare the wrapper »); it is a deviation from the reviewed script file, limited to the psql-only lines, and must be listed line by line and rehearsed on a fresh restore before B6 is asked. Background: the student step and its restore use psql `\copy`, so they cannot run through the Management API path used so far. Either a psql connection to Production, or a wrapper variant of the script (precedent: the open-charge clean-up A4 of 2026-10-09 ran through the CLI wrapper with its psql-only line removed, by owner decision).

## Review of Release B (PR #237, head `e26a7e7`) — notes to carry

Verdict READY FOR FINAL REVIEW (2026-11-30); no blocking or important finding, no blocking test gap. The reviewer rebuilt 143 → 144 on a private database and diffed every rebuilt function. Notes for the release and the closeout:

- **B-N1 (closeout):** the plan's Release B record and this ledger's copy in the PR do not mention fix round 1 (`e26a7e7`); the PR body does. Record it at closeout.
- **B-N2 (step B6):** the Premium student step and its restore only check that the declared checksum looks like one; the operator must compare it with the export file by hand.
- **B-N3 (step B8):** migration 144 holds an exclusive lock on `charges` and `receipts` for its whole run; desk finance reads wait until it ends. Run it in a quiet moment (lock timeout 10 s).
- Wording: the plan asks the 143 → 144 rehearsal for an instalment on an old charge and a legacy-balance payment; those cases are covered by other suites at the head, not by the rehearsal itself.
- Base drift: CI ran against `5cc9138`; main has since moved through #238, #240, #241 (online, docs) and #239 (test scripts). The reviewer judged the evidence still valid for the first three; re-check before the merge at B9.

## Points raised at the start and how they were settled (owner, 2026-11-28)

| # | Point | Outcome |
| --- | --- | --- |
| C1 | Who launches a Tier 3 review | The owner, as AGENTS.md says. The coordinator prepares the review request |
| C2 | `plan_type` | The 2026-10-08 decision stands for financial records. Premium is removed everywhere else. Dropping `plan_type` from `charges`, `receipts` and `charge_balances` may be proposed only with proof that no guarded row is written and nothing changes; otherwise the column stays, unused |
| C3 | The 2 Premium charges | Both settled; not written |
| C4 | Permissions in Release A | The three capabilities stay until Release B |
| C5 | Backup | Full manual dump proved by a private restore, as for 143 |
| C6 | Permanent deletion | Approved for payroll, leave requests and learning-style assessments; export first only if rows exist at release time |
| C7 | Roadmap | The SaaS queue is recorded in OWNER_DECISIONS. Director CRM & Growth Intelligence is paused until the SaaS removals are done (owner, 2026-11-28: « Paused for now ») |
| C8 | Old numbering | The plan uses the next free number (144 today). PRs #121 and #124 are not this queue's |
| C9 | Audit file | Committed with the brief |
| C10 | Online test windows | None scheduled yet |

## Waiting on the owner

- **W0** — PR #243 (item 2b plan TPF-r1 with the Release B closeout record): launch the independent review (Tier 3, documents only). Then the plan's decisions D1–D6. Optional: the portal tabs of Release A were not checked on screen. (The earlier W0, the review of PR #237, is done.)

## Owner decisions recorded in this queue

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-28 | Remove entirely: Premium leftovers (the five `premium_*` tables, their policies, triggers and functions, the Premium columns, `plan_type` everywhere), payroll (keep the `teachers` table and directory), learning-style assessments, leave requests. Keep portfolios, dismissal and authorized adults. Two releases: (A) application and code, no database change; (B) database after a verified backup. The 1 student and 2 charges still marked Premium become Standard first. No amount or receipt number may change. **The part on the 2 charges was replaced by the owner's second message:** they are settled and are not written (see C2 and C3). | Owner's first message to the coordinator |
| 2026-11-28 | Answers on reviews, `plan_type`, deletion, teacher pay columns (kept for now; recommendation in the plan), permissions, backup and test window: see the table of points above and [OWNER_DECISIONS](OWNER_DECISIONS.md#saas-work-queue--decisions-2026-11-28) | Owner's second message |

## Sessions, pull requests and SHAs

| Item | Session | Branch | PR | Head SHA | State |
| --- | --- | --- | --- | --- | --- |
| Brief, audit, decisions entry, ledger | Coordinator | `docs/saas-ledger` | #234 | `16a37ff` | Closed unmerged 2026-11-29, superseded by #236 |
| Item 2 architecture | `saas-removals-arch` (Fable 5.2) | `docs/unused-features-removal-plan` | #235 | reviewed `16cd5cea185ad5ee8523797a18eac14fae223407`; approval record `09b7118` | Reviewed READY FOR FINAL REVIEW, approved (architecture only, D1–D5 = A), merged as `f0ba220` on 2026-11-28 |
| Release A implementation | `ufr-release-a` (Opus 5.5) | `claude/feat-unused-features-release-a-8f64b9` | #236 | `497d105256efa0c5e706db0d7dbd700425fa3ad7` (author's code `439487c`, plan record `d96e95f`, coordinator's documents `497d105`) | Reviewed READY FOR FINAL REVIEW on that head; merged as `5cc91384533748ea7ba1c5ea4bcfa9018ab185bc` on the owner's « Merge #236 »; deployed |
| Release B implementation | `ufr-release-b` (Opus 5.5) | `claude/feat-unused-features-release-b-b6ab04` | #237 | the reviewed head is the one named in the review request (author's head `aa1e483`, then the coordinator's records commit, docs only) | Implemented; not to be merged before 144 is applied to Production (plan steps B8–B9) |
| Diagnosis of the opportunities CI failure | `ci-opps-diagnosis` (Opus 5.5) | its own worktree, read-only | none | — | Done 2026-11-29; findings in the log |
| Sign-in diagnostics S1 | `ci-signin-logging` (Opus 5.5) | `claude/test-browser-signin-diagnostics-ad6aeb` | #239 | `76b254339e0d32d64c18e049abb4556ed48404a1` | Implemented (Tier 2, `scripts/**` only); CI green (Verify 46290206354); reviewed READY FOR FINAL REVIEW on that head; merged as `3431af35efa9040765912792a687fe5bce77a2d7`. Author's open points: reception and `browser-security` suites not wired; a crash before any catch prints nothing |
| Release B step B2 (read-only pre-checks) | `ufr-b2-prechecks` (Opus 5.5, started 2026-11-30) | its own worktree, no commits | none | — | B2, B3 and B4 done 2026-11-30 (sections above). B6, B8, B9 not approved |
| Item 2b architecture and Release B closeout (B10) | `teacher-pay-arch` (Fable 5.2, started 2026-11-30) | `claude/docs-teacher-pay-fields-plan-9aadf3` | #243 | the head named in the handoff | Plan TPF-r1 proposed; closeout record written; documents only; waiting for the owner-launched review |
| Ledger working copy | Coordinator | `docs/saas-ledger-catch-up` | none (no standalone ledger PRs) | — | Kept current; copied into each reviewed PR before its review request |

## Log

- **2026-11-30** — *(architecture session, at the coordinator's request)* Open point (1) of the entry below is settled and the Release B record on PR #243 is updated: the two plan-value files were **not** taken from Production before 144 (the coordinator's gap: its step list went from B4 to B6); the owner approved a rebuild (« Yes, rebuild them »); the release session rebuilt them about 15:00 UTC from the B3 dump restored with `restore_all.sh`, not from Production: charges 338 rows, 2 Premium, SHA-256 `3fdfb2f7ed85…`; receipts 361 rows, 2 Premium, `ff7c3cf476da…`. The kit's record says the checksums equal the B4 rehearsal files and the id sets equal Production's (read-only query 15:06:22 UTC); that nothing changed between the backup and 144 is reasoned from the B8 row-version check, not measured separately. Checksums, row counts and Premium counts re-checked on the files by the coordinator and by this session.
- **2026-11-30** — *(architecture session)* Open points found while writing the closeout, brought to the coordinator: (1) the two plan-value export files (`id`, `plan_type` of every charge and receipt) that UFR-r1 says are always taken are not in the kit from Production and no release record mentions them; the values are in the kept dump; (2) the plan asks to move the Premium retirement plan to `completed/`, not done because four test scripts name its path and this PR is documents only; (3) PR #242 (online) was merged and deployed after `cb675d3` and has no entry in CURRENT_STATE; (4) GitHub shows a second `success` status at 16:36:11 UTC on 2026-11-29 on the Release A deployment `8143212298`, cause not looked into.
- **2026-11-30** — *(architecture session)* Release B closeout record (step B10) written on PR #243: release record, fix round 1 (B-N1), the B6 wrapper deviation (B-N2), the lock time (B-N3) and the backup finding in the UFR-r1 plan; CURRENT_STATE (ledger 001–144, deployed source `cb675d3`), the plans index, FEATURE_INDEX, OWNER_DECISIONS, ARCHITECTURE, PRODUCT_RULES, SECURITY_RULES, the receipt model, the Premium retirement and Batch E status lines; the backup recipe written in WORKFLOWS. Sources: this ledger, GitHub, the migration file, the kit's record files (read, nothing copied). This ledger was taken as it stood from `docs/saas-ledger-catch-up` (`767396a`); the header lines, the rows of items 2 and 2b, W0, one sessions row and these log entries were then added or updated.
- **2026-11-30** — *(architecture session)* Item 2b plan TPF-r1 written (PR #243, draft opened early, documents only). Read-only Production counts, three query files, `transaction_read_only` on, counts only: ledger 144; 10 teachers (9 active); 1 hourly rate, 0 monthly salary, 0 IBAN (the column holds 10 empty texts); 13 activity-log rows about teachers, none with a pay value; nothing in the catalogue depends on or names the three columns; no column grant on `teachers`. Catalogue inventory read from the Release B author's private local database at 144 (read-only selects). Nothing applied anywhere.
- **2026-11-30** — Owner's on-screen check after Release B: « All fine » (student list, finance page, photo upload and download, director account). Verify on main `cb675d3` (run 46388624741) finished green. Item 2 is released; what remains is the B10 closeout record, to be carried by the item 2b plan PR. Item 2b architecture session launched (Fable 5.2).
- **2026-11-30** — **B8 DONE: migration 144 APPLIED on Production, committed 09:12:46–48 UTC** by the release session (file byte-identical to `e26a7e7`, md5 `afaa4ff0…3590`; wrapper rehearsed again on a fresh restore first; pre-check equal to B2 apart from the B6 student; dry run `DRYRUN_OK`, nothing kept; real run once; transaction 0.90 s against 0.19 s in rehearsal; post-checks clean: eight tables gone, no `plan_type` column left, finance digests equal to B2, anon privileges unchanged, ledger row 144 in the usual form). Record: `B8_PRODUCTION_RECORD.txt` in the kit's `b8` folder. Coordinator's own read-only check: ledger 144, no `plan_type` column, none of the removed tables, charges 338, receipts 361. **B9 DONE: PR #237 squash-merged as `cb675d3` at 09:14:12 UTC** (head `e26a7e7` matched, mergeable and clean re-checked just before); Production deployment `8161573576` success at 09:15:39 UTC; signed-out probes of the live site answer. Verify on main `cb675d3` (run 46388624741) was still running when this was written. Owner's on-screen check (student list, finance page, photo upload and download) asked, not yet reported. B10 closeout docs pending (fold into the next reviewed PR: this ledger, fix round 1 record B-N1, backup-recipe update, CURRENT_STATE ledger 001–144).
- **2026-11-30** — Owner approved B8 and B9 together (« Approve 144 + merge »). Release session `ufr-b2-prechecks` instructed to apply 144 through the guarded wrapper (pre-check, dry run `DRYRUN_OK`, real run once, post-checks; stop on any difference). The coordinator merges #237 only after a clean B8 report and its own check. Result not yet reported — a fresh master session must read that session and Production's ledger before anything else.
- **2026-11-30** — **B6 APPLIED on Production at 09:02:07 UTC** by the release session: export re-check equal (09:01:48), dry run `DRYRUN_OK` with nothing kept (09:01:57, checked 09:02:03), real run once `S1_COMMITTED` (1 student, 1 activity-log row), post-checks clean (finance digests equal to B2). Record: `B6_PRODUCTION_RECORD.txt` in the kit's `b6` folder. Coordinator's own read-only check afterwards: Premium students 0, Premium charges 2, Premium receipts 2, ledger 143, 1 student row touched in that window. Undo by the restore wrapper remains possible until 144. B7 skipped (no homework files). Next gate: B8 + B9.
- **2026-11-30** — Owner approved B6 (« Approve B6 »), B6 only. Release session `ufr-b2-prechecks` instructed to run it: export re-check, dry run, real run once, read-only post-checks; stop at any difference from the rehearsal. Result not yet reported.
- **2026-11-30** — B6 wrapper ready in the private kit (`2026-11-30-pre-144/b6/`): `s1_dryrun.sql`, `s1_run.sql`, `restore_dryrun.sql`, `restore_run.sql`, read-only export (1 student, 0 memberships, SHA-256 `5e2af195…c48d`). Rehearsed on a fresh restore via `restore_all.sh`: dry run `DRYRUN_OK`, real run 1 student + 1 activity-log row, second run no change, restore exact except `updated_at`, wrong-state tests all refused, finance digests equal to B2. Coordinator checked: the kit's copies of both reviewed scripts are identical to PR #237 at `e26a7e7`; the only reviewed lines removed are the psql-only ones; export file checksum recomputed and equal. Open point: the `--linked` path has not been tried with these multi-statement files on Production; the dry run is the proof, anything other than `DRYRUN_OK` is a stop. Undo by the restore wrapper is possible only before 144. B6 not approved.
- **2026-11-30** — Owner chose the wrapper for B6 (« Prepare the wrapper »). Release session `ufr-b2-prechecks` instructed to prepare and rehearse it only: wrapper for the student step and its restore, export by read-only query with checksum, dry run with `DRYRUN_OK`, guards, rehearsal on a fresh restore via the kit's `restore_all.sh`. No Production write; B6 not approved.
- **2026-11-30** — B3 and B4 done, every check passed; one finding on the backup method and one open point for B6 (psql). Brought to the owner.
- **2026-11-30** — Owner approved B3 and B4 (« Approve the backup »). The release session continues with the dump, the private restore proof and the rehearsal; the dump stays in a private folder outside the repository (retention D5).
- **2026-11-30** — B2 done: every result matches the plan; no stop condition. Next gate: the backup (B3) with the rehearsal on the restored copy (B4, owner's decision D2 = A).
- **2026-11-30** — Owner approved step B2 (« Approve pre-checks »). Release session `ufr-b2-prechecks` launched: read-only counts, digests, 144's catalogue preconditions and backup availability. No other step approved.
- **2026-11-30** — Owner pasted the independent review of PR #237: READY FOR FINAL REVIEW at `e26a7e7`, notes B-N1 to B-N3 above. Next gate: the owner's approval of the read-only pre-checks (B2). No Production step has been run.
- **2026-11-30** — PR #239 merged as `3431af3` at 00:04:23 UTC (head and CI re-checked just before). Follow-ups noted, not scheduled: wire the reception and `browser-security` suites; extend the redaction mask (review note 1). S2 still waits for a CI failure that shows the real status.
- **2026-11-30** — Owner pasted the independent review of PR #239: READY FOR FINAL REVIEW at `76b2543`, no blocking or important finding. Low notes: the personal-field mask misses `guardian_name`, `assignee_name`, `name` and bare phone numbers (synthetic data, negligible today); the 3-second timer is unref'd and could in theory let Node exit early (still a failure). The reviewer confirms no overlap with the newer `main`.
- **2026-11-29** — S1 returned as PR #239 (head `76b2543`, base `5cc9138`), CI green; review request given to the owner. `main` moved to `826269f` through PRs #238, #240 and #241 from other sessions (online whiteboard source and online docs; no migration; latest is still 143). PRs #237 and #239 still merge cleanly; their CI ran against `5cc9138`, to be re-checked against the new base before each merge.
- **2026-11-29** — PR #237: Verify 46282347937 green on `e26a7e7` at attempt 3 (attempts 1 and 2 failed only on the `browser-crm-opportunities` flake). Review request for `e26a7e7` given to the owner. The ledger copy inside the PR is the one of `4453812`; later entries live on this branch and travel with the next reviewed PR.
- **2026-11-29** — Owner: « Yes, both »: re-run CI on PR #237 to unblock it, and schedule the sign-in fix as its own item (queue item S). Failed job re-run on `e26a7e7`; session S1 launched. S2 (Tier 3) held until S1 shows the real failure.
- **2026-11-29** — Diagnosis returned (read-only, nothing changed). Cause of the stuck screen (high confidence): after sign-in the browser reads the profile once (`resolveProfile`, `src/lib/sessionProfile.mjs`; screen `ConnectionProblem` in `src/context/AuthContext.jsx`); a failed read that the client library does not retry (502, 504, 500, 401, abort) leaves « Connexion impossible » up until « Réessayer » is clicked. It fails closed: no role, no page. What makes the read fail in CI is not established (medium confidence; CI keeps no gateway logs; 10 local runs passed, forcing a 502 reproduces the exact CI page). History: the shard failed 7 of 17 attempts since 2026-11-27, three before #236; the older `browser-crm` shard had the same flake. PRs #236 and #237 are not implicated. Real users can hit it, rarely; retry works. Proposed, not implemented: app-side retry of the profile read (Tier 3, sign-in); test-side logging of browser console and non-2xx profile/auth responses (Tier 2). Brought to the owner.
- **2026-11-29** — Owner chose « Investigate it first ». Read-only diagnosis session `ci-opps-diagnosis` (Opus 5.5) launched: cause of « Connexion impossible » in `test-crm-opportunities-browser.mjs`, and whether real users could hit it. No code change, no PR. PR #237 waits at `e26a7e7` (CI red, not reviewed).
- **2026-11-29** — Fix round 1 on PR #237: head `e26a7e7` (three test scripts; two are online-module upgrade tests). Verify 46282347937: the three earlier shards pass; `browser-crm-opportunities` fails with « Connexion impossible », and fails again on one re-run of the same head. That shard has now failed 4 of 6 runs across PRs #236 and #237 (it passed on `4453812`). Coordinator stopped and asked the owner; no review request issued.
- **2026-11-29** — CI red on PR #237 at `4453812` (Verify 46254467238): shards `sql-and-concurrency`, `upgrades-from-122-to-128` and `upgrades-from-129-to-141` failed; the others passed. Sent back to the author session (fix round 1). No review request issued.
- **2026-11-29** — Release B session returned PR #237 (author head `aa1e483`, base `5cc9138`). The author lists 13 differences from the plan text in the PR body and the plan record (among them: 144 holds its own `begin`/`commit`; lock modes for review note 2; `search_students_page` gets a new signature; the two plan wording corrections R4 and N1). The PR also changes `.github/workflows/verify.yml` (the 143 → 144 rehearsal step). Coordinator added this ledger and the OWNER_DECISIONS correction (R1) to the PR, docs only.
- **2026-11-29** — Coordinator's error corrected at the owner's question: the plan's one-working-day gap is between the Production releases, not before implementing Release B. Release B implementation session launched the same day.
- **2026-11-29** — Owner's on-screen check of Release A, director account (owner's words): « /payroll returns 404, the reports page has no payroll tile or panel, the three removed pages no longer appear in the menu, and dashboard, finance and reports load normally. The portal tabs were not checked (no teacher, parent or student login used). » The owner's untracked original of `docs/saas-audit.md` in the main checkout was deleted on his instruction.
- **2026-11-29** — PR #236 merged as `5cc9138` at 09:40:31 UTC (head and CI re-checked just before). Production deployment `8143212298` reported success at 09:42:03 UTC. Signed-out probes of the live site: the three removed addresses redirect to the login page, and `POST /api/admin/payroll` answers 404. Signed-in screens not checked by the coordinator.
- **2026-11-29** — Owner pasted the independent review of PR #236: READY FOR FINAL REVIEW at `497d105`, notes R1–R5 above. PR description corrected (R3); R1 and R2 corrected on this branch; nothing pushed to the PR branch, so the reviewed head stands.
- **2026-11-29** — PR #234 closed as superseded by #236, on the owner's « Close #234 » (not merged; branch `docs/saas-ledger` kept).
- **2026-11-29** — The author could not reproduce the failure (script passes locally on `497d105` and on main `f0ba220`; no code changed). The failed job was re-run once on the same head and passed: Verify 46240622132 is green on `497d105` (attempt 2). Treated as a load flake of that shard, twice in a row. Review request for PR #236 at `497d105` given to the owner.
- **2026-11-29** — CI red on PR #236 at `497d105` (Verify 46240622132): only the shard `browser-crm-opportunities` failed, the same way as on the author's commit `439487c` (the Opportunités page shows « Connexion impossible »). Sent back to the author session to establish whether Release A causes it (fix round 1). No review request issued.
- **2026-11-29** — Release A session returned PR #236 (author head `d96e95f`, base `f0ba220`). Differences from the plan text reported by the author: no guard exception needed for three files; five guide sentences changed, not four; a CI step name left as is; the menu group « Enseignants & RH » keeps its name. Coordinator added the brief, the audit, the OWNER_DECISIONS section and this ledger to the PR (the content of PR #234 plus later entries), per the owner's rule on ledger PRs.
- **2026-11-29** — PR #235 merged as `f0ba220` (head `09b7118`, CI green re-checked before the merge; the merge call returned a network error but GitHub shows it merged at 21:25:39 UTC on 2026-11-28). Release A implementation session launched.
- **2026-11-28** — Owner approved plan UFR-r1 (architecture only) with D1–D5 = A. Approval record written into the plan on PR #235 (`09b7118`) and into OWNER_DECISIONS on this branch.
- **2026-11-28** — Owner pasted the independent review of PR #235: READY FOR FINAL REVIEW at `16cd5ce`, notes N1–N3 recorded above. Owner set the ledger rule (no standalone ledger PRs; fold into reviewed PRs; catch-up into Release A).
- **2026-11-28** — Owner scheduled the teacher pay fields removal (hourly rate, monthly salary, IBAN) as the next small step after Release B (queue item 2b). Owner set the review-request format (PR link, head SHA, tier, template only).
- **2026-11-28** — Architecture session returned plan UFR-r1 as PR #235 (head `16cd5ce`, CI green). PR #234 head frozen at `16a37ff` for review; later entries go to the catch-up branch.
- **2026-11-28** — The docs check refused the audit (the centre's e-mail addresses and phone number). With the owner's yes, those values were replaced by descriptions on 10 lines; paths and line numbers unchanged.
- **2026-11-28** — Owner answered the roadmap question: Director CRM & Growth Intelligence is paused until the SaaS removals are done. Recorded in OWNER_DECISIONS.
- **2026-11-28** — Owner pasted the brief and answered the open points. Brief and audit committed; OWNER_DECISIONS entry added; one read-only Production count run (facts above). Docs PR opened. Item 2 architecture session launched.
- **2026-11-28** — Coordinator started. Read the rules and state on main. PR #232 found merged (`ff8fb55`), 143 applied and deployed, record PR #233 merged (`ad62fc3`); item 1 closed without any action by this session. The brief could not be read. Ledger created. Nothing launched, nothing changed in the application, the database or Production.
