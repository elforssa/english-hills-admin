# SaaS work queue — coordinator ledger

Working ledger of the master coordinator session for the SaaS-readiness queue. It records the queue, the state of each item, the owner's decisions, pull requests and what is waiting on the owner, so that a fresh coordinator session can resume from this file alone. It is a tracking record, not an authority: [AGENTS.md](../../AGENTS.md), [CURRENT_STATE](CURRENT_STATE.md) and [OWNER_DECISIONS](OWNER_DECISIONS.md) win on any conflict.

- **Last updated:** 2026-11-28 (ledger created).
- **Branch of this ledger:** `docs/saas-ledger` (worktree `.claude/worktrees/saas-ledger`). Not merged; merging needs the owner's yes.
- **`origin/main` when last read:** `ad62fc3` (PR #233). Latest migration on main and in Production: **143**. Next free number: **144**.

## Standing rules from the owner (2026-11-28)

- Separate sessions, each in its own worktree and branch from fresh `origin/main`.
- Models: Fable 5.2 for Tier 3 architecture plans and every independent review; Opus 5.5 for implementation from an approved plan, searches, counts, docs and test runs.
- The reviewer receives only the PR, the exact head SHA and the [review template](templates/REVIEW_TASK.md). The coordinator never reviews.
- One database change at a time: no new migration while another is unreleased. Read-only work may run in parallel.
- No merge or release during an online test window. The online module is not touched.
- The coordinator stops for the owner at: a Tier 3 architecture plan, any Production release (including a backup or data step), any merge, and any owner decision not already in the brief.

## Sources read

| Source | State |
| --- | --- |
| `CLAUDE.md`, `AGENTS.md` (main, including the coordinated Tier 2 flow of PR #229) | Read |
| `docs/ai/CURRENT_STATE.md`, `docs/ai/OWNER_DECISIONS.md` (main) | Read: head, Premium retirement, migration 143, roadmap sections |
| [Premium retirement plan](../architecture/plans/premium-retirement.md) (PR-r4) | Read: database design D4, data step D5, sequence, recovery |
| `docs/saas-audit.md` | Read. **Untracked file in the main checkout only**; it is on no branch, so sessions in worktrees cannot see it |
| Project doc `claude/saas-decisions-brief.md` | **NOT READ.** It lives in the claude.ai Project and is not reachable from Claude Code. Waiting for the owner to paste it |

## Queue

| # | Item | State | Next step | Waiting on |
| --- | --- | --- | --- | --- |
| 1 | Migration 143 (PR #232) | **Done.** Merged `ff8fb55` 2026-11-28 20:09 UTC, 143 applied 20:08 UTC, deployed; release record PR #233 merged `ad62fc3` | None for this queue | Owner's on-screen check (a real sign-in, the finance page's referral breakdown) is still open in CURRENT_STATE; it belongs to the 143 release, not to this queue |
| 2 | Remove four unused features (Premium leftovers, payroll, learning-style assessments, leave requests) | **Not started** | Tier 3 architecture session (Fable 5.2) | Owner: answers W1–W6 below, then the go-ahead to launch the architecture session |
| 3 | Step 1 of the brief, Essentiel modules: (a) module switches, (b) branding and contacts from settings, (c) one receipt template, (d) programmes, levels, age bands and terms as editable lists | **Not started; cannot be scoped** | Read the brief | Owner: the brief |
| — | The two clean-up data steps named in the brief (list only, do not run) | **Not listed** | Read the brief | Owner: the brief |

## Item 2 — working plan (coordinator's proposal, nothing approved)

Risk tier: **Tier 3** (finance records, permissions, a destructive migration on Production data). Flow: architecture → owner approval → implementation → independent review → owner release approval → release → closeout.

1. **Architecture (one plan, one session).** Revise the Premium retirement plan to a new revision and extend it to the three other features, or write one new plan that supersedes its Release B. It must contain:
   - the exact path by which `plan_type` leaves `students`, `charges` and `receipts`: every function, view (`charge_balances`), constraint (`charges_yearly_formula_check` and the two plan checks), list command (`p_plan`) and immutability guard that reads it, rebuilt from its latest definition; proof that no amount, receipt number, receipt text or balance changes (before and after digests);
   - the order for the 1 student and 2 charges still marked Premium, and how the 2 charges are changed without weakening the charge guards;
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

## Conflicts and open points found at the start

| # | Point | Detail |
| --- | --- | --- |
| C1 | Who launches a Tier 3 review | AGENTS.md: the coordinated flow is Tier 2, client-only, on an allowed path list, and « Tier 3 never uses » it; for Tier 3 the owner launches the reviewer. The owner's instruction of 2026-11-28 has the coordinator launch every review. Items 2 and 3 are mostly Tier 3 or on excluded paths (payroll, settings, receipts, routes, middleware). |
| C2 | `plan_type` | OWNER_DECISIONS, 2026-10-08, Q2 option A: keep the `plan_type` columns, inert. The owner now asks for `plan_type` to be removed everywhere. This is a new owner decision that replaces Q2; it is recorded here and must go into OWNER_DECISIONS with the plan revision. |
| C3 | The 2 Premium charges | Q1 (2026-10-08): issued receipts and settled or voided charges are left untouched. Changing 2 charges to Standard is a write to guarded financial rows; if they are settled it contradicts Q1 unless the owner says so. If the column is dropped afterwards, the plan must say whether the change is needed at all. |
| C4 | Release A cannot be purely « no database » for permissions | The three capabilities exist in JavaScript and SQL and CI compares the two lists. Either they stay in both lists until Release B, or Release A carries a small migration. The plan decides; the default is: they stay until B. |
| C5 | Backup | The Supabase plan offers no backup or point-in-time restore. « Verified backup » means a full manual dump proved by a private restore, as for 143. OWNER_DECISIONS already makes this a hard prerequisite for the old Release B. |
| C6 | Permanent deletion | The owner accepted permanent deletion of workshop data after an export kept until the 2026/2027 school-year closure. No such decision exists for payroll rows, leave requests and learning-style assessments. Payroll rows are pay records. |
| C7 | Roadmap | OWNER_DECISIONS names Director CRM & Growth Intelligence as the next major outcome. The SaaS queue is a new roadmap decision that is not yet recorded there. |
| C8 | Old numbering | The Premium plan calls its database migration 114; the next free number is 144. Open architecture PRs #121 and #124 still propose 113 and 114. |
| C9 | Audit file | `docs/saas-audit.md` is untracked and was measured at `fb834e0`, migrations 001–142. Its remark on `anon` table privileges is closed by 143. |
| C10 | Online test windows | No dated window is recorded in the repository. The coordinator needs the dates to hold merges and releases. |

## Waiting on the owner

- **W1** — paste the brief (`claude/saas-decisions-brief.md`).
- **W2** — C1: who launches Tier 3 reviews.
- **W3** — C3: may the 2 Premium charges be changed, and are they open or settled (a read-only Production count needs its own authorization).
- **W4** — C6: export and retention for payroll, leave requests and learning-style assessments; do the pay columns on `teachers` stay.
- **W5** — C10: dates of the online test windows.
- **W6** — go-ahead to launch the item 2 architecture session; whether `docs/saas-audit.md` is committed with this ledger.

## Owner decisions recorded in this queue

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-28 | Remove entirely: Premium leftovers (the five `premium_*` tables, their policies, triggers and functions, the Premium columns, `plan_type` everywhere), payroll (keep the `teachers` table and directory), learning-style assessments, leave requests. Keep portfolios, dismissal and authorized adults. Two releases: (A) application and code, no database change; (B) database after a verified backup. The 1 student and 2 charges still marked Premium become Standard first. No amount or receipt number may change. | Owner's message to the coordinator |

## Sessions, pull requests and SHAs

| Item | Session | Branch | PR | Head SHA | State |
| --- | --- | --- | --- | --- | --- |
| Ledger | Coordinator | `docs/saas-ledger` | — | — | Created 2026-11-28 |

## Log

- **2026-11-28** — Coordinator started. Read the rules and state on main. PR #232 found merged (`ff8fb55`), 143 applied and deployed, record PR #233 merged (`ad62fc3`); item 1 closed without any action by this session. The brief could not be read. Ledger created. Nothing launched, nothing changed in the application, the database or Production.
