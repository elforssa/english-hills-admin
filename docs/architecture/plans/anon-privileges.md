# Anonymous role privileges (migration 143)

**Status: RELEASED 2026-11-28.** Migration 143 applied to Production at 20:08 UTC, PR #232 merged as `ff8fb55` and deployed, probes passed ([release record](#release-record--2026-11-28)). Originally implemented on a pull request the same day. Tier 3 (roles and grants). Independent of the SaaS work; the finding comes from the SaaS readiness audit of 2026-11-28 (its note on `anon` and its section 4.5).

## Approval record

Maroine, 2026-11-28, on the plan presented the same day (verbatim):

> Approved with the default-privileges change added to migration 143.
>
> Also:
> 1. Yes, run the read-only Production comparison first and show me any difference from your list before applying anything.
> 2. Add a permanent test asserting that anon cannot execute get_my_role(), since 40 "to public" policies rely on that. It should fail in CI if that grant ever appears.
>
> Then follow the usual Tier 3 path and stop for my release approval before Production.

The exact count is 41 policies written « to public » (Production and a clean local build agree).

## What 143 changes

| Object | Before (role `anon`) | After |
| --- | --- | --- |
| 23 tables: `activity_log`, `announcements`, `anon_rate_limits`, `app_config`, `assessments`, `attendance`, `authorized_adults`, `certificates`, `dismissal_logs`, `enrollments`, `groups`, `learning_assessments`, `leave_requests`, `messages`, `notifications`, `portfolios`, `premium_attendance`, `premium_group_memberships`, `premium_groups`, `premium_homework_submissions`, `premium_sessions`, `students`, `teachers` | SELECT, INSERT, UPDATE, REFERENCES, TRIGGER, MAINTAIN | nothing |
| 6 tables: `charges`, `financial_events`, `payroll`, `pending_roles`, `profiles`, `receipts` | SELECT, REFERENCES, TRIGGER, MAINTAIN | nothing |
| View `charge_balances` | SELECT, INSERT, UPDATE, REFERENCES, TRIGGER, MAINTAIN | nothing |
| View `legacy_receipt_reconciliation` | INSERT, UPDATE, REFERENCES, TRIGGER, MAINTAIN | nothing |
| Sequence `receipt_number_seq` | SELECT, UPDATE, USAGE | nothing |
| `public.get_referral_breakdown()` | EXECUTE for `PUBLIC` and `anon` (and `authenticated`, `service_role`) | `authenticated` and `service_role` only |
| Default privileges of `postgres` in schema `public` | a new table or sequence grants ALL to `anon` | grants nothing to `anon` |

Unchanged: `authenticated` and `service_role` (neither inherits from `anon`), every policy, RLS, every function body, and the clock functions `business_date`, `centre_utc_offset` and `centre_school_year`, which stay callable by `anon` on purpose (migration 125, asserted in `scripts/test-audit-follow-ups.sql`). The other 62 public tables already granted nothing to `anon`. Function default privileges are not changed: a new function still needs its own `revoke ... from public, anon`. The default privileges of `supabase_admin` are not ours to change; migrations create objects as `postgres`.

## Why nothing depends on these grants

- **What `anon` could do before 143** (tried on a local database at 142, in a rolled-back transaction): SELECT failed with `permission denied for function get_my_role` on 21 relations, returned zero rows on 9 (no policy applies to `anon`, or deny-all) and was refused on `legacy_receipt_reconciliation`; UPDATE failed the same way or touched zero rows; INSERT was refused everywhere. A caller with no login could only get an error or an empty list.
- **Public pages.** `/login`, `/login/callback`, `/auth/confirm`, `/inscription-compte` and the middleware read `profiles` or call `apply_pending_role` only after a session exists. `/inscription`, `/privacy` and `/api/public/inscription` touch no table.
- **Webhooks, forms and jobs.** `/api/public/crm-inquiry`, the Meta and Zoom webhooks, the three cron routes and `sendReceiptEmail` use the service-role key. The one server-side anon client (`src/app/api/admin/invite/route.js`) only calls `auth.signInWithOtp`.
- **`get_referral_breakdown`.** One caller: `src/app/(admin)/finance/page.jsx`, a signed-in page. For `anon` the call already failed on `get_my_role()`.
- **What was at stake.** 41 policies on these tables are written « to public », so they apply to `anon`. The only barrier was that `anon` cannot execute `get_my_role()` (revoked in 123). An anonymous INSERT on `premium_attendance` also reached a guard trigger before being refused.

