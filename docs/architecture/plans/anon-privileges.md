# Anonymous role privileges (migration 143)

**Status: IMPLEMENTED ON A PULL REQUEST; migration 143 NOT APPLIED, NOT MERGED (2026-11-28).** Tier 3 (roles and grants). Independent of the SaaS work; the finding comes from the SaaS readiness audit of 2026-11-28 (its note on `anon` and its section 4.5).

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

## Release plan (needs the owner's release approval; not started)

1. Fresh verified backup; re-run the read-only comparison (ledger at 142, the same 32 relations).
2. Dry run of the guarded wrapper on Production (`DRYRUN_OK`, rolled back), then apply 143 with its ledger row.
3. Read-only post-checks: the catalog assertions of suite B and C; `get_my_role()` still closed to `anon`.
4. Merge the pull request (no application code changes; the deployment is a formality).
5. Probes: sign in on `/login`; the finance page shows the referral breakdown; an anonymous REST read of `students` is refused.

Restore: `scripts/rollback/143_anon_privileges_restore.sql` (before the 142 restore, which refuses while 143 is applied). It restores a weaker state on purpose and needs its own approval.
