# Owner decisions

Concise register of current owner product decisions, so any agent can continue without earlier chats. States: **APPROVED** (owner-approved scope), **PLANNED / NOT APPROVED** (direction only; needs owner approval before implementation) and **PARKED** (deliberately deferred). An approved decision is not implemented or deployed behavior; [CURRENT_STATE](CURRENT_STATE.md) owns that evidence. Execution gates in [AGENTS](../../AGENTS.md) still apply. Detailed scope belongs in the linked plan, not here.

Recorded 2026-10-06 from the owner's explicit instructions for the tool-independent transition.

## RCC-r1 — receptionist CRM completion — APPROVED

Plan: [RCC-r1](../architecture/plans/completed/rcc-r1-receptionist-crm-completion.md).

- The receptionist records interaction outcomes; guarded commands derive commercial status.
- Stage-changing drag-and-drop is not an authority mechanism.
- Display `À contacter` as **Contact en cours**.
- Display `Converti` as **Inscription confirmée**.
- **En réflexion** is follow-up metadata, not another pipeline stage.
- Trusted linked Confirmed/Validated enrollment remains the only conversion authority.
- Task assignment stays architecturally intact but becomes secondary in ordinary receptionist UI.
- Routine prose notes are optional where structured facts already provide sufficient evidence.
- Agreed appointments and internal reminders are separate concepts.
- Internal reminder presets are resolved server-side using the existing Casablanca policy.
- RCC-r1 does not change Meta/lifecycle authority, finance authority, enrollment-confirmation authority or permissions.

