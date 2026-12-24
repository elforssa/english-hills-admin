# SaaS readiness audit — everything that assumes one center

Read-only audit. No code, migration or data was changed to produce it.

- **Source audited:** `origin/main` at `fb834e0`, migrations 001–142, on 2026-11-28.
- **Target assumed:** one shared database, a `center_id` on every center-owned table, English Hills becomes center #1.
- **How the database half was measured:** from the system catalogues of a local database with migrations 001–142 applied (`pg_class`, `pg_policies`, `pg_proc`), not from reading migration text. Production was not queried.
- **How the code half was measured:** by reading `src`, `supabase/functions`, `supabase/templates`, `supabase/config.toml` and `public`. Sentry config files and the GitHub Actions workflows were not checked.

Effort scale: **small** = mechanical (add a column, swap a constant for a lookup); **medium** = several files or a rule that changes shape (a unique key, a template); **large** = structural (identity, numbering, content model).

## Summary

| # | Category | Items | small | medium | large | no change |
|---|---|---|---|---|---|---|
| 1 | Tables | 95 (87 center-owned, 8 global) | 67 | 20 | 3 | 5 |
| 2a | RLS policies | 189 | 37 tables | 8 tables | — | — |
| 2b | Functions | 625 (442 need a center check) | 176 | 266 | — | 183 |
| 3 | Hard-coded English Hills values | 106 | see section 3 | | | |
| 4 | Public forms, links and unattended jobs | 43 | see section 4 | | | |
| 5 | Roles and permissions fixed in code | 40 | see section 5 | | | |

No table has a `center_id`, tenant or organisation column today, and no policy or function checks one.

### The 5 riskiest items

1. **266 functions bypass row-level security.** They run as `security definer` and read or write center data, so RLS will not isolate centers for them: each needs its own center filter, written and tested by hand. 211 functions in `public` are callable by any signed-in user. One missed function is a cross-center data leak. (Section 2b.)
2. **Identity is one global population linked by e-mail address.** A login has exactly one role and no center (`profiles`); invitations are unique per e-mail platform-wide (`pending_roles`); teachers are unique per e-mail; parents and students reach records through `students.parent_email` / `students.email`; "at least one director" is counted in one row for the whole platform (`role_security.director_guard`). The same parent or teacher at two centers would cross-link. (Sections 1, 5.1, 5.4, 5.5.)
3. **Receipt numbering and the financial ledger.** One counter row, series `EH`, prefix written into the trigger `set_receipt_number`, numbers unique platform-wide, receipts and charges protected by immutability guards. Getting the per-center series or the backfill wrong produces duplicate or gapped receipt numbers on financial documents. (Sections 1, 3d.)
4. **Everything that enters without a staff login has no center.** The website inquiry endpoint, the Meta lead webhook, the Zoom webhook, three cron schedulers and the receipt e-mail function all run with the service role across all data, on one Meta app, one Zoom account and one Resend sender. A routing mistake sends one center's leads or e-mails to another. (Section 4, 3l.)
5. **The catalogue and the calendar are part of the schema, not data.** Programmes, levels, age bands and terms are `CHECK` constraints and validation functions (and repeated in the UI); `Africa/Casablanca` appears in 77 places across 32 migrations and in a `CHECK` on CRM policies; currency is fixed to MAD. A second center with different levels or a different timezone could not save a row. (Sections 3e, 3f, 3k.)

Also worth knowing: the `anon` role still holds table-level `SELECT`/`INSERT`/`UPDATE` grants on 29 public tables. RLS blocks them today because no policy is written for `anon`, but any future policy written `to public` would open those tables to the internet.

## 1. Tables

95 tables in the application schemas: 91 in `public`, 1 in `role_security`, 3 in `maintenance`. "Center" means the rows belong to one center and the table needs `center_id`; "Global" means the table is shared platform infrastructure. The Policies column is the number of live RLS policies; 0 means the table is reachable only through functions.

