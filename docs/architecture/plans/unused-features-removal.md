> **Status: APPROVED, ARCHITECTURE ONLY** (Maroine, 2026-11-28, at head `16cd5cea185ad5ee8523797a18eac14fae223407`; see the [approval record](#approval-record)). Revision **UFR-r1** (2026-11-28). Owner: Maroine. Risk tier: **3** (finance records, permissions, a destructive migration on Production data). Baseline: `origin/main` `ad62fc309f727f8d96073cebdcd52ad0a60ffff8` (PR #233), latest migration 143, next free number **144** (re-verify at implementation). **Release A is merged and deployed** as `5cc9138` ([#236](https://github.com/elforssa/english-hills-admin/pull/236), 2026-11-29; see the [Release A implementation record](#release-a-implementation-record)). **Release B is RELEASED (2026-11-30): migration 144 applied to Production, [#237](https://github.com/elforssa/english-hills-admin/pull/237) merged as `cb675d3` and deployed, the owner's on-screen check done** (see the [Release B release record](#release-b-release-record--2026-11-30)). The design text below is left as approved; where it says « planned » or « not applied », the release record is the current fact. This plan **supersedes the Release B design** (D4, D5, D7 and the provisional migration « 114 ») of [Premium retirement](premium-retirement.md) PR-r4, which stays the record of Release A. Planned, implemented, merged, deployed and Production-verified are distinct states.

# Owner summary

**Removing four unused features.** Premium leftovers, payroll, learning-style assessments and leave requests leave the platform completely, in two releases: first the screens and code, then the database. Portfolios, dismissal, authorized adults, the `teachers` table and the teacher directory stay.

## What will change

- **Release A (screens and code, no database change).** Three pages disappear: « Paie & RH », « Congés & absences » and « Profils d'apprentissage », with their menu entries. The teacher portal loses the tabs « Styles d'apprentissage » and « Congés »; the parent and student portals lose the learning-style tab; the reports page loses the « Paie nette » tile and the « Paie YTD » panel; the help guide loses the sentences about these features. Premium has no screen left since 2026-10-09, so Release A changes nothing for Premium.
- **Release B (database, one migration, 144).** Eight tables are dropped: the five `premium_*` tables, `payroll`, `leave_requests` and `learning_assessments`, with their 57 policies, their triggers and 15 functions. The Premium columns go: `students.plan_type` and the two Premium dates, the two storage-registry columns, the homework upload purpose and the homework notification type. Three permissions leave both lists together: `manage_payroll`, `view_leave_requests`, `decide_leave_requests`.
- **Before Release B:** the one student still marked Premium moves to Standard through a counted, exported, reversible step.
- **`plan_type` on charges and receipts:** the plan proposes to drop it (decision D1), because the proof you asked for exists: dropping a column rewrites no row, and every amount, receipt number, receipt text and balance is compared before and after. If you prefer, the column stays, unused; the plan covers both.

## What staff/users will be able to do

- Everything they do today, minus the three pages and the portal tabs. Nothing new is added.
- Teacher records keep contract type, salary, hourly rate and IBAN fields for now (your decision); the plan recommends removing the three pay fields later, as a separate step.

## What remains restricted

- No role gains anything. The only permission changes are removals.
- Charges and receipts stay read-only for browsers. The 2 settled Premium charges and the 2 issued Premium receipts are never written, in any option.

## UI impact

- Three routes and three menu entries removed; four portal tabs removed; one report tile and one report panel removed; four sentences of the help guide adjusted. A removed address shows the ordinary « page not found » to admin and director, and sends other roles to their home screen.
- The word « Premium » still appears where an old receipt or settled charge stores it in its description text (your 2026-10-08 decision, unchanged).

## Database impact

- Release A: none.
- Release B: one forward migration, in one transaction, without `CASCADE`. It refuses to run while a Premium student, a homework file or an unexported row remains. It ends with a scan of the whole catalogue proving that nothing still names a removed object, and with a comparison of finance digests taken at its start and at its end.
- Production today (coordinator's read of 2026-11-28, counts only): 1 Premium student; 2 Premium charges (settled) and 2 Premium receipts; `payroll`, `leave_requests`, `learning_assessments` hold 0 rows. Workshop-table and homework-file counts are not known and are a release pre-check.

## Important security decisions

- The functions that authorize every upload and download are rebuilt without the homework branch. This is the most sensitive edit; an allow/deny matrix per role and per purpose must be identical before and after.
- If D1 = drop, the payment command is rebuilt from its latest definition with two lines changed (it stops writing a plan value). Its replay rule for old requests is kept byte for byte.
- The capability list changes in JavaScript and SQL in the same pull request, so the parity test never sees them differ.
- The backup is a full manual dump proved by a private restore, as for migration 143. The plan asks to rehearse migration 144 on that private copy before Production (decision D2).

## Risks / owner review points

1. **Irreversible point.** After migration 144 commits, the dropped tables and columns come back only from the dump (which loses later activity) or by a forward fix. Everything before that point can be undone.
2. **D1** is yours: drop `plan_type` from charges and receipts (recommended), or keep it unused.
3. After Release B, the application cannot be rolled back to a build older than Release A.
4. Teachers lose the leave-request tab of their portal. No leave request exists in Production today.
5. Batch E release E-3 (payroll rules) has no object left; the plan asks you to withdraw it (decision D3).

---

# Why a new plan

[Premium retirement](premium-retirement.md) PR-r4 is the approved record of Release A and of the 2026-10-08 answers. Its Release B design was written against migrations 001–112 and is stale in five measured ways: the number 114 is taken; two of the functions it rebuilds were re-created in 133, and four objects it left alone (the student list, the receptionist student command, the payment command, the balances view) were re-created in 122–141 (latest definitions below); `notifications_type_check` gained two online types in 117; your 2026-11-28 decision narrows its Q2; and three other features now travel with it. Rewriting an approved record to add unapproved design would blur what was approved. So this plan is new, covers the four removals as one outcome, and replaces only PR-r4's Release B (D4, D5, D7, steps B0–B4). PR-r4's Q1 (old receipt text untouched), Q5, Q6 and Q7 stay in force and are applied here.

# Verified current state

## Baseline and evidence limits

- **Code:** static inspection of `origin/main` `ad62fc3`.
- **Database:** measured from the system catalogues of a private local database with migrations 001–143 applied (isolated Supabase database container, synthetic data only), not from migration text. Totals there: 91 tables and 2 views in `public`, 188 policies.
- **Experiment (local, rolled back):** on that database, with two synthetic charges, `charge_balances` was dropped, the two plan checks and `plan_type` were dropped from `charges` without `CASCADE`. Result: same file node, every row's `xmin` and `ctid` identical, the digest of every other column identical. PostgreSQL marks the column dropped in the catalogue and rewrites nothing.
- **Production:** not read by this task. The counts quoted come from the coordinator's read-only query of 2026-11-28. Every other Production fact is a release pre-check.
- **Sources not on `main`:** the brief (`docs/saas-decisions-brief.md`), the audit (`docs/saas-audit.md`), the ledger (`docs/ai/SAAS_LEDGER.md`) and the OWNER_DECISIONS section « SaaS work queue — decisions (2026-11-28) » were read from branch `docs/saas-ledger` (PR #234).

## Database inventory (catalogue at 143)

### Objects removed with their table

| Table | Columns | Policies | Triggers | Indexes | Constraints |
| --- | --- | --- | --- | --- | --- |
| `premium_groups` | 12 | 6 | 2 | 2 | 4 checks, 1 FK (teachers), PK |
| `premium_group_memberships` | 8 | 6 | 3 | 4 | 1 check, 2 FK, PK |
| `premium_sessions` | 15 | 9 | 4 | 6 | 6 checks, 4 FK, PK |
| `premium_attendance` | 8 | 6 | 3 | 2 | 2 checks, 3 FK, PK, 1 unique |
| `premium_homework_submissions` | 14 | 10 | 5 | 3 | 5 checks, 3 FK, PK |
| `payroll` | 17 | 3 | 3 | 3 | 2 checks, 1 FK (teachers), PK |
| `leave_requests` | 11 | 7 | 3 | 3 | 2 checks, 1 FK (teachers), PK |
| `learning_assessments` | 11 | 10 | 3 | 2 | 1 check, 1 FK (students), PK |

- **Policies (57).** They include the receptionist ones: restrictive `receptionist_deny` (payroll, homework) and `receptionist_insert_deny` / `receptionist_update_deny` / `receptionist_delete_deny` on the others; permissive `receptionist_premium_group_read`, `receptionist_premium_membership_read`, `receptionist_premium_session_read`, `receptionist_premium_attendance_read`, `receptionist_leave_request_read`, `receptionist_learning_assessment_read`, `receptionist_learning_assessment_insert`; and the restrictive `payroll HR staff only`. No policy on any other table names a removed object.
- **Triggers on these tables.** Every table: `receptionist_no_truncate` and its `set_updated_at` trigger. `payroll`, `leave_requests`, `learning_assessments`: `log_activity_t`. Workshop tables: `premium_sessions_guard_teacher_update`, `premium_sessions_validate_entitlement`, `premium_homework_asset_binding`, `premium_homework_guard`, `premium_homework_notify_teacher`, `premium_membership_guard`, `premium_attendance_guard`. The workshop tables have no activity-log trigger.
- **Grants.** `authenticated`, `service_role` and `postgres` hold table privileges; `anon` holds none since 143. They go with the tables.
- **Foreign keys into the removed tables from kept tables:** only `storage_assets_premium_session_id_fkey` and `storage_asset_bindings_premium_submission_id_fkey`.

### Objects on kept tables

| Kept table | Removed |
| --- | --- |
| `students` | columns `plan_type` (not null, default `'Standard'`), `premium_start_date`, `premium_end_date`; checks `students_plan_type_check`, `students_premium_dates_check`; trigger `students_sync_premium_membership_entitlement` |
| `storage_assets` | column `premium_session_id` and its FK; `storage_assets_purpose_check` rebuilt without `'premium_homework'` |
| `storage_asset_bindings` | column `premium_submission_id`, its FK and index `storage_asset_bindings_premium_submission_idx`; `storage_asset_bindings_check` rebuilt over the four remaining columns |
| `notifications` | `notifications_type_check` rebuilt without `'premium_homework'` (the two online types stay) |
| `charges` (D1 = A) | column `plan_type`; checks `charges_plan_type_check`, `charges_yearly_formula_check` |
| `receipts` (D1 = A) | column `plan_type` (default `'Standard'`); check `receipts_plan_type_check` |
| view `charge_balances` (D1 = A) | column `plan_type`; the view is dropped and re-created |

`charges` has no trigger. `receipts` has eight (numbering, hard-delete and truncate guards, activity log, e-mail, commitment guard, `updated_at`); none names `plan_type`.

### Functions dropped (15, exact signatures)

- `public.can_access_premium_group(uuid)`
- `public.create_receptionist_premium_group(uuid, text, uuid, smallint, time without time zone, text, text)`
- `public.save_receptionist_premium_membership(uuid, timestamp with time zone, uuid, uuid, date)`
- `public.save_receptionist_premium_session(uuid, timestamp with time zone, jsonb)`
- `public.save_receptionist_premium_attendance(uuid, uuid, text, timestamp with time zone)`
- `public.reserve_premium_homework_asset(uuid, uuid)`
- `public.guard_premium_attendance()`, `public.guard_premium_homework_write()`, `public.guard_premium_membership()`, `public.guard_premium_session_teacher_update()`, `public.validate_premium_session_entitlement()`, `public.notify_premium_homework_teacher()`, `public.sync_premium_membership_entitlement()`
- `storage_security.bind_premium_homework()`
- `public.report_payroll_by_teacher(integer)`

### Retained functions and views that name a removed object (rebuilt from the latest definition)

| Object | Latest definition | What is removed |
| --- | --- | --- |
| `public.teacher_can_see_student(uuid)` | [071](../../../supabase/migrations/071_teacher_academic_relationships.sql) | the two workshop clauses |
| `storage_security.can_write(uuid, text, uuid, uuid, uuid)` | [133](../../../supabase/migrations/133_receptionist_dossier_teaching.sql) | the homework purpose in the admin/director list; the student/parent branch that reads `s.plan_type = 'Premium'` |
| `public.resolve_storage_asset(uuid)` | 133 | the homework purpose and the two workshop joins |
| `public.reserve_storage_asset(text, uuid, uuid, uuid)` | [052](../../../supabase/migrations/052_premium_homework_workflow.sql) | the literal refusal of the homework purpose (an unknown purpose is already refused by `can_write`) |
| `storage_security.immutable_key()` | 052 | `premium_session_id` in the compared key |
| `portal_security.readiness_failures()` | [123](../../../supabase/migrations/123_portal_readiness.sql) | the « premium tables are not empty » check |
| `public.log_activity()` | 123 | the `payroll`, `leave_requests` and `learning_assessments` branches of the column list |
| `public.report_years()` | [124](../../../supabase/migrations/124_speed_as_the_centre_grows.sql) | the `payroll` years branch |
| `operational_security.capability_roles()` | [135](../../../supabase/migrations/135_receptionist_family_invitations.sql) | the rows `view_leave_requests`, `decide_leave_requests`, `manage_payroll` |
| `public.save_receptionist_student(uuid, timestamp with time zone, jsonb)` | [141](../../../supabase/migrations/141_desk_academics.sql) | `plan_type` in the insert column list and in the « unchanged prospect » test |
| `public.search_students_page(…, p_plan text, …)` (12 arguments) | [140](../../../supabase/migrations/140_catalogues.sql) | the `p_plan` argument and its filter line; this changes the signature, so the old one is dropped and an 11-argument one created with the same grants. The client has not sent `p_plan` since 2026-10-09. Its JSON rows lose the three student keys |
| `public.create_charge_payment_financial(jsonb)` (D1 = A) | [125](../../../supabase/migrations/125_audit_follow_ups.sql) | `plan_type` in the `charges` insert (column and fixed `'Standard'` value, with its comment) and in the `receipts` insert (column and `null`) |
| view `public.charge_balances` (D1 = A) | [122](../../../supabase/migrations/122_finance_corrections_numbering_guardrails.sql) | `c.plan_type` |

Not rebuilt, measured: `create_charge_payment(jsonb)` (no plan handling), `storage_security.can_insert_reserved_object`, every receipt trigger function, the conversion commands. Fourteen functions read `charge_balances`; none is a tracked dependent. *Corrected in Release B (review note 1):* thirteen name their columns; `public.crm_reserve_without_payment` declares `public.charge_balances%rowtype` and selects `*` from the view. It is not rebuilt: it resolves the re-created view, which the 143 → 144 rehearsal proves by calling it after 144 from a new session and from a session opened before 144. `academic_security.lock_learner` and `crm_security.student_candidates` return the `students` row type and follow the table automatically.

### Capabilities, storage, notifications, activity log

- **Capabilities.** `manage_payroll`, `view_leave_requests`, `decide_leave_requests` exist in `CAPABILITIES` ([roleAccess.mjs](../../../src/lib/roleAccess.mjs)) and in `capability_roles()`; `scripts/test-capability-parity.mjs` compares the two ([ADR-018](../decisions/ADR-018-one-capability-list.md)). No policy and no other function names them. `manage_learning_records` stays: portfolios use it.
- **Storage.** One purpose, `premium_homework`, in the `documents` bucket, with the two registry columns above. The other three features store no file.
- **Notification types.** Only `premium_homework`. Payroll, leave and learning-style have none.
- **Activity log.** `log_activity()` has a column list for three of the removed tables. Past `activity_log` rows that name them are history (decision D4).

## Application inventory (main at `ad62fc3`)

| Kind | Files |
| --- | --- |
| Pages (deleted) | `src/app/(admin)/payroll/page.jsx`, `src/app/(admin)/leave-requests/page.jsx`, `src/app/(admin)/learning-assessments/page.jsx` |
| API route (deleted) | `src/app/api/admin/payroll/route.js` (service-role insert into `payroll`; creation already refused since Batch E-1) |
| Library (deleted) | `src/lib/payroll/status.mjs` |
| Navigation | `src/components/layout/Sidebar.jsx` (three entries), `src/lib/navigation.mjs` (three return screens), `src/lib/roleAccess.mjs` (routes `/learning-assessments`, `/leave-requests`), `src/middleware.js` and `src/components/ProtectedRoute.jsx` (teacher allowlist entry `/learning-assessments`) |
| Entities and cache | `src/lib/entities.js` (`LearningAssessment`, `LeaveRequest`, `Payroll`), `src/lib/cacheInvalidation.mjs` (`'Payroll'` in `FINANCE_KEYS`), `src/lib/statusColors.js` (`PAYROLL_STATUS_COLORS`) |
| Portals | `teacher-portal/page.jsx` (tabs `learning` and `leave`, their loaders and the leave form), `parent-portal/page.jsx` (tab `learning`, state and loader), `student-portal/page.jsx` (tab `learning` and loader) |
| Reports | `reports/page.jsx` (header comment, `payrollQuery` calling `report_payroll_by_teacher`, totals, tile « Paie nette », panel « Paie YTD », subtitle text) |
| Help guide | `helpdesk/GuideContent.jsx` lines about « la paie et les salaires », « profils d'apprentissage », « voir … la paie », « décision sur les congés » (four passages). The other « paie » matches are the verb « payer » and stay. The one picture sampled (`q12-enseignants.jpg`) shows no removed entry; each picture is checked in Release A |
| Kept on purpose | `src/components/teachers/TeacherForm.jsx` (pay fields, owner decision), `src/lib/sentry-scrub.js` (its redaction list names pay keys; redacting more is harmless), `src/app/(admin)/online/page.jsx` (the sentence « Base de la paie manuelle » describes pay done outside the platform; online module not touched) |
| Premium | No application file names `premium` or `plan_type` (guarded by `scripts/test-premium-retirement-absence.mjs`); the Edge Function `sendReceiptEmail` does not either |

## Tests, fixtures and scripts that name a removed object

| Group | Files | Handling |
| --- | --- | --- |
| UI, route and API tests | `test-navigation.mjs`, `test-navigation-components.mjs`, `test-middleware-security.mjs`, `test-batch3a-security.mjs` (payroll API cases), `test-receptionist-browser.mjs`, `test-receipt-client-regressions.mjs`, `test-cache-invalidation.mjs`, `test-portal-readiness-browser.mjs`, `test-portal-readiness.mjs`, `test-portal-readiness-unit.mjs`, `test-ui-foundation-browser.mjs` | **Release A.** Updated only where they assert a removed screen, tab, route or the payroll API. Each changed assertion is listed in the PR |
| Database probes of removed tables | `test-batch3b-security.mjs`, `test-receptionist-dossier-teaching.sql`, `test-receptionist-batch1.sql`, `test-receptionist-locked-items.sql`, `test-receptionist-storage.mjs`, `test-audit-remediation.sql`, `test-portal-readiness.sql`, `test-anon-privileges.sql`, `test-rwr-follow-ups.sql`, `test-enrollment-group-consistency.sql`, `test-people-merge.sql`, `test-speed-as-the-centre-grows-*.sql` and `-local.mjs`, `test-no-retry-conflicts-local.mjs` | **Unchanged in Release A** (the tables still exist). **Release B** removes the cases that probe a dropped object and keeps every other case |
| Manifests | `scripts/fixtures/receptionist-policy-manifest.json`, `receptionist-function-classification.json`, `test-receptionist-permissions-equivalence-local.mjs` | **Release B.** Entries of dropped policies and functions removed; the `search_students_page` signature updated |
| Finance suites | `test-premium-retirement-finance.sql`, `test-receipt-charge-payments.sql`, `test-desk-payments.sql`, `test-paid-enrollment.sql`, `test-enrollment-at-payment.sql`, `test-receipt-concurrency.sh`, CRM suites (`test-crm-phase6/7/10/12*`, `test-crm-dgi-b2.sql`, `test-crm-rcc-a2-concurrency.py`) | **Release B.** If D1 = A, assertions on the *column* value are removed; assertions on text, amounts, numbers and replay stay. Payloads that still send `plan_type` stay: they are the old-client coverage |
| Pinned upgrade rehearsals | `test-premium-retirement-upgrade-112-setup.sql` / `-113-current.sql`, `test-premium-retirement-open-charges*.s*`, and the `*-upgrade.mjs` scripts of 117, 119–128, 131–143 | Each resets to its own pinned version and stays valid. Those that then migrate to the head get the usual ceiling bump to 144 and, where they compare the catalogue at the head, the removed objects in their expected difference. `test-online-learning-upgrade.mjs` (its « release-b-first » order) is **not changed** |
| Historical fixtures | `scripts/fixtures/receipt-migration-pre055.sql`, `supabase/manual/rwr_r0/local_fixture.sql` | Unchanged if they run before 144 in their rehearsal; adjusted only if they are loaded at the head |
| Absence guard | `scripts/test-premium-retirement-absence.mjs` | **Release A:** new rules for the three features (see tests) |
| `scripts/rollback/*` | 124, 125, 131–135, 139, 140, 141, 142, 143 restore scripts name removed objects (re-created function bodies, grants and policies) | **Bodies unchanged.** Each is valid only on a database at its own migration, and its rehearsal pins that version. Release B adds one header line to each of the eight: « not applicable once migration 144 is applied ». 127, 128, 137, 138 name nothing removed |
| One-off scripts | `supabase/manual/premium_retirement_open_charge_descriptions.sql` (run 2026-10-09), `scripts/egc-revert-m1.sql`, `scripts/portal-readiness-corrective.sql`, `scripts/generate-centre-clock.py`, `scripts/generate-rls-role-evaluation.mjs`, `scripts/migrateData.js`, `audit/remediation-report.md` | Historical records of steps already run or generators of past migrations. Unchanged, except `migrateData.js`, whose three table entries are removed in Release B |

# Owner decisions already made (binding)

From the owner's messages of 2026-11-28, as recorded by the coordinator (PR #234), and from 2026-10-08:

1. Remove entirely: Premium leftovers (the five `premium_*` tables, their policies, triggers and functions, the Premium columns), payroll (keep `teachers` and the directory), learning-style assessments, leave requests. Keep portfolios, dismissal and authorized adults.
2. Two releases: (A) application and code, no database change; (B) database after a verified backup. Release A keeps the three capabilities in both lists.
3. `plan_type`, verbatim: « my 2026-10-08 decision stands for financial records. Do not write to settled charges or issued receipts. Remove Premium everywhere else. The plan may propose dropping plan_type from charges, receipts and charge_balances only if it proves no guarded row is written and nothing changes; otherwise the column stays, unused. » No amount, receipt number, receipt text or balance may change.
4. Verbatim: « Permanent deletion of payroll, leave requests and learning-style assessments is approved. Export first only if any rows exist at release time. »
5. Teacher pay columns: kept for now; this plan gives a recommendation.
6. Backup: a full manual dump proved by a private restore, as for 143.
7. No online test window is scheduled; the online module is not touched.
8. 2026-10-08 (PR-r4): old receipt and settled-charge text is left untouched (Q1); the old request fingerprint stays accepted (Q7); workshop data is exported before deletion and kept private until the 2026/2027 school-year closure, access limited to the owner; homework notifications are deleted (Q6).

The coordinator's first note said the 2 Premium charges « become Standard first ». The owner's later answer replaces it: they are settled and are not written. This plan follows the later answer.

# Scope and non-goals

**In scope:** the removal of the four features from code, tests, help guide and database; the Premium student data step; exports, backup and storage clean-up; the capability list; documentation at closeout.

**Non-goals:** any change to receipt numbering, amounts, balances, voiding, e-mail delivery, enrollment or conversion behaviour; any rewrite of stored receipt or charge text; the online module; the teacher pay columns (recommendation only); module on/off switches and the other SaaS steps; the two clean-up data steps listed in the brief; any Production read or change by the architecture or implementation tasks.

# Design

## `plan_type`: exact treatment

### `students` (decided: Premium is removed)

1. **Data step S1** (before Release B, own approval): the Premium student becomes Standard and Premium dates are cleared. Script `supabase/manual/ufr_premium_students_to_standard.sql`:
   - target: `plan_type = 'Premium'` or a non-null Premium date;
   - **export first**, keyed by student id: `id`, `plan_type`, both dates, `updated_at`, `status`, `session_type`, `deleted_at`, plus every `premium_group_memberships` row of those students (the 054 trigger ends or deletes memberships when a student stops being Premium). Private storage only; the record holds row counts and SHA-256;
   - **counted and fail-closed:** the operator declares `ufr.export_rows` and `ufr.export_sha256`; the script raises and changes nothing if either is missing or the count differs from its target (expected today: 1);
   - one transaction; reports rows changed; a second run changes zero rows;
   - side effects to expect: `updated_at` moves, one activity-log row per student is written by the existing trigger, memberships end;
   - **reversible until migration 144:** `supabase/manual/ufr_premium_students_restore.sql` restores the students first, then the membership rows with their ids, from the export. The pair is rehearsed in CI on synthetic data.
2. **Migration 144** drops `students_plan_type_check`, `students_premium_dates_check`, then the three columns. It refuses to start while any student is Premium or has a Premium date.

### `charges`, `receipts`, `charge_balances`: honest evaluation

**Can « no guarded row is written » be proved? Yes.**

- `ALTER TABLE … DROP COLUMN` and `DROP CONSTRAINT` change the catalogue only. No row trigger fires (they are not row operations), and the six event triggers present are Supabase's own (schema-cache reload, extension grants). Measured in the rolled-back experiment above: same file node, same `xmin` and `ctid` on every row.
- The two settled Premium charges and the two issued Premium receipts are therefore not written. The receipt guards (`receipts_number_immutable`, `receipts_no_hard_delete`, `receipts_no_truncate`) are untouched and do not fire.
- Dropping a column leaves the old bytes inside each stored row until that row is next rewritten for another reason. The release must not run `VACUUM FULL`, `CLUSTER` or any table rewrite on `charges` or `receipts`.

**Can « nothing changes » be proved? Yes for everything you named; one stored value is lost.**

| Item | Finding |
| --- | --- |
| Amounts, receipt numbers, receipt text, balances | Not touched by the DDL. Proved by digests (below), inside the migration and again read-only after it |
| `charges_yearly_formula_check`, the two plan checks | Dropped by name before the column. They constrain only the plan value; no other rule depends on them. Nothing replaces them |
| Immutability guards and triggers of 122 and later | None names `plan_type` (catalogue search of every function body, trigger and policy) |
| List commands with `p_plan` | Only `search_students_page`, and it filters `students.plan_type`, not the finance tables |
| Finance command | Two inserts change (stop naming the column). Amount, discount, balance, numbering, snapshot and e-mail logic are the 125 text, unchanged |
| Request-fingerprint replay (Q7) | The fingerprint reads the plan word **from the request payload**, never from a column. Those two lines stay byte for byte, so a retry of any request committed before 144 still returns its original receipt. They are the one named exception of the catalogue scan |
| `charge_balances` | A view cannot lose a column by `create or replace`, so it is dropped and re-created from the 122 definition minus one line, with `security_invoker = true`, the same owner and the same grants (compared). No tracked object depends on it |
| Receipt e-mail function | Does not name `plan_type` |
| Application | Does not name `plan_type`; no screen reads the JSON key |
| Rollback scripts | Eight historical restore scripts name it; each belongs to its own migration and is not applicable after 144 (see inventory) |
| **What is lost** | The column value itself: the word `Premium` on 4 rows and `Standard` or empty on the others. It was shown on no screen since 2026-10-09. The description text of those records (for example `Yearly · Premium · 2026/2027`) is not touched and still says it. The value also survives in the dump and in a two-file export (`id`, `plan_type`) taken before the release. Putting it back into the database would require writing the guarded rows, so inside the database the loss is permanent |

**Conclusion.** The proof you asked for exists, so the plan proposes the drop (decision D1, option A). What speaks for it: every new center's database would otherwise carry a column and two checks that spell « Premium », and the payment command would keep writing a fixed `'Standard'` on every Yearly charge only to satisfy a retired rule. What it costs: the payment command is re-created once more (two lines), and the view is re-created. If you choose option B, the three items stay exactly as they are, the payment command and the view are not touched by 144, and the catalogue scan carries them as named exceptions.

### Before/after proof (both options)

Taken read-only before the release (pre-check), computed again **inside migration 144** at its start and at its end (the migration raises on any difference), and read again after it:

- **Charges:** count; SHA-256 over every row ordered by id of `id`, `student_id`, `enrollment_id`, `session_type`, `service_description`, `level`, `gross_amount`, `discount_amount`, `due_date`, `school_year`, `legacy`, `legacy_receipt_id`, `voided_at`, `voided_by`, `void_reason`, `created_at`, `updated_at`, `created_by` (every column except `plan_type`).
- **Receipts:** count; SHA-256 over every column except `plan_type`, ordered by id. This covers `receipt_number`, `service_description`, every amount and snapshot, status, void and e-mail fields.
- **Balances:** SHA-256 over `id`, `net_amount`, `paid_amount`, `balance`, `settlement_status` from `charge_balances`; totals of the three amounts.
- **Counters:** every row of `receipt_number_counters`, and `last_value` / `is_called` of `receipt_number_seq` (plain selects; never `nextval`).
- **Row versions:** SHA-256 over `id`, `xmin`, `ctid` of `charges` and of `receipts`. Equal digests prove no row was written.
- **Other:** counts of `financial_requests` and `charge_discount_reasons`.
- The 2 Premium charges and 2 Premium receipts are listed by id in the private release notes with their own `xmin`; the same values must be read after the release.

## Release A — application and code (no database change)

One pull request. A split would only separate deletions that share the same navigation, portal and test files.

**Scope**

- Delete the three pages, the payroll API route and `src/lib/payroll/`.
- Remove the menu entries, return screens, route-to-capability entries and the teacher allowlist entry; the three entity wrappers; `'Payroll'` from `FINANCE_KEYS`; `PAYROLL_STATUS_COLORS`.
- Portals: remove the four tabs with their loaders, state and the leave form.
- Reports: remove the payroll query, totals, tile and panel; the subtitle becomes « Synthèse présences et finance. »; the loading and error handling no longer wait for payroll.
- Help guide: adjust the four passages; check every picture under `public/helpdesk/` and retake any whose open menu shows a removed entry (guide version noted in the PR).
- **The three capabilities stay** in `CAPABILITIES` with a comment naming Release B, and stay in SQL untouched. No migration file is added, so `scripts/test-capability-parity.mjs` passes unchanged.
- Extend the absence guard to `payroll`, `leave_request`, `LeaveRequest`, `leave-requests`, `learning_assessment`, `LearningAssessment`, `learning-assessments`, « Paie & RH », « Congés & absences », « Profils d'apprentissage ». Allowlist, each with its reason: the three capability entries in `roleAccess.mjs`, the pay fields of `TeacherForm.jsx`, `sentry-scrub.js`, the online-page sentence.
- `TeacherForm.jsx` is not changed.

**What people see change**

| Who | Change |
| --- | --- |
| Admin, director | « Paie & RH », « Congés & absences », « Profils d'apprentissage » gone from the menu; their addresses show « page not found ». Reports show no pay figures |
| Receptionist | « Congés & absences » and « Profils d'apprentissage » gone; their addresses send her to her home screen. Her guide no longer mentions them |
| Teacher | Portal tabs « Styles d'apprentissage » and « Congés » gone; `/learning-assessments` sends them to their portal |
| Parent, student | The learning-style tab gone |

**Proof that the application works against the unchanged database**

- The PR adds no file under `supabase/`. CI runs the full lane on a database at 143.
- After Release A no code reads or writes `payroll`, `leave_requests`, `learning_assessments`, `report_payroll_by_teacher` or any workshop object: proved by the absence guard and by `npm run build` (a dead import fails the build).
- Parity test unchanged and green. Database suites unchanged and green, including the RLS probes of the three tables.
- Local browser walk-through with synthetic data: each role's menu, each portal, the reports page with and without finance rights, the three removed addresses for an admin and for a restricted role.
- A browser tab opened before Release A keeps working: the tables are still there.

## Release B — database (one migration)

File `supabase/migrations/144_unused_features_removal.sql` (number re-verified at implementation). One transaction. No `CASCADE` anywhere. Functions keep their owner, security mode, `search_path` and grants.

### Order of operations

1. **Guards (fail closed).** Raise unless all hold:
   - no student has `plan_type = 'Premium'` or a Premium date;
   - no `storage.objects` row matches a `storage_assets` row of purpose `premium_homework` (join on bucket and path);
   - for each of the eight removed tables, the table is empty **or** the operator has declared its exact row count in the setting `ufr.exported_rows` (a JSON object, table name to count) together with `ufr.export_sha256`. On a new or CI database the tables are empty and nothing is declared;
   - the same declared-count rule for `storage_assets` of the homework purpose, their bindings, and `notifications` of type `premium_homework`.
2. **Starting digests** (section above) into a temporary table.
3. **Re-create the retained functions** from their latest definitions (table above), so that none names an object about to go. `search_students_page`: create the 11-argument function, copy the grants, drop the 12-argument one.
4. **Drop the cross-table trigger** `students_sync_premium_membership_entitlement`.
5. **Registry rows:** delete the homework bindings, the homework `storage_assets` rows and the homework notifications.
6. **Storage registry and notifications shape:** drop `storage_asset_bindings_check`, the FK, the index and the column `premium_submission_id`, add the check back over four columns; drop the FK and the column `storage_assets.premium_session_id`; re-create `storage_assets_purpose_check` without the homework purpose; re-create `notifications_type_check` from **its current list minus that one value** (read from the catalogue as 117 did, refusing an unexpected shape), so the online types are kept whatever the list is.
7. **Tables,** each with plain `DROP TABLE`: `premium_attendance`, `premium_homework_submissions`, `premium_sessions`, `premium_group_memberships`, `premium_groups`, `payroll`, `leave_requests`, `learning_assessments`.
8. **Functions:** the 15 listed, by exact signature (trigger functions after their tables).
9. **Students:** the two checks, then the three columns.
10. **Finance (only if D1 = A):** drop view `charge_balances`; drop `charges_yearly_formula_check`, `charges_plan_type_check`, `receipts_plan_type_check` by name; drop `charges.plan_type` and `receipts.plan_type`; re-create `charge_balances`; `revoke all` then grant exactly the privileges read at step 2.
11. **Ending digests** compared with step 2; raise on any difference.
12. **Catalogue scan** (below); raise on any unexpected match.
13. `notify pgrst, 'reload schema';`

Why no `CASCADE`: a view, a foreign key or a policy on another table that depends on a dropped object makes the migration fail instead of vanishing silently. PostgreSQL does not track names inside function bodies; the scan closes that gap.

### Catalogue scan

Run inside the migration (step 12), in the CI rehearsal, and read-only after Production. Case-insensitive tokens: `premium`, `plan_type`, `p_plan`, `payroll`, `leave_request`, `learning_assessment`. Searched in every schema except `pg_catalog`, `information_schema` and `pg_toast*`:

- relation, column, constraint, index, trigger, policy, function and argument names;
- function bodies (`pg_proc.prosrc`) and argument lists;
- policy expressions, view and materialized-view definitions, trigger definitions, constraint definitions, index definitions, column defaults;
- object comments (`pg_description`).

**Named exceptions, exhaustive:**

- D1 = A: exactly one. `public.create_charge_payment_financial(jsonb)` contains `plan_type` on two lines, as a **key of the request payload** (the Q7 replay rule). The scan checks that it is exactly those two lines.
- D1 = B: additionally the columns `charges.plan_type`, `receipts.plan_type`, `charge_balances.plan_type`, the three checks, and the two insert lines of the payment command.

The scan covers the schema, not stored data: old `activity_log` rows and old receipt text are history and are not scanned.

### Capability list and parity

The PR of Release B removes `canManagePayroll`, `canViewLeaveRequests`, `canDecideLeaveRequests` from `CAPABILITIES` and the three rows from `capability_roles()` (rebuilt from 135) **in the same commit**, so the parity test compares equal lists on every CI run. Between applying 144 and deploying that PR (minutes), the deployed JavaScript still lists three names that no screen uses since Release A; nothing depends on them.

### Storage clean-up for homework files

1. Pre-check (read-only): count and total size of `storage_assets` with the homework purpose, their bindings, and the matching `storage.objects` rows; list any object in the `documents` bucket that no registry row points to.
2. If any file exists: download the files and export the registry rows to the owner's private storage; delete the objects **through the Storage API** (never by SQL on `storage.objects`); verify none remains.
3. Migration 144 refuses to run while one remains (guard 1) and deletes the registry rows itself (step 5).

If the count is zero, step 2 is skipped and recorded as such.

### Export rules

| Data | Rule |
| --- | --- |
| Workshop data: the five tables, homework registry rows, homework notifications, homework files | Exported whenever any row or file exists (2026-10-08 decision). Kept private, access limited to the owner, until the 2026/2027 school-year closure |
| `payroll`, `leave_requests`, `learning_assessments` | Exported **only if rows exist at release time** (owner, 2026-11-28). Today each holds 0 rows |
| Premium student restore set | Always, before step S1 |
| Plan values (D1 = A): `id`, `plan_type` of every charge and every receipt | Always, two files. Cheap, and the only copy outside the dump |

Exports are CSV files with a row count and a SHA-256 each. They never enter the repository, a PR, a log or a chat; the release record holds counts and checksums only. Retention of the dump and of the exports other than workshop data: decision D5.

### Backup

As defined by the owner and done for 143: a full manual dump (roles, schema, data including Auth, the migration ledger), taken with no application write in progress, and **proved by restoring it into a private database** whose table list and per-table row counts equal Production. Homework files are not in a database dump; they are covered by the export above. The Supabase plan has no backup or point-in-time recovery, so this dump is the only way back after step B8. *Added at closeout (2026-11-30):* the dump files alone do not restore the migration ledger, the privileges or four triggers; a restore must use the kit's `restore_all.sh`, and the proof compares privileges as well as row counts. See the [release record](#release-b-release-record--2026-11-30) and the written [recipe](../../ai/WORKFLOWS.md#production-backup-and-restore-proof).

### Release sequence and owner gates

| Step | Owner gate | Action |
| --- | --- | --- |
| A1 | Approval of this plan | Implement Release A; CI; independent review launched by the owner |
| A2 | « Approve merge of Release A » | Merge, automatic deployment, verification on screen (menus, portals, reports, removed addresses) |
| B1 | (same plan approval, with D1 answered) | Implement Release B on its own PR after A2; CI including the 143 → 144 rehearsal; independent review launched by the owner. The PR is not merged yet |
| B2 | « Approve the read-only pre-checks » | Counts listed below. Results (counts only) go to the owner |
| B3 | « Approve the backup » | Full dump and private restore proof |
| B4 | Same gate as B3, if D2 = A | Rehearsal on the private restored copy: exports, S1, storage guard, dry run of 144, digests. The copy is destroyed afterwards |
| B5 | Covered by B3 when rows exist | Exports (table above); checksums recorded |
| B6 | « Approve the Premium student step » | S1 with its export; proof of zero Premium students; second run changes nothing |
| B7 | « Approve deletion of homework files » (only if any exist) | Storage API deletion; verification |
| B8 | « Approve release B » | Fresh digests; migration 144 through the guarded wrapper used for 143 (dry run in a rolled-back transaction, then apply, second run refused); read-only verification: ledger 001–144, catalogue scan, digests equal, counters equal, the four Premium finance rows' `xmin` unchanged, parity query, anonymous probes |
| B9 | Same gate as B8 | Merge the Release B PR within minutes; deployment; on-screen check of a student list, the finance page, and an upload and a download of a student photo. No real payment is created for the check |
| B10 | — | Closeout documents PR (Tier 2 docs), with the release record |

Release A and Release B are at least one working day apart, so that no browser tab from before Release A is still open when the tables go. No step runs during an online test window if one is scheduled by then.

**Read-only pre-checks (B2), counts only:** students by `plan_type` and with Premium dates; rows in each of the eight tables; homework registry rows, bindings, objects and bytes; unregistered objects in `documents`; notifications of type `premium_homework`; charges and receipts by `plan_type` (expected 2 and 2 Premium), and whether the 2 Premium charges are still settled and not voided; `activity_log` rows by target table for the eight tables; the definition of `notifications_type_check`; the ledger ceiling (expected 143); the digests of the proof section; `financial_requests` count; teachers with a non-null `taux_horaire`, `salaire_mensuel` or `iban` (for the recommendation below, counts only).

## Teacher pay columns — recommendation

Kept for now by owner decision; nothing in this plan touches them. Measured: `teachers` carries `contract_type`, `taux_horaire`, `salaire_mensuel` and `iban`. After Release A the only code that reads or writes the last three is the admin teacher form; no function, view or policy names them.

**Recommendation: remove `taux_horaire`, `salaire_mensuel` and `iban` in a separate small outcome after Release B; keep `contract_type`.**

- With payroll gone they serve no feature. Pay is done outside the platform (the online page says so).
- A bank account number and a salary are the most sensitive staff data in the database. A product sold to other centers should not hold them without a feature that needs them.
- `contract_type` is a plain staff descriptor, shown in the directory and recorded in the activity log; it stays.
- It is separate because Production probably holds real values: it needs its own count, export and approval, and its own small migration. Until then nothing is exposed that is not exposed today.

# Security boundaries

- Roles, RLS helpers, finance authority and the conversion boundary are unchanged. Permissions are only removed: 57 policies with their tables, 4 receptionist workshop commands, 3 capabilities, the homework purpose.
- **Storage functions.** Before/after comparison for `can_write`, `resolve_storage_asset`, `reserve_storage_asset`, `immutable_key` and the unchanged `can_insert_reserved_object`: identical owner, security mode, `search_path` and execute grants; identical allow/deny matrix per role (admin, director, receptionist, teacher, student, parent, anon) and per kept purpose (`student_photo`, `teacher_photo`, `portfolio`, `enrollment_document`, `legacy_unclassified`); the homework purpose refused for everyone.
- **`teacher_can_see_student`.** A teacher linked through a group or enrollment still reads the student; one with no link still cannot.
- **Payment command (D1 = A).** Same owner, definer mode, `search_path` and ACL (`postgres` only); the public wrapper is not touched. A textual diff against the 143 body shows only the two insert edits.
- **`charge_balances`.** `security_invoker = true` and the grants are compared before and after; `anon` holds nothing (143).
- `anon` gains nothing: the anonymous-privileges suite of 143 passes after 144, and the new function signature of `search_students_page` is granted to `authenticated` and `service_role` only, as before.
- Exports and the dump contain personal and financial data. They stay in the owner's private storage. No Production credential is stored in the repository.
- No RLS is disabled, no test is weakened, no `service_role` shortcut is added.

# Invariants

1. No amount, receipt number, receipt text, snapshot, balance or counter changes. Proved by digests inside the migration and after it.
2. No row of `charges` or `receipts` is written by Release B. The 2 settled Premium charges and 2 issued Premium receipts are never written by any step of this plan.
3. Old receipt and settled-charge description text is not rewritten (2026-10-08, Q1).
4. A retry of a payment request committed before 144 returns its original receipt (Q7).
5. Release A adds no migration and leaves the three capabilities in both lists.
6. The JavaScript and SQL capability lists are equal at every commit.
7. Kept and unchanged in behaviour: portfolios, dismissal, authorized adults, `teachers` and the directory, every upload and download of the kept purposes, the online module.
8. No `CASCADE`. Every guard fails closed.
9. Every Production read, backup, data step, file deletion, migration and merge has its own owner approval.

# Test strategy

**Release A (no database change)**

- `npm test` (with the extended absence guard), `npm run test:navigation`, `npm run test:middleware`, `npm run lint`, `npm run build`.
- Updated UI, route and API tests (inventory). The payroll API test now expects the route to be absent; attendance and invitation cases are kept.
- Full CI lane on a database at 143; database suites and the parity test unchanged.
- Local browser walk-through, synthetic data (list above).

**Release B**

- **143 → 144 upgrade rehearsal** (`scripts/test-unused-features-removal-144-upgrade.mjs`, wired into `verify.yml`): reset to 143; seed, through the real commands where they exist, a Premium student with dates and memberships, workshop groups, sessions, attendance, homework with registry rows, a homework notification, payroll, leave and learning-style rows, Yearly charges with `Premium` and `Standard` and their receipts (one settled), an Adults charge, a voided receipt, a legacy charge, and committed payment requests with their keys. Then:
  - 144 refuses while the Premium student remains; refuses while a homework object remains; refuses when a table holds rows and no count is declared; refuses on a wrong declared count;
  - export, S1, second run of S1 changes nothing; restore script returns students and memberships to the export; S1 again;
  - 144 applies; every listed object is gone; the catalogue scan returns only the named exception;
  - finance digests, counters and row versions equal before and after; the seeded Premium charges and receipts keep their `xmin`;
  - each committed request key retried with its original payload returns the original receipt with `replayed: true`, no new receipt, counter unchanged; a new Yearly payment, an instalment on an old charge and a legacy-balance payment produce the same text, amounts and numbering as on 143;
  - the storage and `teacher_can_see_student` comparisons of the security section;
  - a second apply is refused by the ledger; a clean 001 → 144 database and the upgraded one have the same catalogue (objects, definitions, grants) apart from data.
- **Fresh database:** `supabase db reset` to the head passes with empty tables and no declaration.
- **Permanent suite** `scripts/test-unused-features-removal.sql` (rollback-only block): the scan query, the capability list, the refusal of the homework purpose, `search_students_page` without `p_plan`.
- Existing suites after their listed edits: finance, receipts, desk payments, enrollment at payment, CRM conversion, receptionist permissions and manifests, portal readiness, anonymous privileges, speed fixtures, capability parity. Every removed or changed assertion is listed in the PR with its reason; none may check less about a kept object.
- Local runs follow the [local stack guard](../../ai/WORKFLOWS.md) on a private stack; GitHub Verify is the reference for the full shards.

# Recovery, and what becomes irreversible when

| Step | Undo | Irreversible? |
| --- | --- | --- |
| Release A | Redeploy the previous build (the database is unchanged) | No |
| Backup, exports, pre-checks | Nothing to undo | No |
| S1 (Premium student) | Restore script from the export, with approval | No, until 144 |
| Homework file deletion | Re-upload from the exported files and restore registry rows | **Yes in practice** for the live files; the export is the copy |
| Migration 144, failure during the run | The transaction rolls back; nothing changed | No |
| Migration 144, after commit | Forward fix by a new migration for any defect in a rebuilt function; the dropped tables, columns and plan values come back only by restoring the dump, which loses everything recorded since | **Yes** |
| Release B merge | The application floor becomes the Release A build; an older build would call dropped tables | — |

No restore script is written for 144. It could re-create empty tables but not their rows, and it could not put plan values back without writing the guarded finance rows; a script that suggests otherwise would mislead. Recovery after commit is a forward fix or the dump, and the plan says so.

# Stop conditions

Stop and report, without trying another approach, if:

- the catalogue at implementation differs from this inventory (a dependent object not listed, a later definition of a rebuilt function, a ledger ceiling other than 143);
- `DROP` fails for a dependency not listed here;
- any finance digest, counter or row-version digest differs in any rehearsal;
- an access comparison differs for a kept purpose or a kept function;
- a finance, receipt or permission test fails for a reason other than a removed object;
- a pre-check differs from the expected facts: more than the known Premium rows, a Premium charge no longer settled, rows in a table believed empty with no export decision, an unexpected `notifications_type_check`;
- the private restore does not match Production;
- an online test window is scheduled over a release step;
- Production access, a credential or real data would be needed by an author or implementer task;
- the owner changes a decision.

# Documentation to update at closeout

After Production verification, in one docs PR: [CURRENT_STATE](../../ai/CURRENT_STATE.md) (release record, ledger 001–144, capability register rows), [ARCHITECTURE](../../ai/ARCHITECTURE.md) (academics, portals, finance rows and the storage purposes), [PRODUCT_RULES](../../ai/PRODUCT_RULES.md) (no formule; no payroll, leave or learning-style module), [SECURITY_RULES](../../ai/SECURITY_RULES.md) (receptionist text, capability list, storage purposes), [WORKFLOWS](../../ai/WORKFLOWS.md) where they mention the features, [FEATURE_INDEX](../FEATURE_INDEX.md) (the Premium row and the « Teachers/leave/payroll » row), [receipt-financial-model](../../receipt-financial-model.md) (the plan column), this plan (implementation and release records), [Premium retirement](premium-retirement.md) (moved to completed, with its Release B marked superseded and done here), [Batch E](payment-corrections-receipts.md) (E-3, per D3), and this index. The coordinator records approvals in OWNER_DECISIONS and the ledger.

# Owner decisions required

Only decisions not already made. Each: options, consequence, recommendation, what it blocks.

**D1 — `plan_type` on `charges`, `receipts` and `charge_balances`.**
- **A (recommended): drop it** in migration 144. No finance row is written (measured), amounts, numbers, text, balances and counters are proved equal, the Q7 replay rule is kept. Cost: the payment command and the `charge_balances` view are re-created; the stored plan value disappears from the database and remains in the description text of the records, in the dump and in a two-file export.
- **B: keep it, unused.** Nothing in finance is touched by 144. Cost: every database, including each new center's, keeps a column and two checks that spell « Premium », and every Yearly charge keeps receiving a fixed `'Standard'`.
- Blocks: implementation of Release B. Does not block Release A.

**D2 — Rehearse migration 144 on the private restored copy of Production before applying it.**
- **A (recommended): yes.** The copy already exists for the backup proof. Running the exports, S1 and 144 on it shows the real digests and the real guards before the irreversible step. The copy stays private and is destroyed the same day.
- **B: no;** rely on synthetic rehearsals and the dry run inside the release wrapper.
- Blocks: step B4 only.

**D3 — Batch E release E-3 (payroll rules and guards), approved for implementation on 2026-10-24 and never built.**
- **A (recommended): withdraw it.** Payroll is removed, so E-3 has no object. The Batch E plan is marked accordingly at closeout.
- **B: keep it open.** It would contradict the removal.
- Blocks: nothing; it is a record point.

**D4 — Past activity-log rows about the removed tables.**
- **A (recommended): keep them.** They are the audit trail of what was done; the log page lists table names from the data, so « payroll » may still appear in its filter if such rows exist (count in the pre-checks).
- **B: delete them** in migration 144 (counted and exported first). Removes the last visible trace, at the cost of rewriting audit history.
- Blocks: implementation of Release B.

**D5 — How long the full dump and the non-workshop exports are kept.**
- **A (recommended): until the 2026/2027 school-year closure,** private, access limited to the owner; the same rule as the workshop export.
- **B: another date you name.**
- Blocks: the release of B (step B3), not its implementation.

# Approval record

**APPROVED, ARCHITECTURE ONLY.** Recorded by the coordinator; this commit adds the record and the status lines only, the design is the reviewed text.

- **Approver and date:** Maroine (owner), 2026-11-28.
- **Revision and exact head:** UFR-r1 at `16cd5cea185ad5ee8523797a18eac14fae223407` (base `ad62fc309f727f8d96073cebdcd52ad0a60ffff8`; Verify run 46188546571 green).
- **Independent review:** READY FOR FINAL REVIEW on that head (2026-11-28), launched by the owner; no blocking finding.
- **Owner's words:** « Approve as recommended », in answer to the coordinator's question « Do you approve plan UFR-r1 at head 16cd5ce with the recommended answers to D1–D5? ».
- **Answers:** **D1 = A** (drop `plan_type` from `charges`, `receipts` and `charge_balances` in migration 144); **D2 = A** (rehearse 144 on the private restored copy); **D3 = A** (Batch E release E-3 is withdrawn); **D4 = A** (past activity-log rows are kept); **D5 = A** (the full dump and the exports are kept until the 2026/2027 school-year closure, private, access limited to the owner).
- **Review notes bound into the implementation of Release B** (the reviewer's notes; the plan text above is left as reviewed):
  1. The sentence under « Not rebuilt, measured » that no function reading `charge_balances` uses a row type or `*` is wrong: `public.crm_reserve_without_payment` declares `public.charge_balances%rowtype` and selects `*` from the view. Release B corrects the inventory and adds to the 143 → 144 rehearsal a call of that function after 144, including from a session opened before it. This known difference does not by itself trigger the stop condition « the catalogue differs from this inventory ».
  2. Migration 144 locks `charges`, `receipts`, `receipt_number_counters` and `financial_requests`, with a lock timeout, before it takes its starting finance digests, so that a payment committed in between cannot cause a spurious refusal.
  3. `scripts/test-receptionist-browser.mjs` and `scripts/test-portal-readiness-browser.mjs` insert rows into removed tables; they are edited in Release B as well as in Release A.
- **Scope of the approval:** architecture only. Implementation of Release A and Release B may start from this plan. Each merge, each Production read, the backup, the Premium student step, the deletion of homework files and the release of migration 144 still needs the owner's own explicit approval, as the release sequence says.

---

## IMPLEMENTATION CONTRACT

### Scope

Remove the four features exactly as designed above, as two pull requests: Release A (application, tests, help guide; no file under `supabase/`) and Release B (migration 144, data-step scripts, tests, capability list, manifests). Apply the owner's answers to D1 and D4 as recorded in the approval record. Do not widen scope to the teacher pay columns, the online module, receipt numbering or payment logic, enrollment or conversion, roles, or any other SaaS step.

### Prerequisites

1. This plan approved by the owner at an exact head SHA, with D1 and D4 answered (Release A may start with D1 and D4 open).
2. Fresh `origin/main`; a dedicated branch per release; never `main`. Release B starts after Release A is merged and while no other migration is unreleased.
3. Re-verify the next free migration number and re-read every rebuilt function with `pg_get_functiondef` on a local database at the head before editing it. Build on that text, never on an earlier migration file.
4. Local Supabase on a private stack, synthetic data, external e-mail off. No Production access.

### Module manifest

**Release A**

- Delete: `src/app/(admin)/payroll/`, `src/app/(admin)/leave-requests/`, `src/app/(admin)/learning-assessments/`, `src/app/api/admin/payroll/`, `src/lib/payroll/`.
- Modify: `src/components/layout/Sidebar.jsx`, `src/lib/navigation.mjs`, `src/lib/roleAccess.mjs` (routes only; capabilities stay), `src/middleware.js`, `src/components/ProtectedRoute.jsx`, `src/lib/entities.js`, `src/lib/cacheInvalidation.mjs`, `src/lib/statusColors.js`, `src/app/(admin)/teacher-portal/page.jsx`, `src/app/(admin)/parent-portal/page.jsx`, `src/app/(admin)/student-portal/page.jsx`, `src/app/(admin)/reports/page.jsx`, `src/app/(admin)/helpdesk/GuideContent.jsx`, pictures under `public/helpdesk/` only where a removed entry is visible.
- Tests: the « UI, route and API tests » group; `scripts/test-premium-retirement-absence.mjs` extended.
- Not changed: anything under `supabase/`, `TeacherForm.jsx`, `sentry-scrub.js`, the online module, every database suite.

**Release B**

- Add: `supabase/migrations/144_unused_features_removal.sql` (steps 1–13); `supabase/manual/ufr_premium_students_to_standard.sql` and `ufr_premium_students_restore.sql`; `scripts/test-unused-features-removal-144-upgrade.mjs`; `scripts/test-unused-features-removal.sql`; their `verify.yml` steps (a workflow change uses the full lane).
- Modify: `src/lib/roleAccess.mjs` (three capabilities removed, same commit as the migration); the manifests; the database-probe and finance suites of the inventory; ceiling bumps in the upgrade-to-head scripts; one header line in eight `scripts/rollback/*` files; `scripts/migrateData.js`.
- Not changed: deployed migrations 001–143; `scripts/test-online-learning-upgrade.mjs`; `scripts/fixtures/receipt-migration-pre055.sql`; the bodies of historical rollback and one-off scripts.

### Invariants

The nine invariants above, in full.

### Acceptance

1. Release A: the absence guard, build, lint and the listed tests pass; the full CI lane passes on a database at 143 with no file under `supabase/` changed; the walk-through evidence is in the PR.
2. Release B: the 143 → 144 rehearsal passes every bullet of the test strategy; the scan returns only the named exception for the chosen D1 option; digests, counters and row versions are equal; access comparisons are identical; a clean database and an upgraded one end with the same catalogue.
3. The PR description lists: the migration file name, the D1 and D4 options applied, every removed or changed test assertion with its reason, and the Production steps left to the release task.
4. Changed-Markdown link, secret and whitespace checks pass.

### Stop conditions

As listed in « Stop conditions ».

### Docs and status reporting

Report per [AGENTS](../../../AGENTS.md#implementation-handoff): branch, exact head SHA, PR, tier and reason, checks with results tied to the SHA, self-check done, plan revision (UFR-r1), migration file name, open decisions. Add an implementation record to this plan in each PR. Do not mark any Production state before a dated release record exists. Independent review is mandatory for each of the two PRs and is launched by the owner.

---

## Release A implementation record

**Merged and deployed** as `5cc9138` (PR #236). The text below is the record written at implementation.

- **Step A2, recorded at closeout (2026-11-30):** reviewed READY FOR FINAL REVIEW at head `497d105` (2026-11-29, notes only); squash-merged as `5cc91384533748ea7ba1c5ea4bcfa9018ab185bc` on 2026-11-29 at 09:40:31 UTC on the owner's « Merge #236 »; GitHub `Production` deployment `8143212298`, `success` at 09:42:03 UTC (GitHub shows a second `success` status on the same deployment at 16:36:11 UTC; its cause was not looked into). No database change. Signed-out probes by the coordinator: the three removed addresses redirect to the login page and `POST /api/admin/payroll` answers 404. Owner's on-screen check the same day, director account, in the owner's words as the coordinator recorded them: « /payroll returns 404, the reports page has no payroll tile or panel, the three removed pages no longer appear in the menu, and dashboard, finance and reports load normally. The portal tabs were not checked (no teacher, parent or student login used). » The portal tabs remain unchecked on screen.

- **Pull request:** [#236](https://github.com/elforssa/english-hills-admin/pull/236), branch `claude/feat-unused-features-release-a-8f64b9`, base `origin/main` `f0ba220990f63cba964ea16e85566e0a1654bddb` (this plan merged, #235). Tier 3. The exact head SHA is reported in the PR and the handoff, not here.
- **Database:** no file under `supabase/`. Migrations 001–143 unchanged; `payroll`, `leave_requests`, `learning_assessments`, `report_payroll_by_teacher` and every workshop object stay until Release B.
- **Capabilities:** `manage_payroll`, `view_leave_requests` and `decide_leave_requests` stay in `CAPABILITIES` (with a comment naming Release B) and in `capability_roles()`; the parity test passes unchanged.
- **Deleted:** `src/app/(admin)/payroll/`, `src/app/(admin)/leave-requests/`, `src/app/(admin)/learning-assessments/`, `src/app/api/admin/payroll/`, `src/lib/payroll/`.
- **Changed, as in the manifest:** menu entries (`Sidebar.jsx`), return screens (`navigation.mjs`), route capabilities (`roleAccess.mjs`), teacher allowlists (`middleware.js`, `ProtectedRoute.jsx`), entity wrappers (`entities.js`), `'Payroll'` in `FINANCE_KEYS`, `PAYROLL_STATUS_COLORS`; the four portal tabs with their loaders, state and the leave form; the reports payroll read, « Paie nette » tile and « Paie YTD » panel (subtitle « Synthèse présences et finance. », the KPI row now has three columns); help guide version 2.8 (29 novembre 2026), five sentences adjusted.
- **Guide pictures:** all 33 pictures under `public/helpdesk/` were checked; none shows a removed entry, so none was retaken. *Corrected in Release B:* `q12-enseignants.jpg` does show the « Enseignants » menu open, with « Liste des enseignants » as its only entry; no removed entry is visible, so the conclusion stands.
- **Tests:** absence guard extended (rules for the ten tokens, line-precise exceptions for the three capability lines, each exception must still match, removed directories asserted absent); updated: `test-navigation.mjs`, `test-navigation-components.mjs`, `test-middleware-security.mjs`, `test-batch3a-security.mjs` (payroll API now 404 for every role, no write), `test-receptionist-browser.mjs`, `test-receipt-client-regressions.mjs`, `test-cache-invalidation.mjs`, `test-portal-readiness-browser.mjs`, `test-portal-readiness.mjs`, `test-portal-readiness-unit.mjs`. `test-ui-foundation-browser.mjs` names no removed screen and is unchanged. The database probes of the three tables are unchanged (Release B). Per review note 3, the seed rows that `test-receptionist-browser.mjs` (a leave request) and `test-portal-readiness-browser.mjs` (a learning-style row) insert into the still-present tables stay and are removed in Release B.
- **Differences from the plan text:** (1) the absence guard has no exception for `TeacherForm.jsx`, `sentry-scrub.js` or the online-page sentence because none of them matches a rule (the guard rejects a stale exception); (2) the guide had five affected sentences, not four: the receptionist « Congés & absences » sentence of scenario Q12 is also removed; (3) the `verify.yml` step name « Batch 3A payroll, attendance and invitation API roles » is left as is (workflow not in the manifest); (4) the menu group « Enseignants & RH » keeps its name.
- **Local evidence (private stack at 143, synthetic data, external e-mail off):** `npm test`, `npm run test:navigation`, ESLint with the repository config, `npm run build`, `test-middleware-security.mjs` (1542 checks), `test-batch3a-security.mjs --app` (197), `test-portal-readiness.mjs` (192), `test-portal-readiness-browser.mjs`, `test-receptionist-browser.mjs`, `test-capability-parity.mjs` (56 × 7) all pass. Walk-through, six roles with one row in each of the three tables: no menu entry or link to a removed page; admin and director get 404 on the three addresses; receptionist, teacher, parent and student land on their home screen; `POST /api/admin/payroll` answers 404 for every role; no request reaches the three tables or `report_payroll_by_teacher`; the reports page shows no pay figure; the teacher portal shows « Mes groupes, Présences, Notes, Notifications, Messages »; the parent and student portals have no learning-style tab; the guide reads version 2.8.

## Release B implementation record

**Superseded as a status by the [release record](#release-b-release-record--2026-11-30): Release B was released on 2026-11-30.** The text below is the record written at implementation and is left as written, with one addition (fix round 1).

*As written at implementation:* **Implemented on a pull request, migration 144 not applied, not merged.** Recorded by the implementation author. Independent review, the owner's merge approval and every Production step of the release sequence (B2–B9: pre-checks, backup and restore proof, rehearsal on the restored copy, exports, S1, homework files, application of 144) are still to come. The pull request is not to be merged before migration 144 is applied to Production (steps B8–B9).

- **Pull request:** [#237](https://github.com/elforssa/english-hills-admin/pull/237), branch `claude/feat-unused-features-release-b-b6ab04`, base `origin/main` `5cc91384533748ea7ba1c5ea4bcfa9018ab185bc` (Release A merged, #236). Tier 3. The exact head SHA is reported in the PR and the handoff, not here.
- **Migration:** `supabase/migrations/144_unused_features_removal.sql` (next free number re-verified: 143 is the latest on `origin/main`). Migrations 001–143 unchanged. No `CASCADE`. D1 = A and D4 = A as approved.
- **Manual files (S1):** `supabase/manual/ufr_premium_students_to_standard.sql` and `supabase/manual/ufr_premium_students_restore.sql`, both refusing to run once 144 is applied.
- **Capabilities:** `canViewLeaveRequests`, `canDecideLeaveRequests` and `canManagePayroll` leave `src/lib/roleAccess.mjs` in the same commit as 144 removes their rows from `capability_roles()` (ADR-018 parity).
- **Tests:** new permanent suite `scripts/test-unused-features-removal.sql` (rollback-only regression job) and new rehearsal `scripts/test-unused-features-removal-144-upgrade.mjs` (shard `upgrades-from-129-to-141`, reset to 143, rehearse, reset to head). Every changed or removed assertion of an existing suite is listed, with its reason, in the PR description. The absence guard's capability exceptions are gone and it now asserts the three capabilities are absent. Review note 3: the leave-request seed of `test-receptionist-browser.mjs` and the learning-style seed of `test-portal-readiness-browser.mjs` are removed.
- **Rollback files:** the eight restore scripts (124, 125, 131–135, 139, 140, 141, 142, 143) gain the header line « Not applicable once migration 144 is applied »; bodies unchanged.
- **Differences from the plan text:**
  1. 144 holds its own `begin`/`commit` (as 122 does), because the CLI runs a file statement by statement; a release wrapper that adds its own transaction strips these two lines.
  2. Preconditions are catalogue-based: the md5 of each replaced body and of the `charge_balances` definition must equal the 143 one, otherwise the migration stops (a later or hand-made definition is a stop condition, as the plan says).
  3. Lock modes (review note 2): `charges` and `receipts` in access exclusive mode (their columns are dropped), `receipt_number_counters` and `financial_requests` in share row exclusive mode, under `lock_timeout = '10s'`, before the starting finance digest.
  4. The final catalogue scan excludes `pg_temp*` schemas (the migration's own temporary digest function) as well as `pg_catalog`, `information_schema` and `pg_toast*`.
  5. S1 takes one export file with a `kind` column (« student » or « membership ») instead of two files, so one checksum covers both; the restore reads the same file.
  6. The restore's `\copy` command is built in a psql variable first: psql does not expand `:'export_file'` inside `\copy` (found by the rehearsal).
  7. The export declaration (`ufr.exported_rows`, `ufr.export_sha256`) must be visible to `supabase migration up`, which opens its own connection: the rehearsal sets it as a database default (as `supabase_admin` locally) and removes it afterwards; the Production release wrapper sets it in its own session.
  8. No ceiling bump was needed: since 142 the upgrade rehearsals read their ceiling from the migration folder. The rehearsals that migrate to the head already apply 144 and pass.
  9. `search_students_page` now has the 11-argument signature `(text, text, text, text, text, boolean, text, integer, integer, text, text)`; it stays security invoker, stable, granted to `authenticated` and `service_role`. The classification fixture carries the new signature.
  10. `teacher_can_see_student` narrows to the group relationship only (the two workshop clauses go); the rehearsal shows a teacher who saw a learner only through a workshop no longer does, and group visibility is unchanged.
  11. The storage tests that check the homework purpose is refused (`test-receptionist-storage.mjs`, `test-receptionist-dossier-teaching.sql`, `test-receptionist-batch1.sql`) are kept unchanged: the purpose is still refused after 144, now as an unknown purpose.
  12. `test-receptionist-permissions-equivalence-local.mjs` (listed under « Manifests ») is unchanged: it pins migration 130, where the workshop tables exist.
  13. Two corrections of this plan's text: the inventory sentence on `charge_balances` (review note 1) and the Release A record sentence on `q12-enseignants.jpg`.
- **Local evidence (private stack, synthetic data, external e-mail off, no Production access):** the 143 → 144 rehearsal passes (fixture made through the real commands, S1 export/run/restore/second-run refusals, every guard refusing with data and catalogue unchanged, finance digest equal, replay of a payment committed before 144 with `plan_type` in its payload, `crm_reserve_without_payment` from a new and from a pre-144 session, second apply refused, clean reset to 144 with the same catalogue); the permanent suite passes; every SQL suite that runs at the head passes at 144 (the pinned upgrade suites run in their own flows); the 112 → head premium-retirement flow passes; capability parity (53 × 7), function classification and the online pinned check pass; `npm test` passes. The batch 3A/3B app suites, browser suites, the speed budget, the room-reliability and session-evidence upgrades and the build are left to GitHub Verify.
- **Fix round 1 (added at closeout; review note B-N1).** After this record was written, Verify run 46254467238 on the pull request's head `4453812` failed in three shards (`sql-and-concurrency`, `upgrades-from-122-to-128`, `upgrades-from-129-to-141`). The author fixed three **test scripts** in commit `e26a7e7f4cb6a4c7fb4efb5bbb2324f420b84391` (2026-11-29 16:08:47 UTC; 13 lines added, 1 removed; no migration, application or plan change):
  - `scripts/test-receipt-concurrency.sh`: the two charge fixture inserts no longer name `charges.plan_type`, which 144 drops; every assertion unchanged;
  - `scripts/test-online-room-reliability-upgrade.mjs` and `scripts/test-online-session-evidence-upgrade.mjs` (rehearsals of the online module; six lines added to each): after their acceptance they apply every later migration, 144 included, and then hash each public table, including the eight tables that 144 drops; the fix takes that into account. `scripts/test-online-learning-upgrade.mjs` stayed unchanged, as the plan requires. The exact wording of the change is in the description of PR #237.
  - Verify run 46282347937 on `e26a7e7` is green at its third attempt; attempts 1 and 2 failed only in `browser-crm-opportunities` on the sign-in flake diagnosed separately (PR #239), not in the three shards above. `e26a7e7` is the head the independent review read and the head that was merged.

## Release B release record — 2026-11-30

**RELEASED: MIGRATION 144 APPLIED / PR #237 MERGED / DEPLOYED / PRODUCTION VERIFIED READ-ONLY / OWNER'S ON-SCREEN CHECK DONE (2026-11-30).** Step B10 of the release sequence. Written by the architecture author of the [teacher pay fields plan](teacher-pay-fields-removal.md), who ran no step of Release B. Sources: the coordinator's [ledger](../../ai/SAAS_LEDGER.md); GitHub (PRs #236 and #237, deployments, Verify runs); the migration file; and the release session's private record files in the kit folder `2026-11-30-pre-144` (`README.txt`, `B4_RESULTS.txt`, `b6/B6_PRODUCTION_RECORD.txt`, `b8/B8_PRODUCTION_RECORD.txt`), which stay outside the repository. The owner's words are quoted as the coordinator recorded them. Counts and shortened checksums only; no identifier. All times UTC.

### Review

Independent review launched by the owner: **READY FOR FINAL REVIEW** at `e26a7e7` (2026-11-30), no blocking or important finding. The reviewer rebuilt 143 → 144 on a private database and compared every rebuilt function. Three notes for the release and the closeout: **B-N1** (this record must mention fix round 1; done above), **B-N2** (the Premium student step only checks that the declared checksum looks like one; the operator compares it with the export file by hand) and **B-N3** (144 holds an exclusive lock on `charges` and `receipts` for its whole run; run it in a quiet moment). Two remarks: the instalment and legacy-balance cases the plan asks of the rehearsal are covered by other suites at the head, not by the rehearsal itself; CI ran against base `5cc9138`.

### Steps

| Step | Owner's words | When | Result |
| --- | --- | --- | --- |
| B2 pre-checks | « Approve pre-checks » | 2026-11-30 | Seven read-only query files and a read-only backup listing. Every result matched the plan: ledger ceiling 143; 1 Premium student, no Premium date, no workshop membership; 2 Premium charges (settled, not voided) and 2 Premium receipts; the eight tables empty; no homework file, registry row or notification; charges 338, receipts 361, `financial_requests` 146; all of 144's catalogue preconditions met. Production offers no backup |
| B3 backup | « Approve the backup » | 00:14–00:16 | Full dump with `supabase db dump` (about 16 MB), kept in the private kit; no write on Production during the dump. Proved by two from-scratch restores into a private database: 132 tables; the 91 application tables and the sign-in data equal Production's row counts; privileges equal exactly (101 relations, 625 functions, 19 column grants, default privileges). See « Backup finding » below |
| B4 rehearsal on the restored copy (D2 = A) | same gate as B3 | about 00:26 | Exports, the student step, its restore, a dry run and an apply of 144, a refused second apply, the permanent suite: all as expected. Finance digests equal before and after and equal to B2; row versions of `charges` and `receipts` unchanged; catalogue scan clean. Statement time 223 ms, of which the finance tables were locked 218 ms. The copy and its exports were destroyed |
| B5 exports | covered by B3 | — | The Premium student set: 1 student row, 0 membership rows, one file, taken read-only from Production at 08:12:59 (SHA-256 `5e2af195…c48d`). The three other tables held no row, so no export. **The two plan-value files were not taken from Production before 144;** they were rebuilt from the B3 dump on 2026-11-30 after the release, on the owner's « Yes, rebuild them » (338 charges and 361 receipts, 2 Premium each; see point 1 below) |
| B6 Premium student step | « Prepare the wrapper », then « Approve B6 » | 09:02:07 | 1 student changed to Standard; 1 activity-log row written by the existing trigger; a read-only check afterwards: 0 Premium students, the 2 Premium charges and 2 Premium receipts untouched (same row versions), finance digests equal to B2, ledger 143. See « B6 deviation » below |
| B7 homework files | — | — | **Skipped: no homework file existed** (B2) |
| B8 migration 144 | « Approve 144 + merge » | 09:12:46–48 | File byte-identical to `e26a7e7` (1256 lines, MD5 `afaa4ff0…3590`). Read-only pre-check 09:12:12–22 equal to B2 except the B6 student; dry run `DRYRUN_OK` at 09:12:37 with nothing kept; one real run, committed. Read-only post-checks 09:13:01–08: ledger 144 rows with row 144 in the usual form; eight tables gone; no `plan_type` or Premium column; one function body names `plan_type` (the payload key of `create_charge_payment_financial`, the plan's named exception); finance digests and row versions equal to B2; counters unchanged; the 4 Premium finance rows untouched; charges 338, receipts 361, students 255; `search_students_page` with 11 arguments, not granted to `anon`; `anon` holds no privilege on a public relation; privileges equal to the rehearsal's expectation. Commit-timestamp tracking is off on Production, so the commit time is the interval given |
| B9 merge and deployment | same gate as B8 | 09:14:12 | PR #237 squash-merged as `cb675d384e2e53acd089286b835ddfd0466262a1` (head `e26a7e7` re-checked just before). GitHub `Production` deployment `8161573576`, `success` at 09:15:39. Signed-out probes answer. Verify run 46388624741 on `cb675d3` finished green. Owner's on-screen check (student list, finance page, photo upload and download, director account): « All fine » |
| B10 closeout | — | 2026-11-30 | This record, with the documents listed below |

### B6 deviation: a wrapper instead of the reviewed psql script (review note B-N2)

- **What was reviewed:** `supabase/manual/ufr_premium_students_to_standard.sql` and its restore, which use psql-only commands (`\copy`, `\set`) and psql session settings.
- **What ran:** variants of those two files for the usual `supabase db query --linked` path, which cannot run psql commands. **This was the owner's choice** (« Prepare the wrapper »), offered against the alternative of a direct psql connection to Production. Precedent: the open-charge clean-up of 2026-10-09.
- **Differences, as the release session listed them line by line in the kit:** the psql-only lines are removed (in the student step: `\set ON_ERROR_STOP on`; in the restore: the same line and the three lines that read the export file through psql, replaced by the export embedded verbatim); added guards only: the declared row count and checksum set inside the transaction, the ledger ceiling must be 143, the target must be exactly the exported student with no membership and the rows must still produce the export's checksum, an after-check with a visible result, and a `DRYRUN_OK` ending for the dry run. Every reviewed SQL statement is unchanged. The coordinator compared the kit's copies of the two reviewed scripts with PR #237 at `e26a7e7` and found them identical.
- **Checksum compared by hand (B-N2):** the SHA-256 of the export file was recomputed and compared with the value computed by the server and with the value declared in the wrapper files; the three were equal. The wrapper also enforces it inside the database.
- **Rehearsal first:** on a fresh private copy restored with `restore_all.sh`: dry run `DRYRUN_OK`; real run 1 student and 1 activity-log row; a second run changed nothing; the restore gave the export back except `updated_at`, which cannot be restored by design; tampered export, wrong ledger ceiling, two students and a different student were each refused.
- **Not exercised before Production:** how the Management API treats `begin` / `commit` inside one request. The Production dry run was its proof and answered `DRYRUN_OK`.
- **Same pattern for B8:** the wrapper for 144 removes the file's own `begin` and `commit` (lines 51 and 1256), adds a ledger guard, the ledger row and the `DRYRUN_OK` ending, and leaves the migration SQL otherwise unchanged. It was rehearsed on a fresh restore after B6; a second run and a second dry run were refused by the ledger guard.

### Lock time (review note B-N3)

The transaction of 144 took **0.90 s on Production** (903 ms, exclusive locks on `charges` and `receipts` included) against **0.19 s in the last rehearsal** (189 ms; 223 ms in B4). The Production dry run took 777 ms. No lock timeout was hit (limit 10 s). For later releases: a rehearsal on a private copy gives a floor, not an estimate; Production took about four to five times longer.

### Backup finding: a restore must use the kit's `restore_all.sh`

The files that `supabase db dump` writes (roles, schema, data) are **not sufficient** to restore the database. A restore from them alone lacks:

- the migration ledger (`supabase_migrations.schema_migrations`);
- the table, sequence, function and column privileges, and the default privileges: a bare restore gives `anon` broad grants again, undoing migration 143;
- the trigger `on_auth_user_created` on `auth.users`, which creates a profile at sign-up;
- the three `receptionist_no_truncate` triggers on storage tables.

The kit therefore also holds the ledger exported as data, a privilege snapshot taken read-only from Production, and a script, `restore_all.sh`, that restores the dump and then adds those four things and compares the privileges with the snapshot. That script is the proven path (privileges equal to Production exactly). Remaining differences after it are Supabase's own version tables and three storage lifecycle triggers that follow the platform version. **Earlier kits compared row counts only and probably share the gap**; that was not re-tested. The written recipe is now in [WORKFLOWS](../../ai/WORKFLOWS.md#production-backup-and-restore-proof).

### Open points and facts not confirmed

1. **The two plan-value export files: missed before 144, rebuilt afterwards from the backup.** The export rules above say the `id` and `plan_type` of every charge and every receipt are « always » exported before the release (decision D1 = A). **They were not taken from Production before migration 144,** which dropped the column. Rehearsal B4 had made them from the private copy and destroyed them with the copy. The coordinator states that the gap was its own: its step list went from B4 to B6. The owner was told and approved a rebuild (« Yes, rebuild them », 2026-11-30, as the coordinator recorded it). What the kit's record of the rebuild (folder `b5`, about 15:00 UTC) says, and what was re-checked:
   - **Source:** the dump taken at B3 (00:14–00:16, before B6 and before 144), restored with `restore_all.sh` into a private copy, **not Production**; the copy was destroyed afterwards.
   - **Files:** `ufr_charges_plan_type.csv`, 338 rows (Standard 310, empty 26, Premium 2), SHA-256 `3fdfb2f7ed85…`; `ufr_receipts_plan_type.csv`, 361 rows (Standard 256, empty 103, Premium 2), SHA-256 `ff7c3cf476da…`; columns `id,plan_type`, ordered by id, an empty field meaning no plan value.
   - **Equal to the rehearsal files:** in the record's words, « Checksums equal the B4 rehearsal files (…), so same form and content ».
   - **Ids equal to Production:** a read-only Production query at 15:06:22 found 338 charges and 361 receipts with « id sets equal to the files (SHA-256 of the ordered ids) » and no charge or receipt created since the dump started.
   - **No change between the backup and 144:** the record does not measure this directly; it reasons from the B8 post-check, which « found every charge and receipt row version equal to B2 (taken before the dump), so no row was inserted, updated or deleted between B2 and after 144 », and concludes that the files hold the values Production had when 144 dropped the column.
   - **Re-checked for this record** (files read in place, nothing copied): both checksums, both row counts, the header and the 2 Premium rows of each file match. The coordinator reports the same re-check. The comparison with Production's ids and the B4 files was not repeated here.
   - Kept privately with the kit, same retention (D5).
2. **The time of B2** is not in the files this task read; the ledger gives the date only.
3. **Portal tabs of Release A** were not checked on screen (owner's note of 2026-11-29).
4. **[Premium retirement](premium-retirement.md) is not moved to `completed/`** as « Documentation to update at closeout » asks: four test scripts name its path, and this closeout is a documents-only change. Its status line now says its Release B was done here. The move belongs to a later change that may touch those scripts.
5. **Restore not run on Production.** Nothing was restored; the dump of B3 is kept under D5.

### Documents updated with this record

[CURRENT_STATE](../../ai/CURRENT_STATE.md), [ARCHITECTURE](../../ai/ARCHITECTURE.md), [PRODUCT_RULES](../../ai/PRODUCT_RULES.md), [SECURITY_RULES](../../ai/SECURITY_RULES.md), [WORKFLOWS](../../ai/WORKFLOWS.md), [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md), [FEATURE_INDEX](../FEATURE_INDEX.md), the [plans index](README.md), [receipt financial model](../../receipt-financial-model.md), [Premium retirement](premium-retirement.md) (status line), [Batch E](payment-corrections-receipts.md) (E-3 withdrawn, D3) and the [ledger](../../ai/SAAS_LEDGER.md).