Phase states: RCC-A0 complete (investigation only); **RCC-A1 APPROVED and released** on 2026-10-07 (deployment evidence in [CURRENT_STATE](CURRENT_STATE.md)); RCC-A2 decisions **APPROVED** on 2026-10-07; **RCC-A2 released** on 2026-10-07 (PR #112, migration 112; evidence in [CURRENT_STATE](CURRENT_STATE.md)); RCC-B1 architecture **APPROVED** on 2026-10-07 (revision B1-r1, carried to B1-r3), implemented, and **released** on 2026-10-08 (PR #115, no migration; [release record](../architecture/evidence/rcc-b1-production-2026-10-08.md)). **RCC-r1 is COMPLETE** (2026-10-08): RCC-A1, RCC-A2 and RCC-B1 are each Production verified (RCC-B1 with bounded acceptance).

RCC-A1 release clarifications (2026-10-07): the guaranteed generic-follow-up replacement covers explicit conversation decisions across channels only. Broader consolidation across every task-creation path is deferred. The placement-preparation kind is UI-enforced, and legacy payloads may keep NULL `schedule_kind`. See the plan for boundaries and exclusions.

## RCC-A2 — receptionist enrollment UX hardening — APPROVED

Plan: [RCC-A2](../architecture/plans/completed/rcc-a2-enrollment-ux-hardening.md#owner-approval-record).

- Revision **A2-r1** was approved by the owner on **2026-10-07**, as recommended.
- The independent Tier-3 review of A2-r1 (`fde4c6a2187bd761ead7b1d2b3b1ce7d7bbdafd5`) returned CHANGES REQUIRED. Revision **A2-r2** incorporates those findings.
- A2-r2 passed independent re-review (`154d8a2…`) and merged in PR #111 (`6dae234…`). On **2026-10-07** the owner authorized implementation on a feature branch, local synthetic validation, the implementation PR and CI only ([implementation record](../architecture/plans/completed/rcc-a2-enrollment-ux-hardening.md#implementation-record)).
- On **2026-10-07** the owner explicitly approved the Tier-3 Production release of PR #112 at `b213e93…`. The approval covered migration-first order and the Production `TimeZone` and `Africa/Casablanca` configuration reads. It excluded RCC-B1, D6, D8, Meta/lifecycle activation, unrelated finance changes or migrations, and data repair. The release completed and was verified ([release record](../architecture/evidence/rcc-a2-production-2026-10-07.md)).

- **D1:** server reason codes in the PostgreSQL `HINT`; existing SQLSTATEs and messages are preserved.
- **D2:** future birth dates are prevented in both browser and server, using the Casablanca civil date. Today remains valid; no minimum-age rule.
  - **B2 owner amendment (A2-r2):** this applies to **enrollment initiation only** (`crm_start_enrollment`).
  - Manual lead creation in the guarded `crm_security.command` keeps its database `current_date` check, so there is no universal CRM-wide birth-date rule. This divergence is accepted for A2, and harmonization is a separate future decision.
  - The Production `TimeZone` check belongs to future release verification.
- **D3:** a prospect already linked to a learner preselects that learner. Alternative and new-learner choices are hidden; no receptionist override in A2.
- **D4:** default-first enrollment follow-up presentation. Existing scheduling semantics are preserved; no reminder presets.
- **D5:** single contextual action rules. **Continuer l’inscription** goes to the learner file's **Inscriptions et groupes** section.
  - A2-r2 clarification: the CRM-linked enrollment there is highlighted and focused, and return to the CRM is preserved.
  - No payment, confirmation or safeguard change is implied.
  - The page's **Nouvelle pré-inscription** button is unchanged; its duplicate risk is a known limitation, and no D8 is approved.
- **D6:** broader generic callback/WhatsApp follow-up consolidation is excluded from RCC-A2 and remains a separate future outcome. It is tracked in the [RCC-r1 deferred reliability backlog](../architecture/plans/completed/rcc-r1-receptionist-crm-completion.md#deferred-crm-reliability-backlog), alongside the pre-existing browser time-zone limitation of `casablancaInstant`.
- **Success wording amendment (2026-10-07):** an existing enrollment linked by the request shows **Inscription rattachée**. Creation headings appear only for an enrollment the request created; **Inscription déjà rattachée** is used for a discovered result.
- **D7:** no Production forensic read is authorized now.

## RCC-B1 — responsive Opportunities presentation — APPROVED / RELEASED

**Release (2026-10-08):** the owner approved merge of PR #115 at the exact reviewed head `73b3826395b4af184e4d724bdfbb705c097230a1` and the resulting automatic Production deployment, with bounded read-only verification. It excluded migrations, Production data mutation, synthetic Production CRM records, Meta/lifecycle activation, provider changes, new features, D6, timezone hardening and the Director learner-link correction. PR #115 merged as `b278d4ca348447a9a20aefeb6d8c3fafab13a312`; Production is verified with bounded acceptance (no authenticated real-staff walkthrough by the release session). The text below is the approval chronology.

Plan: [RCC-B1](../architecture/plans/completed/rcc-b1-responsive-opportunities.md#owner-approval-record), revision **B1-r1**. On **2026-10-07** the owner approved the architecture as recommended and marked it **OWNER APPROVED FOR IMPLEMENTATION**.

- The independent review of `225d17d…` returned CHANGES REQUIRED, and revision B1-r2 incorporated its corrections.
- The re-review of `9068324…` returned CHANGES REQUIRED for R1 and R2 only. Revision **B1-r3** incorporates both. D1–D8 are unchanged, and the approval carries forward to B1-r3.
- Implementation was then authorized (2026-10-07) after the exact-SHA re-review and architecture merge; merge and release were authorized separately on 2026-10-08, as above.

- **D1 — A:** merge the inquiry information into one **Demande** section.
- **D2 — C:** show the `tel:` **Appeler** link only below 640px with a coarse pointer. The visible phone number, the copy action and **Enregistrer un appel** remain available everywhere.
- **D3 — A:** show the latest three real exchanges by default, with **Afficher tout l’historique** for the complete history using the existing paging.
- **D4 — A:** no sidebar change. Any compact or icon sidebar is a separate UI Foundation outcome.
- **D5 — B:** a stage-navigated list is the default phone Opportunities view.
- **D6 — B:** a full-width, full-height phone sheet with sticky header and close behavior; browser Back closes it.
- **D7 — B:** the stage-list default applies below 1024px, including the tablet band.
- **D8 — A:** the desktop drawer stays modal.
- **R1 — option (a), 2026-10-07 (B1-r3):** no Radix tooltip on the drawer's Autres actions control; it keeps its visible label, as today.
- **Restated constraints:**
  - Tier 2, presentation-focused.
  - No database, migration, server/API authority, lifecycle, permission, Meta, finance, enrollment-logic or global sidebar change.
  - The Escape/menu fix must use page-local handling without dependency changes.
  - Any dependency change, server behavior change, enrollment or business-logic change, or cross-platform sidebar change is a Tier-3 escalation and stop condition.
  - Acceptance covers both sides of the 768px and 1024px edges plus the 390/768/1024/1280/1440 widths.

## Premium retirement — decisions (2026-10-08) and Release A approvals

Plan: [Premium retirement](../architecture/plans/premium-retirement.md) (revision PR-r4, **APPROVED FOR RELEASE A IMPLEMENTATION** on 2026-10-08; Release A merged, deployed and Production verified on 2026-10-08/09 UTC, see the [release record](../architecture/evidence/premium-retirement-release-a-production-2026-10-09.md); Release B planned, not approved). Premium is a cancelled product. The owner (Maroine) decided on **2026-10-08**, recorded verbatim:

1. **Formule:** stop showing "Formule" everywhere (receipt form, receipt list, print page, PDF, finance export, student form, list and detail, reports). "Standard" is not shown either: all Yearly students are the same.
2. **Old receipts:** take the easier route code-wise. Historical receipts are not specially preserved as Premium; do not build compatibility rendering for them.
3. **Existing Premium students:** move to Standard. There is no Formule concept afterwards.
4. **Workshop module:** remove entirely, including weekend workshops, Premium groups/memberships/attendance and homework.

Owner instruction on the PR #118 review (plan revision PR-r2, carried into later revisions): new receipts get a description built from session type and school year (so instalments on pre-113 charges never carry the plan word), **and** a separately approved, counted, rehearsed data step removes the plan word from open, non-voided Yearly charge text (issued receipts untouched). Both are part of the proposed design.

Owner answers to the plan's questions, recorded **2026-10-08** (approver Maroine, against plan revision PR-r4):

- **Q1:** leave issued Yearly receipts and settled or voided non-legacy Yearly charges untouched (no display-time handling, no text rewrite).
- **Q7:** Option A, keep accepting the old request fingerprint so a lost-response retry returns the original receipt.
- **Q2 to Q6:** option A, the recommended option, each (Q2 keep `plan_type` columns inert; Q3 two-phase removal; Q4 separately approved student data script; Q5 remove report sections with no replacement; Q6 delete `premium_homework` notification rows in Release B).
- **Part B amendment (2026-10-08, after the second independent review of PR #125):** a non-legacy Yearly charge with no school year keeps copying its own description onto new receipts exactly as 112 did, instead of building `Yearly`. Dated non-legacy Yearly charges keep the built `Yearly · <year>` text; legacy and non-Yearly charges keep copying. **Consequence acknowledged by Maroine (2026-10-08, after the re-review of PR #125):** a new receipt on an open undated non-legacy Yearly charge copies the charge's own text, so it may show "Standard" or "Premium" until the open-charge cleanup (A4) runs, and permanently where the free text falls outside D5a's pattern ` · (Standard|Premium)( · |$)`. A4 is to run soon after A1, and the R0 count of open undated charges with a plan word decides whether anything more is needed.

**Plan approval (Maroine, 2026-10-08): APPROVED FOR RELEASE A IMPLEMENTATION**, revision PR-r4 at exact head `531cf30cf4e4b121a720b019c684ec044a5decc0`, following the independent reviewer's READY FOR FINAL REVIEW on that head. Answers as above, plus Part A and Part B as written in the plan. The owner acknowledges that future workshops, pending homework, attendance history and homework files are permanently deleted in Release B after a full export; **export retention: until the 2026/2027 school-year closure, kept private, access limited to Maroine.** **This approves Release A implementation only. Release B, the open-charge description data step (D5a), the Premium student data step, every Production count or read, and any deployment each still need the owner's separate explicit approval.** Nothing is implemented, merged or deployed. (Accurate at approval time; Release A has since been released, see below.)

**Release A release decisions (Maroine; dates owner-supplied; owner local time UTC+8 (Asia/Shanghai); steps ran 2026-10-08/09 UTC):**

- **R0:** read-only Production pre-checks, authorized in the release session before the 2026-10-08 UTC reads; the authorization carried no date. Completed.
- **R1 (2026-10-09):** read-only pre-A1 checks and baseline, with the backup, probe and order decisions below. Completed.
- **Backup — accepted risk:** Release A proceeds **without a full backup** (no PITR or backup was available). Rollback for 113 is a forward migration restoring the 096 body; rollback for the open-charge cleanup is its own export. **Release B must not proceed without a backup.** (Met on 2026-11-30: Release B was done under UFR-r1 after a full dump proved by a private restore; see the [SaaS work queue](#saas-work-queue--decisions-2026-11-28).) Release B must not be planned on the assumption that no backup is needed or exists; a backup is a hard prerequisite.
- **Probe policy:** Production probes are zero-payment Yearly commitments only, rolled back, plus role-denial checks. No receipt-producing probes, because they consume receipt numbers. Receipt-text proof stays with the CI 112→113 rehearsal.
- **Order:** migration 113 first (A1), then the guarded merge and Vercel deployment (A2) within minutes, then the `sendReceiptEmail` redeploy with `--no-verify-jwt` (A3); the open-charge cleanup (A4) separately approved.
- **A1, A2, A3 and A4:** each approved separately on 2026-10-09 with its exact scope (wrapper hash, merge guard, clean worktree deploy, export and single write).
- **A4 path:** run the open-charge cleanup through the same CLI path as A1 (a wrapper transaction, the script executed unchanged except its single psql-only line), instead of setting up a database credential for psql; the owner accepted that the script's notices would not be returned and that success is judged by a read-only state query.
- **Export retention:** the A4 export is held in a private folder on the owner's computer, retained until the 2026/2027 school-year closure, access limited to the owner.

Outcome and evidence: [Release A release record](../architecture/evidence/premium-retirement-release-a-production-2026-10-09.md).

## Performance plan P-r1 — APPROVED (2026-10-08)

Plan: [performance plan](../architecture/plans/performance-r1.md), revision P-r1. The plan records the approval date and scope but no exact approved head SHA. On **2026-10-08** the owner approved:

- **P0** measurement (baseline harness, bundle report and budget, Speed Insights with its privacy filter);
- **PA** lighter first load and **PB** no redundant reads, one PR each;
- the **`dub1`** Vercel Functions region change, as a separate Tier-3 configuration PR.

The owner also decided: **Speed Insights** for real-user monitoring, with Sentry remaining errors-only; **no Supabase compute upgrade**; CRM polling **stays at 60 s**, visible tab only; **`getClaims()` in middleware is deferred**. For the session-context and RLS role-evaluation migrations, the approval covers architecture documents only and the work stops for owner review; before the session-context migration the owner requires proof that its pending-role rule is identical to the current `apply_pending_role` for every role and that its failure states never fail open. Enabling Speed Insights in the Vercel project and the region change remain Production configuration actions with their own release approval.

**DECIDED (2026-10-24): option A — deterministic SQLSTATE `40001` retry loop.** About 40 functions raise `40001` for stale-version or conflict conditions; reached through PostgREST, such a request retries in-process, which caused the historical 391M-call loop. Option A: a separate Tier-3 outcome moving deterministic conflicts to a non-retryable SQLSTATE while preserving the browser contract for uncertain failures. Option B: accept the risk. **Recommendation recorded in the plan: A.** See [Owner decisions required](../architecture/plans/performance-r1.md#owner-decisions-required). **Owner answer (2026-10-24 15:53 UTC+08:00, chat with Claude relayed by the coordinating session): option A**, through the [conflicts-without-retry-loops plan](../architecture/plans/conflicts-without-retry-loops.md#approval-record), revision NRC-r1 approved at head `7c98b35` with D1–D6 all A (`PT409` for every deliberate conflict, including busy locks, deadlocks and unique violations; online helpers and Premium functions included; soft duplicate-person check deferred; app first, then the migration). Decision closed. **Status (2026-10-24): implemented (PR #158) and released** — app first, then migration 119 applied to Production at 16:11 UTC under the owner's "apply 119" approval (2026-10-25 00:03 Asia/Shanghai), which covered R2–R3 only; the optional bounded probe and any PostgREST restart or upgrade remain unapproved ([release record](../architecture/evidence/conflicts-without-retry-production-2026-10-24.md)). D5 (soft duplicate-person check) stays deferred to Batch G.

## DGI-A backfill — APPROVED: no backfill (2026-10-10)

Plan: [DGI-A-r2](../architecture/plans/director-growth-intelligence.md) (release step R7, plan decision 2). Decided by the owner (Maroine) on **2026-10-10**:

- **No June backfill was run.** The default 28-day rolling window is sufficient.
- Ad spend from before CRM lead tracking began (June 2026) stays in Google Sheets and is not imported.
- Plan decision 2 (backfill start date) is closed without a date. Any future backfill is a new owner decision.

Evidence: [DGI-A closeout](CURRENT_STATE.md#dgi-a-live-meta-insights-sync-production-closeout--2026-10-10).

## DGI-A Meta access cleanup — APPROVED: leave in place (2026-10-10)

Plan: [DGI-A-r2](../architecture/plans/director-growth-intelligence.md). Decided by the owner (Maroine) on **2026-10-10**:

- The Insights System User's leftover **“View insights and Test app”** access on the app **EH Lifecycle R4 C2** is intentionally left in place. No cleanup is scheduled.

**OPEN — System User token expiry (not verified).** The Insights System User token is believed to be non-expiring, but this was not verified. Check the token's expiry in Meta Business Settings **before early December 2026**. If it is a default 60-day token, it would expire about **2026-12-09**, and the live sync would then fail with a provider-auth error. Rotation steps are in the [DGI-A closeout](CURRENT_STATE.md#dgi-a-live-meta-insights-sync-production-closeout--2026-10-10).

## DGI-B — decisions 1–8 (2026-10-10) and receptionist CRM access (2026-10-12)

Plan: [DGI-B-r1](../architecture/plans/director-growth-intelligence-b.md), [approval record](../architecture/plans/director-growth-intelligence-b.md#approval-record). Decided by the owner (Maroine) on **2026-10-10**, all as recommended:

1. **Contacté** = any outreach evidence (`contact_attempted`, `conversation_recorded`, `whatsapp_sent`, `whatsapp_conversation`); `reached` shown as a secondary number.
2. **CAC denominator** = trusted converted; `converted_paid` shown beside it.
3. **Program dimension** = `session_type`, with the one-form-one-program caveat.
4. **No historical resolution:** old leads, including the 2026-09-28 to 2026-10-09 Yearly Leads cohort, stay "attribution inconnue".
5. **No blended CPL.**
6. **No token tests:** the in-database resolver only.
7. **Release split:** B1 then B2, two PRs and two migrations.
8. **Wording** of the pending label and suppression line left to implementation.

Implementation approvals: B1 on 2026-10-10, B2 on 2026-10-12 (recorded in the plan). Release evidence: [DGI-B closeout](CURRENT_STATE.md#dgi-b-production-closeout--2026-10-12).

**Owner statement (2026-10-12):** the receptionist has **not yet been given CRM access**. Until contacts are logged in the CRM, the funnel's Contactés stage and any follow-up measure read zero.

## Website inquiry rate limiter keyed on the visitor — APPROVED

Plan: [website-rate-limit-visitor-key](../architecture/plans/website-rate-limit-visitor-key.md#approval-record). Approved by the owner on **2026-10-13** ("approve rate-limit plan with changes"), Tier 3, after an independent review verdict of READY WITH CHANGES whose changes are binding.

- **Option E APPROVED:** the website proxy signs the visitor IP in `x-eh-visitor-token`; the CRM verifies it and otherwise falls back to today's key. No migration.
- **Option D PARKED:** a site-wide ceiling with per-visitor buckets (needs a migration and limit numbers).
- **Sentry warning on 429: yes** (warning level, tags `site`/`form`/`visitor` only). Runtime warn lines fire on every 429 and on every present-but-rejected visitor header (`unconfigured`/`invalid`/`stale`), carrying only site, form and reason. Owner to confirm Sentry spike protection (accepted residual risk).
- **WhatsApp CTA on the website's rate-limit message: yes**, through the existing `/contact-camp` redirect (website repository change).
- **Pre-fix probe: yes**, run under the amended probe procedure with separate operator authorization.
- **One shared secret** (`CRM_WEBSITE_PROXY_SECRET`) now; **rotation** support (`_PREVIOUS` fallback) is a later decision.

Release secret handling for both Vercel projects: set `CRM_WEBSITE_PROXY_SECRET` for Production only, uncheck Preview and Development, then redeploy. Merge, secret configuration, website change, deployment and Production probes each still need their separate approvals.

**Released 2026-10-13** (admin PR #136, website elforssa/eh-website#10). The owner accepted the Production check wording “A equals C observed in Production. A second distinct network was not available.” Evidence: [closeout](CURRENT_STATE.md#website-limiter-visitor-key-and-parent-form-mapping-production-closeout--2026-10-13). Option D, secret rotation, IPv6 /64 keying and WhatsApp redirect source tagging remain unapproved follow-ups.

## Parent website form: learner optional — LIVE (2026-10-13)

The website parent form `campaign_parent_lead_v1` does not ask for a learner name, so the lead's name is the parent. Mapping version 2 (id `c2ce1875-3d99-45af-a86b-8663160a5cb6`) was published with `learner_policy = 'optional'`, effective 2026-10-13 13:53:18 UTC. Parent v1 and the adult form's v1 mapping are unchanged. This is a mapping data version, not a migration. Evidence: [closeout](CURRENT_STATE.md#website-limiter-visitor-key-and-parent-form-mapping-production-closeout--2026-10-13).

## Staff help guide — APPROVED (2026-10-14)

Owner decisions on the in-platform reception guide at `/helpdesk` ([closeout](CURRENT_STATE.md#staff-help-guide-production-closeout--2026-10-14)); implemented and deployed per CURRENT_STATE, which owns that evidence.

- **Format:** an in-platform page, French, written for the receptionist (“vous”), scenario-first with a short screen-by-screen reference and screenshots on key screens only. It replaces the earlier shareable page and a PDF (about 40 pages was judged too long).
- **Audience:** director and admin, as well as the receptionist, see the **Aide** menu entry and can open the page. Teacher, parent, student and unknown roles cannot.
- **Screenshots:** the 19 screenshots under `public/helpdesk` may remain public static files; they must contain synthetic data only. Serving them behind login is an optional follow-up.
- **Whole platform (2026-10-16):** the guide covers the whole reception portal, not only the CRM, in two clearly separated parts: Prospects (CRM) and Au quotidien (apprenants, paiements, groupes, présences, enseignants), plus a shared scenario for mistakes ([closeout](CURRENT_STATE.md#staff-help-guide-whole-platform-closeout--2026-10-16)).
- **Prices and conventions (2026-10-16):** the owner chose **not** to state prices or conventions (for example the usual annual fee) in the guide for now.
- **Not stated by the owner:** calling hours and who to contact (the guide says “la direction”), and a separate restatement of the risk tier (the reviewer's Tier 3-by-category classification stood; the owner approved the merge after the independent re-review).

## Online learning — UNPARKED FOR ARCHITECTURE (2026-10-17)

On **2026-10-17** the owner (Maroine) unparked Outcome 5, online learning, **for architecture only**. It had been PARKED UNTIL NEXT MONTH under the 2026-10-08 roadmap decision below. Plan: [online learning](../architecture/plans/online-learning.md) (Tier 3; **approved for implementation planning on 2026-10-18**, revision OL-r4 at head `4545cc8…`; see the approval below).

- The commission is an architecture document written from the owner's brief `claude/online-learning-brief.md` held in the claude.ai Project “Language center”. Every repository fact in the brief is checked against a freshly fetched `origin/main`; conflicts are flagged in the plan, never resolved silently.
- **Not approved by this decision:** implementation, any migration, any video or meeting provider account, credential or secret, any Production read, configuration or data change, and any portal exposure to parents or students. Each needs the owner's separate explicit approval after the plan is reviewed.
- **No migration number is reserved.** The plan records the Production ledger (001–116) and the parked provisional numbers (architecture PRs #121 and #124, Premium retirement Release B) and leaves the real number to the implementation task.
- This decision changes no other roadmap item: Director CRM & Growth Intelligence remains the current major outcome, and H3/H4 remain not activated.
- Next gate: independent review of the architecture PR, then the owner's approval of an exact plan revision, before any implementation task is opened.
- **Q2 — CRM path: option C (2026-10-17).** CRM leads are enrolled into online groups through reception and the CRM exactly as today. No change to CRM functions, constraints or Meta mappings in the pilot. Leads keep the existing programme list, and the programme view attributes online enrolments to the lead's own programme. **Flagged by the architecture task (OL-r2):** `crm_start_enrollment` (migration 112) refuses any programme outside its hard-coded list before it looks at the group, and only the enrolment it links converts the lead, so the CRM path reaches an online group only if that one array gains the two online values. The plan asks the owner to confirm C with that single function change (C1) or to choose C without it (C2: online enrolment from the learner file only, no lead conversion); see [plan Q2](../architecture/plans/online-learning.md#owner-decisions-required).
- **Q2 confirmed as C1 (2026-10-18):** the owner chose the option that extends only the hard-coded programme array in `crm_start_enrollment` (re-created from the migration-112 body, line 51) with `Online` and `Online One-to-One`. No other CRM function, constraint, lead field, Meta mapping or funnel change. The plan records that the review's “zero CRM change” reading of option C was incorrect and why, adds a test that a CRM lead can be enrolled into an online group, and a check that the re-created function is otherwise unchanged from 112.
- **APPROVAL (2026-10-18), verbatim:**

> Owner approval (Maroine, 2026-10-18): I APPROVE plan revision OL-r4 of docs/architecture/plans/online-learning.md at exact head 4545cc82aa4d6dc0358b103bc9512ee09867e399, following the independent re-review verdict READY FOR FINAL REVIEW on that head. Answers: Q1 A, Q2 C1 (as recorded), Q3 A, Q4 A, Q5 A, Q6 A, Q7 A, Q8 A, Q9 A, Q10 A, Q11 A, Q12 decided later by provider test T-P1–T-P7 (implementation starts against the fake adapter), Q13 A, Q14 A, Q15 A, Q16 A (as recorded). Record this verbatim in the plan’s Approval record and in OWNER_DECISIONS, and set the plan and ADR-008 status to approved for implementation planning. This approves the architecture only. It does not authorize implementation, a migration number, a provider account, the merge of PR #144, or any Production step; each needs my separate approval. Docs-only commit to the same branch: commit, push, confirm CI is scheduled, hand off with the new head SHA. Do not merge.

- **Review status:** OL-r1 (head `c403c82…`) received CHANGES REQUIRED from the independent review on 2026-10-17; OL-r2 applied the findings; OL-r3 recorded the C1 confirmation; its re-review (head `e6c06af…`) returned CHANGES REQUIRED with one blocking and three important findings (the migration-096 reception commands, the public form, missing tests, the student-form placement path); OL-r4 applies them and awaits fresh re-review. Two further owner choices, Q15 and Q16, are decided below.
- **Implementation authorized (2026-10-18):** the owner authorized implementation of the plan's IMPLEMENTATION CONTRACT on a new feature branch, against the fake provider adapter only, with local Supabase, synthetic data and external e-mail disabled; the task claims the next free migration number (117) and corrects the Q12 text to T-P1–T-P7. **Not authorized:** a real provider adapter or account, any secret, any Production read or write, migration deployment, merge, release, or setting `ONLINE_LEARNING_LIVE_ENABLED`. Evidence and scope: [implementation record](../architecture/plans/online-learning.md#implementation-record).
- **B3 and I5 decided (2026-10-18), owner's words as relayed by the reviewer session:** “B3: include reception's learner-file path in the pilot. Re-create operational_security.valid_session_level and save_receptionist_enrollment from their migration-096 bodies, with only Online and Online One-to-One added to the hard-coded programme lists. Apply the same one-line unchanged-from-096 proofs as C1, plus receptionist SQL tests (create an online group, set a learner's programme to online, enrol from the learner file). I5: the public registration page and /api/public/inscription must not offer or accept the online types. Use a public programme subset that excludes them, with a test that the API refuses them. Also resolve I6 (the three missing tests) and I7 (correct the D4 sentence about the 074 placement sync). Docs only.” Recorded in the plan as **Q16 = A** and **Q15 = A** ([plan Q15–Q16](../architecture/plans/online-learning.md#owner-decisions-required)); the alternatives (leave 096 untouched; public form offers the online types) are closed. Still not approved by this decision: the plan revision itself, implementation, any migration, provider or Production step.
- **Release R0–R2 approved (2026-10-20):** release of PR #145 at exact head `0f6a35f3…`, steps R0–R2 only, migration first as the plan states, each of R1 and R2 stopping for explicit approval. R2 deploys with `ONLINE_LEARNING_LIVE_ENABLED` **and** `ONLINE_VIDEO_PROVIDER` unset: the provider variable stays unset until the provider is chosen (Q12), and unset fails closed. **Not authorized:** any provider account or secret, setting either variable, turning on the live switch, creating courses, Production data writes beyond the migration, R3 and later.
- **Accepted risk: R1 without a backup (2026-10-21), verbatim:**

> Supabase backups are not available on my plan, and a manual dump is not practical from my network. I accept proceeding with R1 without a backup, as for Premium Release A, because 117 is additive and transactional. Record this as an accepted risk. Premium Release B still requires a real backup.

  `supabase backups list` reported PITR off and no backup. This acceptance covers migration 117 only; **Premium retirement Release B still requires a real backup** (unchanged from the [Release A decision](#premium-retirement--decisions-2026-10-08-and-release-a-approvals)).
- **R1 and R2 approved and completed (2026-10-21):** migration 117 applied after a Production dry run; PR #145 squash-merged as `63e0cf9…` and deployed with the switch off. Evidence: [R0–R2 release record](../architecture/evidence/online-learning-r0-r2-production-2026-10-21.md). R3–R8 each need a new approval.
- **Q12 revised — provider chosen (2026-10-22):** the owner chose **Zoom Video SDK** as the pilot's video provider. Q12 changes from “decided by the provider test T-P1–T-P7” to: **the owner chose Zoom; T-P5 (ten phones on Moroccan 4G plus one desktop, 30 minutes) is an acceptance check on Zoom; Daily is the fallback.** T-P1–T-P4 and T-P7 are automated against Zoom with developer credentials the owner sets in `.env.local` (values never pasted or committed). Recorded in the plan ([Q12](../architecture/plans/online-learning.md#owner-decisions-required)). **This decision authorizes neither a Zoom account, a secret, a Vercel variable, the live switch, merge nor release.**
- **OL-r5 adapter addendum proposed (2026-10-22; approved as OL-r6 below):** the design check of Zoom Video SDK against the approved adapter design found six points that change approved text, a security boundary or a configuration contract, so the implementation task stopped before any code, as the owner instructed: **A1** Zoom's 30-minute token lifetime floor versus “the provider token expires at lesson end”; **A2** a Zoom session name per lesson (recommended) versus one per course; **A3** the webhook endpoint-validation challenge; **A4** a two-variable SDK credential (`ONLINE_VIDEO_PROVIDER_API_KEY` + new `ONLINE_VIDEO_PROVIDER_API_SECRET`); **A5** the UI Toolkit's React 18 peer requirement against this project's React 19 (an `overrides` entry, or the core SDK instead); **A6** `Permissions-Policy` and CSP changes scoped to `/online/room/*`, with no COOP/COEP in the pilot. Each is stated with options in the plan's [provider adapter addendum](../architecture/plans/online-learning.md#provider-adapter-addendum--zoom-video-sdk-ol-r5-proposed); the real adapter (Step 2: `zoom-video` adapter, room page on the UI Toolkit, review fixes N1 and N2, the cross-role denial suite, automated T-P1–T-P4 and T-P7) waits for independent review of the addendum and the owner's answers.
- **OL-r6 applied (2026-10-22):** the independent review of the OL-r5 head `c1c1f619…` returned CHANGES REQUIRED (B1, B2, I1–I6); the same branch applies them as OL-r6 (docs only): full-document navigation and header tests for the room path (B1), a signature- and timestamp-checked webhook validation challenge (B2), A2 as the condition of A1 (I1), a bounded lowercase session name (I2), this summary table corrected (I3), unverified statements marked (I4), the toolkit's telemetry host assessed as new decision **A7** (I5), and the self-rename account setting as an R3 setup item re-checked at R5 and R7 (I6). **Owner's intended answers, stated 2026-10-22 as intent pending the re-review, not as approval:** A1 accept with A2 as its condition; A2 yes; A3 yes as revised; A4 yes; A5 overrides with the UI Toolkit, re-running the audit on the real lockfile at implementation; A6 yes as revised, no COOP/COEP; A7 open. The approval follows the re-review of the OL-r6 head.
- **OL-r6 APPROVED (2026-10-22):** the independent re-review of head `4dbdd526…` returned READY FOR FINAL REVIEW with three non-blocking notes; the owner approved, verbatim:

> Owner approval (Maroine, 2026-10-22): I APPROVE plan revision OL-r6 of `docs/architecture/plans/online-learning.md` at exact head `4dbdd5267411ca52f0dc94c6b5a3fcecaf3824dd`, following the independent re-review verdict READY FOR FINAL REVIEW on that head. Answers:
>
> * A1: accept, with A2 as its condition.
> * A2: yes, one Zoom session per lesson.
> * A3: yes as revised (signature and timestamp verified before answering the challenge).
> * A4: yes (two server-only credential variables).
> * A5: yes, the `overrides` entry with the UI Toolkit; re-run both audit gates on the real lockfile at implementation.
> * A6: yes as revised, scoped to `/online/room/*` with full navigation in and out; no COOP/COEP.
> * A7: block (explicit Zoom hosts in the room CSP), with record-and-capture as the fallback if T-P5 shows calls break.
>
> Record this verbatim in the plan’s approval record and in OWNER_DECISIONS, and apply the re-review’s three non-blocking notes:
>
> * mark the Z5 “Contact Developer Support” sentence UNVERIFIED;
> * change ADR-008’s “OL-r5” to “OL-r6”;
> * state that the A7 capture records where the session-end detailed log goes and runs against a Morocco-routed session.
>
> This approves the architecture only. Merge, implementation release, Vercel variables and R3+ each need separate approval. Docs-only commit to the same branch: push, confirm CI is green, hand off with the new head SHA, and STOP. Do not start Step 2 until PR #147 is merged.

  Recorded in the plan's [approval record](../architecture/plans/online-learning.md#approval-record). **Still not authorized:** merge of PR #147, Step 2 implementation before that merge, release, any Vercel variable, a Zoom account or secret, R3 and later.
- **Release R0′–R2′ of PR #148 approved (2026-10-23):** release of the Zoom adapter at exact head `0ba2546e…` (base `2a05da3e…`) after the independent review returned READY FOR FINAL REVIEW on that head: R0′ read-only checks, R1′ migration 118 only, R2′ squash-merge with the live switch off, each step stopping for the owner's approval. **Not authorized:** any Vercel variable, Zoom keys, the live switch, courses, R3 and later. The owner's release decisions, verbatim:

> (1) I acknowledge the A7 switch to record-and-capture, triggered by the local evidence that Zoom’s regional hosts change per session, instead of by T-P5.
> (2) T-P4 stays an open S2 item. It does not block this merge, but it blocks R4 completion and R5 until either the Zoom setting is found and T-P4 passes, or I explicitly accept the gap.
> (3) Migration-first order. 118 is applied without a backup, the same accepted risk as 117: no backups on the plan, 118 is additive and transactional. Premium Release B still requires a real backup.

- **R1′ and R2′ approved and completed (2026-10-23):** migration 118 applied after a Production dry run, 11 of 11 read-only proofs; PR #148 squash-merged as `43be8fa0…` and deployed with the switch off. Evidence: [R0′–R2′ release record](../architecture/evidence/online-learning-r0p-r2p-production-2026-10-23.md). **Premium retirement Release B still requires a real backup.**
- **T-P4 accepted as a gap and T-P5 deferred (2026-10-23), verbatim:**

> Owner decisions (Maroine, 2026-10-23): (1) I accept the T-P4 gap: participants may be able to rename themselves in Zoom Video SDK sessions, because the Workplace rename setting does not reach SDK sessions. Compensations: the platform sends only the first-name-plus-initial label, attendance is written from the platform roster and never from Zoom names, and the host can rename or remove a participant. This closes T-P4 as an accepted gap for R5. (2) The T-P5 phone check is deferred. R4’s test lesson on real phones is the first quality check, and the first pilot week is monitored. If learners report call quality problems, the full phone check runs then, with Daily as the fallback.

  Decision (1) replaces release decision (2) above: T-P4 no longer blocks R4 completion or R5. Recorded in the plan's [R0′–R2′ release record](../architecture/plans/online-learning.md#release-record-r0r2-zoom-adapter). **Still not authorized:** the live switch, the webhook secret, courses, and R4 phases B–D and later (R3 is recorded below).
- **R3 done — owner action (2026-10-23):** `ONLINE_VIDEO_PROVIDER` was set by the owner's guide through the Vercel connector on the owner's instruction; `ONLINE_VIDEO_PROVIDER_API_KEY` and `ONLINE_VIDEO_PROVIDER_API_SECRET` were set by the owner. All three are Production only and Sensitive, and are recorded by name only. `ONLINE_LEARNING_LIVE_ENABLED` and `ONLINE_VIDEO_PROVIDER_WEBHOOK_SECRET` are not set. The Zoom account is on a trial (20 credits, ending in 365 days); the owner will set up pay-as-you-go before R5.
- **R4 preparation decisions (owner, 2026-10-23):** Phase A only approved (a Production redeploy with the live switch off, then READY and probe checks); D2 approved as proposed (test learners as lesson guests on `+r4` addresses, a test teacher, an adult course named «TEST R4 — ne pas utiliser», kept closed afterwards rather than deleted); D3: the Production SDK Key belongs to the same Zoom Video SDK app as the developer credentials, and the local mid-session expiry run is approved after Phase A (condition met: the run started at 15:04:50 UTC, after the Phase A probes at 15:04:20 UTC); D4: the owner's partner in Casablanca makes the Morocco-routed A7 capture; D5: the trial credits cover the test lesson. D1 (the switch-on window for the test lesson) is pending: the owner gives the date and Casablanca time before Phase B, and Phase C needs the owner's explicit approval at the time.
- **Production redeploy, R4 Phase A (2026-10-23):** on the owner's instruction, the guide triggered a Production redeploy of `43be8fa0…` at about 15:00 UTC (Vercel deployment `dpl_GdDJFv7npFHpPP1VikaFC2wUM4sN`, `source: redeploy`); the new build `ZWLNDoUqYvBLO1GXvPxZj` serves since 15:04:05 UTC, so the R3 variables are in effect, with the live switch still off. Results: [R0′–R2′ release record](../architecture/evidence/online-learning-r0p-r2p-production-2026-10-23.md#after-r2-r3-and-r4-phase-a-2026-10-23).
- **Room configuration change — pre-join device screen re-enabled, name locked (owner, 2026-11-14):** after the R4 test lesson of 2026-11-14, in which every participant entered the room with audio and camera off, the owner decided, in the implementation task for the room page (owner's words as written in that task): "re-enable the toolkit pre-join device screen with the name locked (preview enable true, isAllowModifyName false)". This changes the approved room configuration of OL-r6 from `preview.enable: false` to `preview: { enable: true, isAllowModifyName: false }`; it stays inside condition (a) of Z4, which allows either setting as long as the pre-join name edit is disabled. **The T-P4 accepted gap is unchanged** (a participant may still rename itself inside a Zoom Video SDK session; compensations as recorded on 2026-10-23). Scope of the same task: client-side room lifecycle, a same-browser tab guard, French interface text and French error cards, Tier 2; no server, token, database, CSP, Supabase or Vercel change. Recorded in the plan's [room lifecycle and French record](../architecture/plans/online-learning.md#implementation-record--room-lifecycle-and-french-client-only-2026-11-14). **Not authorized by this decision:** merge, release, the live switch, or any of the server-side follow-ups listed there.

## Enrollment and group consistency (Batch D) — RELEASED (2026-10-26)

Plan: [enrollment and group consistency](../architecture/plans/enrollment-group-consistency.md#approval-record), revision EGC-r1 at head `50da715` (Tier 3). Owner approval 2026-10-24 15:53 (UTC+08:00), chat with Claude relayed by the coordinating session, verbatim: "all recomended and for E6 paper numbers dont exist".

- **D1 A:** one group per programme per school year; a learner can be in two groups of different programmes.
- **D2 B:** per-learner "Ancien apprenant" action plus a yearly director "Clôturer l'année scolaire"; management only; "Ancien apprenant" when completed, "Inactif" when stopped mid-way; neither counts as active.
- **D3 A:** only a confirmed, validated or trial enrollment makes a learner Inscrit. **D4 A:** hard capacity for reception, logged director/admin override. **D5 A:** a conversion stays valid when the learner leaves. **D7 A:** no level change while a group has learners.
- **D6:** the data clean-up is approved as described, with Ancien apprenant; counts are re-read on the day and any difference goes back to the owner.
- **Not approved by this decision:** the merge, either migration, the clean-up run (R4 needs its own release approval of the exact numbers) and every deployment.
- **D8 A (2026-10-24, 16:16 Asia/Shanghai; EGC-r2, added after independent review):** owner's words, verbatim: "d8: A". Closing an online course (`online_close_course`) ends the course's enrollments, so a learner can take another online course in the same school year; option B (exempting online programmes from the one-live-enrollment rule) is rejected. The review corrections also add one clean-up row (C1b: a Yearly enrollment without school year gets 2026/2027), shown to the owner with the D6 counts.
- **Implementation decisions (Maroine, 2026-10-25; [implementation record](../architecture/plans/enrollment-group-consistency.md#implementation-record)).** Channel: chat with Claude, relayed by the coordinating session; the owner pasted the coordinating session's answers verbatim. Decisions 1–3 (relayed about 10:30–11:11 Asia/Shanghai, UTC+08:00) answered the implementation PR's open points (owner's words, verbatim: "M1 contradiction: keep the test-strategy reading"; "Re-creating enforce_attendance_integrity in M2 is accepted, provided it is built on its latest definition and listed in the implementation record as a deviation with its reason"; "Non-blocking note 2 (online course rosters after close) stays out of this PR"). Decision 4 (about 11:40 Asia/Shanghai) answered the coordinating session's question during the independent review of PR #160; decision 5 (about 14:15 Asia/Shanghai) was accepted by the owner pasting the coordinating session's re-review prompt that contained it, without objection; there are no separate owner words.
  1. Main group before M2: the test-strategy reading is kept. A learner in a Yearly group without a Yearly enrollment stays in the Yearly group (main group and roster) after joining a Mise à niveau group; D-3's narrower transition rule is not applied until M2.
  2. Re-creating `enforce_attendance_integrity` (latest 096 body) in M2 is accepted as a listed deviation; the independent reviewer checks it.
  3. Implementation note 2 (past online rosters after a course close reading `ended_group_id`) stays out of this PR as a follow-up.
  4. Reception **may** move a learner with a confirmed placement to a group of another level in the same programme; the move updates the enrollment's level (owner's words, verbatim: "reception MAY move a learner with a confirmed placement to a group of another level in the same programme, which updates the enrollment's level"). Deviation 4 of the implementation record is kept.
  5. The school-year match on placement added after the first review is **dropped** from this PR; a year check returns later together with an editable group year and a Production dry-run of group years (owner decision accepting the coordinating session's recommendation).
- **Release R1–R3 — APPROVED and DONE (2026-10-25).** Owner's words, verbatim, 19:22 Asia/Shanghai, relayed by the coordinating session: "approve D release now" (R1 + R2 + R3 only). The dashboard listed no backup, so the owner approved a manual logical backup to the owner's computer before R2; it was taken 11:35–11:43 UTC. Migration 120 applied 11:45:44 UTC and PR #160 merged as `be701da…` and deployed 11:47:16 UTC ([release evidence](../architecture/evidence/egc-r2-m1-production-2026-10-25.md)). R4–R6 followed under their own approvals (below).
- **Release R4–R5 — APPROVED and DONE (2026-10-26).** Channel: chat, relayed by the coordinating session. 13:11 Asia/Shanghai: prepare R4, read-only dry run only. 13:33 Asia/Shanghai, owner's words verbatim: "approve cleanup: C1 43 (12 links), C1b 1, C2 7, C3 98, C4 2, C5 10 then M2 if C6 matches". A fresh manual backup preceded the step. All stages ran with the approved counts 05:36–05:38 UTC, C6 matched (Enrolled + Trial 112, "Groupe à affecter" 28), and migration 121 was applied 05:42:45 UTC ([release evidence](../architecture/evidence/egc-r2-r4-r5-production-2026-10-26.md)). R6 followed (below).
- **Release R6 — APPROVED and DONE (2026-10-26).** Owner's words, verbatim, 14:32 Asia/Shanghai, relayed by the coordinating session: "approve R6" (docs-only closeout). Batch D is **done**: membership derives from enrollments in every reader, and since the clean-up no learner falls under the temporary pre-M2 exception of implementation decision 1.
- **Open follow-ups (each a separate outcome needing its own approval):**
  1. Make the group school year editable, then restore a placement year check (decision 5) and default an enrollment's year from the chosen group. *(Batch H, H5: released 2026-10-30, migration 125.)*
  2. Keep past rosters when an online course closes (plan implementation note 2) and refuse placement into a closed online course (review DB-N3).
  3. The Students list shows « Groupe à affecter » in the Groupe column for « Ancien apprenant » rows; show « — » instead. *(Batch H, H4: released 2026-10-30.)*
  4. Simplify the application's `groupMemberIds` to enrollment-only (allowed by D-8 after C6). *(Batch H, H8: released 2026-10-30.)*
  5. No teacher is assigned to any group yet; assigning them is required before teacher invitations (Batch F).

## Payment corrections and receipts (Batch E) — APPROVED (2026-10-24)

Plan: [payment corrections and receipts](../architecture/plans/payment-corrections-receipts.md#approval-record), revision PCR-r1 at head `a6cce4e` (Tier 3). Owner approval 2026-10-24 15:53 (UTC+08:00), chat with Claude relayed by the coordinating session, verbatim: "all recomended and for E6 paper numbers dont exist".

- **Q1 B:** a cancelled payment that leaves a confirmed enrollment unpaid flags the CRM conversion at once; the flag clears automatically only when a replacement payment is recorded on the same enrollment.
- **Q2 A:** a discount needs a reason from a short list. **Q3 B:** reception may discount at most 10% without the director.
- **Q4 A:** payment date never in the future; reception up to 7 days back, admin and director up to 31.
- **Q5 B with 10%:** a reception payment confirms an enrollment only from 10% of the net price.
- **Q6 B:** paper receipt numbers do not exist; the 54 receipts imported on 2026-09-13 get a separate historical series `EH-HIST-2026-0001` to `0054`, in payment-date order.
- **Q7 A:** year of issue (Casablanca), one continuous counter. **Q8 A:** logged correction of the 17 legacy agreements.
- **Q9:** payslip creation is switched off now (E-1); the accountant's validation is mandatory and the system refuses payslips until it is recorded.
- **Revision PCR-r2 (2026-10-24):** the independent review's corrections, within these answers (no answer changes; [details](../architecture/plans/payment-corrections-receipts.md#review-corrections-pcr-r2)). Coordinator decision recorded there: Plan E governs the order of the payment checks, which are not reordered; Plan D defers to it. Q1's automatic clear applies only when every review since the last clear came from a payment cancellation. The independent re-review of plan head `e9bf9cb` returned READY FOR FINAL REVIEW before the plan merged (`1ee994e`).
- **Not approved by this decision:** any merge, migration, deployment or data step; E-1, E-2, E-3 and D1–D3 each need their own approval.
- **E-2 released (2026-10-27).** Owner's words, verbatim, 12:43 Asia/Shanghai, relayed by the coordinating session: "approve E-2 release now" (R0–R4 only). At 12:52 the owner accepted the R0 difference: "the plan's 424 figure was stale; 20 consecutive receipts (424–443) were issued since. The correct seed is 443 (next receipt EH-2026-00444)." Migration 122 applied 04:57:05 UTC, PR #164 merged as `e840f6a…` and deployed 04:58:26 UTC ([release evidence](../architecture/evidence/batch-e2-production-2026-10-27.md)). **Pending, each needing its own approval:** D1 (historical numbers), D2 (backfill review), D3 (legacy rounding, Q8), the gap register (D4), E-3 (payroll, after the accountant's rates).
- **D1 and D3 run (2026-10-28); D2 not needed.** Owner's words, verbatim, 11:39 Asia/Shanghai: "approve D1: 54 (EH-HIST-2026-0001–0054, main counter stays 443) and approve D3: 16, hold the 25 MAD charge for manual review". D1 numbered the 54 historical receipts `EH-HIST-2026-0001`–`0054` (03:43 UTC; main counter still 443); D3 aligned 16 legacy charges (03:44 UTC). D2 found 0 targets (Batch D's C4 had ended them) and is recorded as not needed ([release evidence](../architecture/evidence/batch-e-d1-d3-production-2026-10-28.md)). **Open owner item:** one legacy charge paid 25 MAD above its gross price, held out of D3; the director checks its paper receipt and decides the correction by hand. **Still pending, each needing its own approval:** the gap register (D4), E-3 (payroll, after the accountant's rates).

## Portal readiness — teachers and families (Batch F) — PRF-r2 APPROVED FOR IMPLEMENTATION (2026-10-24)

Plan: [portal readiness](../architecture/plans/portal-readiness.md#approval-record), revision PRF-r1 at head `ba94ad3` (Tier 3). Owner approval 2026-10-24 15:53 (UTC+08:00), chat with Claude relayed by the coordinating session, verbatim: "all recomended and for E6 paper numbers dont exist".

- **Q1 A:** teachers see the class list only. **Q2 A:** teachers do not delete academic records; director/admin delete, all logged. **Q3 A:** explicit staff-approved family links. **Q4 A:** director and admin invite, link and revoke; reception read-only. **Q5 A:** centre relay, no address shown.
- **Q7 A:** staff remarks hidden from families. **Q8 A:** student accounts for Adults and Teens only. **Q9 A:** clear the placeholder address from the 33 files.
- **Q6 C (2026-10-24, 16:16 Asia/Shanghai):** owner's words, verbatim except `@` written `[at]` (the repository CI blocks literal e-mail addresses): "f6: contact[at]english-hills.com". A dedicated centre login with role admin on the shared office mailbox receives "Accueil English Hills" portal messages (D7).
- **Re-approval (PRF-r2):** the independent review of head `e90f8f1` returned CHANGES REQUIRED; revision PRF-r2 applied it and its re-review of head `7c231ed` returned READY FOR FINAL REVIEW. Owner re-approval 2026-10-24 16:36 (UTC+08:00), chat with Claude relayed by the coordinating session, verbatim: "approve F and merge 152 and 153". Approved: PRF-r2 at exact head `7c231ed`, answers Q1–Q9 unchanged. Implementation, migration, cleanup, deployment and every invitation each still need their own approval.
- **Online teacher identity inside F (2026-10-26, about 15:15 Asia/Shanghai):** during the independent review of PR #167 (head `975feb1`, finding S2), the coordinating session asked whether the online module's e-mail-based teacher identity (`online_security.caller_teacher_id()`) should be fixed in Batch F or left as a follow-up. Owner's words, verbatim, chat relayed by the coordinating session: "Fix it inside F". Meaning: the online helpers identify a teacher by the bound teacher record (`profiles.linked_teacher_id`, record not archived) and families by the explicit links, rebuilt on their latest definitions; the online module's behaviour is otherwise unchanged ([implementation record](../architecture/plans/portal-readiness.md#implementation-record)).
- **Not approved by this decision:** a migration number, the merge, the migration, the cleanup, the deployment, the pilot and any invitation; each needs its own approval.
- **R0–R2 released (2026-10-28).** Owner's words, verbatim, 2026-10-27 22:40 Asia/Shanghai: "approve F release now" (fresh backup, R0, R1 migration 123, R2 merge of PR #167 at `d3911c5…`, read-only checks only). The planned 21:00 UTC start was missed; at the owner's request it ran on 2026-10-28 from about 02:00 Casablanca. The backup could not be taken; owner's words, verbatim: "I accept the risk: proceed with the F release without a fresh backup, as the plan originally allowed (the migration changes no existing row)." Migration 123 applied 02:05:33 UTC, PR #167 merged as `e3020456…` and deployed 02:08:02 UTC ([release evidence](../architecture/evidence/batch-f-r0-r2-production-2026-10-28.md)).
- **Pending, each needing its own approval:** R3 clean-up C0–C2 and constraint validation, with the read-only dry-run counts of 2026-10-28 (re-read on the day): C2 33 learner and 7 parent addresses equal to the one placeholder (0 archived; the 28 issued receipts carrying it are not changed), C1 4 parent, 2 learner, 1 teacher, 0 message and 0 notification addresses, C0 38 before-image rows; R4 office login (Q6) and teacher assignment to groups; R5 pilot; R6 first invitations. The prepared corrective migration is not applied.

## Speed as the centre grows (Batch G) — SCG-r1 APPROVED (2026-10-28); R0–R3 RELEASED (2026-10-29)

Plan: [speed as the centre grows](../architecture/plans/speed-as-the-centre-grows.md#approval-record) (Tier 3).

- **Plan approval:** 2026-10-28 13:07 Asia/Shanghai, verbatim: "approve G plan, D3 B, D4 A" (D1 = A, D2 = A decided about 12:35).
- **Release approval:** 2026-10-28 15:27 Asia/Shanghai, verbatim: "approve G release now" (R0–R3 and the docs closeout only; the restore script not approved to run). The first attempt stopped at R0 because max_rows could not be read; on 2026-10-29 at 09:39 Asia/Shanghai the owner read **Max rows = 1000** from Dashboard > Project Settings > API and asked to run the same steps from a fresh R0.
- **Released 2026-10-29:** migration 124 applied 01:40:58 UTC, PR #172 merged as `3e02efa…` and deployed 01:42:38 UTC ([release evidence](../architecture/evidence/batch-g-r0-r3-production-2026-10-29.md)).
- **Open:** `pg_stat_statements` after one reception day; D4 = A (other client-side Casablanca dates) stays a separate follow-up; the restore needs its own approval. Owner check suggested: PostgreSQL places Africa/Casablanca at +01:00 while the owner uses UTC+0, so report day boundaries follow PostgreSQL's time-zone data.

## Audit follow-ups (Batch H) — AFU-r1 APPROVED (2026-10-29); RELEASED (2026-10-30)

Plan: [audit follow-ups](../architecture/plans/audit-follow-ups.md#approval-record), revision AFU-r1 at head `d02a305` (Tier 3). Channel: chat with Claude, relayed by the coordinating session.

- **Earlier owner decisions it carries out:** 2026-10-28, verbatim: "Remove the cap for reception but not now until we finish with everything" (H1); 2026-10-29 10:41 Asia/Shanghai, verbatim: "do all these fixes in one go … for the square (a pill) so all matches and consistent design … only inscrit" (H1–H8 in one batch, programme pill, « Inscrit »).
- **Plan approval:** 2026-10-29 about 11:10 Asia/Shanghai, verbatim: "approve H plan, D-TZ A, D-TZ-2 A, D-H5a A, D-H5b A, D-H5c A." D-TZ = A: one centre clock at UTC+0 ([ADR-014](../architecture/decisions/ADR-014-one-centre-clock.md)); D-TZ-2 = A: stored CRM task instants are kept; D-H5a = A: a new group's year is the school year of today (1 September to 31 August); D-H5b = A: a group without a valid year refuses placement and a populated group's year is locked; D-H5c = A: the year check is a trigger on every path.
- **H5 Production dry run:** approved in the same message and run read-only on 2026-10-29 about 03:11 UTC: 8 groups, all with a valid year, no live enrollment of another year or without a year ([record](../architecture/plans/audit-follow-ups.md#h5-dry-run-record)). Nothing to correct.
- **Delivers** (migration 125, PR #175; released 2026-10-30): Batch D follow-ups 1 (editable group year, placement year check, year from the group), 3 (« — » for Ancien apprenant) and 4 (enrollment-only `groupMemberIds`); Batch G D4 = A (client-side Casablanca dates); the deferred item "Browser Casablanca timezone reliability".
- **Not approved by this decision:** the merge, the migration, the release and its steps; each needs its own approval.
- **Release approval:** relayed to the release session on 2026-10-30 at about 04:14 UTC, verbatim: "approve H release now: R0 and R2 only. No R1 (the H5 dry run was clean: 8 groups, all zeros)." The owner then had the coordinating session merge PR #175.
- **Released 2026-10-30:** migration 125 applied 05:01:14 UTC; PR #175 merged as `858e5ee…` and deployed 05:17:07 UTC ([release record](../architecture/plans/audit-follow-ups.md#release-record-r0r3)). R1 was not needed.
- **Open:**
  - The owner's first morning check: a reception discount above 10 %, the programme pills, the group year, and the one open future CRM appointment (D-TZ-2).
  - The restore script needs its own approval.

## Dependency audit — minimatch dev-only exception — APPROVED (2026-11-03)

Policy: [dependency audit policy](../security/dependency-audit-policy.md#retired-dev-only-minimatch-exception) (Tier 2, PR #179). Channel: chat with Claude, relayed by the coordinating session.

- **Approval:** 2026-11-03, verbatim: "approve audit exception". The full dependency gate (`npm run audit:policy`) accepts the moderate advisory GHSA-g3hv-75wg-m249 (`minimatch <11.0.1`) for the two dev-only copies under ESLint 8, typescript-eslint and rimraf, exactly as installed on 2026-11-03, modelled on the existing braces exception: exact advisory, package, severity, range and node paths; every consumer pinned and dev-only; any production node, new consumer, other advisory, severity or range change, compatible fix or unassessed new stable release fails.
- **Unchanged:** the production gate (`npm audit --omit=dev --audit-level=moderate`, no exceptions), the braces exception and every dev tool version.
- **Retirement:** when ESLint tooling moves to minimatch ≥ 11.0.1 (an ESLint 9 / typescript-eslint upgrade is its own decision) or the registry publishes a compatible fix.
- **Merged 2026-11-03:** PR #179 (reviewed head `a8dcc57…`) squash-merged at 05:42:21 UTC as `288d178…`; deployment `7511424950` `success` at 05:44:56 UTC. No migration and no Production step.

## Dependency audit — minimatch exception retired and Sentry glob pin raised — APPROVED (2026-12-02)

Policy: [dependency audit policy](../security/dependency-audit-policy.md#retired-dev-only-minimatch-exception) (Tier 2). Channel: chat with Claude, in the session that wrote the fix.

- **Context:** since new advisories were published, both audit steps of the CI app job failed on every branch (first seen on PR #248). The production step failed on glob GHSA-qxr8-q827-836c, minimatch GHSA-cf2h-pxjq-68xw / GHSA-c859-jr93-m5j4 / GHSA-hqmv-qgp3-jx75 and terser GHSA-6jpm-p5cq-9q44. `audit:policy` failed on the same minimatch advisories against the dev-only typescript-eslint copy and on cross-spawn GHSA-ghv9-86vm-4v8m (critical, dev-only).
- **Owner brief, 2026-12-02:** smallest safe change. Use non-force `npm audit fix` for minimatch and terser. For glob, use an `overrides` pin under `@sentry/bundler-plugins` rather than the major `@sentry/nextjs` 11 upgrade. Keep Next.js, React, Supabase and the Zoom toolkit unchanged.
- **Approval:** 2026-12-02, answering whether this PR should also take the dev-only fix and retire the exception, verbatim: "Dev fix + retire exception (Recommended)". This covers the dev-only `@typescript-eslint/*` 8.59.3 → 8.74.0 and `cross-spawn` 7.0.6 → 7.1.2 lock updates, and removing the minimatch exception from `scripts/check-dependency-audit.mjs` and its regression test. This is the retirement trigger recorded on 2026-11-03.
- **Unchanged:** the production gate (no exceptions), the braces exception, `@sentry/nextjs` 10.76.2, and the Next.js, React, Supabase and Zoom toolkit versions.
- **Not approved by this decision:** the merge and its deployment.

## Lead ad source on the CRM panel — APPROVED (2026-11-03)

Plan: [lead ad source](../architecture/plans/crm-lead-ad-source.md#approval-record), revision LAS-r1 (Tier 3). Channel: chat with Claude, relayed by the coordinating session.

- **Approval:** 2026-11-03, verbatim: "approve ad names". Reception, admin and director see on the lead panel which Meta campaign, ad set and ad brought the inquiry, as readable names (« Publicité · ad set › ad », campaign muted), under « Dernière demande » and, when it differs, « Première demande ». This lifts the Outcome-3 exclusion of campaign/ad names from reception for these names only; raw UTMs, click ids, landing page, referrer, raw payload and consent evidence stay out of every reception read.
- **Delivers** (migration 126, PR #178; released 2026-11-03): Instant Form leads show their stored name snapshots; website leads, whose UTMs carry Meta ids since the website release of 2026-11-03, are resolved by id at read time against the synced Insights objects. No stored row changes.
- **Not approved by this decision:** the lead list card, analytics per ad set or ad, any change to stored attribution rows, the merge, the migration and the deployment; each release step needs its own approval.
- **Release approval:** recorded in the release session's notes as "approve R1" (2026-11-03); the chat is not in the repository. The owner merged PR #178 themselves.
- **Released 2026-11-03:** migration 126 applied 06:56:41 UTC; PR #178 merged as `8b57cd9…` at 07:10:27 and deployed 07:12:15 UTC ([release record](../architecture/plans/crm-lead-ad-source.md#release-record-r0r2)).
- **Open:** R3, a reception look at one website lead and one Instant Form lead on the panel.

## Enrollment at payment — retire pré-inscription and essai — RELEASED (2026-11-05)

**Released on 2026-11-05 (R0–R4):** migration 127 applied 05:00:36–05:00:42 UTC, the archive step run 05:01:22–05:01:27 UTC, PR #182 merged as `3788132…` and deployed at 05:05:38 UTC, anonymous and rolled-back probes clean ([closeout](CURRENT_STATE.md#enrollment-at-payment-migration-127-production-closeout-r0r4--2026-11-05)). R5 (the owner's first reception morning) and R6 (the eh-website PR) are pending. The plan was approved for implementation on 2026-11-04, recorded below.

Plan: [enrollment at payment](../architecture/plans/enrollment-at-payment.md), revision **EAP-r4 approved for implementation at exact head `6d515611d6ca565725373d99fff6bdfc37977af7`** (Tier 3; [ADR-015](../architecture/decisions/ADR-015-enrollment-at-payment.md), accepted for implementation planning with this approval; accepted and released on 2026-11-05). Owner decisions given with the architecture brief on **2026-11-04** (Maroine), recorded as stated:

1. Reception handles everything. There is no director confirmation step and no « Pré-inscriptions » page for admin or director.
2. Remove the 10 % rule (withdraws Batch E Q5 = B): any payment > 0 confirms the enrollment. The remaining balance stays tracked as today (« Acompte versé », « En retard »).
3. Remove « Essai »: the centre gives no trial sessions.
4. One reception flow, for walk-ins and CRM prospects: « Inscrire et encaisser » (programme, school year, level, group optional, price, discount with reason, payment) creates a confirmed enrollment and the receipt in one step. A CRM prospect becomes « Converti » at that moment, and its « Finaliser l'inscription » task closes.
5. Existing data: counts first. Unpaid pré-inscriptions and essais are archived (ended with a reason such as « Pré-inscription abandonnée » / « Essai terminé »), never deleted. Enrollments with any live payment become confirmed.
6. Retire rather than drop: stop creating Submitted / Under Review / Trial everywhere (reception, CRM « Commencer l'inscription », public `/inscription` form and `/api/public/inscription`, any portal re-enrollment path, online module), add a database guard, remove the screens and labels; keep the old values readable for history. Dropping them is a later optional release.
7. Website: turn off self sign-up. Keep the CRM contact/inquiry form (`/api/public/crm-inquiry`), and the website shows call / WhatsApp / visit. The eh-website repo change is a separate small PR.

- **Open (plan Q1–Q13, each with a recommendation):** free enrollment at 100 % discount (recommended: reception may confirm it with a reason, listed in « Contrôles »); management enrollment without payment; placement without an enrollment; learner-file status after archiving; « Refusée »; detaching prospects from archived pré-inscriptions; where « Clôturer l'année » lives; the parent portal request; the online guest « Essai » label; the confirmation e-mail; reopening; linking an already paid enrollment; the existing unpaid confirmed rows.
- **Review and revision EAP-r2 (2026-11-04):** the independent review of EAP-r1 (PR #181 head `f257f03…`) returned CHANGES REQUIRED (B1: the CRM wrapper must never commit an enrollment without a receipt; B2: the archive step's conversions are irreversible and must be stated and accepted; S4–S8; nits). EAP-r2 (head `c9a396f…`) applied them; its re-review returned CHANGES REQUIRED without blockers (R1–R7: replay of a free enrollment, server-side paid check on the link path, the R0 query shape, the test updates of Q3 = B, a separate placement reason, the archive journal as the never-reopen marker, learners paid on unlinked or legacy receipts kept out of the unpaid list), applied by EAP-r3 (head `f48254b…`); its delta re-review returned CHANGES REQUIRED without blockers (S1: both placement functions dropped and re-created with explicit grants; S2: the paid-elsewhere rule matches legacy or undated charges by receipt date inside the school-year window, identically in the counts and in Contrôles), applied by EAP-r4. **Answers proposed by the coordinator with the review, recorded as proposed and not approved (the owner approves after the re-review):** Q3 = B for reception (reception places a learner only when a paid Confirmed/Validated enrollment of that programme and year exists, on every path; director/admin may still place without one with a logged reason, listed in Contrôles); Q6 = A aligned with LIR-r1 step 2e (detach when the linked enrollment is Rejected or Ended; converted leads never detached; expected review flags counted); Q10 = A, noting that a free enrollment gets no e-mail; Q11 = A (archived pré-inscriptions and essais are never reopened; a real reopen stays director/admin and appears in Contrôles); Q12 = A (a prospect whose learner already paid is linked to that paid enrollment without a new payment); Q13 = A (existing unpaid Confirmed/Validated rows, Batch D « Rattrapage EGC » rows included, are counted at R0 and listed in Contrôles until handled, then only new ones).
- **Plan approval (Maroine, 2026-11-04), verbatim, after the independent plan review returned READY FOR OWNER APPROVAL at head `6d51561…`:**

> Owner approval (Maroine, 2026-11-04): approve EAP plan at exact head 6d515611d6ca565725373d99fff6bdfc37977af7 (revision EAP-r4), Q1 A, Q2 A, Q3 B (as written in EAP-r4: reception needs an existing paid enrollment, director/admin with a separate logged reason, listed in Contrôles), Q4 A, Q5 A, Q6 A, Q7 A, Q8 A, Q9 A, Q10 A, Q11 A, Q12 A, Q13 A. Independent plan review: READY FOR OWNER APPROVAL at 6d51561 (after r1–r3 rounds).
>
> 1. Record this approval verbatim in the plan's Approval record and in OWNER_DECISIONS (status approved for implementation), push to PR #181. Do not merge; I merge separately.
> 2. Carry these two reviewer wording nits into the implementation (record them in the implementation record, no plan revision needed): revoke execute on the re-created place_learner_in_group from public, anon AND service_role (as 120 did); both re-created bodies are the 120 bodies keeping SECURITY DEFINER, search_path and the assign_group check, place_learner_in_group passes the new reason as the ninth argument, and both are in the pg_get_functiondef prerequisite list.
> 3. This approves the plan only. The R0 count, implementation, migration, archive step (I must accept the day's G2 permanent conversions and G7 review flags), merge, deploy and the eh-website PR each need their own approval.

  Approved: EAP-r4 at exact head `6d515611d6ca565725373d99fff6bdfc37977af7`, Q1 A, Q2 A, Q3 B, Q4–Q13 A. The two reviewer wording nits of instruction 2 are carried into the implementation record.
- **Not approved by this record:** implementation, the R0 Production count query, the migration, the archive step (the owner accepts the day's G2 permanent conversions and G7 review flags at that approval), the merge, the deployment and the website PR; each needs its own approval. The owner merges PR #181 separately.
- **Implementation status (2026-11-04):** implemented on branch `feat/enrollment-at-payment` with migration `127_enrollment_at_payment.sql`, applying Q1 A, Q2 A, Q3 B and Q4–Q13 A ([implementation record](../architecture/plans/enrollment-at-payment.md#implementation-record-eap-r4-2026-11-04)); implementation PR #182. The read-only R0 count ran once on Production on 2026-11-04 at 04:39 UTC (counts in the implementation record). At that date the archive step and its revert were prepared, not run. No new owner decision.
- **Release approvals (Maroine, 2026-11-05):** R0, R1 and R2 together (the read-only R0 again, the private export, migration 127 in the 05:00–07:30 UTC window, then the archive step with the day's declared counts, accepting their G2 conversions and G7 review flags, both 0 that day); the merge of PR #182 kept separate; after the merge, R3 and R4 as written in the plan: zero-payment rolled-back probes as reception only, no receipt-producing probe, no data change, no revert or restore.
- **Release status (2026-11-05):** R0–R4 done ([closeout](CURRENT_STATE.md#enrollment-at-payment-migration-127-production-closeout-r0r4--2026-11-05), [release record](../architecture/plans/enrollment-at-payment.md#release-record-r0r4--2026-11-05)). The archive step ended the 14 waiting enrollments, set their 14 learner files to Inactive and detached the one LOST lead; it converted no lead and raised no review flag. The archive revert and the function restore were not run and each still needs its own approval. **Pending:** R5 (the owner's first reception morning: one walk-in and one prospect through « Inscrire et encaisser », the group assignment, Contrôles) and R6 (the eh-website PR, with its own approval). Dropping the retired status values stays a later optional release. No new owner decision.

## Courses with dates — close a finished course — RELEASED (2026-11-06)

**Released on 2026-11-06 (R0–R4):** migration 128 applied 02:15:21–02:15:27 UTC, the one-time step run for Mise à niveau only 02:16:16–02:16:21 UTC (18 waiting enrollments ended), PR #186 merged as `ec1319c…` and deployed at 02:30:56 UTC, anonymous and rolled-back probes clean ([closeout](CURRENT_STATE.md#courses-with-dates-migration-128-production-closeout-r0r4--2026-11-06)). R5 (owner and director) is pending; the step for Adults and One-to-One needs the owner's confirmation per programme. The plan was approved for implementation on 2026-11-05, recorded below.

Plan: [course dates and close](../architecture/plans/course-dates-close.md), revision **CDC-r3 approved for implementation at exact head `47a02e6a56f08290f85fe2bf0c703b12fc6a6c19`** (Tier 3; [ADR-016](../architecture/decisions/ADR-016-course-dates-and-close.md), accepted for implementation planning with this approval; accepted and released on 2026-11-06).

- **Review of CDC-r1 (PR #185 head `c2fbb12…`), 2026-11-05: CHANGES REQUIRED.** The report had 1 blocker and 10 should-fix items. As relayed by the coordinator:
  - **B1:** the close must show and handle the paid enrollments without a group of the course's programme, year and level.
  - **Should-fix:** S1 (never end more than counted), S2 (reopen lock order), S3 (share lock on the online course), S5 (date window independent of trigger order), S6 (a later payment must not re-create a Confirmed enrollment), S8 (release and rollback order with the old application), S9 (data-step counts per approved programme set, one `leave` per learner and programme, revert refuses changed rows).
  - **Nits.**

  S4, S7 and S10 were not relayed individually. CDC-r2 applied the relayed items.
- **Re-review of CDC-r2 (head `09e7b4e…`), 2026-11-05: CHANGES REQUIRED, three small fixes.** As relayed by the coordinator:
  - **N-1:** CDC-r2's claim that the close could never deadlock was wrong (reproduced by the reviewer). The close now marks the group row right after the learner locks and before any « A suivi ce cours » attach, and every placement path takes the group row before the seat lock.
  - **N-2:** only partly paid open unlinked charges are linked; « engagements » with nothing paid are shown and never linked; undated pre-057 charges of earlier years are excluded.
  - **N-3:** the year close locks the year's group rows after the learners and never marks a group that still has a live learner.
  - **Nits.**

  CDC-r3 applies them. The re-review relayed no remaining item for S4, S7 or S10.
- **Independent plan review of CDC-r3 (head `47a02e6…`), 2026-11-05: READY FOR OWNER APPROVAL.** Its points (R3-1 and five others) are carried into the implementation record by the owner's instruction 2 below, without a plan revision.
- **Owner answers to the review (Maroine, proposed by the coordinator, 2026-11-05), recorded as proposed and confirmed by the plan approval below:**
  1. Yearly groups appear on « Cours terminés à clôturer » only if they have a `date_fin`. « Clôturer l'année » also marks its Yearly groups closed. This replaces the implicit 31 August rule for the card.
  2. Empty groups (no live enrollment) can be closed by the director and move to « Clôturés ».
  3. Parents and students read only their own groups (restrict the policies at 123:1463 / 124:386); staff unchanged. Existing group names are reviewed so none contains a learner's name.
  4. « Clôturer l'année » never closes a group whose `date_fin` is after the close date (summer courses).
  5. After the one-time step, the dashboard card counts only paid enrollments without a group for programmes that use groups. The plan states what it will show: 20 / 10 / 17 / 7 depending on the programmes the step ends (2026-11-05 figures; R0 gives the release-day numbers).
- **Owner answer to the re-review (Maroine, proposed by the coordinator, 2026-11-05), recorded as proposed and confirmed by the plan approval below:**
  6. The June « Clôturer l'année » does not end the paid enrollments without a group of short programmes (Summer Camp, Mise à niveau) whose course has not ended; it leaves them waiting. Plan Q18 asks about rows whose course does not exist yet.

- **Problem (owner, 2026-11-05):** groups have no start or end date, so finished short courses (Mise à niveau, Adults sessions) leave paid enrollments « Confirmed/Validated » for ever. The dashboard card « Inscrits — groupe à affecter » shows 38 (18 Mise à niveau, 10 Adults, 7 Yearly, 2 One-to-One, 1 Online One-to-One, all 2026/2027, no group). Only « Clôturer l'année » exists.
- **Direction proposed by the coordinator, recorded as proposed (confirmed through the plan's Q1 and Q3–Q18, all A, at the plan approval below):**
  1. Groups get `date_debut` and `date_fin`: required for short programmes (Mise à niveau, Adults, Summer Camp, One-to-One); for Yearly, proposed as the end of the school year; validated against the group's school year.
  2. A director dashboard card « Cours terminés à clôturer » (end date passed, still active enrollments).
  3. A director command « Clôturer le cours »: ends every live enrollment of that group with the reason « Cours terminé », resyncs the files (Ancien apprenant unless another live enrollment keeps Inscrit), balances stay owed, attendance and receipts kept, journalled and idempotent, reusing the Batch D leaver/year-close machinery and ADR-009 conflicts. Not automatic.
  4. One-to-One as a course of capacity 1 with its own dates (recommendation; the owner is asked).
  5. One-time data step, counted first and approved separately: end the 18 Mise à niveau Confirmed enrollments without group with the reason « Mise à niveau terminée » (learners with another live enrollment keep Inscrit); Adults (10) and One-to-One (3) only after the owner's confirmation per programme.
- **Plan questions Q1 and Q3–Q18, all answered A at the plan approval below (Q2 is superseded by answer 1 above):**
  - which programmes require dates, and existing groups without them;
  - the date window against the school year;
  - One-to-One;
  - who closes and sees the card;
  - closing before the end date;
  - the closed state;
  - reopening a course;
  - online courses;
  - teachers and past rosters;
  - timing of the one-time step;
  - which backlog programmes it ends;
  - reopening an enrollment it ended;
  - the unplaced paid enrollments at a close (B1);
  - payments after a close;
  - which groups the year close marks closed;
  - which programmes « use groups » for the card;
  - paid enrollments without a group at the June year close when their course does not exist yet (answer 6).
- **Plan approval (Maroine, 2026-11-05), verbatim, after the independent plan review returned READY FOR OWNER APPROVAL at head `47a02e6…`:**

> Owner approval (Maroine, 2026-11-05): approve the "Courses with dates — close a finished course" plan at exact head 47a02e6a56f08290f85fe2bf0c703b12fc6a6c19 (revision CDC-r3), Q1 and Q3–Q18 all A, OA1–OA6 as recorded. Independent plan review: READY FOR OWNER APPROVAL at 47a02e6 (after CHANGES REQUIRED at c2fbb12 and 09e7b4e).
>
> 1. Record this approval verbatim in the plan's Approval record and in OWNER_DECISIONS (approved for implementation), update ADR-016 and both index rows, push to PR #185. Do not merge; I merge separately.
> 2. Carry these reviewer points into the implementation record (no plan revision needed):
>    - R3-1: word the stop condition and the concurrency harness as "through place, or a direct write of a learner the command does not hold"; record the same-learner direct API update deadlock as a known, pre-existing, out-of-scope limitation (the app never writes enrollments.group_id directly).
>    - Year close locks groups with `for no key update` instead of `for update`.
>    - One-to-One: in the close dialog and OA6 matching, never offer another learner's course of one (restrict or label).
>    - Close preview flags receipts for a next-session deposit attached to the enrollment being ended (the learner would need « Rouvrir l'inscription »).
>    - Flag waiting rows carried over from an earlier school year in the year-close preview and on the card.
>    - T7b3a is expected 0 (057 made the year required); keep the line.
> 3. This approves the plan only. The R0 count, implementation, migration 128, the one-time step (Adults and One-to-One only after my confirmation per programme), merge and deploy each need their own approval.
>
> Stop and report when the approval is recorded.

  Approved: CDC-r3 at exact head `47a02e6a56f08290f85fe2bf0c703b12fc6a6c19`, Q1 and Q3–Q18 all A, OA1–OA6 as recorded above. The six reviewer points of instruction 2 are carried into the implementation record ([plan approval record](../architecture/plans/course-dates-close.md#owner-decisions-required)).
- **Not approved by this record:** the read-only R0 count on Production, implementation, migration 128, the one-time data step (Adults and One-to-One only after the owner's confirmation per programme), the merge and the deployment; each needs its own approval. The owner merges PR #185 separately.
- **Implementation status (2026-11-05):** implemented on branch `feat/course-dates-close` with migration `128_course_dates_close.sql`, applying Q1 and Q3–Q18 A and OA1–OA6, with the six reviewer points ([implementation record](../architecture/plans/course-dates-close.md#implementation-record-cdc-r3-2026-11-05)); implementation PR #186. The read-only R0 count ran once on Production on 2026-11-05 at 13:05 UTC under the owner's approval in the implementation instruction (counts in the implementation record; every figure the plan states matched). At that date the one-time step (Mise à niveau only; Adults and One-to-One off until the owner confirms each), its revert and the restore were prepared, not run. No new owner decision.
- **Release approvals (Maroine, 2026-11-06):** (1) R0, R1 and R2 for Mise à niveau only (`cdc.adults` and `cdc.one_to_one` off, declared counts from that day's R0), the merge kept separate, the revert and the restore never without their own approval; window: the centre closed, start at once, R1 before 07:30 UTC and never during 22:30–01:00 UTC (given at 09:30 Asia/Shanghai). (2) After R0 stopped on one new Adults enrollment: "approve S1 = 6/12/21", every other declared count unchanged. (3) After the merge: R3 and R4 as written in the plan (anonymous route checks; rolled-back probes as reception and as a synthetic parent), Postgres and API logs, 30 minutes of observation; no data change, no revert or restore.
- **Release status (2026-11-06):** R0–R4 done ([closeout](CURRENT_STATE.md#courses-with-dates-migration-128-production-closeout-r0r4--2026-11-06), [release record](../architecture/plans/course-dates-close.md#release-record-r0r4--2026-11-06)). The step ended the 18 waiting Mise à niveau enrollments « Mise à niveau terminée »; 6 learner files stay « Inscrit », 12 became « Ancien apprenant »; no charge was linked; the card went from 39 to 21. Adults (11), One-to-One (2) and Online One-to-One (1) were not touched. The step's revert and the function restore were not run and each still needs its own approval. **Pending:** R5 (owner and director: dates on new short-programme groups, the group names, the parent and student portals, the first real « Clôturer le cours », the card and the Groups filters) and the step for Adults and One-to-One after the owner's confirmation per programme. No new owner decision.

## E-mail links that work — RELEASED (2026-11-14)

Plan: [e-mail links that work](../architecture/plans/email-links-that-work.md), revision ELW-r3 (Tier 3; **approved and released 2026-11-14**; ELW-r1 at head `b3b63e827d3a6b8857c0662f30e06dbb1ccabb76` and ELW-r2 at head `d5878d953c1b61b6d54ddcd2b90cf0335f4061c6` were each reviewed CHANGES REQUIRED on 2026-11-14 and revised the same day; ELW-r3 needed no new owner decision); [ADR-017](../architecture/decisions/ADR-017-auth-links-verify-on-click.md) accepted. PR A of the R4 diagnosis of 2026-11-14 (findings 1–3).

- **Owner decisions given with the architecture task (Maroine, 2026-11-14):**
  - Auth e-mail links open a public page that makes no Auth call on load; only the button verifies.
  - The login page is split into « Recevoir un lien de connexion » and a real « Mot de passe oublié ? »; `shouldCreateUser: false` stays (PRF-r2 D11).
  - A reopened link shows the neutral wording « Ce lien a déjà été utilisé ou a expiré. Si votre compte est déjà activé, connectez-vous. » with « Se connecter » and « Mot de passe oublié ? »; the pages never confirm whether an address has an account.
  - A signed-in visitor whose role is not 'pending' is told « Votre compte est déjà activé » and sent to the portal.
  - A 'pending' account that resets its password must still reach the activation step, not `/unauthorized`.
- **Owner answers (Maroine, 2026-11-14, with the ELW-r2 revision task): D1 = A, D2 = A, D3 = A, D4 = A, D5 = A.**
  - D1 A: a never-activated account that asks for a new password or a sign-in link goes to the activation form.
  - D2 A: re-inviting an account that exists but was never activated sends a sign-in e-mail.
  - D3 A: a signed-in visitor is told « Votre compte est déjà activé », sees the signed-in address and may sign out to use the link for another account.
  - D4 A: the test accounts r4a and r4b are kept as the Production proof and deleted afterwards, once the PR B room test is closed; the R4 room-test accounts (teacher « Test R4 Prof », learners C and D) are never deleted by this plan.
  - D5 A: after a new password is chosen, the account's other devices are signed out.
- **Approved and released (Maroine, 2026-11-14):** ELW-r3 approved for implementation at exact head `f43e0b72…` with D1–D5 = A; PR #190 merge approved after the independent review READY at `7556c59` (merged `87ab19e`); the Site URL fix (`https://admin.english-hills.com`) and the `/inscription-compte` Redirect URL, approved separately after R0 stopped on them; R3, the four Production templates. [Release record](../architecture/plans/email-links-that-work.md#release-record-r0-to-r6-2026-11-14).
- **R4 postponed (owner decision, 2026-11-14):** no Production proof at release; the owner runs test (a) before inviting the first real family and reports problems.
- **Accepted staff consequence of D2:** a second re-invitation of the same never-activated address within about a minute shows « Envoi non confirmé »; staff wait a minute and retry.
- **Open:** R4 (owner); R5 test-account clean-up, not started, gated on the PR B room test (keep-list unchanged).
- **Out of scope by owner instruction:** room and Zoom changes (PR B/C), the shared-address message (PR D), Supabase plan changes.

## Receptionist permissions — APPROVED (2026-11-21); RELEASED 2026-11-22

Plan: [receptionist permissions](../architecture/plans/receptionist-permissions.md), revision RPW-r2 (Tier 3): RPW-r1 (PR #203, head `08881a1`) approved by Maroine on 2026-11-21; [ADR-018](../architecture/decisions/ADR-018-one-capability-list.md) accepted for implementation.

- **Rule (2026-11-14):** the receptionist can do everything the admin can, except destructive actions and finance; when in doubt, give it to her.
- **Answers (2026-11-20):** item 2 uses the admin rule (blocked only while the learner is in a group); leave requests viewed, not decided; she writes to families, teachers and staff from the app, never to a typed outside address; she reads only the office's messages (narrowed on 2026-11-21 to office ↔ family and her own); « charge enseignants » is locked; items 3 + 7 accepted, every dossier e-mail change logged; certificates viewed, not issued; item 8 dropped (follow-up); item 13 in the groups stage; items 20–22 out of this pass (online-classes Production test).
- **Answers (2026-11-21):** N1 = B (no separate test database; full suites on the local build of the exact reviewed commit; preview only for checks that change nothing); N2 = A (teacher e-mail changeable by her only while no login is linked and no invitation is pending). The two screen-only limits (every charge row, every group's teacher) accepted for now. Her first real family invitation waits for the e-mail-links R4 test (a).
- **Delivery:** five stages in one pass, one branch, one PR, one independent review checked stage by stage against table A.
- **Review decisions (2026-11-21, PR #204 at `4ba8f49`, CHANGES REQUIRED):** B1 fixed as the reviewer described (test-only). Deviation 5 not accepted: « the office's messages » means front desk ↔ families; she reads her own messages and office (director, admin, receptionist) ↔ family messages, never director ↔ admin, director/admin ↔ teacher or family ↔ teacher conversations she is not part of; the backfill follows the same rule. N1: her invitation never replaces a pending staff or teacher invitation (French refusal). N2: she gets the admin's sign-in link for a confirmed pending account; resending from the dossier is follow-up F8. N3 accepted. N4: follow-up F7, ADR-018 corrected. N5: capacity text accepted; visible French error when the learner record fails to load.
- **Re-review decisions (2026-11-21, PR #204 at `5a5c13d`, CHANGES REQUIRED):** B2: the staff guide (`/helpdesk`) is corrected everywhere it still sent her to the direction for an item of table A (learner and parent e-mail, adding a teacher and changing a teacher's e-mail, grades, placing without a paid enrollment). I2: the WebKit test rule never excuses an error that says the origin is not allowed. I1 test gap: staff and teacher addresses on a learner's file stay staff, and she cannot read those conversations. N6 (a pending family account, or a deleted profile id, falls outside « office »: she sees less, never more) accepted as is.
- ~~**Holds:** no merge or release before the online-classes Production test (week of 23/11) and the owner's « merge » instruction; release steps need their own approval.~~ **Replaced by the release order below (2026-11-21).**
- **Release order (Maroine, 2026-11-21, replaces the hold above): the online-classes Production test moves to after the release of PR #204.** The rule « not before the online test » is dropped; « merge #204 on a different day from the Next.js merge » is kept. In order:
  1. The Next.js 15.5.29 PR (#207, the remedy for the `next <=15.5.28` production advisories, for which the dependency policy allows no exception): CI, independent review of its exact head, then the owner's « merge #207 ».
  2. #204 rebased on that `main`; CI fully green, the `app` job's two audit gates included; a quick independent check of the new range.
  3. #204 released (R0–R4) **on a later day than the #207 merge**, outside reception hours, in a window the release task proposes and the owner confirms; « merge #204 » and each release step keep their own approval.
  4. Then the online-classes Production test, on the released version.
- **Release window (2026-11-21):** confirmed as the day after the #207 merge, 02:00–06:30 UTC (2026-11-22). **Replaced on 2026-11-22:** that window had passed, so the owner set « today 22/11, from now until 12:00 UTC » (Sunday, the centre is closed, confirmed at R0). #207 was merged at 2026-11-21 22:35:30 UTC; #204 on 2026-11-22.
- **Release approvals (2026-11-22):** « approve R0 », then R1 and the rehearsal, stopping before R2 (after the reviewer's READY FOR FINAL REVIEW on `8de3bce`, CI fully green). « approve R2 », with « merge #204 » approved too **only if** the dry run and every read-only check after the apply passed exactly as planned (otherwise stop and report before merging); then R4 and 30 minutes of logs. All passed; released ([closeout](CURRENT_STATE.md#receptionist-permissions-rpw-r2--released-2026-11-22-migrations-131135-r0r4)).
- **R5 (2026-11-22, owner acting as the receptionist):** stage 2 move to another level and back, the full group shown « complet », no finance figures on her dashboard, the « Sortie des jeunes » shortcut present; pick-up adults and family messages left to normal work. Recorded as R5 at the owner's request. Her first real family invitation still waits for the e-mail-links R4 test (a).

## Online classroom tools — APPROVED (2026-11-15)

Plan: [online classroom tools](../architecture/plans/online-classroom-tools.md), revision OCT-r3 (Tier 3; **plan approved 2026-11-15; PR A implemented on a pull request, not merged**; OCT-r1 at head `61451e92c570b85468a9a456242cfc48cb082174`, findings B1–B5 and N1–N8, and OCT-r2 at head `0f0d83954cb6d4c6518bae922ff8523775ca087e`, finding B6 and four notes, were each independently reviewed CHANGES REQUIRED on 2026-11-15 and revised the same day). Child of the online-learning pilot ([ADR-008](../architecture/decisions/ADR-008-online-learning-pilot.md)): whiteboard, breakout rooms (« Groupes »), later the toolkit upgrade and a raise-hand button.

- **Owner answers (Maroine, 2026-11-15, with the OCT-r2 revision task; confirmed by the owner "exactly as recorded" with the OCT-r3 revision task the same day, D2's `blob:` sentence as corrected below):**
  - D1: no separate PR to hide the broken « Start whiteboard » button. Only test lessons use the room until PR A ships; PR A fixes it.
  - D2: the room header allows the exact Production whiteboard host only, path-scoped (`https://<host>/web_client_whiteboard/`) if the browser honours it. **No wildcard, and none approved in advance:** if Zoom moves the host, the console line names it and the new exact host needs a fresh owner decision. The A7 rule is kept as: no `blob:` in `script-src`; no wildcard in `script-src`, `style-src` or `worker-src`. `worker-src` keeps the `blob:` it has today (`'self' blob: https://source.zoom.us`, which Zoom's workers need) and gains nothing. Anything beyond this needs a new owner decision. (Wording corrected in OCT-r3 after re-review finding B6; the change is approved by the owner, 2026-11-15.) *Amended on 2026-11-29 for the whiteboard source only, see « D2 amendment » below.*
  - D3: learners on a computer may draw on the whiteboard; export is off for learners and on for the teacher.
  - D4: groups are on for every course now, with the teacher rule: always a timer, and the teacher visits each group. **To be decided again before the first children's online course is activated** (plan stop condition S6; the owner holds this gate, since activation is a director or admin action in the application).
  - D5: the toolkit upgrade to 2.6.10-1 comes later, as its own PR, after the whiteboard and the groups are proven in Production.
  - D6: raise hand is our own button later; chat until then. (Its design was decided on 2026-11-17, below.)
  - D7: chat files and the emoji picker stay off.
  - D8: background blur is tested on a modest laptop later, then decided.
  - D9: recording and captions stay off.
  - D10: the French name for breakout rooms is « Groupes ».
  - D11 (remedy for stop condition S5, given with review finding B5): if groups fail for a learner on a real phone, first the teacher rule (learners on a phone stay in the main room and are not assigned to a group); if a phone learner's room still breaks, PR B is reverted (groups off for everyone). No per-course or per-device switch.
  - D12 (2026-11-17, after PR B's finding on the phone's leave window): learners on a phone may be assigned to groups; the teacher tells them once « pour revenir, touchez To Main, jamais Leave »; D11 still applies if a group fails for a phone learner. Full text below.
- **P1 result (owner, Production, 2026-11-15 14:43; teacher in Chrome, Production SDK key):** « Start whiteboard » was refused on `script-src` for `https://us04st1.zoom.us/web_client_whiteboard/<build>/dist/es/whiteboard-sdk.js` (« Whiteboard Error — Failed to start whiteboard:0 »). **The Production whiteboard host is `us04st1.zoom.us`, not `us05st1.zoom.us`** (the host the development key gets, confirmed again in the local run of 2026-11-15 with the same build segment). Stop condition S1 was therefore triggered and decided by the owner as follows. The same console also showed three refused `blob:` scripts on `script-src`; see the [plan's PR A record](../architecture/plans/online-classroom-tools.md#implementation-record--pr-a-whiteboard) for what the local runs found (not reproduced; the whiteboard needs no `blob:` script).
- **Owner decision on S1, under D2/P1 (Maroine, 2026-11-15, with the PR A implementation task):** the room path's `script-src` and `style-src` allow **exactly two path-scoped sources**: `https://us04st1.zoom.us/web_client_whiteboard/` (Production) and `https://us05st1.zoom.us/web_client_whiteboard/` (the development key's host, so that the pre-merge real-Zoom script runs under the exact shipped header). If a browser does not honour the path form, fall back to the two exact hosts. **Never a wildcard. Any further host needs a new owner decision.** All other D2 rules are unchanged: no `blob:` in `script-src`; `worker-src` byte-for-byte as on `main`; `connect-src` gains `blob:` only; the catch-all policy is unchanged. (The path form was honoured in installed Chrome in the PR A runs; the fallback was not needed.) *The two exact sources were replaced on 2026-11-29, see « D2 amendment » below.*
- **Owner decision on the read-only line for devices without the canvas (Maroine, 2026-11-15, asked and answered in the PR A implementation session):** the real-Zoom run showed that a phone gets no whiteboard event from Zoom: the whiteboard reaches it as an ordinary share stream, indistinguishable from a screen share, so the line could not be keyed on Zoom's events as OCT-r3 section 6 assumed. Chosen: **the page of whoever presents the whiteboard sends one fixed marker on Zoom's command channel** (`eh-whiteboard:open` / `eh-whiteboard:closed`) when its whiteboard opens or closes and again when somebody joins; a device without the canvas shows or hides the line from it and believes it only from the host or a manager. The marker carries no name, no content and nothing about a learner. Not chosen: shipping without the in-room line; showing the line on any teacher share. *Amended on 2026-11-30: the line is a timed notice, see « Phone room amendments » below; the marker logic is unchanged.*
- **Recorded for the owner (PR A, D3 as implemented):** `enableViewerUserExport: false` alone leaves Zoom's own « Exporter au format PNG » link in a learner's whiteboard (a PNG was downloaded as a learner in the run of 2026-11-15). To keep D3 (« export off for learners »), the room gives a learner `enableExport: false` as well; the teacher keeps `enableExport: true`. The role comes from the pass and decides only what the page offers.
- **Independent review of PR #194 (2026-11-16, head `8108c154…`): CHANGES REQUIRED** (B1–B4, N1–N5). Overnight Zoom replaced the whiteboard build `mveoc7k9` by `mwfe40q7` on the same hosts: under the shipped policy teacher and learner each get a refusal of `eval` on `script-src` from `dist/es/pwa-*.js`, and the pen moved in Zoom's toolbar.
- **Owner decision on S1/B1 (Maroine, 2026-11-16, conditional):** first investigate without changing the header: compare, on that day's build, the whiteboard under the shipped policy (eval refused) with a diagnosis-only run with eval allowed. **If nothing visible or functional differs:** accept exactly this refusal as a named, expected exception: directive `script-src`, blocked value `eval`, raised by a script under an approved whiteboard source (`https://us04st1.zoom.us/web_client_whiteboard/` or `https://us05st1.zoom.us/web_client_whiteboard/`). The classroom script and the Production test rule still fail on any other refusal, and on this one if its source is anywhere else. **`'unsafe-eval'` is not added.** **If anything differs:** stop, report what breaks with the options (room-path-only `'unsafe-eval'`, or wait for Zoom), and do not change the header; that needs a new owner decision.
- **Result of the investigation (2026-11-16, build `mwfe40q7`, development key, installed Chrome): nothing differs; the first branch applies.** The refusal is raised once per participant with the canvas, at line 280802 of `pwa-Dj0eFPfC.js`: a feature probe of the validation library bundled in Zoom's script (`try { Function(""); return true } catch { return false }`), whose only use chooses between a compiled and an ordinary object parser. Compared with eval refused and with eval allowed: start and stop, the pen, every one of the 33 tools of « Tous les outils » (same result tool by tool), shapes, text, sticky note, eraser, image insertion by the teacher, undo and redo (identical changed-pixel counts on the targeted steps), strokes both ways, the learner's view, the phone's picture and read-only line, the teacher's PDF export, no export for the learner, the files loaded (99, the same) and the errors logged (the same). The header is unchanged. Details and limits are in the [plan's PR A record](../architecture/plans/online-classroom-tools.md#implementation-record--pr-a-whiteboard).
- **Production evidence (owner, 2026-11-29 16:41 UTC, lesson `1d840474-10ad-4707-ae5c-56a36e69c9c3`, Production SDK key; given with the implementation task of the same day):** « Failed to start whiteboard:0 ». The room's console lines were `csp blocked directive=script-src-elem host=us06st1.zoom.us` and `csp blocked directive=style-src-elem host=us06st1.zoom.us`, for `…/web_client_whiteboard/mwo75s4m/dist/es/whiteboard-sdk.js` and `…/dist/css/whiteboard-sdk.css` on `us06st1.zoom.us` (build `mwo75s4m`; it was `mwfe40q7` before). On 2026-11-15 and 2026-11-22 the same account was served from `us04st1`. The review of #194 had found the whiteboard served by `us02`, `us04`, `us05`, `us06`, `us07` and `eu01`: **Zoom picks the whiteboard host per session, so a list of exact hosts cannot work**, and the whiteboard does not work in Production on the header of the S1 decision.
- **Owner decision — D2 amendment (Maroine, 2026-11-29, given with the implementation task; supersedes the « no wildcard » part of D2 and the two exact sources of the S1 decision, for this one source only):** on the room path only, `script-src` and `style-src` allow **exactly** `https://*.zoom.us/web_client_whiteboard/` (path-scoped, Zoom subdomains only), **replacing** the two exact `us04st1` / `us05st1` sources. **Nothing else changes:** no `'unsafe-eval'`; no `blob:` in `script-src`; `worker-src` and `connect-src` unchanged (no `cloudfront.net` host is added); the catch-all policy byte-identical. The named eval exception of 2026-11-16 is kept and now accepts the eval probe from a script on any `*.zoom.us` host under `/web_client_whiteboard/`; the same refusal from a look-alike host (such as `zoom.us.evil.com`) or from another path stays unexpected. The rule that remains from D2: this source is the **only** wildcard in `script-src` and `style-src`; `worker-src` has none; widening the host pattern, the path or the directives needs a new owner decision. Implemented in PR #238 ([plan record](../architecture/plans/online-classroom-tools.md#implementation-record--whiteboard-source-d2-amendment-2026-11-29)). **Owner release approval (Maroine, 2026-11-29, « merge », after the independent review verdict READY FOR FINAL REVIEW):** merged as #238 (squash `140107abcc32841e7f5606bd780394fd6686d2cf`, 2026-11-29 17:56:22 UTC) on the owner's « merge », after the independent review verdict READY FOR FINAL REVIEW at head `f3f390d62c135560077a4e3042ebb59204912f8d`; GitHub `Production` deployment `8149070271`, `success` at 2026-11-29 17:58:41 UTC. The Production test with the Production key is not recorded here.
- **Owner instruction on B3 (2026-11-16), amending the marker decision above:** a phone that joins, reloads or reconnects while the whiteboard is open must get the read-only line; preferred design, as implemented: the newcomer **asks** once it is in the session and its command channel is connected (a third fixed text, `eh-whiteboard:ask`), the presenter's page answers, and « open » / « closed » are still believed only from the host or a manager. The three fixed texts carry nothing about a person. *Amended on 2026-11-30: each of these moments shows the timed notice, see below.*
- **Owner decisions — phone room amendments (Maroine, 2026-11-30, with the fix round of PR #242, UI/UX audit step 1, after its independent review CHANGES REQUIRED at head `357ad32`; they amend the read-only-line decisions of 2026-11-15 and 2026-11-16 above):**
  1. **The read-only text is a timed notice, not a permanent line.** On a device without the canvas it is shown for about 8 s (`NOTICE_MS`) **every time the whiteboard becomes visible** there: when the board opens; on a late join, a reload or a reconnection while it is open (the presenter's answer to `eh-whiteboard:ask`); and on a return from a group while it is open. The marker logic is unchanged: `eh-whiteboard:open` / `closed` / `ask`, believed only from the host or a manager. The real-Zoom classroom script asserts the notice in each of those moments and its departure after about 8 s.
  2. **`viewport-fit=cover` stays on the room route only** (`online/room/[id]/layout.jsx`); every other page keeps the default viewport. The room route's other states (opening, refused, window closed, cancelled, left, removed, ended, superseded, another tab) and the app's top bar above them stay inside the safe area.
  3. **The « Pas de son ? » hint may push the room down** (it stays in the page flow, about 46 px, until the sound is on).
  4. **A taller bar for the teacher on a phone is accepted** (« Mains levées » with its list grows the bar).
- **Owner decision on « Zoom Canvas » (Maroine, 2026-11-16, with the PR B implementation task):** the « Guide de la salle » tells teachers not to use the whiteboard tool « Zoom Canvas »: the room blocks it (it needs a frame from a host the room's `frame-src` refuses) and it produces a `csp blocked` line. Nothing is widened for it. Implemented in PR B.
- **Owner decision on the timer of the groups window (Maroine, 2026-11-16, asked and answered in the PR B implementation session):** the real-Zoom runs showed that the toolkit's own timer does not work (ticking the box never switches Zoom's timer on, and a typed value makes « Ouvrir tous les groupes » fail silently; same code in 2.6.10-1), so the plan's step « open with a timer » and the D4 rule « always a timer » could not be met as written. Offered: the room corrects it; hide the timer and close by hand (D4's rule would change); stop PR B. **Chosen: the room corrects the timer**, client only: the value the teacher types is read as minutes and sent to Zoom as a number of seconds with the timer switched on exactly when the box is ticked; no header, host or server change; D4 stays as approved. It wraps one undocumented SDK call, to be re-read on any toolkit upgrade. Implemented in PR B ([plan record](../architecture/plans/online-classroom-tools.md#implementation-record--pr-b-groups)).
- **Recorded for the owner (PR B, not decided):** (1) the working timer exposed a second toolkit defect, its leave menu vanishing every second during a countdown; PR B keeps that menu visible with one scoped style rule, as a consequence of the decision above, and it is flagged for review. (2) **On a phone, the toolkit's leave control inside a group is an English window that the translation file cannot reach, and its « Leave » button leaves the whole lesson** (« To Main » returns to the main room); two taps are needed, so S3 is not triggered, but the plan's promise of two French choices that cannot be confused does not hold on a phone. The guide tells the teacher; whether phone learners are kept out of groups as a rule was the owner's call, **decided on 2026-11-17 as D12, below**. (3) An assignment made before the opening can be forgotten by the window; the guide says how to recover. Details in the plan record.
- **Owner decision D12 (Maroine, 2026-11-17, on PR B finding 4, given with the PR #195 follow-up task):** on a phone the toolkit's leave window inside a group is hard-coded English; « Leave » leaves the whole lesson and « To Main » returns to the main room. **Learners on a phone MAY be assigned to groups.** The teacher rule is: tell phone learners once « pour revenir, touchez To Main, jamais Leave »; a learner who leaves by mistake rejoins with « Rejoindre ». **D11 still applies** if a group fails for a phone learner (that learner stays unassigned in the main room; if a phone learner's room still breaks, PR B is reverted). Nothing is changed in the room for it: the sentence is added to the « Guide de la salle » in PR B. Fact from the PR B record that the rule rests on: « To Main » is offered only when the teacher's setting « allow return to the main session » is on; with it off the window offers only « Fermer » and « Leave », and the learner returns when the groups close. *Amended on 2026-11-30: on a phone the room hides that window's button and offers its own French return, see « phone room step 2 amendments » below.*
- **Owner decisions — phone room step 2 amendments (Maroine, 2026-11-30, with the fix round of PR #244, UI/UX audit step 2, after its independent review CHANGES REQUIRED at head `7f6db5b`; they amend D12 above and add to the phone room amendments of the same day):**
  1. **« Tester le haut-parleur » and « Tester le micro » are hidden** on the pre-join screen of a phone in landscape and on a portrait screen under 760 px (47.5rem), so that the three device choices and « Rejoindre le cours » fit; taller phones and computers keep them.
  2. **No toolkit « End » on phones:** hiding the toolkit's red phone header button also removes the host's « End/Leave » window there; accepted, teachers run the class from a computer.
  3. **Tablets and windows of 1024 px and more** (an iPad in landscape) keep the toolkit's English « Leave Subsession / Leave Session » window for now; a later pull request.
  4. **« Demande d'aide »** is the title of the teacher's help-request window (the toolkit reused « Rejoindre le groupe »).
  5. **The leave confirmation** keeps « Vous sortirez de la salle pour tout le cours. » and adds « Vous pourrez revenir tant que le cours est ouvert. ».

  D12 consequence: on a phone, the learner returns from a group with the room's own « Revenir à la salle principale » (shown only when Zoom would take the return) and leaves the lesson only with « Quitter » and its French question; the « Guide de la salle » sentence changes with PR #244. D11 is unchanged.
- **Owner instructions — UI/UX audit step 3, polish (Maroine, 2026-11-30, given with the step 3 task; PR #247, Tier 2, client only):** the teacher's « Terminer le cours » asks « Terminer le cours pour tous les apprenants ? » (« Annuler » / « Terminer pour tous ») on a computer and on a phone, without changing D15 or the co-host window; « Connexion perdue — reconnexion en cours… » within about 5 s of a lost connection, cleared on reconnection; « Groupe n » wherever a learner would read « Subsession n », a calm invitation, warnings 60 s and 10 s before the timer returns everyone; 16 px chat field on phones and a notice when the teacher writes while the chat is closed; « Réessayer » follows the server's time where available; phone self-view off the tiles and the share, « Vous »; French for « Cancel », « No other participants » (« En attente des autres participants… ») and « …'s content » (« Écran de … »); 44 × 44 px tap targets on phones; the iPad mobile layout's English leave windows hidden like step 2; room accents in navy at 4.5:1 or more; no white strips between the pre-join device rows; the lens list left as is. **The toolkit is not upgraded.** These amend the step 2 amendments above: **(2)** the Zoom host on a phone gets « Terminer le cours pour tous » again, through the room's « Quitter » question, and **(3)** the iPad's English leave window is no longer reachable (its toolkit header button is hidden at every width; the room bar keeps « Revenir à la salle principale » there).
- **Owner answers on PR #247 (Maroine, 2026-11-30, on the author's four open points at head `9338f3e`):** (1) the phone self-view stays **fixed** in the bottom-right corner above the footer (no longer draggable); (2) **« Terminer le cours pour tous » stays in the laptop « Quitter » question** for the Zoom host, beside the toolkit's own item; (3) the chat's English time stamps (« 08:32 PM ») are **left as they are**; (4) the **independent reviewer runs the built-app room test on a private stack** (it was not run by the author: Docker memory).
- **Owner answers on PR #251, room round 4 (Maroine, 2026-12-02, on the author's four open points at head `7be7fa1`):** (1) the laptop learner's hint reads **« Pour écrire au tableau : touche P, ou « Tous les outils » puis « Stylo ». »**, and the « Guide de la salle » uses the same wording (Zoom's « + » menu has no « Stylo »); (2) **« Voir en grand » on a phone is the full-height view panned sideways** (view only, « Fermer » returns), accepted in place of the quarter turn, which broke Zoom's drawing; (3) **the cloud-recording banner stays closed** for the teacher by the room; export stays in the board's ☰ menu › « Exporter »; (4) **learners keep « Le tableau blanc a été fermé. »** also when the presenting teacher leaves or reloads the page, not only after a reconnection.
- **Owner design decisions for PR D, « Lever la main » (Maroine, 2026-11-17, given with the PR D implementation task; Tier 2, client only):** learners get our own button « Lever la main » / « Baisser la main », visible on computer and phone, outside or alongside the toolkit footer without covering a toolkit control; it works in the main room and is hidden or disabled inside a group (hands are for the main room). The teacher (host or manager) sees a small panel « Mains levées (n) » with the names in the order the hands went up, « Baisser » for each learner and « Baisser toutes les mains »; a brief visual cue when a hand goes up, no sound by default. A hand is lowered automatically when the learner leaves, moves into a group or reconnects; the teacher can lower any hand; a learner raises and lowers only their own. Transport: Zoom's command channel, same pattern as the whiteboard markers: fixed messages only, no free text, no personal data beyond what Zoom already shows; « raise » / « lower-self » accepted only from the sender for themself (by the sender id Zoom supplies); « lower » / « lower-all » accepted only from the host or a manager; late joiners and reloads get the current list by ask and answer, rate-limited like `eh-whiteboard:ask`; bounded memory. French labels; a paragraph in the « Guide de la salle »; no attendance or database effect. The [PR D design addendum](../architecture/plans/online-classroom-tools.md#pr-d--raise-hand--lever-la-main--design-addendum-2026-11-17) flags two points for the owner: PR D comes before the recorded Production test (the plan's contract put it after), and the answer marker carries one number (the seconds since the hand went up) so that the order survives a teacher's reload or group visit.
- **Owner decision on the order of work (Maroine, 2026-11-17, given with the reliability PR implementation task):** **build all the classroom features first, then run one full Production test in the week of 23/11 (2026-11-23).** This replaces the plan's earlier ordering (the [implementation contract](../architecture/plans/online-classroom-tools.md#scope): « PR C and PR D only after the Production test passes and the owner says so ») and the separate Production tests per pull request that it implied. It decides the order of work only: each merge, each migration, each deployment and the Production test itself still need the owner's own approval. *Amended on 2026-11-21: the full Production test runs after the release of PR #204 (receptionist permissions), see [its release order](#receptionist-permissions--approved-2026-11-21-released-2026-11-22).*
- **Owner answer on review note N4 of #199 (2026-11-17, recorded with the reliability PR):** the raise-hand answer marker keeps its one number (the seconds since the hand went up); it is accepted for the order of the list only.
- **Recorded as known (owner, 2026-11-17, from the #197 review):** the learner's share label is the toolkit's English « …'s content »; accepted for now and revisited with the toolkit upgrade (PR C). A phone learner is offered the full annotation toolbar on a shared screen (Production test row 13 notes it).
- **Plan approval:** the owner (Maroine) approved OCT-r3 at exact head `711d49286bd6462072ebc508ed69eaaeb1adcaa2` on 2026-11-15 at 14:36 Casablanca time (« approve OCT-r3, merge #193 »), after the independent re-review verdict READY FOR FINAL REVIEW with no findings; PR #193 was squash-merged as `00e9756`. It approves the plan (architecture); it does not approve the merge or deployment of any of its pull requests.
- **Open:**
  - ~~**P1, owner step before PR A:** the Production whiteboard host.~~ Done, see above. Original wording: In a Production test lesson the teacher clicks « Start whiteboard » and copies the console line naming the refused address; the host is recorded here. If it differs from the host the development key gets, PR A stops (plan stop condition S1) and the new exact host needs the owner's decision. The probe of 2026-11-15 saw `us05st1.zoom.us` with the development credentials, which are not verified to be the Production key.
  - ~~The re-review of OCT-r3 and the plan approval at an exact head.~~ Done, see « Plan approval » above.
  - D4 for children, before any children's online course is activated.
- **Not approved by this entry:** the merge or deployment of any PR of the plan (A whiteboard and room header, B groups, C toolkit upgrade, D raise hand) and the Production test; each needs its own approval. PR A was merged as #194 (`b2198bf`, 2026-11-16) with the owner's approval. PR B was merged as #195 (`b581d95`, 2026-11-17) and the classroom polish as #197 (`95eff1b`, 2026-11-17). PR D (raise hand) is implemented on a pull request; its merge needs the owner's approval. The D2 amendment of 2026-11-29 (whiteboard source) was merged as #238 (`140107a`, 2026-11-29) with the owner's approval and deployed the same day.

## Online room reliability — decisions D1–D14 (2026-11-17)

Plan: [online room reliability](../architecture/plans/online-room-reliability.md), revision ORR-r2 (Tier 3 for both of its pull requests; **APPROVED 2026-11-17, plan only**, at exact head `fc4d44fe60dc4e7482ad98254a34be1b5433c8d2`; see « Plan approval » below). ORR-r1 at head `7518d14b60c26ddb751969d38c4fa4ad6d307d51` was independently reviewed **CHANGES REQUIRED** (B1–B6, N1–N10) on 2026-11-17. With the revision task the owner (Maroine, 2026-11-17, chat relayed by the coordinating session) answered every open question. **These answers decide the questions; on their own they did not approve the plan, and neither they nor the approval below authorize either implementation, either migration or any Production step.**

- **D1–D9, D11, D12: option A as recommended, with the reviewer's refinements:**
  - D1: « reliability PR » and « webhook PR » for this plan's two pull requests, « toolkit upgrade » for the 2.6.10-1 work of online classroom tools.
  - D2: one connection per learner; a parent who opens the room for a child replaces the child's connection, **and the card tells the parent they have taken the child's place.**
  - D3: the teacher's page removes dead connections automatically; « Retirer » by hand stays.
  - D4: the automatic removal also covers revoked passes; **the list returns ids only, never the reason.**
  - D5: the webhook route answers while the live switch is off, under its own exact gate (configured provider, credentials and webhook secret present and free of paste mistakes, never the fake provider in Production), closed by removing the webhook secret and redeploying.
  - D6: four events stored (joined, left, session started, session ended), fixed fields.
  - D7: evidence on the staff course page, monthly minutes and status for director and admin; attendance never written from events.
  - D8: **the owner (Maroine) triggers the monthly live check** (also before each term and each room merge); **a failed run blocks the next room merge and any new online course until fixed.**
  - D9: the status line and the monthly minutes are included.
  - D11: the office sends the emergency link (refined below).
  - D12: Zoom spending alert at 30 USD a month; at 40 USD the owner reads the usage report the same day.
- **D10: option A without the per-lesson override column.** Provider kept on each pass, the adapter chosen per pass, `/online/meeting/<lesson>` reserved; the per-lesson room record is left to the later Meeting SDK plan.
- **D13 (new): join and leave times stored from Zoom events are kept 12 months, then deleted** (a scheduled purge in the webhook migration).
- **D14 (new), the Meeting SDK decision of 2026-11-17, recorded:** a second room provider, **Zoom Meeting SDK client view on Pro licences**, will be built **after the online module and the pilot**, selectable per course with a per-lesson emergency switch in the admin; students always use « Rejoindre ». Its own Tier 3 plan comes later; nothing of it is authorized here.
- **Emergency procedure (B6, D11):** the office (the director) hosts on the centre's single Zoom Pro licence, held on the director's Zoom account, and makes the teacher co-host in the meeting; **the teacher never receives the centre's Zoom credentials**. Meeting settings: waiting room on, private chat off, participants told to join as « Prénom + initiale ». One emergency meeting at a time (other concurrent lessons are rescheduled). Not used for children's courses until the consent wording is confirmed. Whether Zoom lets a participant who is not signed in become co-host is UNVERIFIED; the plan gives the alternative ([section 7](../architecture/plans/online-room-reliability.md#7-pilot-safeguard--emergency-procedure-no-code)).
- **Amendment texts approved with D5 and D10/D14, written into the documents on 2026-11-17 with the plan's approval** (Z6 and A3 of the [adapter addendum](../architecture/plans/online-learning.md#provider-adapter-addendum--zoom-video-sdk-ol-r5-proposed); [ADR-008](../architecture/decisions/ADR-008-online-learning-pilot.md#amendment--webhook-gate-and-provider-per-pass-2026-11-17)):
  - Adapter addendum decision A3 ([online-learning.md](../architecture/plans/online-learning.md), Z6 and A3), replacing « The route still answers 404 while the live gate is off, so the Zoom event subscription is created and validated only at R5, and a later gate-off period disables it after about 18 days (re-validate manually when the gate returns). » (Z6) and « (gate still required) » (A3's summary line):
    > The webhook route has its own gate, independent of the live switch: it answers only when its provider is the configured provider, is not the fake provider in Production, supports webhooks, and its credentials and the webhook secret are set and free of paste mistakes; otherwise 404. Removing the webhook secret and redeploying closes it. The challenge and every event are still answered only after the signature, the 5-minute window and the `plainToken` bound are checked, and nothing is written for a challenge.
  - [ADR-008](../architecture/decisions/ADR-008-online-learning-pilot.md), Consequences, replacing « The activation route, the lesson-action routes, the join route and the webhook route are gated; the fake provider is refused in Production. »:
    > The activation route, the lesson-action routes and the join route are behind the live switch; the webhook route is behind its own gate (configured provider, credentials and webhook secret present and free of paste mistakes), independent of the live switch, and is closed by removing the webhook secret; the fake provider is refused in Production on every route.
  - ADR-008, new amendment (D10, D14):
    > The provider is a property of the course. A pass records the provider it was issued for, and the server picks the adapter per pass. Each provider has its own room path, headers, adapter, credentials and webhook route; `/online/meeting/<lesson>` is reserved for the Zoom Meeting SDK room decided on 2026-11-17, to be built after the online module and the pilot. Join evidence and attendance are independent of the provider. A per-lesson room record and the per-lesson emergency switch belong to the Meeting SDK plan.
- **Plan approval (owner's words, verbatim):**
  > Owner approval (Maroine, 2026-11-17 13:15 Casablanca): I approve plan ORR-r2 at exact head fc4d44fe60dc4e7482ad98254a34be1b5433c8d2, after the independent re-review verdict READY FOR FINAL REVIEW, with these binding corrections. The approval covers the plan only — no migration, secret, Zoom setting or Production step is authorised by it.

  The binding corrections and notes are applied in the recording commit on the same branch (docs only), as listed in the plan's [approval record](../architecture/plans/online-room-reliability.md#approval-record): the status route answers whatever the live switch and the gates say (director and admin only, words only); Production credentials are checked only at R-P3; the page retries `online_confirm_pass` on failure; the minutes pairing uses the first `ended` after the join and the last `started` before the leave; the `Content-Length` / 413 question is recorded at W-P6 and in S8; Tier 3 for both pull requests; node unit tests labelled per PR; item n (« [object Object] ») depends on the raise-hand PR. **Wordings confirmed by the owner:** D14 « after the online module and the pilot »; the emergency host is the director, on the centre's licence held on the director's Zoom account; N3 of the review is covered by D14; **the owner accepts the status line's credential row in the reliability PR.**
- ~~**« Retirer » is not a ban (owner note 6, recorded):** a learner removed by the teacher can rejoin with « Rejoindre ».~~ **Replaced by D15 (2026-11-18):** « Retirer » (Zoom's own `removeUser`) blocks that browser for the rest of the lesson (Zoom code 3009); the learner can return only from another device or browser. **Open:** a per-lesson block, to be decided before any children's online course is activated, at the same gate as D4 of [online classroom tools](#online-classroom-tools--approved-2026-11-15) (that plan's stop condition S6), now noting that « Retirer » already blocks the browser for the session.
- **D15 — no automatic removal (Maroine, 2026-11-18, on the S3 stop of the reliability PR): OPTION 1.** Drop the automatic leftover sweep entirely: the platform never calls `removeUser`. Newest connection wins only through the live page (the `eh-room:newer` marker, `online_confirm_pass` and the 10-second check, which passed T-R2, T-R2b and T-R5). A dead device's connection is left for Zoom to drop (about 3 minutes; 181 s measured). The leftovers function goes out of migration 129; the `userKey` fact stays in the toolkit-facts check. Teacher guide (« Guide de la salle »), owner's wording: « Si un apprenant apparaît deux fois, ne le retirez pas : l'ancienne connexion disparaît seule en 3 minutes maximum. « Retirer » bloque cet appareil jusqu'à la fin du cours. » Evidence: the [S3 record](../architecture/plans/online-room-reliability.md#stopped-at-s3-2026-11-17--owner-decision-needed) and [amendment D15](../architecture/plans/online-room-reliability.md#amendment-d15--no-automatic-removal-2026-11-18).
- **D16 — refused webhook writes (Maroine, 2026-11-19, during the webhook PR): « Small refusal table ».** The status line's count of refused writes since the last deploy is kept in `online_webhook_refusals`, one counter row per deployment and reason (`rate_limited`, `unavailable`), written best effort when the webhook route answers 429 or 503, never readable through the API, purged with the evidence after 12 months. A 503 caused by the database being unreachable cannot be counted; the Vercel logs hold those. Recorded in the plan's [webhook PR record](../architecture/plans/online-room-reliability.md#implementation-record--webhook-pr). It authorizes no migration, merge or Production step.
- **Not authorized:** implementation of either pull request before its own task, any migration or migration number, merge of either implementation PR, the webhook secret, any Zoom setting or subscription, the billing change and every Production step; each needs the owner's separate approval.

## Receptionist workflow — RWR-r5 APPROVED, architecture only (2026-11-21)

Plan: [receptionist workflow](../architecture/plans/receptionist-workflow.md), revision **RWR-r5 approved at exact head `824252a359f99ad5d8077754c3504b2aa4eb07f2`** (Tier 3; PR #205; [ADR-019](../architecture/decisions/ADR-019-one-next-action-per-prospect.md) accepted, architecture only; evidence: [audit of 2026-11-21](../architecture/evidence/receptionist-workflow-audit-2026-11-21.md)). RWR-r1 to RWR-r4 were each independently reviewed CHANGES REQUIRED on 2026-11-21; the owner records the re-review of RWR-r5 as READY FOR FINAL REVIEW with four non-blocking notes.

- **Answers:** OD-1 A (exactly one next action per active prospect); OD-2 A (« Réserver sans paiement » holds no seat; ADR-015 kept); **OD-3 B (one set of hours for calling and the desk)**; OD-4 visit 60 minutes, level test 45 minutes; **OD-5 5 days** (default « relancer le »; the brief said 7); OD-6 A (a default owner chosen by the direction); OD-7 A (director only voids receipts); OD-8 A (student merge links, never moves history); OD-9 A (keep RPW-r2); OD-10 A; OD-11 A (qualification implied); OD-12 « Sans inscription »; OD-13 A; OD-14 A; OD-15 keep the brand text, translate everything else; OD-17 A (« En attente » with no relance date after five failed calls); OD-18 B for enrolment actions, A for appointments; OD-19 A (#204 merges first); OD-20 B (« Pas de réponse » saves immediately, no « Annuler »).
- **Owner inputs still to come (gates):** ~~the weekday hours and closed dates before A1 starts~~ (given 2026-11-21, see below); ~~the default owner's account before D1 (D1 must not run without it); **D1 also needs a confirmed Production backup or PITR, a fresh `d1_plan()` dry run whose per-rule and cancelled-test counts the owner approves, and a run outside reception hours** (gates recorded 2026-11-23 at the A1 release)~~ (all four met and D1 run on 2026-11-23, see below); ~~the 2026/2027 programme prices before B2 (OD-16)~~ (replaced 2026-11-26: B2 ships with no prices, see below).
- **OD-3 hours given (2026-11-21), owner's words, verbatim:**

  > same time as before, no need for holidays

  Meaning, as recorded: the one set of hours (OD-3 B) is the `weekly_hours` of the follow-up policy version current today (`crm_security.current_policy_id()`), unchanged; `opening_hours` stays NULL; `date_exceptions` stays `[]` (no closed dates). No new policy version is published for this. The actual values exist only in Production and are read by R0 query Q01; the A1 contract uses whatever Q01 returns and invents none. This satisfies the A1 hours gate; it does not authorize R0, A1 or any other step.
- **Reviewer's notes:** the four non-blocking notes of the re-review of `824252a` are follow-ups for the A1 implementation and do not change the approved design; their text (a–d) is in the plan's [approval record](../architecture/plans/receptionist-workflow.md#approval-record), and the A1 implementation record follows them from there.
- **Plan approval (owner's words, verbatim):**

  > Owner approval (Maroine, 2026-11-21): I APPROVE plan revision RWR-r5 of docs/architecture/plans/receptionist-workflow.md at exact head 824252a359f99ad5d8077754c3504b2aa4eb07f2, following the independent re-review verdict READY FOR FINAL REVIEW on that head.
  >
  > Answers:
  > - OD-1 A; OD-2 A; OD-7 A; OD-8 A; OD-9 A; OD-10 A; OD-11 A; OD-12 « Sans inscription »; OD-13 A; OD-14 A; OD-15 keep the brand text, translate everything else; OD-17 A; OD-18 as recommended (B for enrolment actions, A for appointments); OD-19 A.
  > - OD-3 B: one set of hours for calling and the desk. I will give the weekday hours and closed dates before release A implementation starts; A1 must not start without them.
  > - OD-4: visit 60 minutes, level test 45 minutes.
  > - OD-5: 5 days (not 7).
  > - OD-6 A: a default owner chosen by the direction. I will name the account before data step D1; D1 must not run without it.
  > - OD-16: I will give the 2026/2027 programme prices before release B2.
  > - OD-20 B, as I gave it earlier today: « Pas de réponse » saves immediately, no « Annuler », a mistake is corrected as a new exchange.
  >
  > The reviewer's four non-blocking notes on 824252a are recorded as follow-ups for the A1 implementation; they do not change the approved design.
  >
  > Record this verbatim in the plan's approval record and in docs/ai/OWNER_DECISIONS.md, update OD-5's value in the plan, and set ADR-019 to accepted. This approves the architecture only. It does not authorize implementation, migration numbers, the R0 Production queries, any data step, merge or release; each needs my separate approval. Docs-only commit to the same branch: commit, push, confirm CI is scheduled, hand off with the new head SHA. Do not merge.

- **Not authorized at the architecture approval (2026-11-21):** implementation, migration numbers, the R0 Production queries, any data step (D1, D3–D7), merge or release; each needs the owner's separate approval.
- **PR A1 release — APPROVED and DONE (2026-11-23).** Done: 136 applied 10:36:15–17 UTC, merge `25e91e6`, deployed 10:38:39 UTC ([release record](../architecture/plans/receptionist-workflow.md#release-record-pr-a1--2026-11-23)).
  - **Release approval, owner's words, verbatim:**

    > You are the release operator (AGENTS.md, docs/ai/templates/PRODUCTION_ROLLOUT.md). Tier 3 Production operation.
    >
    > Owner release approval (Maroine, 2026-11-23): I approve releasing PR #208 (RWR-r5 PR A1) at exact head 7a0bc410d968a10fdd2778c9844002085e7d802b. The independent re-review verdict on that head is READY FOR FINAL REVIEW; Verify run 45147613788 is green on tested merge 505c85d.
    >
    > Scope:
    > - Apply supabase/migrations/136_crm_one_next_action.sql to Production, migration first, through the guarded wrapper pattern of plan §10 (md5 preconditions, DRYRUN_OK rehearsal, then commit).
    > - Then squash-merge PR #208 at that exact head and verify Vercel Production READY on the merged commit.
    > - I accept the short window between the two in which the old drawer's history list may fail (the 3-argument crm_get_timeline is dropped). Old command wrappers remain callable by design (plan §4.2).
    > Window: now, during opening hours. I accept the 10–15 minute disruption; I will tell the receptionist before "go". No Production write before my "go".
    >
    > Before any mutation:
    > - confirm head, base and main;
    > - confirm the Production migration ledger is exactly 001–135 (stop if any of #204's 131–135 is missing or differs);
    > - confirm the deployed source and the recovery plan (prior function bodies from the migration's rollback file).
    > Prepare the concrete checklist and show it to me, then wait for my "go" before the first Production write.
    >
    > After release:
    > - run Production acceptance with bounded, reversible probes, no customer data in reports;
    > - check roles: receptionist, director and teacher, plus the director-only functions;
    > - check one prospect through exchange, « Changer », calendar and the Settings « Horaires du centre » card, read-only where possible;
    > - check Meta intake still works, and look at runtime errors.
    > Stop and report on any mismatch.
    >
    > Not authorized: D1 or any data step, M-A2, changing the follow-up policy or hours, any other migration or PR. Hand off with the merge SHA, the deployed SHA, the ledger state and acceptance results; documentation closeout is a separate change.

  - **« go », owner's words, verbatim** (given after the checklist listed the missing rollback file and the missing backup as points to accept):

    > Go

  - **The two risks, owner's words (closeout review, 2026-11-23), verbatim:**

    > Before « go » I was told the PR has no rollback file and no Production backup exists, and I accepted both.
- **Data step D1 — APPROVED and DONE (2026-11-23).** Done: `d1_apply` committed 11:39:41 UTC with exactly the approved counts (a 19 prospects / 45 actions, 26 cancelled; b 0; c 18; d 0; tests cancelled 0; open actions 186 → 178); journal 99 rows (37 / 26 / 36: each of the 18 created actions is journalled twice by design); Q04, Q05, Q07 and Q29 = 0; a full backup verified by a restore before the write, kept by the owner outside the repository ([D1 record](../architecture/plans/receptionist-workflow.md#release-record-data-step-d1--2026-11-23)). `d1_revert` was available until M-A2, which dropped it on 2026-11-24. **Next (at the time): A2** — done 2026-11-24 ([A2 release record](../architecture/plans/receptionist-workflow.md#release-record-pr-a2--2026-11-24)).
  - **Gates, as the owner recorded them:** the default owner set in Settings at 11:07 UTC (« Reception EH », a receptionist account); A1 released; the backup, the fresh `d1_plan()` counts and the time window as in the approvals below.
  - **Preparation approval, owner's words, verbatim excerpt** (the full text is in the [D1 record](../architecture/plans/receptionist-workflow.md#release-record-data-step-d1--2026-11-23); the backup folder's path is left out of this public repository):

    > Owner approval (Maroine, 2026-11-23): prepare data step D1 of plan RWR-r5 (docs/architecture/plans/receptionist-workflow.md §10). Tier 3 Production operation.
    >
    > […]
    >
    > Not authorized: M-A2, any migration, any change to hours or the follow-up policy, merge or other PRs. Documentation of D1 is a separate change afterwards.

  - **Counts approval and « go », owner's words, verbatim excerpt** (full text in the [D1 record](../architecture/plans/receptionist-workflow.md#release-record-data-step-d1--2026-11-23)):

    > Owner approval (Maroine, 2026-11-23): I approve D1 with exactly these counts: a 19 (19 prospects / 45 actions, 26 cancelled), b 0, c 18, d 0, tests cancelled 0, open actions 186 → 178. go — run now, before reception opens at 15:00.
    >
    > […]
    >
    > Stop and roll back on any mismatch. Must finish before 15:00 centre time; if not, stop safely and tell me. Not authorized: M-A2, any migration, hours or policy changes, d1_revert unless I ask. Report the results, then stop; documentation of D1 is a separate change.

  - **Not authorized:** M-A2 and A2's implementation, any migration, hours or follow-up policy changes, `d1_revert` unless the owner asks; each needs a separate approval.
- **PR A2 release (M-A2, migration 137) — APPROVED and DONE (2026-11-24).** Done: PR #214 squash-merged at approved head `9d67598` as `0bb8f27` at 15:51:54 UTC and deployed (GitHub `Production` deployment `8033071523` `success` 15:53:13 UTC); 137 applied 15:54:10–12 UTC; acceptance clean ([A2 release record](../architecture/plans/receptionist-workflow.md#release-record-pr-a2--2026-11-24)). **Release A (A1, D1, A2) is complete and enforced in the database.** The owner accepted that `d1_revert` disappears with 137; undoing 137 (restore file plus ledger row 137) needs the owner's separate approval and does not bring D1 back.
  - **Release approval and window, owner's words, verbatim excerpt** (full text in the [A2 release record](../architecture/plans/receptionist-workflow.md#release-record-pr-a2--2026-11-24)):

    > Owner release approval (Maroine, 2026-11-24): I approve releasing PR #214 (RWR-r5 PR A2) at exact head 9d67598227e628c571bd8fa2544a753e6c158085. The independent review verdict on that head is READY FOR FINAL REVIEW; Verify run 45419634414 is green (attempt 2; attempt 1 was a registry outage). I confirm the D1 results are fine and I accept that d1_revert disappears with 137.
    >
    > Window: do it now
    >
    > […]
    >
    > Not authorized: any other migration or data step, changing hours or policy, the 24-table hardening. Hand off with the merge SHA, deployed SHA, ledger, acceptance results and recovery notes; documentation is a separate change.

  - **« go », owner's words, verbatim:**

    > Go

  - **Next (at the time):** B1 and C1 (they can run in parallel), then B2 (needs the 2026/2027 programme prices, OD-16), C2 and data steps D3–D7; each needs the owner's separate approval. C1 released 2026-11-26 ([C1 release record](../architecture/plans/receptionist-workflow.md#release-record-pr-c1--2026-11-26)).
  - **Not authorized:** any other migration or data step, hours or follow-up policy changes, the hardening of the 24 public tables that grant `DELETE` and `TRUNCATE` to `anon` and `authenticated` (a separate PR, not started).
- **PR C1 release (desk payments, migration 138) — APPROVED and DONE (2026-11-26).** Done:
  - 138 applied first, 2026-11-26 07:56:49–57 UTC, after a Production dry run `DRYRUN_OK`; ledger 001–138, row 138 MD5 `2037fff7208ad000d9c8c78802d2bf6e`;
  - PR #216 squash-merged at approved head `05bc708` as `a7f63c4` at 07:57:23 UTC and deployed (GitHub `Production` deployment `8079623554` `success` at 07:59:00 UTC); the old build ran on 138 for about 2 minutes;
  - two backups, each verified by a restore and kept by the owner outside the repository; the second was taken just before the write;
  - acceptance clean ([C1 release record](../architecture/plans/receptionist-workflow.md#release-record-pr-c1--2026-11-26)).

  Undoing 138 needs the owner's separate approval, and since B1 only after B1's restore: redeploy `495f7df` first, export any reservation rows, then the restore file and ledger row 138.
  - **Release approval, owner's words, verbatim excerpt** (full text in the [C1 release record](../architecture/plans/receptionist-workflow.md#release-record-pr-c1--2026-11-26); folder paths left out there, marked […]):

    > Owner release approval (Maroine, 2026-11-25): I approve releasing PR #216 (RWR-r5 PR C1 — payments, migration 138_desk_payments.sql) at exact head 05bc70874fcd00865cd4df2338ea3d370d9c0bf3. The independent re-review verdict on that head is READY FOR FINAL REVIEW; Verify run 45662379174 is green on the first attempt.
    >
    > Window: now
    >
    > […]
    >
    > Not authorized: B1 (#217), any other migration or data step, the 24-table hardening. Hand off with the merge SHA, deployed SHA, ledger, acceptance results and recovery notes (kit outside the repo); documentation is a separate change.

  - **« go », owner's words, verbatim:**

    > Go

  - **Follow-ups (not started):**
    - the reviewer's two notes: the action dialog's result card shows the date twice; « payment ends it » is not tested directly on a moved « Encaisser l'acompte » action;
    - the 24-table hardening;
    - a guard for test scripts that reset the shared local stack.
  - **Next (at the time):** B1 (#217), rebased onto C1 as migration 139; then B2 (needs the 2026/2027 programme prices, OD-16), C2 and data steps D3–D7. Each needs the owner's separate approval. B1 released 2026-11-26 ([B1 release record](../architecture/plans/receptionist-workflow.md#release-record-pr-b1--2026-11-26)).
  - **Not authorized:** B1, any other migration or data step, the 24-table hardening; each needs a separate approval.
- **PR B1 release (people, migration 139) — APPROVED and DONE (2026-11-26).** Done:
  - 139 applied first, 2026-11-26 11:22:30–32 UTC, after a Production dry run `DRYRUN_OK`; ledger 001–139, row 139 MD5 `1f22f6b1782569c9a76e98b9e49d86b9`;
  - PR #217 squash-merged at approved head `d22a50b` as `15909d6` at 11:22:49 UTC and deployed (GitHub `Production` deployment `8083842940` `success` at 11:24:24 UTC); the old build ran on 139 for about 2 minutes;
  - one backup, verified by a restore and kept by the owner outside the repository;
  - acceptance clean after a first probe attempt stopped at setup with nothing persisted ([B1 release record](../architecture/plans/receptionist-workflow.md#release-record-pr-b1--2026-11-26)).

  Undoing 139 needs the owner's separate approval for each step, in this order: redeploy `19615b7`; unmerge any merged student and run `d3_revert` if D3 ever ran; the restore file with plain `psql -f`; ledger row 139; only then C1's restore. Data steps D3 and D5 are shipped and not run; 215 student phones keep their old stored form until edited or D3.
  - **Release approval, owner's words, verbatim excerpt** (full text in the [B1 release record](../architecture/plans/receptionist-workflow.md#release-record-pr-b1--2026-11-26); folder paths left out there, marked […]):

    > Owner release approval (Maroine, 2026-11-26): I approve releasing PR #217 (RWR-r5 PR B1 — people, migration 139_people_identity.sql) at exact head d22a50b0d2923e0a10c70a48dc0cea8bbf3a3ffe. The independent re-review verdict on that head is READY FOR FINAL REVIEW; Verify run 45802217196 is green on the first attempt.
    >
    > Window: now, before reception opens at 15:00.
    >
    > […]
    >
    > Not authorized: D3, D5 or any data step, any other migration, the hardening. Hand off with the merge SHA, deployed SHA, ledger, acceptance results and recovery notes (B1's restore must run before C1's); documentation is a separate change.

  - **« go », owner's words, verbatim:**

    > Go

  - **Follow-ups (not started):**
    - the reviewer's notes: the « upgraded to current 138 » label in `scripts/test-crm-h3-upgrade-103-current.sql` (outside docs-only scope) and the out-of-date sentence in the header of `scripts/rollback/139_people_identity_restore.sql`;
    - revoke `crm_create_manual_lead` now that the B1 build is deployed (deviation 3);
    - C1's two reviewer notes;
    - the 24-table hardening;
    - a guard for test scripts that reset the shared local stack.
  - **Next (at the time):** data steps D3 and D5 (each with its counts), B2 (needs the 2026/2027 programme prices, OD-16), C2, data steps D4, D6 and D7, the 24-table hardening and the local-stack guard. Each needs the owner's separate approval. D3 and D5 ran on 2026-11-26 and OD-16 was replaced (below).
  - **Not authorized:** D3, D5 or any data step, any other migration, the 24-table hardening; each needs a separate approval.
- **Batched record of 2026-11-26 (hotfix #220, data steps D3 and D5) — APPROVED and DONE.** Full records in the plan: [hotfix #220](../architecture/plans/receptionist-workflow.md#release-record-hotfix-pr-220--2026-11-26), [D3](../architecture/plans/receptionist-workflow.md#release-record-data-step-d3--2026-11-26), [D5](../architecture/plans/receptionist-workflow.md#release-record-data-step-d5--2026-11-26).
  - **Hotfix PR #220 (receipt void button):** C1 had broken the director's « Annuler ce paiement » from 07:59 UTC (`.finally()` on the Supabase `rpc` builder). Fixed with `try`/`finally` and a regression check; independent review READY; merged on the owner's explicit « merge #220 » as `b730234` (12:48:30 UTC); GitHub `Production` deployment `8085664333` `success` (12:49:51 UTC). The director then voided the test receipts EH-2026-00459, 00460 and 00461 through the app with the reason « Test (audit CRM 21/11) »; numbering unchanged (counter EH 470).
  - **D3 (phones) — counts approved, verbatim (12:02 UTC):**

    > Approve counts

    **« go », verbatim (12:03 UTC):**

    > Go

    The batched D3+D6+D7 approval that followed (12:11 UTC) stopped that run before any write; **the owner's decision, verbatim (12:14 UTC):**

    > Owner decision (Maroine, 2026-11-26): run D3 alone today with the counts I approved at 12:02 (229 changes). go — now, in the 12:30–15:00 window, before reception opens. Re-run the write check first; if anything changed since the 12:04 backup, take a new verified backup before applying. Then the post-checks and report. D6's functions will ship inside PR B2 (migration 140); D7 goes with C2. Don't build anything yourself.

    Done: a new verified backup (CRM commands had run after the 12:04 one); dry run `DRYRUN_OK`; **applied 12:35:16–12:36:18 UTC, 229 changes** (students 216, contacts 13); post-checks clean. 11 unreadable numbers left for manual correction. Undoing D3 needs the owner's approval for each step: `d3_revert()`, then the companion script for 12 contact fields; the 2 lower-cased e-mails only from the backup.
  - **D5 (student merges) — pairs approved, verbatim (12:58 UTC; 2 pairs approved by the owner, from the list shown in the chat, no names or ids recorded here):**

    > Approve pairs 1 and 2

    **« go », verbatim (13:05 UTC):**

    > Go

    Done: a fresh verified backup; dry run `DRYRUN_OK`; **applied 13:14:35–13:15:36 UTC**; post-checks clean (merged files hidden from search, payments refused on them, kept files show both histories, one action per active prospect). Undo: `unmerge_student` per pair, with the owner's approval. 1 further pair waits until its enrollment is ended.
- **OD-16 replaced (2026-11-26):** B2 ships with no programme prices. The director fills them in the catalogue later; amounts are typed by hand until then. The 2026/2027 prices are no longer a gate for B2.
- **D6 and D7 placement (2026-11-26):** D6's functions ship inside PR B2 (migration 140); D7 goes with C2, which adds `groups.class_days`.
- **C2 implementation approved (2026-11-26):** PR C2 (§6.2–6.5, item 25 leftovers, mobile acceptance at 375 px) with OD-9 = A and OD-12 « Sans inscription », as migration 141 with a rollback file and the D7 functions shipped but not run. Recorded verbatim in the plan's [C2 implementation record](../architecture/plans/receptionist-workflow.md#implementation-record-pr-c2-m-c1-academic-part-migration-141). Not authorized: Production, data steps (D7), merge, release.
- **Batched records (2026-11-26):** from now on, release and data-step records are batched in one documentation PR instead of one docs PR each.
- **Follow-ups (not started; each needs its own approval):**
  - a browser test that clicks « Annuler ce paiement »;
  - the « upgraded to current 138 » label in `scripts/test-crm-h3-upgrade-103-current.sql`;
  - the out-of-date sentence in the header of `scripts/rollback/139_people_identity_restore.sql`;
  - the date shown twice on the action result card;
  - the payment-after-move test case;
  - the 24-table hardening;
  - the local-stack reset guard;
  - the unwired `test-crm-phase3-concurrency.py` and `test-crm-phase7-concurrency.py`;
  - `crm_get_today` on malformed legacy times;
  - revoke `crm_create_manual_lead` (deviation 3);
  - desk work: the 11 unreadable phones left by D3 and the 3 desk follow-ups after D5 (counts only).
- **Follow-ups PR — APPROVED (Maroine, 2026-11-26), IMPLEMENTED ON A PULL REQUEST; RELEASED 2026-11-27 (PR #224, merge `0556eb1`, migration 142; see below).** One Tier 3 PR from fresh `origin/main`, migration 142 (after C2's 141; C2 merged first, so 142 kept its number), with the standing checklist. It covers the first ten follow-ups above, plus two B2 items: the conversion programme fallback and the catalogue `service_role` revoke. The approval verbatim and the decision for each table are in the plan's [follow-ups record](../architecture/plans/receptionist-workflow.md#implementation-record-follow-ups-pr-migration-142). **Not authorized:** Production, merge, release. The desk work stays with the desk.
- **B2 release (2026-11-26):** « Go » (16:31 UTC). Released as PR #222, merge `51ff79c`, migration 140 ([B2 record](../architecture/plans/receptionist-workflow.md#release-record-pr-b2--2026-11-26)).
- **D6 (2026-11-26):** EH-2026-00423 voided first by the director; the online group « TEST R4 » left out of D6 and closed by hand by the owner; « approve D6 and go ». 3 test learner files archived ([D6 record](../architecture/plans/receptionist-workflow.md#release-record-data-step-d6--2026-11-26)).
- **C2 release (2026-11-27), verbatim:**

    > Approved: verified backup, the read-only pre-check, migration 141, merge #223 and the app deploy. Then D7 Part 1 read-only only, and stop for my approval of the list.

  Released as PR #223, merge `cac9949`, migration 141 ([C2 record](../architecture/plans/receptionist-workflow.md#release-record-pr-c2--2026-11-27)).
- **D7 (2026-11-27), verbatim:** « approve D7 ». 8 groups received their class days ([D7 record](../architecture/plans/receptionist-workflow.md#release-record-data-step-d7--2026-11-27)).
- **D4 (2026-11-27):** « annuel » answers go to « Programme annuel »; « Formation entreprise » stays unmapped. Approved verbatim with the counts (440 changes) and mapping hash `64770f70997592c7e5a885097de1117a` ([D4 record](../architecture/plans/receptionist-workflow.md#release-record-data-step-d4--2026-11-27)).
- **Follow-ups release (2026-11-27), verbatim:**

    > Approved: fresh verified backup, migration 142, merge #224 and the app deploy.

  Released as PR #224, merge `0556eb1`, migration 142 ([follow-ups record](../architecture/plans/receptionist-workflow.md#release-record-follow-ups-pr-migration-142--2026-11-27)). `service_role` keeps its table privileges by design (server-only key).
- **Time zone — PARKED (2026-11-27):** Production's time-zone data puts Africa/Casablanca at UTC+1 while the centre clock is fixed at UTC+0. Only the marketing cohort and the Meta report day can move a prospect arriving between 23:00 and 24:00 UTC to the next day; reception's lists, tasks and calendar are not affected. Recorded as a known item; a later fix is optional ([closing record](../architecture/plans/receptionist-workflow.md#closing-record--2026-11-27)).
- **Status: the receptionist workflow plan (RWR-r5) is COMPLETED (2026-11-27).** Every PR and data step is released and verified; ledger 001–142. Desk work stays with the desk ([closing record](../architecture/plans/receptionist-workflow.md#closing-record--2026-11-27)).

## CRM prospect ownership — CPO-r2 APPROVED FOR IMPLEMENTATION (2026-11-27)

Plan: [CRM prospect ownership](../architecture/plans/crm-prospect-ownership.md), revision **CPO-r2 approved at exact head `15fad9951beec938f12650cd7bdb0524cedc2d53`** (owner, in chat, 2026-11-27: « Approved as recommended. Start the single PR. »; PR #226). One client-only PR, Tier 2, no migration. The approval authorises implementing that PR and its handoff; merge, deployment, the three steps below and every follow-up each need their own approval ([approval record](../architecture/plans/crm-prospect-ownership.md#approval-record)).

- **Scope instructions (2026-11-27):** everything in one client-only PR; « the first exchange takes the prospect » dropped from this round; anything that needs a migration becomes a follow-up and does not block the PR; implementation follows approval without another planning round.
- **OD-6 reversed (A → B):** new Meta and website prospects arrive with nobody (« À prendre »). No code: the director clears « Responsable par défaut » in « Paramètres » (step S1, not yet done). The back-fill half of OD-6 was never run.
- **Answers:** Q1 A (« Tâches » opens on « Mes prospects »; this replaces « opens on Moi + non attribué »); Q2 A (a visible « Je m'en occupe » on prospects nobody has, only; this narrows RCC-r1 rule 10); Q3 A (one « Responsable » shown, the action's holder only when different; the owner filter leaves Tâches); Q4 A (Opportunités: « Tous », « Mes prospects », « À prendre », « Clôturés »; « Arrivés aujourd'hui », « Tests de niveau », « Sans réponse » in « Filtres »; « À traiter », « Suivi aujourd'hui », « Qualifiés » removed from the screen, kept on the server); Q5 A (the « WhatsApp » button in the Tâches and Opportunités lists is a follow-up with a migration).
- **WhatsApp:** the number in the prospect panel header becomes a link; « Tél. » stays text; no link without a valid number. This changes the RCC-B1 plain-text header for WhatsApp only.
- **Shared login (Q6, the owner's own answer):** the shared login is a company address belonging to neither partner (role Admin, not the director). It is not renamed and stays « English Hills Admin » as a spare login. Both partners move to their own existing accounts; the owner changes their roles himself in « Paramètres ». The active prospects on the shared account (18, owner's figure) are handed over by hand later.
- **Staff names (step N1, not yet approved to run):** a one-time data step for exactly two accounts (the director account, and one partner account that carries a test name); one unused reception account stays unnamed. Dry run and « approve N1 » still required.
- **Follow-ups listed, none approved:** F1 WhatsApp button in the lists (migration); F2 the first exchange takes the prospect (migration); F3 a one-list « À prendre » view in Opportunités; F4 sharing out existing prospects with no responsable; F5 « Mon compte » for directors and administrators.
- **Additions after the approval (owner, 2026-11-27, same PR):** ten display-only clean-ups (programme once, French labels for raw form fields, the form's programme when the prospect has none, a normal-size contact line, one row of panel buttons with « Modifier la fiche » and « Ajouter un enfant » in « Autres actions », one history line for an arrival, the level-test explanation only with a test, clearer « Changer » wording, no « Apprenant à préciser » when the contact is the learner, the page name « Opportunités »); the six quick call-result buttons unchanged. Conditions before the handoff: every CRM suite run and reported, tests for « Je m'en occupe » (success and a colleague first), the Tâches tabs and the WhatsApp link, a preview link with a French checklist, a 390 px check, and **no database function, migration or command changed**. Follow-ups written down, not built: F9 « Rendez-vous passés sans résultat » at the top of Tâches; F10 hiding « TEST » prospects from lists and counts; F11 the attempt count and next try instead of a bare « En retard »; F12 « Clôturer : injoignable » on the row. F6–F8 are what the clean-ups could not do without a migration. See the plan's [additions](../architecture/plans/crm-prospect-ownership.md#additions-after-approval-owner-2026-11-27).
- **Several children (question answered from the code, 2026-11-27):** one « Inscrire et encaisser » and one receipt per child; no payment covers several learners; « Fratrie » is a discount reason entered by hand. Help guide scenario C8 describes the family case. Open for the owner: how a cousin should be entered, and a test taken on the spot (the platform only offers hours to come).

## Anonymous role privileges — APPROVED AND RELEASED (2026-11-28)

- **Approved (Maroine, 2026-11-28; Tier 3):** migration 143 removes every table, view and sequence privilege of `anon` in schema `public`, closes `get_referral_breakdown()` to `PUBLIC` and `anon`, and changes the default privileges so a new table or sequence grants nothing to `anon`. A permanent test fails in CI if `anon` can ever execute `get_my_role()`. The read-only Production comparison ran first and found no difference from the reviewed list. Approval verbatim and record: [plan](../architecture/plans/anon-privileges.md#approval-record).
- **Release approved (Maroine, 2026-11-28):** « Approve release », on the request that listed the reviewer verdict (READY FOR FINAL REVIEW), the green Verify run, the backup (privilege snapshot and full manual dump) and the Production steps in order. Released the same day: migration 143 at 20:08 UTC, PR #232 merged as `ff8fb55` and deployed ([release record](../architecture/plans/anon-privileges.md#release-record--2026-11-28)). The owner or the director still confirms a sign-in and the finance page's referral breakdown on screen.
- **Kept on purpose:** `business_date`, `centre_utc_offset` and `centre_school_year` stay callable by `anon` (migration 125); `service_role` and `authenticated` are unchanged.

## SaaS work queue — decisions (2026-11-28)

Brief: [SaaS decisions brief](../saas-decisions-brief.md) (owner, 2026-11-28, saved verbatim); measurements: [SaaS readiness audit](../saas-audit.md); tracking: [coordinator ledger](SAAS_LEDGER.md). Recorded from the owner's messages to the coordinator session on 2026-11-28 (Maroine). **A decision recorded here is not implemented behaviour;** [CURRENT_STATE](CURRENT_STATE.md) and the plan's own records hold what is implemented, merged or released.

- **Direction:** one separate database per center, same code, one repository, Morocco only; version 1 sells the Essentiel modules. Order of work and the keep / switch off / remove list are in the brief.
- **Item 2 — remove four unused features entirely:** Premium leftovers (the five `premium_*` tables, their policies, triggers and functions, the Premium columns), payroll (the `teachers` table and directory stay), learning-style assessments, leave requests. Portfolios, dismissal and authorized adults stay. Two releases: (A) application and code with no database change; (B) database after a verified backup.
- **`plan_type` (owner, verbatim):** « my 2026-10-08 decision stands for financial records. Do not write to settled charges or issued receipts. Remove Premium everywhere else. The plan may propose dropping plan_type from charges, receipts and charge_balances only if it proves no guarded row is written and nothing changes; otherwise the column stays, unused. » This keeps Q1 of the [Premium retirement decisions](#premium-retirement--decisions-2026-10-08-and-release-a-approvals) and narrows Q2 option A to the financial records.
- **Permanent deletion (owner, verbatim):** « Permanent deletion of payroll, leave requests and learning-style assessments is approved. Export first only if any rows exist at release time. »
- **Teacher pay columns:** kept for now; the plan gives a recommendation. **Scheduled (Maroine, 2026-11-28):** removing the hourly rate, monthly salary and IBAN fields is the next small step after Release B. Direction only: it needs its own plan, review and release approval. **Item 2b plan — APPROVED, ARCHITECTURE ONLY (Maroine, 2026-11-30):** [Removing the teacher pay fields](../architecture/plans/teacher-pay-fields-removal.md#approval-record), revision TPF-r1 at head `1ecbaecaab000830fb7f577290dc3737e3753848`, after the independent review's READY FOR FINAL REVIEW on that head (the review ran on Opus 5.5, not Fable 5.2 as the standing rule says; the owner was offered a re-review on Fable and chose to approve). Owner's words, as the coordinator recorded them: « Approve as recommended », to the question « Approve the teacher pay fields plan as recommended (D1–D6), with the review notes bound in? ». Answers: D1 delete the existing values with no export file; D2 private copies in the private kit folder, owner only, until the 2026/2027 school-year closure; D3 nothing outside the platform expects IBANs stored here, the field is removed; D4 one pull request, one release; D5 rehearse migration 145 on the private restored copy; D6 leave the old bytes in the stored records. The review's notes are bound into the implementation (plan approval record). Not approved: the merge of PR #243, the implementation's review and merge, and every release step (pre-checks, backup, migration 145). *(State at 2026-11-30; the release is the next bullet.)*
- **Item 2b — released (2026-12-02), with two owner deviations from plan TPF-r1.** The owner's words, as the coordinator recorded them in the [ledger](SAAS_LEDGER.md): « Yes, all three » (2026-11-30: three test-script edits outside the plan's allowed paths, two of them online upgrade tests); « Approve pre-checks » (2026-12-02, step T2); **« skip it » (2026-12-02), to his own question « do we need the backup? or can we skip it », after being told what the backup protects and with the coordinator's recommendation to keep it: step T3 was not run, so this release has no dump, no restore proof and no rehearsal on a restored copy (D5 = A was not carried out); the latest proved full backup is the kit of 2026-11-30 and the one hourly rate removed by 145 exists only in dumps up to that date;** « Approve 145 + merge » (2026-12-02, steps T5 and T6, with the skipped T3 restated to him first); « can you test that by yourself », then « Yes, save one » (2026-12-05: the coordinator ran the director-side on-screen check in the owner's open session and saved one test teacher record unchanged); **« skip the receptionist test » (2026-12-05): the reception-account part of the T6 on-screen check is waived.** Both deviations are this release's only; they change no standing rule: a full dump proved through `restore_all.sh` remains the rule for the next database release unless the owner decides otherwise then. [Release record](../architecture/plans/teacher-pay-fields-removal.md#release-record-t2t6--2026-12-02).
- **Permissions:** Release A keeps the three capabilities (`manage_payroll`, `view_leave_requests`, `decide_leave_requests`) until Release B. (Removed from both lists by Release B on 2026-11-30.)
- **Backup:** a full manual dump proved by a private restore, as for migration 143. Since 2026-11-30 the restore goes through the kit's `restore_all.sh` and the proof compares privileges too ([recipe](WORKFLOWS.md#production-backup-and-restore-proof)); this is a finding of the release, not a new owner decision.
- **Reviews:** for Tier 3 the owner launches the independent reviewer, as [AGENTS](../../AGENTS.md) says; the coordinator prepares the exact review request each time.
- **Online test window:** none scheduled yet (2026-11-28).
- **Roadmap (Maroine, 2026-11-28):** the SaaS queue is owner-directed work. Director CRM & Growth Intelligence **is paused until the SaaS removals are done** (the owner's answer: « Paused for now », to the question whether it runs alongside or is paused until the removals are done).
- **Item 2 plan — APPROVED, ARCHITECTURE ONLY (Maroine, 2026-11-28):** [Removing four unused features](../architecture/plans/unused-features-removal.md), revision UFR-r1 at head `16cd5cea185ad5ee8523797a18eac14fae223407`, after the independent review's READY FOR FINAL REVIEW on that head. Owner's words: « Approve as recommended ». Answers: D1 drop `plan_type` from charges, receipts and `charge_balances`; D2 rehearse migration 144 on the private restored copy; D3 Batch E release E-3 withdrawn; D4 past activity-log rows kept; D5 dump and exports kept until the 2026/2027 school-year closure, private, access limited to the owner. The reviewer's three notes are bound into Release B (plan approval record).
- **Item 2 — released (2026-11-29 and 2026-11-30).** The owner's approvals, in the words the coordinator recorded in the [ledger](SAAS_LEDGER.md): Release A merge « Merge #236 » (2026-11-29); for Release B on 2026-11-30, each step on its own: « Approve pre-checks » (B2), « Approve the backup » (B3 and the rehearsal B4), « Prepare the wrapper » (the Premium student step runs through a CLI wrapper instead of the reviewed psql script; preparation and rehearsal only), « Approve B6 » (the student step), « Approve 144 + merge » (B8 and B9). After the release, on screen: « All fine ». Evidence and deviations: [Release B release record](../architecture/plans/unused-features-removal.md#release-b-release-record--2026-11-30); state: [CURRENT_STATE](CURRENT_STATE.md#removing-four-unused-features-ufr-r1--released-2026-11-29-and-2026-11-30-migration-144).
- **Item 3(a) plan — APPROVED, ARCHITECTURE ONLY (Maroine, 2026-12-05):** [Module on/off switches](../architecture/plans/module-switches.md#approval-record), revision MSW-r2 at head `3daca56fa6eed3a4198229bccf2a54d5cc5a2c16`, after the independent re-review's READY FOR FINAL REVIEW on that head (one CHANGES REQUIRED round before it, at `b2feec387fbe85d759523bdabca8bfbd9baa6e9b`). Owner's words, as the coordinator recorded them: « Approve as recommended », after being shown the eleven decisions with the recommended answer for each. Answers D1–D11 = A: D1 « off » closes screens and doors, the database rules of a module unchanged in this step (stated limit: a signed-in staff member with technical skill could still call an off module's database functions by hand; hardening before a module is sold as a paid add-on); D2 eight independent switches; D3 portfolios are a switch, on at English Hills; D4 « CRM off » is the prospect side only; D5 no teacher sign-in when teacher accounts are off; D6 the director changes a switch, within what the supplier made available; D7 every switch on at English Hills on release day; D8 no switch for online in this step; D9 reception's home is the dashboard when the CRM is off; D10 a full dump proved through `restore_all.sh` before migration 146 (noted to him: release 145 went without a backup); D11 the help guide unchanged in this step. Not approved: the merge of PR #253, the implementation's review and merge, the read-only counts, the backup, migration 146, and turning any switch off.
- **Each still needs the owner's separate explicit approval:** every merge, every Production release, backup and data step, and the two clean-up data steps listed in the brief (listed only, not approved).

## Deferred backlog after RCC-r1

Preserved, none approved or scheduled. Each needs its own architecture and owner approval.

- **D6** — universal ordinary communication follow-up consolidation across every task-creation path.
- ~~Browser Casablanca timezone reliability (`casablancaInstant` uses browser tz data).~~ Addressed by Batch H (H7, [ADR-014](../architecture/decisions/ADR-014-one-centre-clock.md)); released 2026-10-30.
- Director correction tool for wrongly linked learners.
- Nouvelle pré-inscription duplicate-risk behavior (no D8).
- Possible sidebar icon-rail / intermediate sidebar, as a future UI Foundation outcome.

## Other roadmap decisions

**Next major product outcome (owner roadmap, 2026-10-08): Director CRM & Growth Intelligence.** Paused on 2026-11-28 until the SaaS removals are done; see [SaaS work queue](#saas-work-queue--decisions-2026-11-28). H3/H4 are not activated and are not moved ahead of this roadmap unless separately authorized.

| Item | State | Note |
| --- | --- | --- |
| Outcome 5 / online learning | **MERGED / DEPLOYED WITH THE LIVE SWITCH OFF / NOT ACTIVATED (2026-10-21); PROVIDER CHOSEN: ZOOM VIDEO SDK (2026-10-22); ADAPTER ADDENDUM OL-r6 APPROVED (2026-10-22, architecture only); ZOOM ADAPTER MERGED / DEPLOYED WITH THE LIVE SWITCH OFF (2026-10-23); T-P4 ACCEPTED AS A GAP, T-P5 DEFERRED (2026-10-23); R3 DONE AND PRODUCTION REDEPLOYED WITH THE ZOOM VARIABLES, SWITCH OFF (2026-10-23)** | **2026-10-23:** PR #148 (Zoom adapter, migration 118) released R0′–R2′ (merge `43be8fa0…`, switch off; at R2′ no Zoom key or Vercel variable was set); the owner accepted the T-P4 gap and deferred T-P5 (verbatim above); R3 done the same day (the three Zoom variables, Production only, Sensitive; live switch and webhook secret unset) and Production redeployed at about 15:00 UTC, so the variables are in effect; R4 Phase A done; R4 phases B–D and R5–R8 each still need separate approval. Plan revision OL-r4 at head `4545cc8…` approved 2026-10-18; implemented against the fake adapter (PR #145, migration 117), independently reviewed READY FOR FINAL REVIEW on `0f6a35f3…`, released R0–R2 on 2026-10-21 (merge `63e0cf9…`, both online variables unset). Q12 revised on 2026-10-22: Zoom Video SDK, T-P5 as acceptance on Zoom, Daily fallback. (As of 2026-10-22:) the adapter addendum OL-r6 (A1–A7) is approved at head `4dbdd526…`; Step 2 starts after PR #147 merges; a Zoom account, any secret, any Vercel variable, the live switch, merge and R3–R8 each still need separate approval. See [Online learning — unparked for architecture](#online-learning--unparked-for-architecture-2026-10-17); [CURRENT_STATE](CURRENT_STATE.md#online-learning-zoom-adapter-r0r2-production-closeout--2026-10-23) holds the evidence. |
| H3/H4 Meta lifecycle work | Separate; **not activated; not ahead of Director CRM & Growth Intelligence unless separately authorized** | Follows its own contracts and gates; see [CURRENT_STATE](CURRENT_STATE.md#next-meaningful-outcomes). |
