# SaaS work queue — coordinator ledger

Working ledger of the master coordinator session for the SaaS-readiness queue. It records the queue, the state of each item, the owner's decisions, pull requests and what is waiting on the owner, so that a fresh coordinator session can resume from this file alone. It is a tracking record, not an authority: [AGENTS.md](../../AGENTS.md), [CURRENT_STATE](CURRENT_STATE.md) and [OWNER_DECISIONS](OWNER_DECISIONS.md) win on any conflict.

- **Last updated:** 2026-11-29 (Release B is PR #237, with this ledger and the OWNER_DECISIONS correction; waiting for its independent review).
- **Where this ledger lives:** working copy on branch `docs/saas-ledger-catch-up` (pushed, no PR), kept current between reviewed PRs; a copy is added to each PR that goes to an independent review (first: Release A, PR #236). PR #234 held the first version; it was closed unmerged on 2026-11-29 as superseded by PR #236.
- **`origin/main` when last read:** `5cc9138` (PR #236). Latest migration on main and in Production: **143**. Next free number: **144**.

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
| 2 | Remove four unused features (Premium leftovers, payroll, learning-style assessments, leave requests) | **Release A MERGED AND DEPLOYED** (#236 squash `5cc9138`, 2026-11-29 09:40 UTC; Production deployment `8143212298` success 09:42 UTC; no database change). Owner's on-screen check done 2026-11-29 from the director account (portal tabs not checked). **Release B implemented on PR #237** (migration `144_unused_features_removal.sql`; not reviewed, **144 not applied**, not merged; no other migration is unreleased) | Owner-launched independent review of #237 → Production steps B2–B9, each with its own approval (pre-checks, backup, rehearsal on the restored copy, student step, homework files, 144, merge). **The one-working-day gap applies to the Production release of 144 (not before 2026-11-30), not to the implementation** | Owner: review of #237 |
| 2b | Teacher pay fields: remove `taux_horaire`, `salaire_mensuel` and `iban` from `teachers`; keep `contract_type` | **Scheduled by the owner (2026-11-28) as the next small step after Release B.** Not started. Tier 3 (migration on Production data): own count, export, plan, review and release approval; one database change at a time, so it takes its migration number only after 144 is released | Starts after item 2 Release B | — |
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

- **W0** — PR #237 (Release B): launch the independent review (Tier 3). Optional: the portal tabs of Release A were not checked on screen.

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
| Ledger working copy | Coordinator | `docs/saas-ledger-catch-up` | none (no standalone ledger PRs) | — | Kept current; copied into each reviewed PR before its review request |

## Log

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
