# English Hills platform architecture

## Purpose

English Hills is a production school-management application for inquiry follow-up, admissions, teaching operations and financial records. Staff work in a shared administrative application; teachers, parents and students have restricted portals. The external marketing website can submit inquiries or public registrations through separate interfaces (the public registration was retired by migration 127 on 2026-11-05: [enrollment at payment](WORKFLOWS.md#enrollment-at-payment-eap-r4--released-2026-11-05)). CRM acquisition and marketing feedback support the school workflow; they do not own enrollment or financial truth.

This is the **master technical entry point**. [CURRENT_STATE](CURRENT_STATE.md) owns implementation/deployment/activation evidence; [FEATURE_INDEX](../architecture/FEATURE_INDEX.md) maps capabilities to code and contracts. Plans are not proof of implementation, and merged code is not proof of live operation.

## State vocabulary

| State | Meaning |
| --- | --- |
| LIVE | Operational use is supported by dated Production evidence; the evidence's scope and date still matter. |
| IMPLEMENTED / DORMANT | Code/database capability exists but delivery or activation is intentionally closed. |
| IMPLEMENTED — NEEDS VERIFICATION | Repository implementation exists; feature-specific Production acceptance is not established. |
| PARTIALLY IMPLEMENTED | Some of the intended capability exists; named work remains. |
| PLANNED | Direction or contract exists, without completed implementation evidence. |
| MISSING ARCHITECTURE | An established need has no durable design yet. |
| HISTORICAL | Preserved reasoning, observations or superseded procedure; not current execution authority. |

Deployment is a separate dimension: record the source revision, migration ledger and observed gates independently. Credential readiness, dormant integration acceptance, successful provider delivery and optimization eligibility are distinct claims.

## System overview

```mermaid
flowchart TD
  U[Staff and role portals in browser] --> N[Next.js App Router on Vercel]
  W[External marketing website] --> N
  N --> A[Supabase Auth and stored profiles]
  N --> D[Postgres: RPCs, RLS, constraints and audit history]
  N --> S[Supabase Storage: asset registry and authorized URLs]
  C[Supabase pg_cron + pg_net / GitHub backup] --> J[Protected Next.js scheduler endpoints]
  J --> Q[Leased intake and lifecycle workers]
  Q <--> D
  Q <--> M[Meta Graph: inbound; gated outbound]
  N --> E[Resend email]
  M --> H[Signed inbound webhook]
  H --> D
```

Next.js 15 / React 19 renders the application. TanStack Query caches browser reads; Tailwind/shadcn supplies UI primitives. [Ordinary entity access](../../src/lib/entities.js) uses Supabase under RLS; [CRM hooks](../../src/lib/crm/queries.js) use dedicated guarded RPCs. Cross-entity transactions, role checks, constraints and triggers live in cumulative PostgreSQL migrations. This is one application/database architecture, not separate CRM and school systems.

## Domain map

| Domain | Responsibility and boundary |
| --- | --- |
| Acquisition | Meta/website submissions, immutable mappings, durable queue, attribution and ambiguous-match review. Receipt of an inquiry is not enrollment. |
| CRM | Contacts, learner/program opportunities, commercial status, tasks, activities, Today and placement follow-up. |
| Admissions/enrollment | Public pre-registration, student matching, program/year/level/group selection and explicit enrollment evidence. Migration 127 retired pre-registration on 2026-11-05: an enrollment is created confirmed together with its payment (« Inscrire et encaisser »). |
| Academics | Students, teachers, groups, timetable, attendance, assessments, portfolios and certificates. The Premium workshops/homework module was removed from the application by Premium retirement Release A (2026-10-08) and from the database by migration 144 (2026-11-30). Learning-style assessments and teacher leave requests were removed the same way by UFR-r1 (screens 2026-11-29, tables 2026-11-30). |
| Finance | Charges, installments/payments, receipt snapshots, balances and audited corrections. Payroll was removed by UFR-r1 (screens 2026-11-29, table 2026-11-30). Conversion and collected revenue remain distinct. |
| Reporting | School reports and finance aggregates; director CRM cohort/revenue/marketing analysis, with unavailable spend kept explicit. |
| Integrations | Independent inbound Meta, website intake, dormant lifecycle feedback, live Meta Insights sync and email delivery. |
| Portals | Teacher operational views and linked parent/student access; not an online classroom platform. |

## Core entities

| Entity | Meaning / ownership |
| --- | --- |
| Contact | CRM adult/contact identity; may represent multiple learners. A shared phone does not establish a single learner. |
| Lead / opportunity | Commercial inquiry for a learner/program context, with its own status, tasks and activity history. It is not the student dossier. |
| Learner / student | School learner record, matched or explicitly created through trusted enrollment/operational flows. Siblings remain separate. |
| Enrollment | Learner's admission into a program and school year, with status, level and optional compatible group. Trusted confirmation drives CRM conversion. |
| Group | Teaching cohort with session/program, level, teacher and schedule relationships. Membership must agree with enrollment. |
| Academic session | Program/session type (for example Yearly or Adults) scopes levels/groups; school year scopes enrollment. The retired Premium workshop session was a scheduled teaching event, not an online room. |
| Charge / payment / receipt | Agreement, actual collection and immutable payment snapshot respectively. Balance is derived from the financial engine; later payments do not rewrite old receipts. One receipt template (`src/lib/receiptTemplate.mjs`, copied byte for byte into `sendReceiptEmail`) draws the page, the PDF and the e-mail from the centre identity and `receipt_settings` (RTP-r1 PR 1, #262, released 2026-12-19 with migration 148). |
| Attribution | Original acquisition source snapshot, distinct from latest touch and current provider names. First touch is immutable. |
| Lifecycle outbox / destination | Durable intent and bounded attempts derived from committed CRM facts; destination/configuration, provider contract and activation evidence independently control delivery. |

Full schemas remain in [migrations](../../supabase/migrations); durable business rules are in [PRODUCT_RULES](PRODUCT_RULES.md).

## Role model

Director has school management plus CRM technical configuration, revenue/reporting and privileged corrections. Admin has broad school operations with narrower CRM technical rights. Receptionist has bounded operational admissions, students, groups, attendance, receipts and safe teacher access, without management analytics, integrations or teacher compensation. Teachers use linked academic relationships; parents/students use linked family/self records. Pending or unknown roles have no operational access.

Access is decided by the role rules first, then by the centre's module switches ([MSW-r2](../architecture/plans/module-switches.md), migration 146, released 2026-12-06): a switch can only remove access. The registry `src/lib/modules.mjs` names each module's pages, roles and routes; the middleware, `ProtectedRoute`, the menu, the module server routes and the invitation routes all read the same effective state (`available AND enabled`, missing row = off).

[SECURITY_RULES](SECURITY_RULES.md#current-roles) defines exact boundaries. Sidebar visibility is not authorization: [middleware](../../src/middleware.js), page guards, independently authenticated API handlers and database RPC/RLS enforcement must agree. Stored profile roles, not editable client metadata, are authoritative.

## Core workflows

**Inquiry → opportunity → placement → enrollment → student/group → conversion.** Acquisition queues a submission, then resolves contact/opportunity or requests review. Placement records real booking/results and follow-up; it is not compulsory invented evidence for every admission. A qualified opportunity can explicitly start enrollment after learner-candidate review. Submitted/Trial initiation is not conversion. **Enrollment at payment** (migration 127, [ADR-015](../architecture/decisions/ADR-015-enrollment-at-payment.md); released 2026-11-05) removed that waiting state: `crm_enroll_and_collect` composes the existing CRM enrollment command (now Confirmed only and no longer callable by an API role) and the existing payment command in one transaction, so a prospect converts through the unchanged `evaluate_conversion` together with its first receipt (or a 100 % discount with a reason), or nothing is committed; walk-ins use the same payment command from the receipt form; Submitted, Under Review, Trial and Rejected stay readable on old rows behind a database guard; placement by reception requires a paid enrollment. Confirmed/Validated linked enrollment is conversion evidence; confirmed enrollment may await a group, while compatible assignment yields Validated. Historical conversion survives later contradiction with a review flag.

**Charge → payment/receipt → balance/revenue.** Authorized commands create an agreement and record actual collection. Zero payment can create a charge but no receipt or payment-driven enrollment (since migration 127, released 2026-11-05: except a new tuition charge discounted at 100 % with its reason, which confirms the enrollment without a receipt). Actual linked payment/void events drive collected CRM revenue; quotations, charges and commercial status do not. Preserve retry identity and append-only financial history.

**Enrollment/group → teaching schedule → attendance and learning evidence.** Academic relationships govern teacher access and student/group consistency. Attendance, assessments and portfolios describe teaching activity; the retired Premium sessions added workshops, membership, attendance and homework. None of these imply video-room, breakout or remote-access architecture. **Courses with dates** ([ADR-016](../architecture/decisions/ADR-016-course-dates-and-close.md), migration 128; released 2026-11-06): a group carries start and end dates; nothing ends automatically; the director closes a finished course (`close_course`, count-checked, journalled in `maintenance.course_close_journal`, replay-safe) through the Batch D leaver core and reopens it (`reopen_course`); a trigger refuses every entry into a closed course (in person or online) after share-locking the group row, so every path takes learners, then the group row, then the seat lock; the year close spares courses that end later. See [WORKFLOWS](WORKFLOWS.md) for operational journeys.

## Opportunities operating architecture

The Production-verified [O3-r2 Batch-1 implementation](../architecture/evidence/outcome-3-batch-1-implementation-2026-10-05.md#production-closeout--2026-10-05) extends the existing CRM workspace, drawer, command dialogs, placement and enrollment components. Four additive authenticated read RPCs provide bounded Board/List membership and counts, cursor facets, a fixed first/latest acquisition projection and cursor operational history. Existing semantic commands own every stage transition; drag only proposes a dialog. Conversion still follows trusted enrollment. Reads retain existing authorization helpers and explicit compact projections, without new RLS or write semantics. Migration 107 is Production verified.
## Tasks and Admissions Calendar architecture

The Production-verified [O3-r2 Batch-2 implementation](../architecture/evidence/outcome-3-batch-2-implementation-2026-10-05.md#production-closeout--2026-10-05) extends `/crm/today` with task-centric assignee/owner filters, independent cursor pages and server-authoritative Casablanca bucket boundaries. `crm_get_work_queue` enriches only bounded task IDs; counts and selected membership share a statement snapshot. `/placement-tests?view=calendar` mounts a bounded agenda over actual placement tests and open center visits. `crm_get_admissions_calendar` returns only fixed event fields, including truthful unspecified legacy times and genuine visit end times. Clicking reuses the shared lead drawer or existing unlinked placement modal with bounded options.

Migration 108 also carries the owner-authorized forward correction to the private Opportunities membership helper: the unsafe legacy time cast is replaced by the deterministic safe parser while predicates, Casablanca scheduling, signature/configuration/ACL and public authority remain unchanged. No write, RLS, finance/conversion, provider or generic calendar-table architecture was added.
## Acquisition and integrations

Meta signed webhook and independently enabled bounded reconciliation enqueue the same `crm_ingestion_jobs` identity. Reconciliation discovers IDs; the shared worker retrieves and normalizes them with immutable mappings. Leases, idempotency and guarded finalization fence overlapping workers. The database-owned activation watermark and rolling lookback are not historical backfill or a durable pagination cursor. Exact ownership conflicts stop discovery while independent intake continues. [ADR-002](../architecture/decisions/ADR-002-meta-intake-and-reconciliation.md).

Website `/api/public/crm-inquiry` validates origin, bounded input, rate limits and optional CAPTCHA before durable acceptance. The website calls it server-to-server, so the limiter keys on the visitor IP only from the proxy's signed `x-eh-visitor-token` header and otherwise falls back to the proxy egress IP ([plan](../architecture/plans/website-rate-limit-visitor-key.md)). Resolution is asynchronous. `/api/public/inscription` is a distinct public student/enrollment registration flow (retired by migration 127 on 2026-11-05: it answers 410 and `/inscription` is a static contact page). Multiple forms/mappings are supported; campaign attribution is separate from source configuration. Director source onboarding UX and safe incremental lifecycle source activation remain gaps identified in the [multi-source assessment](../architecture/evidence/crm-multi-source-readiness-2026-10-01.md).

Lifecycle feedback consumes committed CRM facts asynchronously through the existing outbox. The R4 model supports Intake, Not qualified, Lost, Qualified and Converted with genuine occurrence semantics, strict original timestamps, prospective source/cohort and producer ownership, privacy/stops, frozen payloads, bounded leases and no uncertain replay. Live matching is original Meta lead ID only plus approved nonpersonal CRM constants; child, financial and arbitrary form data are excluded. Independent database, destination, server and scheduler gates remain mandatory. [ADR-004](../architecture/decisions/ADR-004-meta-lifecycle-feedback.md) owns decisions; [S1](../architecture/plans/crm-meta-lifecycle-credential-simplification.md) and its [sole credential runbook](../architecture/plans/crm-h3-s1-gate-b-credential-runbook.md) own credential procedure. Current activation facts belong in CURRENT_STATE.

Meta Insights has reporting/snapshot architecture, fixture processing and, from migration 114 ([DGI-A](../architecture/plans/director-growth-intelligence.md), [ADR-006](../architecture/decisions/ADR-006-meta-insights-live-sync.md)), a live transport over the injected platform fetch, a protected scheduler endpoint and a Vault-driven `crm-insights-primary` job. Live sync is in Production since 2026-10-10 with the director switch, the cron job and the server live gate all on ([closeout](CURRENT_STATE.md#dgi-a-live-meta-insights-sync-production-closeout--2026-10-10)). Website acquisition CAPI Lead and website lifecycle matching are planned separate adapter work, not capabilities of the current original-Meta-lead-ID contract. [Insights contract](../crm-meta-insights.md).

[Email](../../src/lib/email.js) uses server-side Resend via authenticated routes and receipt workflows; local development disables external email. WhatsApp links/activity recording are not proof of an automated WhatsApp provider integration. Provider readiness must be established separately from UI availability.

## Record conflicts

Deliberate conflicts (stale version, lost lease, busy lock, translated deadlock) raise `PT409`, never the retryable `40001` ([ADR-009](../architecture/decisions/ADR-009-conflicts-never-retryable.md)); the browser reads them only through `src/lib/conflictErrors.mjs`. CI enforces it on new migration files, on `src/` and on the cumulative catalog. Implemented by migration 119 ([plan NRC-r2](../architecture/plans/conflicts-without-retry-loops.md#implementation-record)), PR #158; released to Production on 2026-10-24 ([release record](../architecture/evidence/conflicts-without-retry-production-2026-10-24.md)).

## Read performance at scale

Plan [SCG-r1](../architecture/plans/speed-as-the-centre-grows.md) ([ADR-013](../architecture/decisions/ADR-013-policies-once-per-statement-keyset-reads.md)) is implemented with migration 124, released 2026-10-29.

- **Policies:** role helpers are evaluated once per statement, and the per-row teacher check runs only for teachers.
- **Students list:** `search_students_page` prices only the page, or the filtered candidates.
- **Activity log:** paged by keyset through `list_activity_log` (50 per page, filters in the database, `before`/`after` on expand).
- **Reports:** read `report_*` totals with centre days from `business_date()` (one centre clock since Batch H, [ADR-014](../architecture/decisions/ADR-014-one-centre-clock.md)).
- **Pages:** the group page and teacher portal read only their own rows.
- **Full reads:** entity full reads use keyset (`src/lib/keysetRead.mjs`) instead of offset plus count.
- **Cache:** every finance command and learner save refreshes dependent caches through `src/lib/cacheInvalidation.mjs`.
- **Connection failures:** an unreachable Auth or a failed profile read in middleware is a 503 retry page. In the browser, a failed profile read is a retry screen (`AuthContext`), never "pending". A failed Auth read in the browser is still treated as signed out.

## Infrastructure and security

[Session clients](../../src/lib/supabase.js) and the [server-only privileged client](../../src/lib/supabase-admin.js) have different authority. Secrets resolve transiently on the server, never from database payloads or browser bundles. SECURITY DEFINER RPCs require explicit actor/role validation, fixed search paths and restricted grants. Storage access uses the asset registry and authorized signing/finalization rather than public dossier URLs.

Supabase pg_cron/pg_net is the primary intake trigger, with a GitHub Actions backup to the same bounded endpoint. Lifecycle uses an independent scheduler and independent gates; Meta Insights has its own scheduler job (active since 2026-10-10), bearer and server gate. Main deploys through Vercel. [vercel.json](../../vercel.json) pins all Node.js Vercel Functions (route handlers, including the scheduler and worker endpoints, server-rendered pages, React Server Components and server actions) to `dub1` (Dublin), beside the Supabase project in eu-west-1; edge middleware still runs near each visitor, static assets are still served from the CDN, and [CURRENT_STATE](CURRENT_STATE.md) records when a configuration is actually deployed. Source merge, database migration application, configuration and Production acceptance are separate evidence states. Deployed migrations are immutable. Local testing uses synthetic data and local Supabase. [AGENTS](../../AGENTS.md) alone owns execution, CI, review and release policy, including the adopted docs/tooling/full lanes and outcome batching.

## Capability and dependency map

The [current capability register](CURRENT_STATE.md#capability-register) distinguishes live inbound intake, implemented school operations, dormant outbound infrastructure and planned work. The [feature index](../architecture/FEATURE_INDEX.md) is the route/module/migration map. The next meaningful outcomes are separately authorized dormant lifecycle integration acceptance (H3-06/07/08), prospective lifecycle activation (H4/Gate C), defining Director CRM & Growth Intelligence on the verified funnel (Outcome A, live Meta spend, is shipped), and the separate dedicated walk-in redesign. Credentials alone do not complete any of those outcomes.

## Architecture gaps

- **Online learning — MISSING ARCHITECTURE; PROPOSED PLAN:** no durable room/video-provider/access/breakout/online-session design is approved. Existing academic and portal records do not fill this gap. The owner unparked the outcome for architecture on 2026-10-17; the proposed [online learning pilot plan](../architecture/plans/online-learning.md) (OL-r4) and [ADR-008](../architecture/decisions/ADR-008-online-learning-pilot.md) were approved for implementation planning by the owner on 2026-10-18 (exact head `4545cc8…`); implementation, a migration number, a provider account and every Production step each need separate approval. Nothing is implemented.
- **Receptionist UX — CORE OPERATING WORKSPACE LIVE; WALK-IN PLANNED:** Outcome 3 Opportunities, contextual drawer, Tasks / My Work and Admissions Calendar are Production verified through migrations 107–108. [ADR-003](../architecture/decisions/ADR-003-receptionist-operations-role.md) still leaves the dedicated walk-in enrollment redesign as separate work.
- **Meta Insights — LIVE:** reporting plus, from migration 114, the live transport, scheduler, bounded retry and director panels, activated for one ad account on 2026-10-10. CAC per campaign needs lead campaign attribution (Outcome B, released 2026-10-11/12 for leads created after the switch; see [CURRENT_STATE](CURRENT_STATE.md#dgi-b-production-closeout--2026-10-12)).
- **Multi-source acquisition follow-through:** Director onboarding, incremental lifecycle activation and website matching need the bounded follow-up work identified above.

This document does not design SaaS/multi-tenancy or management agents.

## Navigation and document ownership

| Document | Authority |
| --- | --- |
| [AGENTS](../../AGENTS.md) | Engineering execution, CI, review and release policy. |
| [ARCHITECTURE](ARCHITECTURE.md) | Current platform structure; master technical entry point. |
| [CURRENT_STATE](CURRENT_STATE.md) | Current implementation, deployment and activation evidence with limits. |
| [PRODUCT_RULES](PRODUCT_RULES.md) | Durable business invariants. |
| [SECURITY_RULES](SECURITY_RULES.md) | Durable authorization, privacy and secret boundaries. |
| [WORKFLOWS](WORKFLOWS.md) | Current operational/user journeys. |
| [ADRs](../architecture/decisions/README.md) | Durable decisions, rationale and explicitly scoped amendments. |
| [Active contracts/runbooks](../architecture/plans/README.md) | Current implementation/operator contracts; approval never inferred from their presence. |
| [FEATURE_INDEX](../architecture/FEATURE_INDEX.md) | Navigation and state mapping, not another specification. |
| [Historical index](../architecture/history/README.md), [completed plans](../architecture/plans/completed), [evidence](../architecture/evidence) | Preserved reasoning, release/implementation evidence and superseded procedures; dated evidence supports current claims but is not an instruction to replay operations. |

## Adopted scheduled operational display contract

The deployed post-Outcome-3 migration 109 establishes server/database Casablanca civil date/time fields as the adopted scheduled operational display contract (Batch H computes them with the one centre clock, [ADR-014](../architecture/decisions/ADR-014-one-centre-clock.md), instead of the zone name). Scheduled CRM reads project these values in PostgreSQL; browser displays consume them directly without independently reinterpreting the appointment through browser timezone data. Raw UTC instants remain the ordering/write/concurrency identity. Scheduling and authorization semantics remain unchanged. [CURRENT_STATE](CURRENT_STATE.md#post-outcome-3-receptionist-ux-correction-production-closeout) owns current release status and links the dated compatibility evidence; completed O3-r2 remains the 107–108 architecture record.

## Operational presentation foundation

The deployed owner-approved [UIF-r1](../architecture/plans/english-hills-ui-foundation.md) implementation adds small controlled primitives under `src/components/operational`, explicit display/read adapters under `src/lib/ui`, and compatible shadcn presentation refinements. Opportunities/drawer, Tasks and Students consume these primitives; queries, URL navigation, permissions and semantic commands remain in their domain adapters. Casablanca civil display and safe staff labels reuse the adopted server contracts. Dashboard/Placement changes are bounded read-truth presentation only. [Usage guidance](../ui/operational-foundation.md) and the [Production closeout](../architecture/evidence/english-hills-ui-foundation-implementation-2026-10-06.md#production-closeout--2026-10-06) record the current state. No universal domain engine or new business authority boundary was added.

## UIF-r1a operational row labels — deployed

Owner-approved [UIF-r1a](../architecture/plans/english-hills-ui-foundation.md#uif-r1a--owner-approved-stable-row-staff-identity) is deployed as migration 110, extending existing bounded Opportunities, Work Queue, operational-card/drawer and open-task JSON projections with staff display labels. A private helper carries the migration-109 label rule and also serves the existing paginated picker. Browser rows consume their own labels independently of picker pagination. No public RPC/signature, grant/RLS, private staff field, membership/order/cursor or business behavior changed. Production is recorded through 110 in [CURRENT_STATE](CURRENT_STATE.md#ui-foundation-production-closeout--2026-10-06).

Owner-approved [RCC-A1](../architecture/plans/completed/rcc-r1-receptionist-crm-completion.md#implementation-record) adds migration 111 (deployed 2026-10-07, [release record](../architecture/evidence/rcc-a1-production-2026-10-07.md)):

- Nullable `crm_tasks.schedule_kind` / `followup_reason` metadata, with no backfill.
- A private `crm_security.reminder_due` preset resolver over the existing Casablanca policy windows.
- An extended task primitive and conversation-decision wrapper. Only the wrapper replaces open generic follow-ups. The task primitive validates kinds per task type but does not force placement-preparation to `reminder`; the UI does.
- Additive fields in the four migration-110 read projections.

`crm_security.command` is migration 103's definition with only two note-requirement relaxations and an agreed-callback reschedule guard, so lifecycle barriers and pending-stop handling are unchanged. No public RPC signature, grant/RLS, status vocabulary, conversion, finance or lifecycle behavior changed.

## Enrollment initiation reason hints — deployed

RCC-A2 ([record](../architecture/plans/completed/rcc-a2-enrollment-ux-hardening.md#implementation-record)) adds migration 112, deployed and Production verified on 2026-10-07 ([release record](../architecture/evidence/rcc-a2-production-2026-10-07.md)).

- **Server contract.** `crm_start_enrollment` keeps every SQLSTATE and message and adds a PostgreSQL `HINT` from a closed vocabulary, `crm_enrollment.<reason>`. Hints are plain tokens and never carry data.
- **Browser contract.** [enrollmentErrors.mjs](../../src/lib/crm/enrollmentErrors.mjs) maps reasons to French text, step and field. Only an error carrying a five-character SQLSTATE counts as a definite rejection. Network, gateway, HTTP 5xx and `PGRST…` failures are uncertain and keep the request key for an exact resend. Hint-less errors fall back to the legacy matcher, and the browser never renders raw server text.
- **Read projection.** `crm_get_enrollment_context` adds `linked_student`, using fields `crm_find_student_candidates` already exposes. The result gains `enrollment_followup` with the server civil time.
- **Unchanged.** Locks, replay ordering, follow-up semantics, conversion, finance, grants/RLS and the guarded task/command functions. The hint convention is enrollment-specific; making it CRM-wide would need an ADR.
- **Enrollment at payment** (migration 127, released 2026-11-05): `crm_start_enrollment` keeps this vocabulary but accepts only `initial_status` Confirmed, refuses `group_id` and loses its `authenticated` grant; the browser reaches it through `crm_enroll_and_collect`, which adds the hints `eap.payment_required` and `eap.program_not_enrollable`.

## Centre lists (EDL-r2; PR 1 #265 and PR 2 #269 released 2026-12-23, PR 3 #270 not merged)

Programmes (with their levels and rules as properties), age bands and terms are lists in the database ([ADR-024](../architecture/decisions/ADR-024-editable-lists.md)); `get_centre_lists()` returns them in one read. One provider in the signed-in layout (`src/lib/lists/CentreListsProvider.jsx`) reads them once per session (query key `['centre-lists', user]`), pure helpers (`src/lib/lists/centreLists.mjs`) take them as an argument, and `sendReceiptEmail` reads them at send time; there is no typed fallback. With PR 3 (#270, not merged) the director edits them in Paramètres through three cards (`src/components/settings/CatalogueCard.jsx`, `AgeBandsCard.jsx`, `TermsCard.jsx`, with the pure helpers `listCards.mjs` and the shared parts `ListCardParts.jsx`). The cards read `get_centre_lists()` (with the versions the commands need) and `get_centre_list_usage()` under the provider's query-key prefix, call only migration 149's director commands, and after every saved change invalidate that prefix and the CRM catalogue, so every open screen of the same browser session re-reads the lists. Another browser or another director's session sees the change at its next sign-in or reload.

**Group category (GCI-r1 PR 1, migration 152; released 2027-01-01).** The group form's « Catégorie » is built from the lists by the pure helpers `groupCategoryOptions`, `defaultGroupCategory`, `groupCategoryLabel` and `proposedGroupCategory` of `centreLists.mjs`: the centre's active age bands (stored by code, shown by name), then Business, Particulier and Préparation aux examens. In the database, 152's trigger `groups_category_guard` accepts no value, the six historic words or an age band's code, and `age_bands_groups_guard` refuses deleting a band a group uses. A new centre's readiness proof saves a group with the centre's first age band in a second cancelled transaction (`scripts/centres/proof.mjs`).

## Cancelling an invitation (GCI-r1 PR 2, migration 153; released 2027-01-02)

Three database commands with the caller's own session, like « Retirer l’accès »: `cancel_invitation` and `remove_pending_account` from Paramètres (`src/app/(admin)/settings/page.jsx`), `cancel_family_invitation` from « Comptes famille » (`src/components/students/FamilyLinksPanel.jsx`), called through `src/lib/portal.js`. The pure helpers of `src/lib/invitations.mjs` (`canCancelInvitation`, `pendingAccountAction`, the French sentences) only hide what the database would refuse. The commands take the address lock then the role lock, delete the line (its family links and teacher reference cascade) and pass a role-less account to the private helper `portal_security.remove_roleless_account`, **the only code that deletes from `auth.users`** ([ADR-026](../architecture/decisions/ADR-026-role-less-sign-in-accounts-removed-in-the-database.md), proposed); the deletion cascades to the profile, the account's pending lines and links. `queue_role_invitation` uses the same helper to clear an address's account without a profile (D8). The journal screen names the new line « Invitation annulée » (`rowActionLabel` in `src/lib/ui/activityLog.mjs`, from its written keys). No server route and no service key are added; the invite route only maps Auth's « address already registered » refusal to its own sentence.

## Centre identity in the browser (BRC-r4; PR #256 merged and released 2026-12-15, PR 2 #259 not merged)

Every page stays built in advance. On each full page load, the client provider (`src/lib/centre/CentreProvider.jsx`) asks `GET /api/branding/identity` once and holds one of three states:
- **loading:** the identity's places stay empty;
- **loaded:** the record;
- **unavailable:** the neutral fallback.

The route reads the record through `src/lib/centre/server.js`, which is imported by route handlers only. That read is cached by `unstable_cache` under the tag `centre-identity` for at most five minutes, and dropped when the director saves. The browser keeps the route's answer for five minutes, so another browser sees a change within ten minutes at most.

Prebuilt titles carry no centre name; the provider adds the short name once the identity is loaded.

PR 2 (#259, not merged) makes the rest of the application read the same record: the dashboard's address line and the admissions header; the certificate and the report card (`src/lib/centre/documents.mjs`, `src/components/CertificatePrintView.jsx`); the six e-mails written in the browser; and, on the server, `/api/email/send`, which reads `readCentreIdentityCached()` for the portal notice's sender name and the Reply-To of staff e-mails. Printing and sending wait for the loaded state and refuse without it; on the server a failed read answers 503 and sends nothing. `scripts/render-auth-templates.mjs` writes a centre's four Supabase Auth templates and subjects; it applies nothing.

The census, the marked-query probe and the measured costs are in the [plan's implementation record](../architecture/plans/branding-contacts.md#implementation-record--pull-request-1-256).