| Table | Belongs to | Policies | Effort | Why |
|---|---|---|---|---|
| `acquisition_sources` | Center | 1 | small | Catalogue of lead sources |
| `activity_log` | Center | 3 | small | Audit trail; needs the center to be filterable per customer |
| `announcements` | Center | 6 | small | Follows its student or group |
| `anon_rate_limits` | Global | 2 | none | Infrastructure throttle for anonymous calls |
| `app_config` | Center | 3 | medium | UNIQUE (key): one center_info, one current term. Must become unique per (center, key) |
| `assessments` | Center | 10 | small | Follows its student or group |
| `attendance` | Center | 8 | small | Follows its student or group |
| `authorized_adults` | Center | 4 | small | Follows its student or group |
| `certificates` | Center | 6 | small | Follows its student or group |
| `charge_discount_reasons` | Center | 2 | small | Follows its student or group |
| `charges` | Center | 5 | medium | Append-only ledger with guards; backfill must pass the immutability triggers |
| `crm_activities` | Center | 0 | small | Follows its lead or contact |
| `crm_charge_reservations` | Center | 0 | small | Follows its lead or contact |
| `crm_close_reasons` | Center | 0 | small | Catalogue of close reasons |
| `crm_command_requests` | Center | 0 | small | Idempotency key UNIQUE (actor_scope, command_name, request_key) |
| `crm_contacts` | Center | 0 | medium | Phone-based identity and de-duplication across the one center |
| `crm_data_step_journal` | Center | 0 | small | Journal of one-off data steps run for English Hills |
| `crm_external_deliveries` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_external_delivery_attempts` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_followup_policies` | Center | 0 | medium | UNIQUE (version): one follow-up policy for the whole platform |
| `crm_form_mappings` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_ingestion_jobs` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_integration_connections` | Center | 0 | medium | UNIQUE (connection_key), UNIQUE (page_id): the natural tenant anchor for Meta, but nothing ties it to a center |
| `crm_leads` | Center | 0 | medium | 7 triggers; owner, source and programme all assumed in the same center |
| `crm_lifecycle_activation_epochs` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_eligibility_checks` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_eligibility_evidence` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_eligibility_policies` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_identity_links` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_pending_intents` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_producer_boundaries` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_producer_ownership` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_provider_contracts` | Global | 0 | none | Definition of the Meta provider contract, same for every center |
| `crm_lifecycle_retry_audit` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_scheduler_health` | Global | 0 | small | One health row for the scheduler; stays global if one scheduler serves all centers |
| `crm_lifecycle_sharing_stop_audit` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_sharing_stops` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_stop_carries` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_stop_exclusions` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_lifecycle_stop_handoffs` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_meta_daily_insights` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_meta_objects` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_meta_reconciliation_state` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_meta_sync_runs` | Center | 0 | small | Reaches a center through crm_integration_connections; add the column for direct filtering |
| `crm_revenue_entries` | Center | 0 | small | Follows its lead or contact |
| `crm_submission_attribution` | Center | 0 | small | Follows its lead or contact |
| `crm_submissions` | Center | 0 | medium | UNIQUE (request_key): website and Meta intake land here with no center |
| `crm_tasks` | Center | 0 | small | Follows its lead or contact |
| `dismissal_logs` | Center | 6 | small | Follows its student or group |
| `enrollments` | Center | 2 | medium | 13 triggers and 2 unique indexes keyed without a center |
| `family_links` | Center | 0 | small | Parent or student login to student |
| `financial_events` | Center | 2 | medium | Append-only ledger; backfill must pass the immutability triggers |
| `financial_requests` | Center | 1 | small | Idempotency keys for payments |
| `groups` | Center | 3 | medium | Every schedule, capacity and course-date rule hangs off it; 8 triggers |
| `learning_assessments` | Center | 10 | small | Follows its student or group |
| `leave_requests` | Center | 7 | small | Follows its student or group |
| `messages` | Center | 7 | medium | Recipients resolved by e-mail address and role across the whole platform |
| `notifications` | Center | 6 | small | Per-user notices |
| `online_attendance` | Center | 1 | small | Follows its online lesson |
| `online_consents` | Center | 1 | small | Follows its online lesson |
| `online_courses` | Center | 1 | small | Online course per group |
| `online_join_events` | Center | 0 | small | Follows its online lesson |
| `online_join_tokens` | Center | 0 | small | UNIQUE (jti); join passes for the room |
| `online_lesson_guests` | Center | 1 | small | Follows its online lesson |
| `online_lesson_patterns` | Center | 1 | small | Follows its online lesson |
| `online_lessons` | Center | 1 | medium | Rooms run on one Zoom Video SDK account |
| `online_session_events` | Center | 0 | small | Follows its online lesson |
| `online_webhook_refusals` | Global | 0 | small | Log of refused Zoom webhooks; the center is unknown at refusal time |
| `payroll` | Center | 3 | small | Teacher pay per month |
| `pending_roles` | Center | 2 | medium | UNIQUE (email): the same address cannot be invited by two centers |
| `person_match_decisions` | Center | 0 | small | Duplicate decisions inside one population |
| `placement_tests` | Center | 7 | medium | 9 triggers; test catalogue and booking calendar are the one center's |
| `portfolios` | Center | 13 | small | Follows its student or group |
| `premium_attendance` | Center | 6 | small | Premium (one-to-one) records, follow student and teacher |
| `premium_group_memberships` | Center | 6 | small | Premium (one-to-one) records, follow student and teacher |
| `premium_groups` | Center | 6 | small | Premium (one-to-one) records, follow student and teacher |
| `premium_homework_submissions` | Center | 10 | small | Premium (one-to-one) records, follow student and teacher |
| `premium_sessions` | Center | 9 | small | Premium (one-to-one) records, follow student and teacher |
| `profiles` | Center | 2 | large | A login belongs to exactly one center today (one role column). Needs a center on the profile or a membership table, and a platform-operator level above director |
| `programme_levels` | Center | 1 | small | Levels per programme |
| `programme_prices` | Center | 0 | medium | Price list for the one center, in MAD |
| `programmes` | Center | 1 | medium | Catalogue of programmes for the one center (140) |
| `rate_limits` | Global | 1 | small | Infrastructure throttle; add center to the key only if limits become per center |
| `receipt_number_counters` | Center | 0 | medium | One row, series = EH; needs one series per center |
| `receipts` | Center | 8 | large | Number is unique platform-wide with the EH prefix; immutable financial rows, 8 triggers, 8 policies |
| `report_exclusions` | Center | 0 | small | Test records excluded from reports |
| `storage_asset_bindings` | Center | 1 | small | Follows storage_assets |
| `storage_assets` | Center | 1 | medium | UNIQUE (bucket_id, object_path); paths carry no center prefix |
| `student_merge_journal` | Center | 0 | small | Merge history |
| `students` | Center | 5 | large | Core record; 10 triggers, phone and name de-duplication keys (139) and merge journal all assume one population |
| `teachers` | Center | 6 | medium | UNIQUE (email) is global; must become unique per center |
| `role_security.director_guard` | Center | 0 | medium | Single row counting directors for the whole platform; must count per center |
| `maintenance.egc_cleanup_log` | Global | 0 | none | History of a one-off English Hills data clean-up; stays with center #1 or is left out |
| `maintenance.course_close_journal` | Global | 0 | none | Same: one-off journal |
| `maintenance.eap_archive_journal` | Global | 0 | none | Same: one-off journal |

**Count:** 95 tables — 87 center-owned, 8 global. Effort: 67 small, 20 medium, 3 large (`profiles`, `students`, `receipts`), 5 no change.

Two views also need the center column carried through: `public.charge_balances` and `public.legacy_receipt_reconciliation`. One sequence, `public.receipt_number_seq`, is retired (kept as a rollback aid).

## 2. RLS policies and helper functions

### 2a. Policies

189 live policies: 188 in `public` on 44 tables, 1 on `storage.objects`. None checks a center.

- **75 role only** — the whole test is `get_my_role() in (…)`. Each needs a center condition added.
- **59 role + ownership helper** — they also call a helper such as `get_visible_student_ids()`. The helper needs the center check; the policy inherits it.
- **55 restrictive deny** — they only remove rights from the receptionist. No center logic, but they must be kept when policies are rewritten.

The eleven helpers every policy relies on, all without a center:

| Helper | Policies using it | Effort |
|---|---|---|
| `public.get_my_role()` | 178 | large — the single choke point; it returns the one global role |
| `public.get_visible_student_ids()` | 22 | medium |
| `public.teacher_can_access_student_group()` | 17 | medium |
| `auth.uid()` used directly | 14 | small |
| `public.get_my_teacher_id()` | 10 | medium — resolves the teacher by e-mail |
| `public.get_my_email()` | 6 | medium — e-mail as identity |
| `public.can_message_recipient()` | 3 | medium |
| `public.my_member_group_ids()`, `public.family_group_ids()`, `public.get_teacher_directory()`, `public.can_access_premium_group()` | 1 each | small |
| `storage_security.can_insert_reserved_object()` | 1 | medium — path has no center prefix |

Every policy, by table (effort is for the table's whole set):

| Table | Role only | Role + ownership helper | Restrictive deny | Effort | Policy names |
|---|---|---|---|---|---|
| `public.acquisition_sources` | 1 | 0 | 0 | small | `acquisition_sources_read` |
| `public.activity_log` | 2 | 0 | 1 | small | `activity_log no write`, `activity_log select`, `receptionist_deny` |
| `public.announcements` | 3 | 1 | 2 | small | `announcements admin all`, `announcements audience read`, `receptionist_announcement_insert`, `receptionist_announcement_read`, `receptionist_delete_deny`, `receptionist_update_deny` |
| `public.anon_rate_limits` | 1 | 0 | 1 | small | `anon_rate_limits deny all`, `receptionist_deny` |
| `public.app_config` | 1 | 1 | 1 | small | `appconfig admin all`, `appconfig auth read`, `receptionist_deny` |
| `public.assessments` | 4 | 5 | 1 | medium | `assessments admin all`, `assessments parent read`, `assessments student read`, `assessments teacher insert`, `assessments teacher select`, `assessments teacher update`, `receptionist_assessment_insert`, `receptionist_assessment_read`, `receptionist_assessment_update`, `receptionist_delete_deny` |
| `public.attendance` | 4 | 3 | 1 | medium | `attendance admin all`, `attendance teacher insert`, `attendance teacher select`, `attendance teacher update`, `receptionist_attendance_delete_deny`, `receptionist_attendance_insert`, `receptionist_attendance_read`, `receptionist_attendance_update` |
| `public.authorized_adults` | 3 | 1 | 0 | small | `authadults parent read`, `authadults staff all`, `receptionist_authorized_adult_read`, `receptionist_authorized_adult_write` |
| `public.certificates` | 2 | 1 | 3 | small | `certificates admin all`, `certificates teacher read`, `receptionist_certificate_read`, `receptionist_delete_deny`, `receptionist_insert_deny`, `receptionist_update_deny` |
| `public.charge_discount_reasons` | 2 | 0 | 0 | small | `charge discount reasons receptionist read`, `charge discount reasons staff read` |
| `public.charges` | 2 | 0 | 3 | small | `charges staff read`, `receptionist_charge_read`, `receptionist_delete_deny`, `receptionist_insert_deny`, `receptionist_update_deny` |
| `public.dismissal_logs` | 3 | 1 | 2 | small | `dismissal parent read`, `dismissal staff all`, `receptionist_delete_deny`, `receptionist_dismissal_insert`, `receptionist_dismissal_read`, `receptionist_update_deny` |
| `public.enrollments` | 2 | 0 | 0 | small | `enrollments admin all`, `receptionist_enrollment_read` |
| `public.financial_events` | 1 | 0 | 1 | small | `financial events director read`, `receptionist_deny` |
| `public.financial_requests` | 0 | 0 | 1 | small | `receptionist_deny` |
| `public.groups` | 1 | 2 | 0 | small | `groups admin all`, `groups read family`, `groups read staff` |
| `public.learning_assessments` | 3 | 5 | 2 | medium | `learnassess admin all`, `learnassess parent read`, `learnassess student read`, `learnassess teacher insert`, `learnassess teacher select`, `learnassess teacher update`, `receptionist_delete_deny`, `receptionist_learning_assessment_insert`, `receptionist_learning_assessment_read`, `receptionist_update_deny` |
| `public.leave_requests` | 2 | 2 | 3 | small | `leave admin all`, `leave teacher insert`, `leave teacher select`, `receptionist_delete_deny`, `receptionist_insert_deny`, `receptionist_leave_request_read`, `receptionist_update_deny` |
| `public.messages` | 1 | 5 | 1 | medium | `messages admin all`, `messages self insert`, `messages self read`, `receptionist_delete_deny`, `receptionist_office_message_insert`, `receptionist_office_message_read`, `receptionist_office_message_update` |
| `public.notifications` | 2 | 2 | 2 | small | `notifications admin all`, `notifications self read`, `receptionist_delete_deny`, `receptionist_notification_insert`, `receptionist_notification_read`, `receptionist_update_deny` |
| `public.online_attendance` | 1 | 0 | 0 | small | `online_staff_read` |
| `public.online_consents` | 1 | 0 | 0 | small | `online_staff_read` |
| `public.online_courses` | 1 | 0 | 0 | small | `online_staff_read` |
| `public.online_lesson_guests` | 1 | 0 | 0 | small | `online_staff_read` |
| `public.online_lesson_patterns` | 1 | 0 | 0 | small | `online_staff_read` |
| `public.online_lessons` | 1 | 0 | 0 | small | `online_staff_read` |
| `public.payroll` | 1 | 0 | 2 | small | `payroll HR staff only`, `payroll admin all`, `receptionist_deny` |
| `public.pending_roles` | 1 | 0 | 1 | small | `pending_roles admin select`, `receptionist_deny` |
| `public.placement_tests` | 3 | 3 | 1 | medium | `crm_placement_operational_only`, `placement admin delete`, `placement admin read`, `placement teacher insert`, `placement teacher select`, `placement teacher update`, `receptionist_placement_read` |
| `public.portfolios` | 3 | 8 | 2 | medium | `portfolios admin all`, `portfolios parent read`, `portfolios student delete`, `portfolios student insert`, `portfolios student select`, `portfolios student update`, `portfolios teacher insert`, `portfolios teacher select`, `portfolios teacher update`, `receptionist_delete_deny`, `receptionist_portfolio_insert`, `receptionist_portfolio_read`, `receptionist_update_deny` |
| `public.premium_attendance` | 1 | 2 | 3 | small | `premium attendance read`, `premium attendance staff write`, `receptionist_delete_deny`, `receptionist_insert_deny`, `receptionist_premium_attendance_read`, `receptionist_update_deny` |
| `public.premium_group_memberships` | 2 | 1 | 3 | small | `premium memberships admin write`, `premium memberships visible`, `receptionist_delete_deny`, `receptionist_insert_deny`, `receptionist_premium_membership_read`, `receptionist_update_deny` |
| `public.premium_groups` | 2 | 1 | 3 | small | `premium groups admin write`, `premium groups visible`, `receptionist_delete_deny`, `receptionist_insert_deny`, `receptionist_premium_group_read`, `receptionist_update_deny` |
| `public.premium_homework_submissions` | 1 | 8 | 1 | medium | `premium homework admin all`, `premium homework parent insert`, `premium homework parent read`, `premium homework parent update`, `premium homework student insert`, `premium homework student read`, `premium homework student update`, `premium homework teacher read`, `premium homework teacher update`, `receptionist_deny` |
| `public.premium_sessions` | 2 | 4 | 3 | medium | `premium sessions admin all`, `premium sessions parent read`, `premium sessions student read`, `premium sessions teacher read`, `premium sessions teacher update`, `receptionist_delete_deny`, `receptionist_insert_deny`, `receptionist_premium_session_read`, `receptionist_update_deny` |
| `public.profiles` | 0 | 2 | 0 | small | `profiles select`, `profiles update` |
| `public.programme_levels` | 1 | 0 | 0 | small | `programme_levels_read` |
| `public.programmes` | 1 | 0 | 0 | small | `programmes_read` |
| `public.rate_limits` | 0 | 0 | 1 | small | `receptionist_deny` |
| `public.receipts` | 4 | 0 | 4 | small | `receipts admin insert`, `receipts admin select`, `receipts admin update`, `receipts soft delete filter`, `receptionist_delete_deny`, `receptionist_insert_deny`, `receptionist_receipt_read`, `receptionist_update_deny` |
| `public.storage_asset_bindings` | 0 | 0 | 1 | small | `receptionist_deny` |
| `public.storage_assets` | 0 | 0 | 1 | small | `receptionist_deny` |
| `public.students` | 4 | 0 | 1 | small | `receptionist_student_read`, `students admin insert`, `students admin select`, `students admin update`, `students soft delete filter` |
| `public.teachers` | 3 | 0 | 3 | small | `receptionist_deny`, `teachers HR staff only`, `teachers admin insert`, `teachers admin select`, `teachers admin update`, `teachers soft delete filter` |
| `storage.objects` | 0 | 1 | 0 | small | `reserved asset insert` |

47 of the 91 public tables have RLS switched on and **no policy at all**: all CRM tables, the catalogues, most online tables, the journals. They are reachable only through functions, so their isolation depends entirely on section 2b.

### 2b. Functions

625 functions in the application schemas. Classified by whether the body names a center-owned table:

| Schema | Bypass RLS, read or write center data (medium each) | Run as caller, read or write center data (small each) | Triggers (small each) | No center data (no change) |
|---|---|---|---|---|
| `public` | 206 | 13 | 15 | 61 |
| `crm_security` | 8 | 86 | 14 | 70 |
| `academic_security` | 29 | 7 | 11 | 22 |
| `online_security` | 0 | 21 | 3 | 9 |
| `portal_security` | 17 | 0 | 3 | 7 |
| `operational_security` | 3 | 0 | 0 | 6 |
| `storage_security` | 2 | 0 | 2 | 3 |
| `finance_security` | 1 | 1 | 0 | 2 |
| `role_security` | 0 | 0 | 0 | 3 |

**Count:** 266 bypass RLS and touch center data (medium each — the filter must be written by hand), 128 run as the caller and touch center data (small each), 48 triggers on center data (small each), 183 need no change. 442 need a center check.

Functions with a hard-wired single-center value in the body, beyond the missing filter: `public.set_receipt_number` (series `EH`), `public.business_date`, `public.centre_utc_offset`, `public.centre_school_year`, `public.phone_e164` / `phone_key` / `phone_mask` / `phone_is_placeholder` (Morocco numbering), `public.portal_message_recipients` / `portal_send_message` / `portal_my_messages` ("Accueil English Hills"), `portal_security.check_family_address` (the `english-hills.com` domain), `online_security.evaluate_join` ("Équipe English Hills"), `crm_security.invoke_crm_lifecycle_scheduler` / `invoke_crm_insights_scheduler` (the `admin.english-hills.com` address), `crm_security.command`, `public.crm_get_today`, `crm_get_work_queue`, `crm_get_admissions_calendar`, `crm_get_marketing_cohort`, `crm_get_opportunities` (Casablanca time), `public.create_charge_payment_financial` and `crm_security.reconcile_receipt_revenue` (MAD).

The full list of function names is in the appendix.

## 3. Hard-coded English Hills values in code

106 findings. The settings page already stores a `center_info` record in `app_config`, but only the portal message recipient and the e-mail Reply-To read it; every printed document, pre-login page and e-mail template repeats the values instead. Paths are relative to the repository root.

#### 3a) Center name / brand strings
| Where | What | Effort |
|---|---|---|
| src/app/layout.jsx:6-7 | App title and description "English Hills — Admin" | small |
| src/app/auth/confirm/page.jsx:14; ConfirmClient.jsx:20-22,46 | Page title and activation headings (×4) | medium (shown before login, so the center must be worked out from the domain) |
| src/app/(auth)/login/page.jsx:179,183,186 | Logo alt text, "English Hills Language Center", tagline "Learn Today, Lead Tomorrow" | medium (before login) |
| src/app/inscription/page.jsx:9-10,13,27 | Title, description, `WEBSITE='https://english-hills.com'`, "Retour au site English Hills" | medium (before login) |
| src/app/inscription-compte/page.jsx:238,242,320 | Logo alt text, center name, "Créez votre compte English Hills" | medium (before login) |
| src/app/privacy/page.jsx:6-7,24,32,88,111 | Privacy policy names EH as data controller (×6) | medium |
| src/app/unauthorized/page.jsx:24 | "contacter l'administration English Hills" | small |
| src/components/layout/Sidebar.jsx:197,221 | Logo alt text; footer link to `https://english-hills.com` | small |
| src/components/placement/AdmissionsCalendar.jsx:37 | "English Hills" in the header | small |
| src/app/(admin)/settings/page.jsx:20-37,39 | `CENTER_INFO_DEFAULT` (name, tagline, e-mail, website, Facebook/Instagram `englishhills`); localStorage key `eh_center_info` | small |
| src/lib/centerInfo.js:18 | Fallback e-mail the centre's contact address | small |
| src/app/(admin)/receipts/page.jsx:80; src/lib/receiptPdf.js:160 | PDF file names `recus-english-hills-…` / `recu-english-hills-…` | small |
| src/lib/roleAccess.mjs:160-161; src/lib/navigation.mjs:1 | Dummy origin `https://english-hills.local` | small |
| src/lib/studentImport.mjs:7 | UUID namespace `english-hills/student-import/v1` (changing it changes derived IDs) | small |
| src/components/crm/LeadIntakePanel.jsx:21 | Runbook link to the `english-hills-admin` GitHub repo | small |
| src/lib/crm/lifecycle/adapter.mjs:22,33 + migrations 101:136, 102 (×6), 103 (×6), 104:60, 106:43, 119:817,1142 | Meta CAPI constant `lead_event_source:"English Hills CRM"`, enforced inside SQL guard functions | medium |
| src/lib/online/zoom-hands.mjs:47-66, zoom-whiteboard.mjs:27, room-tab-guard.mjs:9, zoom-room-session.mjs:64, provider/zoom-video.mjs:86; crm/website/endpoint.mjs:40; crm/OpportunitiesBoard.jsx:16 | Internal `eh-` prefixes (signals, room ref, `x-eh-visitor-token`, drag MIME) | small (optional) |
| package.json:2-4 | Name `english-hills-admin` and description | small |
| 001_initial_schema.sql:530-536 (app_config seed) | `center_name`, `center_email`, `center_phone`, `center_address`, `center_tagline` | small |
| 117 `online_security.evaluate_join`:799 | Observer label "Équipe English Hills" | small |
| 123 `portal_message_recipients`:1193, `portal_send_message`:1263,1319, `portal_my_messages`:1344 | "Accueil English Hills" / "English Hills" | small |
| 123 `portal_security.check_family_address`:724 | Refuses addresses at the domain `english-hills.com` | small |
| 100 `invoke_crm_lifecycle_scheduler`:26; 114 `invoke_crm_insights_scheduler`:228 | Scheduler URL pinned to `https://admin.english-hills.com/api/cron/…` | medium |
| 122 `guard_receipt_number`:89, `guard_receipt_delete`:104 | Setting names `english_hills.historical_receipt_numbering` / `.receipt_test_cleanup` | small |

