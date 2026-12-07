> **Status: RELEASED 2026-12-06** — migration 146 applied to Production, PR #254 merged as `e8b9c6e` and deployed, verified read-only; every switch on; one owner deviation (no backup, step M3 skipped); see the [release record](#release-record-m2m6--2026-12-06). Before that: **APPROVED, ARCHITECTURE ONLY** (Maroine, 2026-12-05, at head `3daca56fa6eed3a4198229bccf2a54d5cc5a2c16`, in the owner's words « Approve as recommended », D1–D11 = A; see the [approval record](#approval-record)). Revision **MSW-r2** (2026-12-05): MSW-r1 at head `b2feec387fbe85d759523bdabca8bfbd9baa6e9b` was independently reviewed CHANGES REQUIRED (I1, a test gap, N1, N2); this revision applies them ([review corrections](#review-corrections-msw-r2)) and was re-reviewed READY FOR FINAL REVIEW. *(At approval: not implemented; no merge, Production read, backup, release or switch change approved.)* Owner: Maroine. Risk tier: **3** (sign-in routing and role access, the middleware, a new settings table that decides what each role can reach, a migration on Production). Baseline: `origin/main` `6c4cb471cd057f6cce88740ee27197d3c953cbf6` (PR #246), latest migration 145 on `main` and, as the [ledger](../../ai/SAAS_LEDGER.md) records, on Production; next free number **146** (re-verify at implementation). Architecture only: no application code, no migration file and no Production access were made for this plan. Planned, implemented, merged, deployed and Production-verified are distinct states.

# Owner summary

**Module on/off switches.** This is item 3(a) of the SaaS queue, the first of the four « Essentiel » outcomes of your [brief](../../saas-decisions-brief.md). Each optional part of the platform gets a switch. A module that is off disappears from the menu, its pages cannot be opened, and its doors to the outside (invitations, automatic jobs, uploads) are closed. Its data is kept and comes back when the switch is turned on again. The core (« Essentiel ») has no switch.

## What will change

- **A new card « Modules » in Paramètres.** One line per optional module, with an on/off switch and a short description of what turning it off hides.
- **Eight proposed switches** (decision D2): CRM (prospects), dismissal and authorized adults, teacher accounts, family accounts, messages and announcements, assessments and report cards, certificates, portfolios.
- **What « off » does.** The menu entries disappear for every role; typing the address sends the person back to their home page; sections of that module inside core pages (for example « Adultes autorisés au retrait » in the learner file) are hidden; invitations for a role whose module is off are refused; the module's automatic jobs do nothing.
- **Nothing changes at English Hills on release day** if you follow recommendation D7: every switch starts **on**. You then turn off what you want, when you want.
- **One finding you must know (decision D4).** « CRM off » cannot mean « the whole CRM machinery is off ». Placement tests, the admissions calendar, the people search, the catalogue and the centre's opening hours all run on database pieces that carry the CRM name. So the CRM switch proposed here turns off the **prospect side** (Opportunités, Tâches, marketing analysis, Meta, the website form) and leaves that shared machinery working.

## What staff/users will be able to do

- **Director:** turn each available module on or off from Paramètres, without a developer. Each change is written in the activity log with who and when.
- **Everyone else:** exactly what they do today, minus the modules you turn off.
- **A future client centre:** starts with the Essentiel modules only; its director cannot turn on a module you have not made available to that centre (decision D6).

## What remains restricted

- No role gains anything. A switch can only remove reach, never add it.
- Only the director can change a switch (decision D6). Admin, reception, teachers, parents and students cannot.
- The core cannot be switched off: learners and families, groups, levels and timetable, enrollment and placement tests, attendance, fees and receipts, settings, roles, the activity log, the dashboard, reports and the help guide.
- The online module is not touched and gets no switch in this step (decision D8).

## UI impact

- One new card in Paramètres (director only).
- Menu entries, quick links, sections and tabs of a module disappear while it is off. With every switch on, every screen is identical to today.
- A person whose whole space is off (a teacher when teacher accounts are off, a parent or learner when family accounts are off) sees a short page: « Cet espace n'est pas activé ».
- When the CRM is off, reception's home page is no longer « Opportunités » (decision D9).

## Database impact

- **One additive migration (146):** one new small table (one row per module) and three new functions. It creates; it deletes nothing, changes no existing table, function, policy or permission, and rewrites no row.
- The switches live in each centre's own database, which fits your decision « one separate database per center ».
- The old application ignores the new table, so the migration can be applied first and the application merged minutes later, as usual.

## Important security decisions

- **A switch is product packaging, not a wall between centres.** Each centre has its own database; nobody reaches another centre through a switch. « Off » removes screens and doors for the people of that same centre.
- **How deep « off » goes (decision D1).** Recommended for this step: menu, pages (checked on the server, not only in the browser), the module's server routes, invitations and automatic jobs. **Not** in this step: a refusal written into every database function and table rule of each module. That deeper layer means rebuilding dozens of existing security functions; it is offered as option B and as a later hardening step. The plan states the resulting limit plainly: a signed-in staff member with technical skill could still call an off module's database functions by hand.
- **Fail closed.** If the application cannot read the switches (connection problem), it shows the existing « Connexion impossible » retry page. It never guesses « all on » or « all off ». A module the database does not know is treated as off.
- **Migration first, always.** The new application refuses to work without the new table, so the migration is applied before the merge, never after.

## Risks / owner review points

1. **The CRM name is misleading (D4).** Part of what the code calls CRM is core. One consequence for a new centre: placement tests cannot be booked until the centre's opening hours are published once in Paramètres, because the booking checks them. That card therefore stays visible when the CRM is off, and the future « new center » script (queue item 4) must publish default hours.
2. **Teachers today (D5).** Teachers use the same pages as reception for groups, attendance and timetable. Your brief says « attendance by reception » for Essentiel. The plan reads that as: when teacher accounts are off, teachers do not sign in at all. If you want teachers to keep attendance without their portal, that is option B and a different design.
3. **Turning a module off at English Hills hides real work.** Before you turn one off, a read-only count (your approval, step M2) tells you how many records it holds and how recently it was used. Nothing is deleted either way.
4. **One more database read per page.** The server already reads the person's role on every page; it will read the switches at the same moment, in parallel. Expected cost: none visible; it is measured in the implementation.
5. **Open browser tabs.** A tab already open keeps showing a module's menu entry until its next page load. The server refuses the page at that next load.
6. **The help guide is not adapted in this step (D11).** With the CRM off, the guide still contains its prospects chapter. This matters for client centres, not for English Hills.
7. **No backup has been taken since 2026-11-30** (release 145 skipped its backup by your decision). Migration 146 deletes nothing, but the plan recommends a fresh proved backup before it (decision D10).

---

# What the brief asks for

From the [SaaS decisions brief](../../saas-decisions-brief.md) (owner, 2026-11-28, saved verbatim), the lines that govern this item:

- Order of work, step 3: « Step 1 for Essentiel modules only: module on/off switches; branding and contacts from settings; one receipt template with the prefix as a setting; programmes, levels, age bands and terms as editable lists. »
- Goal: « Each center's director changes their own settings without code edits. »
- Architecture: « One separate database per center (own Supabase project, own address), same code. » « One repository for everyone, no fork. English Hills and clients differ by settings only. »
- What is sold: « Version 1 = Essentiel only: students and families; groups, levels, timetable; enrollment and placement tests; attendance by reception; fees and receipts; settings, roles, activity log. » « A module joins the offer only after English Hills has used it for real: teacher portal, family portal with announcements and messages, assessments and report cards, certificates, online classes. » « CRM stays for English Hills only, switched off in client copies. » « Online classes become a paid add-on later. »
- Keep, switch off, remove: « Keep: portfolios. » « Keep, switched off: dismissal and authorized adults; teacher portal, family portal, messages, announcements, assessments, report cards, certificates until used at English Hills. »

## What the brief decides, and what it leaves open