## Production comparison (read-only, 2026-11-28)

One catalog query, run with `set transaction read only` (the answer carried `transaction_read_only = on`) on Production and on a clean local build at 142. Identical on both: ledger ceiling 142; the 32 relations and their `anon` privileges above; no `PUBLIC` or column-level grant in `public`; the 12 functions `anon` can execute (the three clocks, `get_referral_breakdown`, eight trigger functions); `get_my_role()` not executable by `anon`; the ACL of `get_referral_breakdown`; the six default-privilege entries for `public`; RLS enabled on all 91 tables; 41 policies « to public », none « to anon ». The single difference is outside the scope: the local image makes `supabase_realtime_admin` a member of `anon`, Production does not.

## Tests

- `scripts/test-anon-privileges.sql` (permanent, rolled back, shard `sql-and-concurrency`):
  - A. `anon` and `PUBLIC` cannot execute `get_my_role()`, `get_my_student_id()`, `get_my_teacher_id()`, `get_my_email()` or `get_visible_student_ids()`; every permissive policy that applies to `PUBLIC` or `anon` is either `false` or goes through `get_my_role()`;
  - B. no table, view, sequence or column in `public` grants anything to `anon` or `PUBLIC`;
  - C. the only non-trigger functions `anon` can execute are the three clocks;
  - D. a table and a sequence created in the test grant nothing to `anon`;
  - E. `anon` is refused on the tables, the sequence, `get_referral_breakdown` and `get_my_role`; the director still reads the breakdown and `profiles`; the receptionist is still refused.
- `scripts/test-anon-privileges-143-upgrade.mjs` (142 → 143, restore, re-apply): no row, function body, policy or trigger changes; exactly the 32 relations lose their `anon` entry and every other role's privileges on them are identical; one function grant and two default-privilege entries change, `anon` (and `PUBLIC` on the function) only; the 142 restore refuses while 143 is applied; the 143 restore gives back the 142 privileges exactly and refuses a second run.
- Local run on a private database-only stack (2026-11-28): both pass; so do the existing suites that act as `anon` or assert these grants (`test-rwr-follow-ups`, `test-portal-readiness`, `test-enrollment-group-consistency`, `test-finance-batch-e`, `test-online-learning`, `test-course-dates-close`, `test-crm-phase3`, `test-crm-rcc-a2`, `test-audit-follow-ups`, `test-catalogues`, `test-receptionist-batch1`, `test-audit-remediation`). GitHub's Verify is the reference for the full shards.

## Release plan (as approved; carried out, see the release record)

1. Fresh verified backup; re-run the read-only comparison (ledger at 142, the same 32 relations).
2. Dry run of the guarded wrapper on Production (`DRYRUN_OK`, rolled back), then apply 143 with its ledger row.
3. Read-only post-checks: the catalog assertions of suite B and C; `get_my_role()` still closed to `anon`.
4. Merge the pull request (no application code changes; the deployment is a formality).
5. Probes: sign in on `/login`; the finance page shows the referral breakdown; an anonymous REST read of `students` is refused.

Restore: `scripts/rollback/143_anon_privileges_restore.sql` (before the 142 restore, which refuses while 143 is applied). It restores a weaker state on purpose and needs its own approval.

## Release record — 2026-11-28

**Review and checks.** Independent review by a separate session: **READY FOR FINAL REVIEW**, no blocking findings, at head `5646fcfefa3bb958b843610adf25af84fac993e7` (base `fb834e0`); Verify run 46181724245 green on that head. Reviewer notes carried into the release: check that every `public` relation is owned by `postgres` before applying (done, step 1); nine relations change their anonymous answer from an empty list to a refusal (no caller found); a new function still needs its own revoke (covered by the permanent suite). Known small test gap: a policy written `get_my_role() = 'x' or true` would pass the policy ratchet.