#### 3b) Logo and image assets
| Where | What | Effort |
|---|---|---|
| public/eh-logo.png | The only logo file | medium (needs storage per center) |
| Sidebar.jsx:196, login:178, ConfirmClient:45, inscription:32, inscription-compte:~237, privacy:24, receipts/[id]/print:95, certificates:141, ReportCardPrint:31 | `/eh-logo.png` hard-coded in 9 components | medium |
| src/lib/receiptPdf.js:29-43,99 | Fetches `/eh-logo.png` and turns it into a data URL for the PDF; text fallback 'ENGLISH HILLS' | medium |
| src/middleware.js:215 | Middleware matcher exempts `eh-logo.png` | small |
| src/app/globals.css:42-50 | `--brand #1E4D8B` and related brand colours | small |
| receiptPdf.js:9-10; receipts/[id]/print (8); ReportCardPrint (7); certificates (4); dashboard (10); finance (8); settings (8); login (7); helpdesk.css (12); sendReceiptEmail/index.ts:56 | Hex `#1E4D8B` / `#B91C2E` hard-coded in place of the CSS variable | medium |
| Base64 logos in PDFs | None found (the logo is fetched when the PDF is made) | — |
| public/helpdesk/*.jpg (33) | Screenshots of EH screens (see m) | medium |

#### 3c) Address, phone, city, WhatsApp, contact e-mail
| Where | What | Effort |
|---|---|---|
| privacy:32,89-91,111; ConfirmClient:51; inscription-compte:450; inscription:62; login:387; dashboard/page.jsx:165; certificates:62,153; ReportCardPrint:34; settings:26; 001:535 | Address "Almaz 2, Hills Business Center, Bâtiment B, Bureau 6, Casablanca" (×14 in 11 files) | small (medium for pages shown before login) |
| receiptPdf.js:101; receipts/[id]/print:95 | "Centre Almaz, Casablanca" | small |
| src/app/inscription/page.jsx:14-17,69 | Phone the centre's mobile number, a `wa.me` link to the same number, opening hours "Lun–Dim : 9h – 20h" | small |
| privacy:92; settings:23; centerInfo.js:18; certificates:154; ReportCardPrint:35; 001:531 | the centre's contact address (×6) | small |
| settings:24-25; 001:534 | Placeholder phones `+212 5XX…` | small |
| settings:27-29 | Website, Facebook and Instagram URLs | small |
| supabase/templates/*.html:7 (×4); sendReceiptEmail/index.ts:56 | Signature "…, Casablanca" | small |
| src/lib/phone.mjs:17-21,27,35,57,85; crm/website/endpoint.mjs:12-14; 080 `crm_security.normalize_phone`; 139 `phone_e164`, `phone_is_placeholder`, `phone_mask` | Phone handling assumes Morocco (+212, national 0[5-7]) | medium |
| privacy:83,96-101 | Moroccan law 09-08 / CNDP reference | medium |

#### 3d) Receipt numbering and layout
| Where | What | Effort |
|---|---|---|
| 122 seed :46-48; `set_receipt_number` :67,71 | One counter row, series `'EH'`, numbers `'EH-'‖YYYY‖-00000`; `receipt_number_counters` has no center column | large |
| 122 `guard_receipt_number`:91; (026 `set_receipt_number`:48,66, superseded) | Historical series `^EH-HIST-2026-` | large |
| src/lib/receiptFinance.js:61-67 | Sorting regexes `^EH-\d{4}-`, `^EH-HIST-` | small |
| src/lib/receiptPdf.js:94-104,150 | PDF header and footer: EH colours, "Language Center · Centre Almaz", "LEARN TODAY, LEAD TOMORROW", "English Hills Language Center · …"; French labels; MAD (×6) | medium |
| receipts/[id]/print/page.jsx:95-96,108 | Same header and footer in HTML (a second copy of the layout) | medium |
| sendReceiptEmail/index.ts:56-58 | Receipt e-mail HTML header "English Hills Language Center", footer "— Casablanca", subject (a third copy) | medium |
| receiptPresentation.js:14 | `RECEIPT_PAPER_FORMAT='a5'` | small |
| Legal identifiers (ICE/RC/IF/patente/CNSS) | None found: receipts carry no legal identifiers, so per-center fields would need adding | medium |
| src/lib/receiptDraftKey.mjs:6 | Draft key `english-hills:pending-payment` (sessionStorage) | small |

Keeping the layout in 3 places (PDF, print page, e-mail) is itself a large item if you want one template engine.

#### 3e) Levels, programmes, course types, terms, age bands

> **Since 2026-12-23 (item 3(d), plan [EDL-r2](architecture/plans/editable-lists.md), [ADR-024](architecture/decisions/ADR-024-editable-lists.md)):** programmes with their levels, age bands and terms are lists in the database (migration 149), read by the database's checks, the application and the receipt e-mail; the director's cards to edit them are pull request 3. The rows below describe the code before that work and are kept as the audit's record. What stays typed is listed in the plan (four system lines, `CECRL`, the school year).

| Where | What | Effort |
|---|---|---|
| src/lib/programCatalog.mjs:4-30,36-47,80,85,100-111 | CEFR A1–C2, Pre-Child/Child 1-6/Junior 1-6, Beginning/Intermediate/Advanced, `SESSION_TYPES`, `PROGRAMMES`, `LEVELS_BY_SESSION` | large |
| sendReceiptEmail/programmeLabels.mjs:5-17 | Copy of the programme labels | small (once the catalogue is data) |
| 140 seeds :89-100 `programmes`, :113-125 `programme_levels`, :159-171 `acquisition_sources`, :215-229 `crm_close_reasons` | Catalogue seeds in shared tables with no center column | large |
| 096:45-52 / 117:216 `operational_security.valid_session_level` | Level regexes per programme | large |
| 117:26-46 (groups, students, enrollments, charges, receipts); 086:20 `crm_form_mappings`; 140 `crm_get_marketing_cohort`:1361; 049:119-129 `placement_tests`; 001:83-85,144-147 `categorie` and `niveau` | Programme, level and category CHECK lists | large |
| 001:104-106; 141 `academic_security.category_ages`:85-92, `student_rules`:148-149; 123 `check_family_selection`:761 | Age bands 'Young Learners (6-12)', 'Teens (13-17)', 'Adults (18+)', 'Corporate' | large |
| learnerRules.mjs:8-14; ui/presentation.mjs:15; students/page.jsx:130; students/import:39; StudentForm.jsx:39; FamilyLinksPanel.jsx:15; portal.js:99; parent-portal:174; dismissal:32 | Same age bands in the UI; dismissal and portal behaviour depend on 'Young Learners (6-12)' | large |
| 001:81,307 checks, :528 seed; settings:390; assessments:27,98,233; teacher-portal:49,121; portfolios:26; groups:49,188,347; certificates:17; timetable:85 | Terms 'Sept–Déc','Jan–Mar','Avr–Juin','Été' | medium |
| centreClock.mjs:36-40; receiptPresentation.js:6; 125 `centre_school_year` | School year starts 1 September | small |
| portfolios:42; certificates:22; 001:527 | Default years '2025-2026' / '2024–2025' | small |
| reportData.mjs (×8), StudentForm (×8), enrollmentWorkflow (×2), academicPrograms (×2), academic/placement.mjs:51 | Fallback programme `'Yearly'` | medium |
| groups/page.jsx:49,78-79; courseClose.mjs:79-80; 117:327-331 | Group defaults (Pre-Child, Enfants, capacity 12); online capacity ≤12, default 10, 90-minute lessons | small |
| crm/intake/form.mjs:2; crm/funnel.mjs:34; statusColors.js:49-55; settings:30-36 | Programme lists, colours, marketing programme blurbs | small |
| timetable/page.jsx:12; academic/classDays.mjs:22-23 | Monday-to-Sunday week; French day-name parsing | small |

#### 3f) Prices, fees, currency, discounts, VAT
| Where | What | Effort |
|---|---|---|
| Prices | None hard-coded; `programme_prices` has no seeded rows but also no center column | — |
| 26 files in src + sendReceiptEmail (112 occurrences; e.g. payroll ×12, reports ×9, students/[id] ×8, receiptPdf ×6) | Literal "MAD" | medium |
| 085 `crm_revenue_entries` default and `check(currency='MAD')`, :95, :139; 090:70 ROAS; 122:542 / 125:1471 `create_charge_payment_financial` | MAD in SQL | medium |
| MarketingInsightsPanels.jsx:21 | Default ad-account currency 'USD' | small |
| financeCorrections.mjs:6-12; 122:129 check; 122:452 / 125:1384 `create_charge_payment_financial` | Discount reasons (sibling, former_student, promotion, director_approval, other) | medium |
| financeCorrections.mjs:15-17; 122:478 / 125:1407 | Payment back-dating limit: 7 days (reception) / 31 days | small |
| api/admin/payroll/route.js:17-50; payroll/page.jsx:22-50,127-129 | Moroccan payroll: CNSS 4.48%, AMO 2.26%, IR brackets, 20% withholding | medium |
| VAT/TVA, HT/TTC | None found | — |

#### 3g) Message / e-mail / WhatsApp / SMS templates and language
| Where | What | Effort |
|---|---|---|
| dismissal/page.jsx:110-118 | "[English Hills] Sortie confirmée" e-mail to parent | medium |
| certificates/page.jsx:56-62 | Certificate e-mail, with address | medium |
| notifications/page.jsx:69-70; communications/page.jsx:141-142 | "[English Hills]" subject prefix and signature | medium |
| StudentTestDialog.jsx:33-37; PlacementTestModal.jsx:31-39 | Placement result e-mail | medium |
| src/lib/emailSender.mjs:24-28 | Portal notice subject and body "votre espace English Hills" | medium |
| sendReceiptEmail/index.ts:56-58 | Receipt e-mail body and subject | medium |
| WhatsApp | No templates: crm/presentation.mjs:187 and inscription:17 are plain `wa.me` links with no prefilled text | — |
| SMS | None found (no SMS provider in code; Twilio block in config.toml left at defaults) | — |
| layout.jsx:13, global-error.jsx:18, middleware.js:86, helpdesk/page.jsx:17 | French only: `lang="fr"`, no i18n library; Darija/Arabic none found; certificate body in English | large |

#### 3h) Certificates, report cards, dismissal and other printables
| Where | What | Effort |
|---|---|---|
| certificates/page.jsx:22-24,135-157 | Signatory "Direction English Hills", logo, red `#B91C2E`, English "Certificate of Achievement / Level", address, e-mail | medium |
| ReportCardPrint.jsx:8-15,29-36,60-62,94,98 | French /20 grade bands (16/14/12/10), default weights 40/30/30, EH header, address, footer | medium |
| src/lib/assessmentGrades.mjs:9-13 | Final grade out of 20 | small |
| Dismissal | No printable slip; e-mail only (see g) | — |
| Receipts | See d | — |

#### 3i) Placement test content
| Where | What | Effort |
|---|---|---|
| Questions / automatic scoring / score-to-level mapping | None found: the score is typed in by staff and the level is picked by hand | — |
| StudentTestDialog.jsx:124; PlacementTestModal.jsx:81; 141 `academic_security.placement_rules`:417 | Score range 0–100 | small |
| academic/placement.mjs:50-53; 049:119-129 | Recommended level limited to the hard-coded catalogue (see e) | small |

#### 3j) E-mail sender and Supabase auth e-mail
| Where | What | Effort |
|---|---|---|
| src/lib/email.js:12-14 | One `RESEND_API_KEY`; fallback sender 'English Hills <the Resend test sender>' | medium |
| api/email/send/route.js:61-68,119 | One `RESEND_FROM_ADDRESS`; Reply-To read from `center_info` (already data) | medium |
| emailSender.mjs:21-28 | Fixed "English Hills" display name for portal notices | small |
| sendReceiptEmail/index.ts:51,58 | Edge function uses the same single key and sender, fallback 'English Hills Language Center <the Resend test sender>' | medium |
| 005_receipt_email_webhook.sql:15 | Deployment comment `RESEND_FROM_ADDRESS='English Hills <the centre's no-reply address>'` | small |
| supabase/config.toml:250-264; supabase/templates/{invite,magic_link,confirmation,recovery}.html | Auth e-mail subjects and bodies say "English Hills" (one template set per Supabase project) | large (needs a send-email hook) |
| config.toml:2,158,164 | `project_id`, local `site_url`; SMTP not set | small |

#### 3k) Timezone, locale, business days, working hours, holidays
| Where | What | Effort |
|---|---|---|
| src/lib/centreClock.mjs:6 | `CENTRE_UTC_OFFSET_MINUTES = 0`: a fixed Morocco offset with no timezone database | medium |
| 125 `centre_utc_offset()`:42-44, `business_date`:47 | `interval '0 hours'` | medium |
| 078:67,200 | `crm_followup_policies.timezone` and CRM task `timezone` restricted by `check(timezone='Africa/Casablanca')` | medium |
| 140 `crm_security.command`:433; 142 `crm_get_today`:162; 139 `crm_get_work_queue`:2375; 136 `crm_get_admissions_calendar`:2083; 140 `crm_get_marketing_cohort`:1357; 124 `list_activity_log`:1174-1175 (77 occurrences in 32 migrations) | `'Africa/Casablanca'` literals in current function bodies | large |
| MarketingInsightsPanels.jsx:11,21; crm/intakeAdmin.mjs:232-235 | Timezone default in client code | small |
| online/page.jsx:115; online/room/[id]:52,211; online/[id]:105,284; CrmActionDialog:344; CentreHoursCard:48; WorkQueue:92; LeadIntakePanel:193; financeCorrections.mjs:55 | UI text "heure de Casablanca" (×11) | small |
| 078:68-75; 080 `crm_security.command`:208-212; CentreHoursCard.jsx:59 | Hours are data, but the policy table is one global series. Defaults: SLA 15/120 min, attempts [0,0,1,3,5], gap 180, stale 2880, new slot 09:00–18:00 | medium |
| Holidays | None hard-coded (closed days are stored in the policy's `date_exceptions`) | — |
| ~55 call sites in 26 files | Locales `'fr-FR'` / `'fr-MA'` | small |

#### 3l) Single global third-party accounts
| Where | What | Effort |
|---|---|---|
| api/webhooks/meta/leads/route.js:5-7; internal/crm/meta/process/route.js:9 | One Meta app: `CRM_META_APP_SECRET`, `CRM_META_VERIFY_TOKEN`, `CRM_META_WORKER_TOKEN` | small |
| 086 `crm_integration_connections`:3-14 | Many rows allowed, but `page_id` unique across the whole DB and tokens kept as env var names (`CRM_META_PAGE_TOKEN_*`) | large |
| MarketingInsightsPanels.jsx:21; 089:4 | `secret_ref:'CRM_META_INSIGHTS_TOKEN_EH_KAL'`, API `v25.0`; unique index on the ad account | medium |
| 106 seed; 098:126-133 | One lifecycle provider contract (`v26.0`, EH constant); one-row `crm_lifecycle_scheduler_health` | large |
| crm/insights/*.mjs, crm/lifecycle/*.mjs, crm/intake/scheduler.mjs | `CRM_META_INSIGHTS_LIVE_ENABLED`, `_LIFECYCLE_LIVE_ENABLED`, `*_SCHEDULER_TOKEN`, `CRM_INTAKE_SCHEDULER_TOKEN` | medium |
| online/gate.mjs:19-45; online/handlers.mjs:105,282 | One Zoom Video SDK account: `ONLINE_VIDEO_PROVIDER`, `_API_KEY`, `_API_SECRET`, `_WEBHOOK_SECRET`, `ONLINE_LEARNING_LIVE_ENABLED` | medium |
| email.js, send route, sendReceiptEmail | One Resend account: `RESEND_API_KEY`, `RESEND_FROM_ADDRESS` | medium |
| crm/website/endpoint.mjs:81-108 | `TURNSTILE_SECRET_KEY`, `CRM_WEBSITE_RATE_LIMIT_SECRET` | small |
| 022 `handle_new_receipt`; 095/100/114 scheduler functions; cron jobs 095:79, 100:39, 114:241, 130:348 | Vault secrets (`receipt_webhook_*`, `crm_*_scheduler_*`) and one set of global pg_cron jobs | medium |
| src/instrumentation.js:6-10; src/lib/sentry-scrub.js | One Sentry project; the config files and DSN are not in the snapshot | small |
| Google | None found (only a 'google' lead-source code) | — |

#### 3m) Helpdesk / guide content
| Where | What | Effort |
|---|---|---|
| src/app/(admin)/helpdesk/GuideContent.jsx (2,155 lines) | Whole reception guide written for EH. Examples: :11 "English Hills · Espace Accueil", :17 Casablanca hours, :714/981/989-990/1037/1056/1892/1920-1921 MAD and the 7-day rule, :1086 "EH-2026-…", :1827-1834 programme and level catalogue, :1374 Monday-to-Sunday grid, :362 Meta/website | large |
| src/app/(admin)/helpdesk/page.jsx:7 | Title "Guide Accueil — English Hills" | small |
| public/helpdesk/*.jpg (33, all used by the guide) | Screenshots of EH's live screens | medium |

**Count per sub-category:** a) name and brand 24 · b) logo and images 6 · c) address and contacts 9 · d) receipts 8 · e) levels and programmes 13 · f) prices and currency 7 · g) message templates 7 · h) certificates and report cards 3 · i) placement test 2 · j) e-mail sender 6 · k) timezone and calendar 8 · l) third-party accounts 10 · m) help guide 3 — **total 106**.

Nothing found for: seeded prices, VAT, legal identifiers on receipts (ICE, RC, IF), placement-test question bank or automatic scoring, WhatsApp or SMS templates, hard-coded holidays, a Google integration.

## 4. Website forms, public links and unattended jobs

43 items. None of them can tell which center it belongs to. The only existing hooks that could be mapped to a center are the Meta Page id and the website site key and origin, both on `crm_integration_connections`.

#### 4.1 Public pages (no staff login)
| Where | What | Effort |
|---|---|---|
| `src/middleware.js:14-24` `PUBLIC_PATHS` | `/login`, `/login/callback`, `/inscription`, `/inscription-compte`, `/auth/confirm`, `/privacy`, `/unauthorized` are open. The host is never read, so a center can't be told apart by domain or subdomain. | medium |
| `src/app/inscription/page.jsx:13-17,63` | Writes nothing. It shows English Hills' phone, WhatsApp, website and address as fixed values. | small |
| `src/app/api/public/inscription/route.js:14` | `POST` always refuses ("inscriptions fermées"). It writes nothing. | small |
| `src/app/inscription-compte/page.jsx:118,183,196,206` | The invitee, once signed in, sets a password, updates `profiles.full_name` and calls `apply_pending_role()`. It uses `ROLE_HOME`. No center is involved. | medium |
| `src/app/auth/confirm/ConfirmClient.jsx:105,128,137,154,200` | `verifyOtp({token_hash,type})`, then reads `profiles` and calls `apply_pending_role`. This is the landing page for every Auth e-mail. | medium |
| `src/app/(auth)/login/page.jsx:88,102,136-145` | Password, magic link and reset. `redirectTo` is `window.location.origin/login/callback`. It calls `apply_pending_role`. | medium |
| `src/app/(auth)/login/callback/route.js` `GET` | Exchanges the code for a session, calls `apply_pending_role`, reads `profiles.role`, then goes to `loginDestination`. | medium |
| `src/app/privacy/page.jsx:92` | One fixed legal text, with the centre's contact address written in. | small |
| `src/app/page.jsx` | `/` always redirects to `/dashboard`. There is no landing page per center. | small |

#### 4.2 API routes (`src/app/api`)
| Where | Method · who can call · touches · how a center is identified | Effort |
|---|---|---|
| `api/public/crm-inquiry/route.js` → `src/lib/crm/website/endpoint.mjs:46-112` | `POST` and `OPTIONS`. Anonymous, from a CORS origin, with an HMAC proxy secret (`CRM_WEBSITE_PROXY_SECRET`) and optional Turnstile. Runs as service role: `crm_get_website_site`, `crm_check_website_rate_limit`, `crm_website_inquiry_status`, `crm_accept_website_inquiry`. Center: **partial hook**. `site_key` plus `settings->>'origin'` on `crm_integration_connections` (migration 087:231) could be mapped to a center. The secrets are global env vars. | medium |
| `api/public/inscription/route.js` | `POST`. Anonymous. Touches nothing (closed). | small |
| `api/webhooks/meta/leads/route.js` | `GET` (verify token `CRM_META_VERIFY_TOKEN`) and `POST` (signed with `CRM_META_APP_SECRET`). Service role: `crm_accept_meta_events`, which inserts into `crm_ingestion_jobs`. Center: **partial hook**. `crm_integration_connections.page_id` is unique (086:7, 112). One app secret is shared by everyone. | medium |
| `api/webhooks/online/zoom-video/route.js` → `src/lib/online/handlers.mjs:274-300` | `POST`. Zoom signature (`x-zm-signature`) with the single `ONLINE_VIDEO_PROVIDER_WEBHOOK_SECRET`. Service role: `online_record_session_event`, `online_record_join_event`, `online_note_webhook_refusal`. Center: none. The lesson is found from `session_name = roomRef.lessonRef` (`provider/zoom-video.mjs:52`). There is one Zoom app and one secret. | medium |
| `api/webhooks/online/fake/route.js` | `POST`. Signed by the fake provider, refused in production. Same RPCs as Zoom. | small |
| `api/cron/crm-intake/route.js` → `lib/crm/intake/scheduler.mjs:32` | `GET`. Bearer `CRM_INTAKE_SCHEDULER_TOKEN`. Service role: `crm_claim_meta_jobs`, `crm_claim_ingestion_jobs`, `crm_get_*_job_mapping`, `crm_finalize_*_job`, `crm_fail_meta_job`. Center: none. It processes jobs for every center. Page tokens come from env vars `CRM_META_PAGE_TOKEN_*` (`intake/worker.mjs:16-17`). | medium |
| `api/cron/crm-lifecycle/route.js` → `lifecycle/scheduler.mjs:8-34` | `GET`. Bearer `CRM_META_LIFECYCLE_SCHEDULER_TOKEN`. `crm_reconcile_external_deliveries`, `crm_cleanup_lifecycle_retention`, `crm_cleanup_lifecycle_stop_audit`, `crm_record_lifecycle_scheduler_run`. Center: none, and health is tracked in a singleton row. | medium |
| `api/cron/crm-insights/route.js` → `insights/scheduler.mjs:10-33` | `GET`. Bearer `CRM_META_INSIGHTS_SCHEDULER_TOKEN`. `crm_enqueue_insights_refresh`, `crm_enrich_meta_attribution`. Center: none. | medium |
| `api/internal/crm/meta/process/route.js:9-15` (and `intake/process` re-exports it) | `POST`. Bearer `CRM_META_WORKER_TOKEN`, or a same-origin session with role `director`. Runs `processExternalJobs` on all jobs. Center: none. | medium |
| `api/internal/crm/lifecycle/process/route.js:11,24` | `GET`/`POST`. Role `director` only. `crm_reconcile_external_deliveries`. | small |
| `api/internal/crm/insights/process/route.js:10,28` | `POST`. Role `director` plus same origin. `crm_request_insights_sync`. | small |
| `api/admin/invite/route.js:9-10,60-161` | `POST`. `admin`/`director`, or `canInviteFamily`. `consume_rate_limit`, then `prepare_family_invitation`, `prepare_teacher_invitation` or `prepare_role_invitation`. Then `signInWithOtp` or `inviteUserByEmail`, with redirect built from `request.url` (`/inscription-compte`). Center: none. | medium |
| `api/admin/update-role/route.js:34,72` | `POST`. `admin`/`director`. `change_user_role`. | medium |
| `api/admin/payroll/route.js:72,92,107` | `POST`. `admin`/`director`. Reads `teachers`, inserts into `payroll` as service role. | small |
| `api/email/send/route.js:61,87-88,130,150-162` | `POST`. Staff with `canEmailFamilies`, or `teacher`/`parent`/`student`. `can_message_recipient`, `app_config` key `center_info`, `messages`, `profiles`. Sends from one global `RESEND_FROM_ADDRESS`. | medium |
| `api/online/join/route.js` → `handlers.mjs:56-64` | `POST`. Any signed-in user. `online_issue_join` (as the caller), then `online_resolve_join` (service role). | small |
| `api/online/status/route.js` → `handlers.mjs:103,114` | `GET`. `director`/`admin`. `online_room_status`. | small |
| `api/online/courses/activate` and `close` → `handlers.mjs:138-159` | `POST`. `director`/`admin`. `online_activate_course`, `online_close_course`, `online_resolve_room`. | small |
| `api/online/lessons/cancel` and `reschedule` → `handlers.mjs:174-194` | `POST`. `director`/`admin`/`receptionist`. `online_cancel_lesson` or `online_update_lesson`, then service-role `notifications`. | small |
| `api/storage/sign` and `finalize` → `src/lib/storage-server.js:15-31` | `POST`. Signed in, same origin. `resolve_storage_asset` or `get_storage_upload`, then a 300-second signed URL, or `finalize_storage_asset`. | small |

#### 4.3 Edge function, triggers, pg_cron
| Where | What | Effort |
|---|---|---|
| `supabase/functions/sendReceiptEmail/index.ts:38-58` | Bearer `FUNCTION_AUTH_TOKEN` (falls back to the service-role key). Reads and PATCHes `receipts` over REST. The HTML header "English Hills Language Center", the sender fallback and the French subject are all fixed. | medium |
| `migrations/022_receipt_webhook_vault.sql:53-56`, `055:611,670`, `057:255` (`handle_new_receipt` and related) | The receipt trigger calls `net.http_post` to the single vault secrets `receipt_webhook_url` and `receipt_webhook_token`. | small |
| `migrations/095:79` `crm-intake-primary` (every 5 min) | pg_cron job → `crm_security.invoke_crm_intake_scheduler()`. One job for all centers. | small |
| `migrations/100:39` `crm-lifecycle-primary` (every 5 min) | Same, one job for all centers. | small |
| `migrations/114:241` `crm-insights-primary` (every 30 min) | Same, one job for all centers. | small |
| `migrations/130:348` `online-evidence-purge` (monthly) | `online_purge_session_evidence()`, purges globally. | small |
| `src/app/api/cron/crm-intake/route.js:9` comment | A GitHub Actions backup scheduler is mentioned. Its workflow file is not in the snapshot. | small |

#### 4.4 Token-based links
| Where | What | Effort |
|---|---|---|
| `supabase/templates/{invite,magic_link,confirmation,recovery}.html` | `{{ .SiteURL }}/auth/confirm?token_hash=…&type=…`. There is one Site URL, and the "English Hills" subjects are fixed in `supabase/config.toml:250-264`. | medium |
| `src/app/api/admin/invite/route.js:47,160` | Invite and magic-link redirect is `new URL('/inscription-compte', request.url)`. It follows the host but carries no center. | small |
| `src/app/(auth)/login/page.jsx:137,145` | The reset and OTP redirect goes to `window.location.origin/login/callback`. | small |
| `src/lib/online/provider/zoom-video.mjs:52-55,108` | The online-room join pass (`online_issue_join` jti) leads to a Zoom JWT with `tpc = roomRef.lessonRef`. One Zoom key and secret are shared. | medium |
| Receipts | There is no public receipt link. `/receipts/[id]/print` is gated, and the receipt goes out as inline HTML e-mail. No QR code library or code was found. | small |

#### 4.5 SQL functions granted to `anon` (still in force)
| Where | What | Effort |
|---|---|---|
| `migrations/122:27-33` `public.business_date(timestamptz)` | Granted to anon. The `'Africa/Casablanca'` time zone is fixed in the body. | medium |
| `migrations/125:42-60` `public.centre_utc_offset()` | Granted to anon. Returns a fixed `interval '0 hours'`. | medium |
| `migrations/125:61` `public.centre_school_year(date)` | Granted to anon. One school-year rule for the single center. | medium |
| `migrations/006:69-72` `get_my_role`, `get_my_student_id`, `get_my_teacher_id`, `get_my_email` | Were granted to anon, then **revoked** in `123:1506-1509`. | n/a |
| `migrations/006:370,456` anon insert policies on `students` and `enrollments` | **Dropped** in `025:25-26`. | n/a |
| `migrations/142:197` | Anon loses DELETE and TRUNCATE on all public tables. No other "to anon" grants remain. | n/a |

#### 4.6 Middleware (`src/middleware.js`)
| Where | What | Effort |
|---|---|---|
| `:58-60` | One Supabase project from env. Host and domain are never read, so a center can't be resolved from the request. | medium |
| `:128-133` | Role is read from `profiles.role` by `user.id`. There is no center scope, and one user has exactly one role. | large |
| `:29-33,135-188` | Fixed route-to-role logic: director-only analytics and lifecycle, receptionist allowlist, admin/director full access, `TEACHER_ROUTES`, family allowlists. | medium |
| `:118-120` | All `/api/*` routes skip the gate and must authenticate themselves. | small |
| `:202` matcher | Exempts `eh-logo.png` and `helpdesk/*.jpg|png` (single-brand public assets). | small |

#### 4.7 Storage
| Where | What | Effort |
|---|---|---|
| `migrations/003:13`, `004:15-21`, `018:66-85` | Two buckets, `documents` and `portfolios`, both private now (`documents` was public in 003). Size and MIME limits are global. | small |
| `migrations/045:8` `storage_assets.bucket_id check in ('documents','portfolios')` | Fixed list of buckets. | small |
| `migrations/052:234-268` `reserve_storage_asset` and the homework variant | Paths are `assets/<uuid>`. **No center prefix.** | medium |
| `migrations/096` `storage_security.can_insert_reserved_object` (path regex `^assets/<uuid>$`, from 046:38) and `121` `storage_security.can_write` | Insert policy is tied to the path regex. Read access by role and e-mail (`046:159-160`). | medium |
| `src/lib/storage.js:34,51,53`; `src/lib/storage-server.js:19` | Upload to the reserved path, then a 300-second signed URL through `/api/storage/sign`. | small |

**Count:** 4.1 public pages 9 · 4.2 API routes 20 · 4.3 edge function, triggers and scheduled jobs 7 · 4.4 token links 5 · 4.5 functions granted to `anon` 6 (3 already revoked) · 4.6 middleware 5 · 4.7 storage 5. Some rows group several routes, so the rows add up to more than the 43 distinct items.

Checked against the local database: the functions `anon` can execute today are `business_date`, `centre_school_year`, `centre_utc_offset`, `get_referral_breakdown` and eight trigger functions (which cannot be called directly). `get_referral_breakdown` is not in the table above and should be reviewed.

## 5. Roles and permissions fixed in code

40 items. The role list, the capability matrix and the route gates are all written in code, in SQL and again in JavaScript; none is data a center could change.

#### 5.1 The role list
| Where | What | Effort |
|---|---|---|
| `migrations/077:4-5` `profiles_role_check` | `director, admin, receptionist, teacher, parent, student, pending`. One role per profile, and the profile is global. | large |
| `migrations/077:7-8` `pending_roles_role_check` | Same list minus `pending`. | medium |
| `migrations/001:491`, `042:81` `pending_roles.email unique`, `pending_roles_normalized_email` | One pending invitation per e-mail across the whole platform. | medium |
| `migrations/123:97` `pending_roles_teacher_only` | `teacher_id` is only allowed when role is `teacher`. | small |
| `migrations/077:16-17` `role_security.assert_transition` | Role names written into the function. Admin may only grant student, parent or teacher. Director may grant any role. | medium |
| `src/lib/roleAccess.mjs:3-11` `ROLE_HOME`, `management`, `operations`, `director`, `signedIn` | The JS role list and home page per role. | medium |
| `src/app/api/admin/invite/route.js:9-10` `ALLOWED_ROLES`, `PRIVILEGED_ROLES` | Zod enum of roles. | small |
| `src/app/(admin)/settings/page.jsx:41-47,175-186` `ROLE_CONFIG`, `ROLES` | UI labels and colors per role, and the invite picker filtered by `isDirector`. | small |
| `src/components/layout/Sidebar.jsx:17-19` `ADMIN`, `OPERATIONS`, `STAFF` | A separate copy of the role groupings. | small |

#### 5.2 Permission matrices and their SQL twins
| Where | What | Effort |
|---|---|---|
| `src/lib/roleAccess.mjs:18-86` `CAPABILITIES` (about 58 entries), `hasCapability` | Maps each capability to a fixed role array. A parity test is mentioned (`scripts/test-capability-parity.mjs`, not in the snapshot). | large |
| `migrations/134:13-…` `operational_security.capability_roles()` (last defined in 134) | SQL twin as a `VALUES` table, marked IMMUTABLE. | large |
| `migrations/131:47` `operational_security.role_has_capability(text,text)` | Looks up the role in the list (11 call sites). | medium |
| `migrations/131:55` `operational_security.has_capability(text)` | Reads `profiles.role` for `auth.uid()`. No center (15 call sites). | medium |
| `migrations/096:23` `operational_security.require_capability` | Wrapper that raises an error (32 call sites). | small |
| `migrations/096:29` `operational_security.require_receptionist` | Literal `'receptionist'`. | small |
| `migrations/006:24` `public.get_my_role()` | `select role from profiles where id=auth.uid()`. **854 references in 44 migrations.** There are also about 258 inline role `in ('…')` lists in SQL. | large |
| `migrations/055:526` `public.require_finance_staff` | `in ('admin','director')`. | small |
| `migrations/123:45` `portal_security.require_manager` | `in ('director','admin')`. | small |
| `migrations/135` `portal_security.require_family_inviter` and `portal_security.queue_role_invitation` | Who may invite which role. | medium |
| `migrations/079:12-16` `crm_security.require_reader(technical)` | `director`/`admin`/`receptionist`. "Technical" reads are director-only. | small |
| `migrations/080` `crm_security.assert_staff` | Staff means `role in ('director','admin','receptionist')`. | small |
| `migrations/086` `crm_security.require_meta_worker`; `139` `crm_security.require_merger` | Role gates for the worker and for record merges. | small |
| `migrations/117:500` `online_security.require_role(text[])`, `online_security.caller_role` | Role arrays passed by each online RPC. | medium |
| `migrations/134` `can_message_recipient`, `list_staff_recipients`; `110` `crm_list_staff` | Who can message whom, decided by role. "Staff" is a fixed role set. | medium |
| `migrations/123` `get_teacher_directory`; `133` `get_teacher_operations`, `save_receptionist_teacher_operations` | Column sets chosen by role. | medium |
| `migrations/054` `can_access_premium_group`; `071` `teacher_can_see_student`; `121` `teacher_can_access_student_group` | Teacher and family access by relationship. No center. | medium |
| `migrations/096:63`, `133:237-425`, `134:243-254` `receptionist_update_deny` restrictive policies | Per-table RLS written with `'receptionist'`. | medium |
| `src/lib/online/handlers.mjs:103,138,174` | Role arrays in JS, duplicated from SQL. | small |

#### 5.3 Role strings compared directly in JS
Pattern counted: `===`/`!==` against a role literal, two-role array literals, and `case 'role'`. **Total: 171 occurrences in 52 files.** A broader count of lines that contain "role" next to a role literal gives 182 lines in 54 files. A few matches may not be role checks (for example `type === 'student'`).

| # | File | Count |
|---|---|---|
| 1 | `src/app/(admin)/settings/page.jsx` | 18 |
| 2 | `src/app/(admin)/groups/page.jsx` | 13 |
| 3 | `src/components/layout/Sidebar.jsx` | 11 (27 broader) |
| 4 | `src/components/ProtectedRoute.jsx` | 9 |
| 5 | `src/middleware.js` | 8 |
| 6 | `src/components/people/MergeDialog.jsx` | 6 |
| 7 | `src/app/api/admin/invite/route.js` | 6 |
| 8 | `src/app/(admin)/teacher-portal/page.jsx` | 6 |
| 9 | `src/app/(admin)/students/[id]/page.jsx` | 6 |
| 10 | `src/app/(admin)/receipts/[id]/print/page.jsx` | 6 |
| 11 | `src/components/crm/LifecycleOperations.jsx` | 5 |
| 12 | `src/app/(admin)/groups/[id]/page.jsx` | 5 |
| 13 | `src/app/(admin)/dashboard/page.jsx` | 5 |
| 14 | `src/app/(admin)/students/page.jsx` | 4 |
| 15 | `src/app/(admin)/online/[id]/page.jsx` | 4 |
| 16 | `src/app/(admin)/attendance/page.jsx` | 4 |
| 17 | `src/lib/roleAccess.mjs` | 3 |
| 18 | `src/lib/online/handlers.mjs` | 3 |
| 19 | `src/components/crm/MarketingAnalytics.jsx` | 3 |
| 20 | `src/app/(admin)/receipts/[id]/edit/page.jsx` | 3 |
| 21 | `src/app/(admin)/online/page.jsx` | 3 |
| 22 | `src/lib/online/zoom-room-session.mjs` | 2 |
| 23 | `src/components/PersonLink.jsx` | 2 |
| 24 | `src/app/unauthorized/page.jsx` | 2 |
| 25 | `src/app/api/admin/update-role/route.js` | 2 |

Effort for the whole group: **large** (spread over many files, but each change is mechanical).

#### 5.4 Single-director assumptions, invitations, role simulation
| Where | What | Effort |
|---|---|---|
| `migrations/006:140-161` `public.claim_director_if_none()` | "The first signed-in user becomes director." EXECUTE revoked in `015:78` and `041:123`, but the function is still in the schema. | small |
| `migrations/042:12-45` `role_security.director_guard` (singleton row), `role_security.guard_directors` trigger | **At least one director across the whole platform**, counted in one row. Needs a count per center. | large |
| `migrations/077:31,57`; `096:32`; `135:163` | `director_guard` (singleton) is also used as the global lock for every role change. | medium |
| `migrations/077:26-44` `public.change_user_role` (last defined in 077) | Director may change anyone. Receptionist invitations need a director. No center check. | medium |
| `migrations/123` `prepare_role_invitation`; `135` `preview_family_invitation`, `apply_pending_role` (last defined in 135:154) | Pending role found by **e-mail alone**, checked against the inviter's current role, then applied to the global profile. | large |
| `migrations/006` `simulate_role` (last version in 009, **dropped** in `015:76`) | Role simulation has been removed. No simulation remains in JS. | n/a |
| `src/context/AuthContext.jsx:39-52,104` | Sweeps `apply_pending_role` on load. A missing role becomes `'pending'`. | medium |
| `migrations/002:73` trigger on `auth.users` insert | Creates a `profiles` row with role `pending`. There is no center membership table. | large |

#### 5.5 Tied to a specific person, e-mail or id
| Where | What | Effort |
|---|---|---|
| `src/lib/centerInfo.js:18`, `settings/page.jsx:23`, `certificates/page.jsx:154`, `ReportCardPrint.jsx:35`, `privacy/page.jsx:92`, `migrations/001:531` | the centre's contact address, plus the name, address and tagline in `app_config` (`center_name`, `center_info`). | medium |
| `migrations/005:15` | the centre's no-reply address sender. | small |
| `src/lib/email.js:14`, `functions/sendReceiptEmail/index.ts:58` | Fallback sender "English Hills <the Resend test sender>". | small |
| `migrations/136:2188,244-250` `crm_security.reception_default_owner`, `crm_set_reception_default_owner` | One default CRM owner (a user id) stored in the global `app_config` key `crm_reception_default_owner`. | small |
| `migrations/106:28` | Seeded lifecycle provider contract id `7cf9833e-…` named `eh_meta_crm_r4_v26_r1`. | small |
| `migrations/098:125-126` `crm_lifecycle_scheduler_health` (singleton) | One health row for the scheduler, platform-wide. | small |
| `migrations/046:159-160`, `052:348-349`; `117:510` | Parents, students and teachers are linked to records by **e-mail** (`students.parent_email`, `students.email`, teacher by e-mail). | large |
| `src/lib/roleAccess.mjs:160`, `src/lib/navigation.mjs:1` | `https://english-hills.local` used as the fake origin when parsing paths. Harmless. | small |

#### 5.6 Route gating by role
| Where | What | Effort |
|---|---|---|
| `src/lib/roleAccess.mjs:89-129` `exact` and `detail` maps, `receptionistCanAccess`, `RECEPTIONIST_ROUTES` | Route-to-capability table, used for the receptionist only. | medium |
| `src/lib/roleAccess.mjs:139-153` `FAMILY_ROUTES`, `isDirectorAnalyticsPath`, `isDirectorLifecyclePath`; `:155-167` `loginDestination` | Family allowlists and director-only paths. | small |
| `src/middleware.js:29-33` `TEACHER_ROUTES` | Teacher allowlist, a separate copy. | small |
| `src/components/ProtectedRoute.jsx:54-91` | Client-side copy of the middleware rules. `allowedRoles={['director']}` in `crm/analytics/page.jsx:5` and `crm/integrations/lifecycle/page.jsx:6`. | small |
| `src/components/layout/Sidebar.jsx:24-83` | Each menu entry carries a `roles:` array instead of a capability. | medium |
| `src/app/(admin)/layout.jsx` | There is no portal route group. Teacher, parent and student portals live under `(admin)` behind one `ProtectedRoute`. | small |
| `src/lib/navigation.mjs:2-7` `RETURN_SCREENS` | Allowlist for return links. Not tied to roles. | small |

**Count:** 5.1 role list 9 · 5.2 permission matrices and SQL twins 19 · 5.3 role strings in JavaScript 1 group (171 occurrences in 52 files) · 5.4 single-director and invitations 8 · 5.5 tied to a person, e-mail or id 8 · 5.6 route gating 7.

## Totals

| Category | Count | Of which large |
|---|---|---|
| 1. Tables | 95 (87 need `center_id`) | 3 |
| 2a. RLS policies | 189 (134 need a center condition, 55 deny-only) | `get_my_role()` |
| 2b. Functions | 625 (442 need a center check) | 266 are medium each |
| 3. Hard-coded values | 106 | 14 |
| 4. Public entry points | 43 | 1 |
| 5. Roles and permissions | 40 | 9 |

## Appendix — functions that need a center check

**`academic_security` — bypass RLS, touch center data (29)**

`cleanup_image`, `clear_file_group`, `course_close_replay`, `course_engagements`, `course_late_deposits`, `course_link_charges`, `course_of_one_allows`, `course_unplaced`, `egc_cleanup_c1`, `egc_cleanup_c1b`, `egc_cleanup_c2`, `egc_cleanup_c3`, `egc_cleanup_c4`, `egc_cleanup_c5`, `egc_cleanup_c6`, `egc_enforcement_failures`, `egc_revert_cleanup`, `end_enrollment`, `end_group_enrollments`, `group_member_ids`, `is_group_member`, `leave`, `lock_learner`, `log`, `main_group_for`, `place`, `remove`, `seats_taken`, `year_close_rows`

**`academic_security` — run as caller, touch center data (7)**

`assert_student_slot`, `closed_on`, `level_ages`, `level_allowed`, `merge_students_core`, `student_merge_check`, `unmerge_student_core`

**`academic_security` — triggers on center data (11)**

`enforce_group_capacity`, `guard_course_group`, `guard_course_placement`, `guard_enrollment_group_year`, `guard_group_level`, `guard_group_year`, `guard_student_membership`, `log_group_capacity`, `log_student_email_change`, `placement_rules`, `student_rules`

**`crm_security` — bypass RLS, touch center data (8)**

`assert_next_action_state`, `command`, `enrich_attribution_from_objects`, `inquiry_ad_source`, `reception_default_owner`, `require_merger`, `require_reader`, `resolve_meta_hierarchy`

**`crm_security` — run as caller, touch center data (86)**

`accept_external_submission`, `action_json`, `assert_no_overlap`, `assert_staff`, `attempt_due`, `attribution_diagnostics`, `attribution_enrichment_candidate`, `cancel_planned_test`, `cancel_tasks`, `claim_lifecycle_deliveries`, `close_status`, `closed_dates`, `current_policy_id`, `d3_apply`, `d3_plan`, `d3_revert`, `d3_rows`, `d4_apply`, `d4_plan`, `d4_revert`, `d4_rows`, `d5_apply`, `d6_apply`, `d6_plan`, `d6_revert`, `d6_rows`, `d7_apply`, `d7_revert`, `d7_rows`, `enrollment_summary`, `evaluate_conversion`, `event`, `failed_count`, `finish_task`, `lead_merge_set`, `lead_origin`, `lifecycle_cleanup_stop_audit`, `lifecycle_contact_root`, `lifecycle_event_candidates`, `lifecycle_evidence_reason`, `lifecycle_has_intake`, `lifecycle_hold`, `lifecycle_insert_stop`, `lifecycle_lead_root`, `lifecycle_lock_delivery`, `lifecycle_materialize_submission_safety`, `lifecycle_pending_handoff`, `lifecycle_predecessor_hold`, `lifecycle_preidentity_keys`, `lifecycle_producer_eligible`, `lifecycle_retry_hold`, `lifecycle_route`, `lifecycle_safety_hold`, `lifecycle_scope_rows`, `lifecycle_stop_closed_at`, `lifecycle_stop_hold`, `mapping_learner_optional`, `new_task`, `next_action`, `next_action_id`, `next_actions`, `operational_card`, `opportunity_card`, `opportunity_ids`, `origin_selectable`, `person_matches`, `placement_event`, `placement_followup_due`, `primary_event`, `programme_price`, `programme_selectable`, `reconcile_enrollment_revenue`, `reconcile_receipt_revenue`, `record_match_decisions`, `referrer_fields`, `referrer_label`, `reminder_due`, `repair_lifecycle_evidence`, `resolve_external_submission`, `result`, `revenue_receipt_context`, `set_next_action`, `staff_display_label`, `student_candidates`, `undecided_matches`, `window_at`

**`crm_security` — triggers on center data (14)**

`check_enrollment_identity`, `check_ingestion_provider`, `enrollment_status_transition`, `lifecycle_guard_live_insert`, `lifecycle_identity_guard`, `lifecycle_stop_audit_guard`, `next_action_presence`, `placement_integrity`, `placement_milestones`, `placement_no_truncate`, `placement_student_consistency`, `protect_delivery`, `protect_enrollment_link`, `reserved_commitment_receipt_guard`

**`finance_security` — bypass RLS, touch center data (1)**

`review_enrollment_without_live_payment`

**`finance_security` — run as caller, touch center data (1)**

`unlinked_payment_count`

**`online_security` — run as caller, touch center data (21)**

`assert_no_overlap`, `caller_role`, `caller_teacher_id`, `course_for_update`, `current_patterns`, `evaluate_join`, `evidence_ceiling_reached`, `family_lessons`, `has_consent`, `holds_seat`, `lesson_for_update`, `lesson_recipients`, `notify`, `own_pass_state`, `pattern_slots`, `reconcile_lessons`, `refresh_group_schedule`, `revoke_passes`, `student_label`, `teacher_label`, `teacher_sees_lesson`

**`online_security` — triggers on center data (3)**

`enforce_online_capacity`, `guard_online_course`, `guard_online_group`

**`operational_security` — bypass RLS, touch center data (3)**

`family_link_holds`, `has_capability`, `require_receptionist`

**`portal_security` — bypass RLS, touch center data (17)**

`account_sees`, `activate_link`, `bind_teacher`, `check_family_address`, `check_family_selection`, `check_teacher_record`, `family_linked`, `family_matches`, `log`, `message_party`, `office_profile`, `queue_role_invitation`, `readiness_failures`, `recipient_for`, `require_family_inviter`, `require_manager`, `teacher_member`

**`portal_security` — triggers on center data (3)**

`guard_portfolio`, `normalize_emails`, `set_recipient`

**`public` — bypass RLS, touch center data (206)**

`append_receptionist_enrollment_document`, `apply_pending_role`, `assign_receptionist_student_group`, `attendance_student_in_group`, `book_student_placement_test`, `can_access_premium_group`, `can_message_recipient`, `catalogue_save_programme`, `catalogue_set_price`, `change_user_role`, `claim_director_if_none`, `close_course`, `close_course_preview`, `close_school_year`, `close_school_year_preview`, `create_charge_payment`, `create_charge_payment_financial`, `create_enrollment`, `create_public_registration`, `create_receptionist_premium_group`, `crm_accept_meta_events`, `crm_accept_website_inquiry`, `crm_activate_lifecycle_destination`, `crm_begin_external_attempt`, `crm_bind_pending_lifecycle_stop`, `crm_block_external_delivery`, `crm_book_placement_test`, `crm_check_action`, `crm_claim_ingestion_jobs`, `crm_claim_insights_sync`, `crm_claim_lifecycle_evidence`, `crm_claim_meta_reconciliation`, `crm_cleanup_lifecycle_retention`, `crm_configure_insights`, `crm_configure_lifecycle`, `crm_disable_lifecycle`, `crm_enqueue_insights_refresh`, `crm_enqueue_meta_reconciled`, `crm_enrich_meta_attribution`, `crm_enroll_and_collect`, `crm_enrollment_groups`, `crm_fail_insights_sync`, `crm_fail_meta_job`, `crm_finalize_meta_job`, `crm_finalize_website_job`, `crm_find_enrollment_candidates`, `crm_find_student_candidates`, `crm_finish_external_attempt`, `crm_finish_insights_sync`, `crm_finish_meta_reconciliation`, `crm_get_admissions_calendar`, `crm_get_centre_hours`, `crm_get_enrollment_context`, `crm_get_external_delivery`, `crm_get_form_answers`, `crm_get_history`, `crm_get_lead_detail`, `crm_get_marketing_cohort`, `crm_get_meta_diagnostics`, `crm_get_meta_job_mapping`, `crm_get_operational_acquisition_summary`, `crm_get_opportunity_filter_options`, `crm_get_placement`, `crm_get_revenue_entries_for_lead`, `crm_get_revenue_reconciliation_queue`, `crm_get_submission_attribution`, `crm_get_timeline`, `crm_get_today`, `crm_get_website_job_mapping`, `crm_get_website_site`, `crm_get_work_queue`, `crm_get_workspace_detail`, `crm_insights_diagnostics`, `crm_lifecycle_diagnostics`, `crm_list_activities`, `crm_list_data_step_journal`, `crm_list_external_deliveries`, `crm_list_intake_review`, `crm_list_leads`, `crm_list_open_tasks`, `crm_list_outside_hours`, `crm_list_pending_lifecycle_stops`, `crm_list_placements`, `crm_list_staff`, `crm_merge_contacts`, `crm_merge_prospects`, `crm_prepare_external_delivery`, `crm_publish_lifecycle_policy`, `crm_publish_lifecycle_producer_boundary`, `crm_publish_meta_form_mapping`, `crm_publish_website_form_mapping`, `crm_reconcile_external_deliveries`, `crm_reconcile_revenue_batch`, `crm_record_conversation_decision`, `crm_record_lifecycle_evidence_check`, `crm_request_insights_sync`, `crm_reserve_without_payment`, `crm_resolve_meta_intake`, `crm_retire_lifecycle_policy`, `crm_retire_meta_form_mapping`, `crm_retry_external_delivery`, `crm_retry_insights_sync`, `crm_retry_meta_job`, `crm_revoke_lifecycle_evidence`, `crm_save_meta_connection`, `crm_save_website_connection`, `crm_search_leads`, `crm_set_reception_default_owner`, `crm_start_enrollment`, `crm_stop_lifecycle_sharing`, `crm_update_placement_test`, `crm_website_inquiry_status`, `delete_mistaken_receipt`, `delete_placement_test`, `end_learner`, `family_group_ids`, `finalize_storage_asset`, `find_duplicate_receipts`, `find_people`, `get_catalogue`, `get_finance_charge_summary`, `get_finance_review_queue`, `get_finance_year_months`, `get_monthly_finance_summary`, `get_my_email`, `get_my_role`, `get_my_student_id`, `get_my_teacher_id`, `get_open_balances`, `get_storage_upload`, `get_teacher_directory`, `get_teacher_operations`, `get_unpaid_charges`, `get_visible_student_ids`, `link_family_student`, `link_teacher_account`, `list_archived_students`, `list_courses_to_close`, `list_family_links`, `list_staff_recipients`, `mark_message_read`, `mark_my_notifications_read`, `my_member_group_ids`, `online_activate_course`, `online_add_guest`, `online_cancel_lesson`, `online_close_course`, `online_confirm_pass`, `online_get_course`, `online_get_lesson_roster`, `online_issue_join`, `online_list_courses`, `online_list_my_lessons`, `online_record_consent`, `online_record_join_event`, `online_record_session_event`, `online_remove_guest`, `online_resolve_join`, `online_resolve_room`, `online_revoke_consent`, `online_room_status`, `online_save_attendance`, `online_save_course`, `online_save_pattern`, `online_set_lesson_teacher`, `online_teacher_lesson_counts`, `online_update_lesson`, `online_usage_month`, `portal_learner_record`, `portal_message_recipients`, `portal_my_learners`, `portal_my_messages`, `portal_request_reenrollment`, `portal_send_message`, `portal_teacher_roster`, `prepare_family_invitation`, `prepare_teacher_invitation`, `preview_family_invitation`, `receipt_enrollment_candidates`, `record_person_match_decisions`, `recover_missing_profile`, `remove_student_group`, `reopen_course`, `reopen_enrollment`, `reserve_premium_homework_asset`, `reserve_storage_asset`, `resolve_storage_asset`, `restore_student`, `retry_receipt_email`, `revoke_family_link`, `save_enrollment_changes`, `save_receptionist_enrollment`, `save_receptionist_group`, `save_receptionist_premium_attendance`, `save_receptionist_premium_membership`, `save_receptionist_premium_session`, `save_receptionist_student`, `save_receptionist_teacher_operations`, `soft_delete_student`, `soft_delete_teacher`, `sync_student_from_enrollments`, `teacher_can_see_student`, `update_placement_test_result`, `void_financial_charge`, `void_financial_receipt`

**`public` — run as caller, touch center data (13)**

`count_today_dismissals`, `get_referral_breakdown`, `list_activity_log`, `list_activity_log_tables`, `online_purge_session_evidence`, `report_attendance_daily`, `report_payroll_by_teacher`, `report_student_mix`, `report_years`, `save_attendance`, `search_desk_students`, `search_students_page`, `student_merge_set`

**`public` — triggers on center data (15)**

`check_enrollment_student_sync`, `enforce_attendance_integrity`, `enforce_dismissal_integrity`, `guard_premium_attendance`, `guard_premium_homework_write`, `guard_premium_membership`, `handle_new_auth_user`, `handle_new_receipt`, `log_activity`, `notify_premium_homework_teacher`, `people_phone_guard`, `set_receipt_number`, `sync_premium_membership_entitlement`, `validate_premium_session_entitlement`, `validate_receipt_academic_links`

**`storage_security` — bypass RLS, touch center data (2)**

`can_insert_reserved_object`, `can_write`

**`storage_security` — triggers on center data (2)**

`bind_premium_homework`, `bind_record`