| Part of the platform | Brief | This plan |
| --- | --- | --- |
| Learners and families; groups, levels, timetable; enrollment and placement tests; attendance by reception; fees and receipts; settings, roles, activity log | Essentiel | Core, no switch |
| Dashboard, reports, help guide, people search, the user's own account | Not named | Core, no switch (they serve the Essentiel parts and hold no data of their own) |
| CRM | « English Hills only, switched off in client copies » | Switch `crm`; **what it covers is open → D4** |
| Dismissal and authorized adults | Keep, switched off | Switch `dismissal` |
| Teacher portal | Keep, switched off | Switch `teacher_portal`; **whether teachers keep attendance is open → D5** |
| Family portal | Keep, switched off | Switch `family_portal` |
| Messages, announcements | Keep, switched off | Switch `messages`; **one switch or bundled with the family portal is open → D2** |
| Assessments, report cards | Keep, switched off | Switch `assessments` |
| Certificates | Keep, switched off | Switch `certificates` |
| Portfolios | « Keep » only; neither Essentiel nor in the switched-off list | **Open → D3** |
| Online classes | A module, paid add-on later; owner constraint: not touched | **Open → D8** |
| « switched off … until used at English Hills » | Does not say whether these are off at English Hills itself from the first day | **Open → D7** |
| Who flips a switch | « Each center's director changes their own settings », and modules are also what is sold | **Open → D6** |

# Verified current state

## Baseline and evidence limits

- **Code:** read at `origin/main` `6c4cb47` on 2026-12-05: [middleware](../../../src/middleware.js), [roleAccess](../../../src/lib/roleAccess.mjs), [Sidebar](../../../src/components/layout/Sidebar.jsx), [ProtectedRoute](../../../src/components/ProtectedRoute.jsx), the settings page, the pages and server routes of each module, and the session loading in `src/context/AuthContext.jsx`.
- **Database:** read from the migration files 001–145 in order, taking the latest definition of each function and policy. **Not** read from a live catalogue: counts of policies and functions below are approximate (about ±1 per table) and the implementation re-measures them on a clean local database (prerequisite 3). Policies created inside loops (migrations 012, 077, 096) were traced by hand.
- **Production:** not read. Nothing in this plan depends on a Production value; the counts of step M2 are for the owner's choice of what to turn off.
- **Not verified:** exact grants per function (taken from the migration text); the timing of the extra middleware read.

## No module switch exists today

Nothing in the application or the database is a module switch. What exists:

| Existing switch | Where | Who changes it | What it closes |
| --- | --- | --- | --- |
| `ONLINE_LEARNING_LIVE_ENABLED` | Deployment environment variable, read in `src/lib/online/gate.mjs` | Whoever configures the deployment, by redeploying | Only the online server routes; pages and menu stay |
| `CRM_META_LIFECYCLE_LIVE_ENABLED`, `CRM_META_INSIGHTS_LIVE_ENABLED`, `DISABLE_EXTERNAL_EMAIL` | Environment variables | Same | One background job or e-mail sending |
| `enabled` on CRM connections and CRM settings (migrations 086–088, 115) | Rows and JSON inside CRM tables | Director, through CRM commands | One integration |

## How access is decided today

1. **Menu:** `Sidebar.jsx` lists a `roles:` array per entry (the menu-by-capability follow-up F7 of [ADR-018](../decisions/ADR-018-one-capability-list.md) is still open).
2. **Pages, on the server:** `src/middleware.js` reads the session, then `profiles.role` (one database read per page), then applies per-role rules: director and admin everywhere; reception by the route-to-capability table of `roleAccess.mjs`; teachers by `TEACHER_ROUTES`; parents and learners by `FAMILY_ROUTES`. It skips `/api/*`: each server route authorizes itself. A failed read gives the 503 « Connexion impossible » page and grants nothing.
3. **Pages, in the browser:** `ProtectedRoute.jsx` repeats the same rules.
4. **Database:** SQL functions and row policies decide independently. Staff commands use the capability list (`operational_security.has_capability`, kept equal to the JavaScript list by `scripts/test-capability-parity.mjs`); table policies mostly test the role directly (`get_my_role()`).

## Settings storage today

`public.app_config` is a key/value text table (keys in use: `center_info`, `current_term`, `current_year`, `portal_office_profile_id`, `crm_reception_default_owner`). Admin **and** director may write every key by direct table access; every signed-in role except reception may read it; reception is refused entirely. The settings page writes it directly, with no command and no version check.

## Inventory per module

Paths are under `src/`. « Direct » means the pages read and write the table through row policies; « functions only » means the table has no policy and is reached through database functions.

| Module | Pages and menu | Server routes and automatic behaviour | Database | Pieces inside core pages |
| --- | --- | --- | --- | --- |
| **CRM (prospect side)** | `/crm/leads`, `/crm/today`, `/crm/analytics`, `/crm/integrations/lifecycle`; menu « CRM », « Analyse marketing », « Retour Meta » | `api/cron/crm-*` (3), `api/internal/crm/**` (4), `api/webhooks/meta/leads`, `api/public/crm-inquiry`; three scheduled database jobs; one GitHub schedule. Each is already inert without its own secret or connection row | 37 `crm_*` tables, functions only; 121 `crm_*` functions, 74 callable by signed-in staff | Prospect results in the people search; « Ouvrir le prospect » on the receipt form and payment panel; the prospect banner in the learner file; « CRM » status in the finance review list; the default-owner field in « Horaires du centre »; the « proposé au CRM » toggle in the catalogue |
| **Dismissal and authorized adults** | `/dismissal`; menu « Sortie des jeunes » | E-mail to the parent on each dismissal | `dismissal_logs` (6 policies), `authorized_adults` (4), direct | « Adultes autorisés au retrait » in the learner file; dashboard quick link; « Sortie / Pickup » tab in the parent portal; a count in the merge dialog |
| **Teacher accounts** | `/teacher-portal`; teacher access to `/groups`, `/attendance`, `/timetable`, `/assessments`, `/portfolios`; menu entries for the role; « Espace Enseignants » preview for direction | Teacher invitations (`api/admin/invite`) | No table of its own; about 12 functions and 14 teacher policies on other tables | Teacher option in the invitation form; teacher branches inside the shared academic pages |
| **Family accounts** | `/parent-portal`, `/student-portal`; previews for direction | Family invitations (settings and the learner file) | `family_links`, functions only; about 40 functions; about 12 family policies on other tables | « Comptes famille » panel in the learner file |
| **Messages and announcements** | `/communications`, `/notifications`; menu « Communication » (which also holds the activity log, core) | E-mails sent from those pages | `messages` (8 policies), `notifications` (6), `announcements` (6), direct; about 15 functions | Messages and notifications tabs in the three portals |
| **Assessments and report cards** | `/assessments`; menu « Notes & bulletins » | — | `assessments` (10 policies), direct | « Notes & évaluations » in the learner file; grade tabs in the portals |
| **Certificates** | `/certificates` | E-mail on issue | `certificates` (6 policies), direct | — |
| **Portfolios** | `/portfolios` | File uploads with purpose `portfolio` (`api/storage/sign`, `finalize`) | `portfolios` (13 policies), direct; four triggers | Portfolio tabs in the parent and learner portals |

## Finding 1 — the CRM is two things under one name

A walk-in can be enrolled and paid without any CRM record: `/students/new` saves through `save_receptionist_student`, `/receipts/new` through `create_charge_payment`. But the core depends on machinery that carries the CRM name:

| Core feature | CRM-named piece it uses |
| --- | --- |
| Booking or moving a placement test for a learner (`book_student_placement_test`, `update_placement_test_result`, migration 141) | `crm_security.require_reader` as its permission check, and `crm_security.assert_in_hours`, which **raises « No effective follow-up policy » when no opening-hours policy has ever been published**. No migration creates one; only the settings card « Horaires du centre » does |
| Attendance on closed days (`enforce_attendance_integrity`, 141) | Reads the same opening-hours policy (returns « not closed » when none exists) |
| Admissions calendar (`?view=calendar`) | `crm_get_admissions_calendar`; it lists learner tests as well as prospect appointments |
| People search and the duplicate check of the learner and receipt forms (`find_people`, 139) | Reads `crm_leads` and `crm_contacts`; returns learners only when those are empty |
| Learner merge (`merge_students` and its preview, 139) | `crm_security.require_merger` |
| Payments (`create_charge_payment`, `get_open_balances`, the receipt guards and the deferred revenue trigger) | Read CRM tables; do nothing when no CRM row is linked |
| Catalogue (`get_catalogue`, `useCatalogue`) and learner origin (`crm_security.origin_selectable`) | Catalogue tables and helpers created with the CRM |
| Generic helpers `crmRpc` / `useCrmRead` (`src/lib/crm/queries.js`) | Used by placement tests, the catalogue and the people search for non-CRM commands |

Consequences: the `crm_*` tables, the `crm_security` schema and those functions must stay installed and working in every centre; `crm_security.require_reader` cannot be the place where a CRM switch refuses; and « Horaires du centre » is core.

## Finding 2 — teachers share core pages