**Owner approval (Maroine, 2026-11-28), on the release request listing these steps:** « Approve release ».

**Backup.** The Supabase plan offers none (`backups: []`, point-in-time recovery off, read the same day), so two hand-made artefacts were taken:
- a read-only privilege snapshot of every relation, column, function and default privilege (the exact pre-image of 143);
- a full manual dump (roles, schema, data including Auth, ledger), verified by restoring it into a private database: 132 tables, every application table's row count identical to Production, no application write during the dump.

**Timeline (UTC).**

| Time | Step | Result |
| --- | --- | --- |
| 19:57:50 | Read-only pre-check | Ledger 142/142; row 142 as recorded; the 32 relations and their `anon` privileges equal the reviewed list; all granted by and owned by `postgres`; no `PUBLIC` or column grant; `get_my_role()` closed to `anon` |
| 19:58–20:04 | Backup | Privilege snapshot, then roles, schema and data dumps, ledger and row counts; restore check passed |
| — | Wrapper rehearsal on a private clean database at 142 | Dry run `DRYRUN_OK`, apply, second run refused, permanent suite passes, restore returns to 142, dry run passes again |
| 20:07:48 | Re-check | Unchanged; no other active session |
| 20:07:49 | Production dry run (rolled back) | `DRYRUN_OK 143 relations_changed=32` |
| 20:08:10–18 | Apply, one transaction, with the ledger row | Committed |
| 20:08:44 | Read-only post-checks | Ledger 143/143, none missing; row 143 `0805d3d7dd13e032589ac1ba0988c7f5`, one statement, `anon_privileges`, same `created_by` as 142; no `anon` or `PUBLIC` privilege on any `public` relation or column; `anon` executes only the three clocks; `get_referral_breakdown` is `postgres`, `authenticated`, `service_role`; the identity helpers are closed to `anon` and `PUBLIC`; the default privileges of `postgres` in `public` no longer name `anon` for tables and sequences |
| 20:08 | Privilege snapshot again, compared with the first | 32 relations changed, all in `public`, `anon` entries only; one function (`get_referral_breakdown`, `PUBLIC` and `anon` only); two default-privilege entries, `anon` only; columns, schemas and owners identical |
| 20:09:04 | Squash-merge of PR #232, pinned to the reviewed head | `ff8fb551ffc144c5d793ff30cbf5236bd07c15ca`; the PR's files are identical to the reviewed head |
| 20:10:22 | Production deployment `8134985919` | `success` |
| after | Probes | Rolled-back SQL probe as `anon`: refused with 42501 on `students`, `profiles`, `receipts`, `charge_balances`, `pending_roles`, `get_referral_breakdown` and `get_my_role`; the clocks answer. REST with the publishable key and no login: `students`, `premium_groups`, `profiles` and `rpc/get_referral_breakdown` answer 42501. `/login` answers 200. |

**Notes.**
- `main` had moved by one commit between the review and the merge (`4cdfc89`, PR #231, a CRM hint text and its test; no migration, no file in common with PR #232). The reviewed head itself did not change; Verify on the merge commit (run 46184859233) finished green at 20:14:33 UTC, after the deployment.
- The wrapper's first guard refused twice during the rehearsal on a rehearsal ledger row that did not match Production's; nothing was applied by those runs.
- **Not checked by a person:** a real sign-in and the referral breakdown on the finance page. The owner or the director confirms both on screen.
- Legacy API keys are disabled on the project, so the REST probe used the publishable key.

**Recovery (only with the owner's separate approval).** `scripts/rollback/143_anon_privileges_restore.sql` (its own transaction; refuses unless 143 is applied), then remove ledger row 143. It runs before any 142 restore. Rehearsed on the release wrapper's result: it returns exactly the 142 privileges. No application redeploy is needed either way.