`/groups`, `/attendance` and `/timetable` each have a `role === 'teacher'` branch. Turning off only `/teacher-portal` would leave a teacher signed in with those three pages and no home page. The switch must therefore be defined on the **role** (D5).

## Finding 3 — table rules do not go through one gate

The module tables' row policies test `get_my_role()` directly, and the module functions use several different helpers (`portal_security.*`, `operational_security.*`, `crm_security.*`), some shared with the core (for example `can_message_recipient`, used by the core e-mail route). There is no single place in the database where one added line would close a module. This is why the deep database layer is costly (D1).

# Scope and non-goals

**In scope:** the switches table and its functions; the module registry in the application; the menu, the server and browser page gates; the module's server routes; invitations and role changes for teacher, parent and learner; the settings card; hiding module pieces inside core pages; reception's home page when the CRM is off; tests; the release steps.

**Non-goals:**

- The online module: no file under `src/components/online`, `src/lib/online`, `src/app/(admin)/online` or `src/app/api/online` changes, and no online migration object. Its own environment switch stays as it is.
- Any change to an existing table, function, policy, grant or capability. Migration 146 is additive.
- Deleting, archiving or moving any module's data.
- Queue items 3(b), 3(c), 3(d), 4 and 5. How they relate is in [its own section](#relation-to-the-other-essentiel-outcomes).
- Separating the shared machinery from the CRM name (renaming functions, moving the catalogue). Listed as a follow-up.
- Adapting the help guide and the static « Rôles & accès » text to the switches (D11).
- Pricing, billing or licence checks.

# Options considered

## Where the switches live

| Option | How | For | Against |
| --- | --- | --- | --- |
| **1. In each centre's database (recommended)** | A small table read by the application and changed from Paramètres | Matches « one database per center, differ by settings only »; the director can change it without a developer or a redeploy; one source of truth that database functions can also read later; every change is logged | One migration; one more read per page; Tier 3 |
| 2. Deployment environment variables | One variable per module per deployment, like the online switch | No migration; cannot be changed by a client | Needs a developer and a redeploy for every change, so « the director changes their own settings » is not met; the database cannot see it, so no later hardening; a mismatch between a deployment and its database is silent |
| 3. A configuration file in the repository per centre | Code edit per centre | Simple to read | Contradicts « one repository, no fork, differ by settings only » and « without code edits » |
| 4. Rows in the existing `app_config` table | New keys in the key/value table | No new table | Admin can write every key today, parents and learners can read every key, values are free text with no validation, there is no version check and no command; closing those gaps means changing the existing policies of a table five other features use |

**Recommendation: option 1, with a dedicated table** rather than `app_config` (option 4's faults are exactly the properties a permission-bearing setting must not have).

## How deep « off » goes (decision D1)

| Layer | A — screens and doors (recommended) | B — A plus database refusals | C — screens only |
| --- | --- | --- | --- |
| Menu | Hidden | Hidden | Hidden |
| Page, server-side (middleware) | Redirect | Redirect | Redirect |
| Page, browser-side | Redirect | Redirect | Redirect |
| Module pieces inside core pages | Hidden, their data not requested | Same | Hidden |
| The module's own server routes | Refuse or skip | Same | Unchanged |
| Invitations and role changes for a role whose module is off | Refused by the server routes | Refused by the routes **and** by the database functions | Unchanged |
| Automatic jobs, e-mails, uploads of the module | Skip | Skip | Unchanged |
| Database functions of the module | **Unchanged** | Refuse when the module is off | Unchanged |
| Table rules of the module | **Unchanged** | One added restrictive rule per directly-read table (8 tables) | Unchanged |
| Migration | Additive: 1 table, 3 functions | The same **plus** rebuilding existing security functions from their latest definitions (invitation and role functions of 077, 123 and 135, the portal entry functions, the prospect command service of the CRM) and 8 new policies | Additive |
| Risk to the core | Low: nothing existing is rebuilt | Higher: some of those functions are shared with the core (Finding 1 and 3), so each needs its own proof that the core path still works with the module off | Low |

**Recommendation: A now.** It gives the director a real, server-enforced switch and keeps the migration additive. B is the right hardening before a module is sold as a paid add-on or before a centre with real portal accounts turns a portal off; it should be its own item, one module at a time, each with its own proof. C is rejected: invitations and automatic jobs would keep running for a module the centre believes is off.

**The limit of A, stated plainly:** with a module off, (1) a signed-in staff member could still call that module's database functions or read its tables with hand-made requests, within what their role already allows today; (2) an existing teacher, parent or learner account whose space is off can no longer open any page, but its session could still make the same hand-made requests its role allows today: to the database, and to the online server routes under `/api/online` (for example `/api/online/join`), which decide by role and are outside this plan. Neither reaches another centre, and neither gains anything the role does not already have while the module is on.

# Design

## The switches table (migration 146)

File `supabase/migrations/146_module_switches.sql` (number re-verified at implementation). Additive; one transaction with its own `begin` / `commit`, which the release wrapper strips.

- **Table `public.center_modules`:** `module_key` (text, primary key, limited by a check to the registered keys), `available` (boolean: the supplier allows this centre to use the module), `enabled` (boolean: the director's switch), `updated_at`, `updated_by`. Row-level security on, **no policy**, every privilege revoked from `public`, `anon` and `authenticated`: it is reached only through the functions below, the same pattern as the catalogue tables of migration 140.
- **Seed:** one row per registered module. Values follow decision D7 (recommended: `available` and `enabled` true for all, so nothing changes at English Hills).
- **`public.get_module_switches()`** — returns key, `available`, `enabled` and `updated_at` for every row. Security definer, fixed `search_path`. Callable by `authenticated` and `service_role`; refuses a caller with no profile or with role `pending`; never callable by `anon`. Module names are not sensitive; every signed-in role needs them to draw its menu. Because of that refusal, the application never uses the result of this read for a `pending` or profile-less account (see [layer 1](#what--off--does-layer-by-layer-option-a)).
- **`public.set_module_switch(p_key, p_enabled, p_expected_updated_at)`** — director only (decision D6). Refuses an unknown key, a module that is not `available`, and a stale `p_expected_updated_at` with the non-retryable conflict code `PT409` (first used in migration 105; the general rule for conflicts since migration 119, [ADR-009](../decisions/ADR-009-conflicts-never-retryable.md)). Writes the row and one activity-log entry (who, which module, old and new value).
- **`module_security.is_on(p_key)`** — internal helper (stable, security definer, executable by no application role): true only when the row exists and both booleans are true. Not called by any existing function in 146; it is the single place a later hardening (option B) will use.
- **`available` has no command.** It is changed only by the operator through the guarded release path, on the owner's approval, and later by the « new center » script (item 4).
- **Effective state** of a module = `available AND enabled`. A missing row or an unknown key means off.

## The module registry (application)

A new file `src/lib/modules.mjs` holds the one list of modules. For each: its key, its French label and description for the settings card, the route prefixes it owns, the menu entries it owns, the roles that exist only for it, and the server routes it owns. A new test (`scripts/test-module-parity.mjs`) reads this file and the seed of migration 146 and fails when the keys differ, on the model of the capability parity test.

Proposed registry (decision D2; boundaries from the inventory above):

| Key | Label | Routes closed when off | Roles closed when off | Also closed or hidden when off |
| --- | --- | --- | --- | --- |
| `crm` | Prospects (CRM) | `/crm/**` | — | The nine CRM server routes; prospect links and banners in core pages; the default-owner field; the « proposé au CRM » toggle. **Stays:** « Horaires du centre », the catalogue, placement tests and their calendar, the people search, merges |
| `dismissal` | Sortie des jeunes | `/dismissal` | — | « Adultes autorisés au retrait » in the learner file; the dashboard quick link; the pickup tab of the parent portal; the dismissal e-mail |
| `teacher_portal` | Comptes enseignants | `/teacher-portal/**` and every page for the teacher role | teacher | Teacher invitations and role changes to teacher; the « Espace Enseignants » preview. **Stays:** the teacher directory and teacher records (core) |
| `family_portal` | Comptes familles | `/parent-portal/**`, `/student-portal/**` | parent, student | Family invitations; the « Comptes famille » panel; the two previews |
| `messages` | Messages et annonces | `/communications`, `/notifications` | — | Messages and notifications tabs in the portals. **Stays:** the core e-mail route and receipt e-mails |
| `assessments` | Notes et bulletins | `/assessments` | — | « Notes & évaluations » in the learner file; grade tabs in the portals; the report-card print |
| `certificates` | Certificats | `/certificates` | — | The certificate e-mail |
| `portfolios` | Portfolios | `/portfolios` | — | Portfolio tabs in the portals; uploads with purpose `portfolio` |

Because the portals' online pages sit under `/teacher-portal/online`, `/parent-portal/online` and `/student-portal/online`, and because the lesson room page is opened by role, turning off teacher or family accounts also closes those people's **pages** for online lessons. No online file changes; this follows from the role being closed, and it is stated here so that it is not a surprise. It closes pages only: the online server routes (`/api/online/join` and the others under `/api/online`) decide by role, are not changed by this plan and know nothing of the switches, so a closed teacher, parent or learner session could still call them by hand. This is part of the stated limit of option A.

## What « off » does, layer by layer (option A)

1. **Reading the switches.** The middleware reads them with the same request client it uses for `profiles.role`, at the same moment (both reads start together), on every page request that is not public and not `/api/*`. In the browser, the session loader (`AuthContext`) reads them once with the profile and again on its existing silent refreshes. **The role is decided first, exactly as today, and the switch result is looked at only once the role is known and is a real role.** In order: (a) a failed profile read gives the 503 retry page, as today; (b) a `pending` account or one with no profile row is sent to `/unauthorized`, as today, and the outcome of its switch read (a refusal, by design) is discarded without being examined; (c) only for a real role is the switch result used, and then a failed or refused switch read is handled like a failed profile read: the 503 retry page on the server, the « Connexion impossible » screen in the browser. The browser session loader follows the same order. So a `pending` or profile-less account behaves exactly as on `main`, whatever the switches are and whether or not their read succeeds. No cache in the middleware: a change by the director applies at everyone's next page load.
2. **Menu.** Each `Sidebar.jsx` entry gains an optional `module:` key; an entry whose module is off is not drawn; a group left empty is not drawn (« Portfolios & Certifs »); a group left with one core entry stays (« Communication » keeps the activity log).
3. **Pages.** After the role rules, the middleware checks the path against the registry: a path owned by an off module redirects to the person's home page. A role closed by an off module is sent to the « Cet espace n'est pas activé » page (a variant of the existing `/unauthorized` page, no data). `ProtectedRoute.jsx` applies the same rule in the browser. The rules for roles are otherwise unchanged; the module check only ever removes access.
4. **Home pages.** `ROLE_HOME` stays as it is while the module holding a role's home is on. When the CRM is off, reception's home, the middleware's reception fallback and the login destination become the page of decision D9.
5. **Pieces inside core pages.** Each section, tab, quick link or banner listed in the registry table is wrapped in one shared check and is not rendered, and its data is not requested, while its module is off.
6. **Server routes.** A shared server helper reads the switches and answers before any other work: the CRM routes called by people answer « module off » (404, JSON); the three scheduler routes and the worker route answer a quiet success marked « skipped, module off », so that a deliberate off is not reported as a failure by a scheduler *(post-review correction: there are four `api/internal/crm/*/process` routes, not one worker route; the rule per caller and the per-route statement are in the [bound requirements](#requirements-bound-by-the-review))*; the Meta webhook and the public inquiry route answer as they do today when the integration is not configured. `api/storage/sign` and `finalize` refuse the purpose `portfolio` when portfolios are off.
7. **Invitations and roles.** `api/admin/invite` and `api/admin/update-role` refuse the roles of an off module; the invitation forms (settings and the learner file) do not offer them. An account that already has such a role keeps it and lands on the « not activated » page; nothing is deleted or changed. A pending invitation stays pending.
8. **Database.** Unchanged in option A, apart from the new table and functions. Existing data of an off module is not touched, stays in the backups and reappears when the module is turned on again.

## The settings card

In Paramètres, for the director only: one line per module with its label, one sentence on what turning it off hides, and a switch. A module that is not `available` is shown greyed with « Non inclus dans votre offre » and cannot be turned on. Turning a module **off** asks for confirmation and names what disappears; turning off teacher or family accounts also shows how many accounts of that role exist (a count, no names). The card saves through `set_module_switch`; a conflict (someone else changed it meanwhile) shows the existing French refresh message.

## Existing data of a module that is off

Kept, untouched and hidden. No row is deleted, archived or rewritten by a switch. Activity-log entries about the module remain in the journal (core). Learner merges keep moving a module's rows (authorized adults, family links) even while it is off, so the data stays consistent for the day it is turned on again. Files already uploaded stay in storage.

## What happens in a centre that starts with the CRM off

Stated for item 4, not built here: the CRM tables stay empty; the scheduled database job for lead intake, created active by migration 095, fails every five minutes in a database without its secrets and must be left unscheduled by the « new center » script; that script must also publish default opening hours (Finding 1). Both are requirements on item 4.

# Security boundaries

- **No role gains reach.** The module check runs after the role rules and can only close.
- **New write right:** `set_module_switch`, director only. **New read:** `get_module_switches`, every signed-in role with a real profile. `anon` gets nothing (migration 143's rule that new tables grant `anon` nothing is kept; the test of 143 covers new tables).
- **The table is not writable by direct access** by any role, the director included; only the command writes it, with a version check and a journal entry.
- **The supplier lock (`available`)** cannot be changed from the application by anyone.
- **Fail closed** on a failed read, a missing row and an unknown key.
- **Not a tenant boundary.** Isolation between centres is the separate database of each centre.
- **Limit of option A:** the database functions and table rules of an off module are unchanged (see [how deep](#how-deep--off--goes-decision-d1)).
- **Receptionist rule kept:** an explicit allowlist can never widen reception's reach; the module check is applied in addition to `receptionistCanAccess`.
- **Service role:** only the server helper for the module routes reads the switches with the privileged client, server-side.

# Invariants

1. With every switch on, every role's menu, reachable pages, redirects and server-route answers are identical to `main` at the baseline.
2. A switch never widens what a role can reach.
3. A failed switch read never renders a protected page, and never changes what a `pending` or profile-less account sees (the redirect to `/unauthorized`, as today).
4. A module that is off issues no invitation, runs no automatic job of its own and accepts no upload of its own.
5. Turning a module off and on again leaves its data byte-for-byte unchanged.
6. The core is reachable in every combination of switches, for director, admin and reception. In particular a learner can be created, enrolled, paid, tested and placed with every switch off.
7. Migration 146 changes no existing object: the catalogue digest of everything that existed at 145 is equal before and after.
8. No online file and no online database object changes.

# Test strategy

- **Registry unit tests:** path-to-module matching (prefixes, look-alike paths such as `/crmx`, encoded paths), effective state (missing row, unknown key, `available` false).
- **Parity test** between `src/lib/modules.mjs` and the 146 seed.
- **Middleware tests** (`scripts/test-middleware-security.mjs` extended): for each module and each role, the module's paths redirect when off and behave as today when on; a closed role lands on the « not activated » page; public paths and `/api/*` are unaffected. **Pending and profile-less accounts:** with every switch on, with every switch off, and with the switch read made to fail, a `pending` account and an account with no profile row are redirected to `/unauthorized` for any protected path and can open `/unauthorized`, exactly as on `main`; none of these cases answers 503. **Failed switch read with a real role** (director, admin, reception, teacher, parent, learner): 503 retry page, no protected page rendered. **Failed profile read:** 503 as today, whatever the switch read returned. The same three cases are tested for the browser session loader (`test-session-profile.mjs` extended).
- **Navigation tests** (`test-navigation.mjs`, `test-navigation-components.mjs` extended): the rendered menu per role for all-on (equal to today's pinned expectations), all-off, and each single switch.
- **Core with everything off (invariant 6):** a browser test on synthetic data as reception with all eight switches off: create a learner, publish opening hours first, book and complete a placement test, « Inscrire et encaisser », print the receipt, assign a group, record attendance.
- **SQL tests** for 146: privileges on the table and the three functions for every role and `anon`; director sets, admin and reception are refused; unknown key, unavailable module and stale version refused; one journal row per change; `is_on` truth table.
- **Existing guards updated, not weakened:** the function-classification fixture gains the two public functions; `test-receptionist-online-pinned.mjs` must pass unchanged.
- **Upgrade rehearsal 145 → 146:** apply, catalogue digest of pre-existing objects equal, second apply refused by the ledger guard, the previous application build still works against 146; the restore script drops the new objects and re-applies cleanly.
- **Server routes:** each module route answers as designed when off; scheduler routes answer the quiet skip.
- **Browser walk-through as director:** turn certificates off, the entry disappears, the address redirects, the journal shows the change; turn it on, everything returns.

# Release sequence and owner gates

| Step | Owner gate | Action |
| --- | --- | --- |
| M0 | Approval of this plan with D1–D11 answered | — |
| M1 | (same approval) | Implementation on one pull request; CI with the 145 → 146 rehearsal; independent review launched by the owner. Not merged |
| M2 | « Approve the read-only pre-checks » | On Production, read-only, counts only: ledger ceiling 145; no object named `center_modules` or `module_security`; catalogue digest equal to a clean build at 145; and, for your choices, per module: number of records and number created in the last 90 days, number of teacher, parent and learner accounts |
| M3 | « Approve the backup » (if D10 = A) | Full dump proved through `restore_all.sh` ([recipe](../../ai/WORKFLOWS.md#production-backup-and-restore-proof)); rehearsal of the wrapper on the restored copy; the copy destroyed the same day |
| M4 | « Approve release 146 » | [Guarded wrapper](../../ai/WORKFLOWS.md#guarded-release-wrapper): dry run ending in `DRYRUN_OK`, one real run, read-only post-checks (ledger 001–146, the table and three functions present with the reviewed privileges, the seed as decided, digest of pre-existing objects unchanged, `anon` privileges unchanged) |
| M5 | Same gate as M4 | Merge within minutes, **after** M4, never before; deployment |
| M6 | — (owner's own check) | As director: every menu as before; turn one module off and on (recommended: certificates); check the journal entry. As reception: home page and menu as before |
| M7 | Each change is the owner's own action in Paramètres | Turning off what you decide, using the counts of M2. Not a release step; each change is logged |
| M8 | — | Closeout record in the next pull request that goes to an independent review |

No step runs during an online test window if one is scheduled by then.

# Recovery, and what becomes irreversible when

- **First remedy for any surprise:** turn the switch back on. Nothing was deleted.
- **Application:** revert the pull request. The table stays, unused; the previous build ignores it.
- **Database:** `scripts/rollback/146_module_switches_restore.sql` drops the table, the three functions and the `module_security` schema. Only on the owner's approval, and only **after** the application is reverted (the new build fails closed without the table).
- **Irreversible:** nothing. Migration 146 deletes and rewrites nothing.

# Stop conditions

- The implementation finds that a core flow fails with a switch off (invariant 6) and the fix needs a change to an existing database function: stop; that is option B territory and a new owner decision.
- Any need to edit an online file or object.
- The all-on behaviour differs from the baseline anywhere.
- A pre-check differs from this plan (ledger, an object of the same name, the digest).
- The extra middleware read adds a visible delay in the measurement of the implementation.
- Any guard failure or surprise in the wrapper.

# Review corrections (MSW-r2)

Independent review of MSW-r1 at `b2feec387fbe85d759523bdabca8bfbd9baa6e9b` (2026-12-05, launched by the owner, relayed by the coordinator): **CHANGES REQUIRED**. Applied here, within the same design and options:

- **I1 (important).** As written, a `pending` or profile-less account would have triggered a switch read that is refused on purpose and treated as a failed read, so it would have seen the 503 retry page instead of today's redirect to `/unauthorized`, even with every switch on, against invariant 1. Of the three corrections the review offered, this revision takes « ignore the switch read when the role is `pending` »: the role is decided first and the switch result is used only for a real role. The two reads still start together, so no page waits longer, and `pending` accounts are not given the module names. Changed: the function description, layer 1, invariant 3.
- **Test gap.** The middleware tests now name the `pending` and no-profile cases (all on, all off, failed switch read → `/unauthorized`), the failed switch read with a real role (→ 503) and the failed profile read; the same for the browser session loader.
- **N2.** Turning off teacher or family accounts closes pages only; the online server routes decide by role and stay callable by hand. The sentence is narrowed and limit (2) of option A now names those routes.
- **N1.** `PT409` first appears in migration 105; 119 made it the general rule.

No owner decision D1–D11 changed and none was added.

# Relation to the other Essentiel outcomes

Not designed here; only what this item gives them or needs from them.

- **(b) Branding and contacts from settings.** Same place on screen (Paramètres) and the same question « who may change a centre setting ». It will work on `app_config` / `center_info`, whose weaknesses are listed [above](#settings-storage-today); the pattern of this plan (a table without direct access, one command with a version check, a journal entry, the switches read once with the session) is available to it. Its own point: several pre-login pages need the centre's name without a session, which the switches never do.
- **(c) One receipt template with the prefix as a setting.** Finance, its own Tier 3 plan. Independent of the switches. It must not reuse `center_modules`; the receipt series lives in the receipt counter.
- **(d) Programmes, levels, age bands and terms as editable lists.** Builds on the catalogue of migration 140, which Finding 1 shows is core although created with the CRM. This plan keeps the catalogue visible when the CRM is off, which (d) relies on.
- **Item 4 (« new center » script)** sets `available` and `enabled` per centre, publishes default opening hours and leaves the CRM intake job unscheduled.

# Documentation to update

At implementation: [SECURITY_RULES](../../ai/SECURITY_RULES.md) (the module check and its limit), [ARCHITECTURE](../../ai/ARCHITECTURE.md) (role model: access = role rules, then module switches), [PRODUCT_RULES](../../ai/PRODUCT_RULES.md) (core and modules), [FEATURE_INDEX](../FEATURE_INDEX.md), [ADR-020](../decisions/ADR-020-module-switches.md) (status), this plan's implementation record. At closeout: [CURRENT_STATE](../../ai/CURRENT_STATE.md), [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md), the [plans index](README.md), the [ledger](../../ai/SAAS_LEDGER.md).

# Owner decisions required

Each: the question, the options, what follows, the recommendation, what it blocks. « Blocks implementation » means the implementation session cannot start that part without your answer.

**D1 — How deep does « off » go?**
- **A (recommended): screens and doors.** Menu, pages (server-side), the module's server routes, invitations, automatic jobs and uploads. The database rules of the module stay as they are. One small additive migration.
- **B: A plus refusals inside the database** for every function and table of each module. Stronger; it rebuilds existing security functions, some shared with the core, and is a much larger and riskier migration. Recommended later, one module at a time, before a module is sold as a paid add-on.
- **C: screens only.** Not recommended: invitations and automatic jobs would keep running.
- Blocks implementation.

**D2 — Which switches, and how fine?**
- **A (recommended): the eight switches of the [registry table](#the-module-registry-application),** each independent.
- **B: fewer, bundled as the brief words the offer:** « family portal with announcements and messages » as one switch, and certificates with assessments. Simpler card; less freedom (reception could not keep « Messages & Annonces » for e-mailing families while family accounts are off).
- Blocks implementation.

**D3 — Portfolios.** The brief says « Keep » without classing them.
- **A (recommended): a switch like the others,** on at English Hills. A client centre starts without it.
- **B: part of the core, no switch.** Every client centre gets portfolios, including the file uploads.
- Blocks implementation.

**D4 — What « CRM off » means.**
- **A (recommended): the prospect side is off** (Opportunités, Tâches, marketing analysis, Meta, the website form, prospect links). The shared machinery stays: opening hours, catalogue, placement tests and their calendar, people search, merges.
- **B: no CRM switch in this step.** The CRM stays visible everywhere until the shared machinery is separated from it in its own project. Client copies cannot hide the CRM until then.
- Blocks implementation. Under A, « Horaires du centre » stays visible when the CRM is off, and a new centre must publish its hours before the first placement test.

**D5 — Teachers when teacher accounts are off.**
- **A (recommended): no teacher sign-in at all.** Attendance is recorded by reception, as your brief says for Essentiel. Teacher records and the directory stay.
- **B: teachers keep groups, attendance and timetable without their portal.** That makes « attendance by teachers » part of the core and needs a home page for them; a different design.
- Blocks implementation.

**D6 — Who may change a switch?**
- **A (recommended): the director, and only for modules the supplier made available to that centre.** At English Hills every module is available and you are the director. In a client centre, you decide what is available; their director turns those on or off.
- **B: admin and director.**
- **C: nobody on screen;** the card is read-only and every change is made by the operator on your approval.
- Blocks implementation.

**D7 — The state at English Hills on release day.**
- **A (recommended): every switch on.** The release changes nothing; you turn off what you want afterwards, with the counts of step M2 in hand.
- **B: the brief's « switched off » list is off from the first minute** (dismissal, teacher accounts, family accounts, messages, assessments, certificates). Reception loses those menu entries at the release; any teacher, parent or learner account that exists is closed at once. Only safe after the counts of M2.
- Blocks the release (the seed of migration 146), not the start of implementation.

**D8 — Online classes.** Your constraint is that the online module is not touched.
- **A (recommended): no switch for online in this step.** Its menu entry stays for everyone; it keeps its own existing switch. To be settled before the first client centre.
- **B: a switch that only hides its menu entry and closes its pages,** written in the shared menu and route files, with no change to any online file.
- Blocks implementation.

**D9 — Reception's home page when the CRM is off.**
- **A (recommended): the dashboard** (« Tableau de bord »).
- **B: the learner list.**
- Blocks implementation. No effect at English Hills while the CRM is on.

**D10 — A backup before migration 146.**
Migration 146 only creates objects, and the written rule asks for a full backup only when a release deletes data or drops objects. But the latest proved backup is the kit of 2026-11-30, before releases 144 and 145.
- **A (recommended): take a full dump proved through `restore_all.sh` first,** and rehearse 146 on the restored copy.
- **B: no backup for this release.**
- Blocks step M3 only.

**D11 — The help guide and the « Rôles & accès » text when a module is off.**
- **A (recommended): unchanged in this step.** At English Hills nothing is misleading while modules are on; adapting the guide per centre belongs with the branding work (3(b)) or its own item.
- **B: hide the guide chapters of an off module in this step.** More work in a large content file; it also touches the guide's tests.
- Blocks implementation (scope).

# Approval record

**APPROVED, ARCHITECTURE ONLY.** Written by the plan's author on the coordinator's instruction; the owner's words, the review verdicts and the review notes are as the coordinator recorded and relayed them ([ledger](../../ai/SAAS_LEDGER.md), entries of 2026-12-05). This commit adds the record, the status lines, the requirements bound by the review and one marked post-review correction (layer 6); the rest of the design is the reviewed text.

- **Approver and date:** Maroine (owner), 2026-12-05.
- **Revision and exact head:** MSW-r2 at `3daca56fa6eed3a4198229bccf2a54d5cc5a2c16` (Verify run 47518603811 green).
- **Independent review:** READY FOR FINAL REVIEW on that head (2026-12-05), launched by the owner, no blocking or important finding; after one CHANGES REQUIRED round on MSW-r1 at `b2feec387fbe85d759523bdabca8bfbd9baa6e9b` ([review corrections](#review-corrections-msw-r2)).
- **Owner's words:** « Approve as recommended », after being shown the eleven decisions with the recommended answer for each.
- **Answers: D1–D11 = A**, each the recommended option: **D1** screens and doors; **D2** the eight independent switches of the registry table; **D3** portfolios are a switch, on at English Hills; **D4** « CRM off » turns off the prospect side and keeps the shared machinery; **D5** no teacher sign-in when teacher accounts are off; **D6** the director changes a switch, only for modules the supplier made available; **D7** every switch on at English Hills on release day; **D8** no switch for online in this step; **D9** reception's home is the dashboard when the CRM is off; **D10** a full proved backup before migration 146; **D11** the help guide and the « Rôles & accès » text unchanged in this step.
- **Three points told to the owner before his answer:**
  1. **D1 = A leaves the stated limit:** with a module off, a signed-in staff member with technical skill could still call that module's database functions by hand; the hardening (option B) comes before a module is sold as a paid add-on.
  2. **D5 = A means no teacher sign-in at all** when teacher accounts are off; reception records attendance.
  3. **D10 = A means a full dump proved through `restore_all.sh` before 146;** it was noted to him that he skipped the backup for release 145, so the latest proved backup is the kit of 2026-11-30.
- **Review notes bound into the implementation:** the two requirements of the re-review are written out in the [implementation contract](#requirements-bound-by-the-review).
- **Scope of the approval:** architecture only. Implementation may start from this plan once this pull request is merged. **Not approved:** the merge of this pull request, the review of the implementation, the read-only counts (M2), the backup (M3), the release of migration 146 (M4), the merge of the implementation (M5), and turning any switch off; each still needs the owner's own explicit approval or, for a switch, his own action.

## IMPLEMENTATION CONTRACT

The owner's approval is recorded [above](#approval-record) with D1–D11 = A, the options this contract was written for. Implementation starts only after this pull request is merged.

### Scope

One pull request (Tier 3): migration 146 as designed, its restore script, `src/lib/modules.mjs`, the middleware and `ProtectedRoute` module check, the session read, the menu, the settings card, the module pieces inside core pages, the module server routes, the invitation and role-change routes and forms, reception's home when the CRM is off, the « not activated » page, tests and documentation.

### Prerequisites

1. `origin/main` freshly fetched; latest migration is 145 and no migration is unreleased; 146 is free.
2. The approval record names the answers D1–D11 (done: all A).
3. Re-measure the inventory on a clean local database at 145 (policies, functions and grants per module) and compare with this plan; record differences in the implementation record.
4. `export HILLS_LOCAL_STACK=<project_id>` before any database suite; synthetic data only; external e-mail disabled.

### Requirements bound by the review

From the re-review of `3daca56f…` (READY FOR FINAL REVIEW), binding on the implementation:

1. **Invariant-6 walk-through.** The card « Horaires du centre » is director-only (`CentreHoursCard`, on a settings tab shown only to the director). The walk-through therefore publishes the opening hours **as the director first**, then runs every other step as reception with all eight switches off.
2. **The nine CRM server routes.** There are four routes `api/internal/crm/{insights,intake,lifecycle,meta}/process`, not « the worker route » alone. The implementation record states, for each of the nine CRM routes (three `api/cron/crm-*`, four `api/internal/crm/*/process`, `api/webhooks/meta/leads`, `api/public/crm-inquiry`), whether it answers 404 or the quiet skip when the CRM is off, and why. Rule to apply: a call made by a signed-in person answers 404; a call made by a scheduler or worker token answers the quiet skip.

### Module manifest

| Kind | Paths |
| --- | --- |
| New | `supabase/migrations/146_module_switches.sql`, `scripts/rollback/146_module_switches_restore.sql`, `src/lib/modules.mjs`, the settings card component, the tests named in the test strategy |
| Changed | `src/middleware.js`, `src/components/ProtectedRoute.jsx`, `src/lib/roleAccess.mjs` (home and login destination only), `src/context/AuthContext.jsx`, `src/components/layout/Sidebar.jsx`, `src/app/(admin)/settings/page.jsx`, `src/app/unauthorized/page.jsx`, `src/app/api/admin/invite/route.js`, `src/app/api/admin/update-role/route.js`, `src/app/api/storage/sign` and `finalize`, the nine CRM server routes, the core pages and components that hold a module piece (learner file, dashboard, receipt form, payment panel, finance review list, people search links, the three portal pages for their tabs, the opening-hours and catalogue cards), the existing navigation, middleware and classification tests, `.github/workflows/verify.yml` for the new suites |
| Forbidden | Every online path named in the non-goals; any existing migration; any existing database function, policy or grant; `scripts/release-kit/**` |

### Invariants

The eight [invariants](#invariants) above, each with a test.

### Acceptance

1. All tests of the test strategy pass in CI on the exact head.
2. With every switch on, the existing suites pass unchanged (no expectation edited to make them pass; any changed assertion is listed and justified).
3. The browser walk-throughs (core with everything off; the director's switch) are recorded in the pull request with synthetic data.
4. The 145 → 146 rehearsal and the restore script pass; the previous application build works against 146.
5. The measured cost of the extra middleware read is recorded.

### Stop conditions

The [stop conditions](#stop-conditions) above, plus: any need for a path outside the manifest; any need for a Production read by the implementation task.

### Docs and status reporting

Update the documents listed under « Documentation to update » for the implementation state. Hand off with the fields of [AGENTS](../../../AGENTS.md#implementation-handoff): branch, exact head SHA, pull request, tier, checks with evidence tied to that SHA, self-check, documentation changes, remaining blockers.

# Implementation record

**IMPLEMENTED ON A PULL REQUEST, NOT MERGED, MIGRATION 146 NOT APPLIED** (2026-12-05). *(Released since, on 2026-12-06: see the [release record](#release-record-m2m6--2026-12-06).)* Pull request [#254](https://github.com/elforssa/english-hills-admin/pull/254), branch `claude/feat-module-switches-impl`, Tier 3. Built from `origin/main` at `677a644` (latest migration 145, 146 free). Migration 146 was applied only on a private local stack; no Production access of any kind.

## The nine CRM server routes with the CRM off

Rule from the review: a call made by a signed-in person answers 404; a call made by a scheduler or worker token answers the quiet skip (`200 {"skipped":true,"reason":"module_off"}`). An unreadable switch answers 503 and does nothing. Each gate runs before any other work (`src/lib/modules-server.js`, read with the server-side privileged client).

| Route | Caller | CRM off | Why |
| --- | --- | --- | --- |
| `api/cron/crm-intake` | scheduler (pg_cron, GitHub backup) | quiet skip | scheduler call; a deliberate off is not a failure, so the backup workflow does not alarm |
| `api/cron/crm-insights` | scheduler (pg_cron) | quiet skip | same |
| `api/cron/crm-lifecycle` | scheduler | quiet skip | same |
| `api/internal/crm/meta/process` | worker bearer / signed-in director | quiet skip / 404 | the route has both callers; the worker bearer is checked first (no database read) and decides which answer applies |
| `api/internal/crm/intake/process` | same (re-exports the meta route) | quiet skip / 404 | same code |
| `api/internal/crm/insights/process` | signed-in director | 404 | person call |
| `api/internal/crm/lifecycle/process` (GET and POST) | signed-in director | 404 | person call |
| `api/webhooks/meta/leads` | Meta (external) | 503 « Unavailable », the answer of an unconfigured integration | neither a person nor our scheduler (plan layer 6): Meta retries later and nothing is stored |
| `api/public/crm-inquiry` | website visitor (external) | 403 « Formulaire indisponible. », the answer of an unconfigured site | same: the form behaves as if no site were configured and stores nothing |

The last two are flagged: they follow layer 6 rather than the 404/skip rule, because their callers are outside the centre.

## Deviations from the plan

1. **Menu entries carry no `module:` key.** The sidebar derives each entry's module from its path through the registry (`isPathClosed`), so one table (the registry) stays the only source; the effect is the one the plan describes.
2. **`scripts/test-teacher-pay-fields-145-upgrade.mjs` edited, outside the manifest.** With 146 present its `migration up` would also apply 146. It now migrates from a temporary workdir holding migrations up to 145 only and resets with `--version 145`; no assertion about 145 removed or weakened. Allowed by the owner, « Yes, allow it », 2026-12-05 (relayed by the coordinator).
3. **`scripts/test-email-links.mjs` edited, outside the manifest.** Its invite-route fake answered every RPC with one fixture and read `args.p_email`, so the route's new switch read crashed it. The fake now answers `get_module_switches` with all eight modules on; no expectation changed, removed or weakened. Allowed by the owner, « Yes, allow it », 2026-12-05 (relayed by the coordinator).
4. **`scripts/test-ui-foundation-browser.mjs` edited, outside the manifest (third out-of-path file).** Its presentation harness fails on any RPC it does not know, and the layout now reads `get_module_switches`. The stub answers it with the eight rows, all available and enabled; no expectation changed. Allowed by the owner, « Yes, both », 2026-12-05 (relayed by the coordinator).
5. **`scripts/test-receptionist-browser.mjs` edited, outside the manifest (fourth out-of-path file). This widens a security expectation.** The test keeps an exact allow-list of RPCs the Students page may call; `'/rest/v1/rpc/get_module_switches'` is added to it and nothing else, so any other unexpected call still fails the test. What the function returns: one row per module: `module_key`, `available`, `enabled` and the row's `updated_at` — module names and on/off only, no person, learner or money data. Who may call it under the plan: any signed-in account whose profile has a real role (pending and profile-less accounts get 42501) and the service role; only the director may change a switch (`set_module_switch`). The app reads it on each page load. Allowed by the owner, « Yes, both », 2026-12-05 (relayed by the coordinator).
6. **The four harness changes listed below** are inside the manifest (« the existing navigation, middleware and classification tests »).

## Review finding B1 (independent review at e4ca9ef, 2026-12-05)

- **Defect.** `/api/storage/sign` checked `asset.purpose === 'portfolio'`, but `resolve_storage_asset` (latest definition 144) returns only `{bucket, path}`, so a portfolio file was still signed with portfolios off. Finalize was right: `get_storage_upload` (045, still the latest) returns `purpose`. CI was green because `scripts/test-module-routes.mjs` stubbed both functions with a shape the sign function never returns.
- **Fix (application only, no database function changed).** The gate is `asset.purpose === 'portfolio' || asset.bucket === 'portfolios'`. Every reserve function (045, 052, 144) files purpose `portfolio` in the `portfolios` bucket and every other purpose in `documents`; premium (054) uses `documents`.
- **Accepted limit (owner « Yes, accept », 2026-12-05, relayed by the coordinator).** The storage backfill registers unresolved objects found in a supported bucket as `legacy_unclassified` / `staff_only`, so such a file may sit in the `portfolios` bucket; `resolve_storage_asset` signs an unbound one for admin or director. While portfolios are off those files are refused too, for the director and admin as well. This only ever closes access: nothing is deleted and they reopen with the switch. Whether such rows exist in Production is unknown; step M2 counts them before any switch is turned off (see below).
- **M2 addition.** Read-only count: `storage_assets` rows with `purpose = 'legacy_unclassified'` and `bucket_id = 'portfolios'` (with their state, and how many are unbound).
- **Observation, nothing changed.** `scripts/README-storage-backfill.md` says the signer rejects unbound legacy files even for staff; the live body (144) signs them for admin or director when they have no binding.
- **Tests.** The route-test stubs now return each function's real shape (`{bucket, path}` for sign, the full row for finalize) and cover a legacy file in the `portfolios` bucket; restoring the old condition fails them. New `scripts/test-module-storage-sign.mjs` runs the built app against the real functions on a local stack (CI shard `browser-security`): portfolios off → a parent's and the director's portfolio sign, the director's legacy file and a new portfolio finalize are refused (403 « Module désactivé. »), the learner photo still signs for parent and director; on → all sign again.
- **Reproduction (private local stack at 146, synthetic data).** Before the fix (build of e4ca9ef): parent, portfolios off, `POST /api/storage/sign` on a `visible_to_parent` portfolio file → **200 with a signed URL**. After the fix: **403 « Module désactivé. »**; the full new suite passes (13 checks).
- **Same class of bug, checked.** Every other field this PR reads from a function or table result exists in the real one: `get_module_switches` rows (`module_key`, `available`, `enabled`, `updated_at`: 146 return table) in the middleware, session loader, server gate and settings card; `get_storage_upload` (`purpose`, `bucket`, `path`, `version`, `size`: 045) on finalize; `profiles.role` and the `profiles` count in the card; `set_module_switch`'s result is not read; the website form and Meta webhook only replace the site lookup with « no site » (`crm_get_website_site` returns the site or null, and the endpoint tests truthiness).

## Changed assertions in existing suites

No expectation was weakened. Harness changes only: the middleware suites inject the middleware's named imports and answer `get_module_switches` (real roles: all rows; others: 42501); the navigation suite's « today » baseline is the same sidebar built with a no-op modules plugin; the session suite covers `resolveModules`; the classification fixture gains `get_module_switches()` (receptionist « open ») and `set_module_switch(...)` (director only).

## Remarks

- The cron gate runs before the bearer check, as « before any other work » asks; an anonymous probe can learn that the CRM is off (a 200 skip instead of a 401). Nothing else is revealed.
- `authLinks.destinationFor` and the « inscription-compte » page still use the role home; a reception account with the CRM off takes one extra redirect from `/crm/today` to `/dashboard` there.
- Pre-existing, not caused by this change: on an empty database the « Horaires du centre » card shows « Horaires indisponibles » until a first follow-up policy exists, and that card is the only screen that publishes one. Existing suites publish the first policy through `crm_create_followup_policy`; the walk-through did the same as the director, then published the next version through the card.

## Browser walk-throughs (private local stack, synthetic data, 2026-12-05)

Built application (production build, Sentry off) against a private local stack at 146; one synthetic director, one synthetic reception account, one synthetic teacher and group.

- **Director, certificates (passed).** With every switch on, the menu shows « Certificats » under « Portfolios & Certifs ». Paramètres › Modules › Certificats off asks for confirmation, saves (« Certificats : désactivé »); the menu entry disappears while « Portfolios » stays; `/certificates` redirects to `/dashboard`; the activity log shows one `UPDATE center_modules enabled` row by the director. Turned back on: the entry returns and `/certificates` opens.
- **Opening hours first (requirement 1).** The director published the opening hours (version 2, through the « Horaires du centre » card; version 1 through `crm_create_followup_policy` as the director, see the remark on empty databases above), then turned all eight modules off through the card (10 journal rows in all).
- **Reception, all eight off (passed).** Signs in and lands on `/dashboard`; `/crm` redirects to `/dashboard`; the menu shows only the core. Then: created a learner (`/students/new`); booked a placement test (`/placement-tests`) and entered its result (level Child 2, score 42; « Résultat saisi »); « Inscrire et encaisser » from the learner file → « Enregistrer et générer le reçu » (receipt `EH-2026-00002`, 1 000 MAD paid of 3 000); « Imprimer A5 » produced the PDF (« PDF A5 prêt… »); added the learner to the group (1 / 12, enrollment carries the group); recorded attendance (« Présences enregistrées », 1 présent). The learner file showed no family accounts, authorized adults, assessments or prospect marker. No step needed a module.
- **Test-clock note.** A placement result can only be entered once the test's start time has passed; the synthetic test was moved to 12:00 of the same day in the local database (a fixture shift) instead of waiting for the slot.

## Cost of the extra middleware read

The middleware reads the profile and the switches in parallel. Measured on the private local stack through the API gateway with a reception session, 200 runs after warm-up: profile read alone p50 1.6 ms / p95 2.3 ms; profile and switches together p50 2.1 ms / p95 3.0 ms (switch read alone p50 1.8 ms). Added cost about +0.5 ms p50, +0.7 ms p95 locally; in Production it is one extra parallel request to the same database, so the added time is the difference between the two round trips, not their sum. No visible delay.

## Inventory re-measured at 145 (prerequisite 3)

Clean local database at 145, same queries for every module.

| Item | Plan | Measured | Note |
| --- | --- | --- | --- |
| `crm_*` tables (functions only, no policy) | 37 | 37, none with a policy | equal |
| `crm_*` functions / callable by `authenticated` | 121 / 74 | 123 / 74 | two more functions, none callable by signed-in staff |
| `dismissal_logs` / `authorized_adults` policies | 6 / 4 | 6 / 4 | equal |
| `family_links` | functions only | no policy | equal |
| `messages` / `notifications` / `announcements` policies | 8 / 6 / 6 | 7 / 6 / 6 | `messages` has 7 |
| `assessments` / `certificates` / `portfolios` policies | 10 / 6 / 13 | 10 / 6 / 13 | equal |
| `portfolios` triggers | 4 | 6 | the two extra are the generic `receptionist_no_truncate` and `log_activity_t` |

None of the differences changes the design: no table policy or function is touched by 146.

## Rehearsals

- 145 → 146 (`scripts/test-module-switches-146-upgrade.mjs`): passed. The « previous application build works against 146 » point is shown by equality: every pre-existing object's definition and privileges and every pre-existing table's rows are unchanged by 146, so the previous build sees exactly the database it knew.
- The edited 144 → 145 rehearsal passed locally with 146 present in the migrations folder.

# Release record (M2–M6) — 2026-12-06

**RELEASED: MIGRATION 146 APPLIED / PR #254 MERGED AND DEPLOYED / PRODUCTION VERIFIED READ-ONLY (2026-12-06); DIRECTOR-SIDE LOOK ON SCREEN THE SAME DAY. ONE OWNER DEVIATION: NO BACKUP.** Closeout step M8, written on 2026-12-07 by the architecture session of the next reviewed pull request (the [branding and contacts plan](branding-contacts.md)), under the standing rule that closeout records ride in the next pull request that goes to an independent review. **Sources:** the coordinator's [ledger](../../ai/SAAS_LEDGER.md), entries of 2026-12-05 and 2026-12-06, the coordinator's brief to this session, and GitHub (the pull request's merge, read by this session: merged 2026-12-06T19:46:35Z at head `8f2307ea89deede0dde1bfb360eed845af7f680d` as `e8b9c6e6f664e754653f44d03ccf63232ee6efcf`; Verify run 47693504650 on that commit, success). This session made no Production access and read no file of the private kit; every Production fact below is as the ledger states it.

## Differences from this plan

1. **Step M3 was skipped: no backup (owner's decision).** Asked for the backup approval on 2026-12-06, the owner first answered « Not now », then « release without one ». So for this release there was **no dump, no restore proof and no rehearsal on a restored copy**, although D10 = A was approved. **The latest proved full backup is still the kit of 2026-11-30**, taken before migrations 144, 145 and 146. Production offers no automatic backup. The guarded wrapper, its dry run and the owner's separate approval of the release stayed in force. Migration 146 is additive (it deletes and rewrites nothing).
2. **M2's catalogue comparison was not literally « equal ».** The plan's step M2 asks for a digest equal to a clean build at 145. Outside Supabase's own platform schemas, Production had exactly four extra items and nothing missing or changed: the constraint `receipts_number_required` (the approved data step of 2026-10-28, already recorded as a Production-only difference) and the trigger `receptionist_no_truncate` on three storage tables (created by migration 077 depending on the platform version; listed in [WORKFLOWS](../../ai/WORKFLOWS.md#guarded-release-wrapper)). Inside the platform schemas the differences were platform-version objects that no migration creates. The coordinator reported this to the owner as a difference with its explanation, not as a pass.
3. **M6 was a look, not the plan's full check.** The plan's M6 asks the owner to turn one module off and on and to check reception's home and menu. What was done is the director-side look described below, which changed nothing. Turning a switch off and on in Production, and the views of a receptionist, a teacher and a family account, are **not covered**.

Already recorded in the [implementation record](#deviations-from-the-plan): four test files outside the manifest were edited on the owner's approvals, and review finding B1 with its accepted limit.

## Steps

| Step | Owner's words | What happened |
| --- | --- | --- |
| M1 review | — | Round 1 at `e4ca9ef0cc1721df2b45c5f35379b38ad49157ad`: CHANGES REQUIRED (B1, the storage sign path). Re-review at `8f2307ea89deede0dde1bfb360eed845af7f680d`: READY FOR FINAL REVIEW, no blocking or important finding; one minor note (the real-function suite covers parent and director only). Verify 47576619446 green on that head |
| M2 pre-checks | « Approve pre-checks » | 2026-12-06, 14:24:32–38 UTC: six read-only queries from the reviewed files, each with `transaction_read_only = on`. Ledger complete to 145, no 146; no object with a name 146 creates; its four preconditions pass; catalogue comparison as in difference 2. Counts per module for the owner's later choices, and the added count of legacy unclassified files in the `portfolios` bucket (one, unbound), are in the ledger entry of that day. Nothing written; no name or record content selected |
| M3 backup | « Not now », then « release without one » | **Not run** (difference 1) |
| M4 release | « Approve 146 + merge » | 2026-12-06: fresh read-only re-check 19:45:48–52 UTC, clean (ledger 145, digest equal to M2's); dry run `DRYRUN_OK`, nothing kept; **one real run, committed between 19:46:14 and 19:46:15 UTC** (`M146_COMMITTED`), once, no retry |
| M4 post-checks | — | Read-only, all pass: ledger 001–146; `center_modules` with row security on, no policy and no application-role grant; eight rows, every switch on; `get_module_switches()` executable by `authenticated` and `service_role`, `set_module_switch` by `authenticated` only, `module_security.is_on` by no application role; the application digest of every pre-existing object unchanged, the only additions being 146's; the anonymous role's picture unchanged |
| M5 merge | same approval | Squash merge of the reviewed head `8f2307ea89deede0dde1bfb360eed845af7f680d` as `e8b9c6e6f664e754653f44d03ccf63232ee6efcf` at 19:46:35 UTC; GitHub `Production` deployment `8331589166` `success` at 19:47:57 UTC; Verify 47693504650 on `e8b9c6e` green |
| M6 on screen | « Yes, check it » | 2026-12-06: the coordinator looked in the browser with the director session and changed nothing. Seen: the « Modules » tab in Paramètres with its explanatory text and eight switches, all on and usable; the menu with every group; the pages for prospects, tasks, dismissal, messages, notifications, assessments, certificates and portfolios open; no console error. Not covered: see difference 3 |
| M7 switches | — | The owner's own step in Paramètres. No change is recorded; every switch is on |
| M8 closeout | — | This record, with [CURRENT_STATE](../../ai/CURRENT_STATE.md#module-onoff-switches-msw-r2--released-2026-12-06-migration-146) and [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md#saas-work-queue--decisions-2026-11-28) |

## Not done, and open

- **Restore:** `scripts/rollback/146_module_switches_restore.sql` was not run.
- **Open:** a switch turned off and on in Production (M7, the owner's own action); the on-screen views of a receptionist, a teacher and a family account; a fresh proved backup.
