> **Status: APPROVED, ARCHITECTURE ONLY** (Maroine, 2026-12-20, at head `f9fbe16a4dee26395f7d97e1de0148ae1f8f11bd`, in the owner's words « Approve as recommended », D1–D14 = A, with D5 = A and not A′; see the [approval record](#approval-record)). Revision EDL-r2, re-reviewed READY FOR FINAL REVIEW on that head; two review notes are bound to the implementation ([review notes](#review-notes-carried-into-the-contract)). **Implementation (2026-12-24):** PR 1 (#265, migration 149) and PR 2 (#269) **released** on 2026-12-23 ([release record](#release-record--steps-l1l8)); PR 3 (#270, the director's cards) **built, not merged** ([implementation record](#implementation-record--pull-request-3-270)); its merge (L9) needs the owner's approval and comes no earlier than 2026-12-24 22:50 UTC.
>
> **Status at proposal: PROPOSED, ARCHITECTURE ONLY** (revision EDL-r2, 2026-12-20; Tier 3; item 3(d) of the SaaS queue; EDL-r1 of 2026-12-19 corrected after its independent review, see [what changed](#what-changed-in-edl-r2)). Written from `origin/main` `866eaa9ec0950f8c93949968e59f4d15ab845fd4` by the architecture session; no application code, no migration file and no Production access. **Nothing here is approved:** decisions D1–D14 are open, and the implementation, migration 149, every Production read, the backup, the release, the function's redeployment and every merge each need the owner's own explicit approval.

# Owner summary

**Programmes, levels, age bands and terms become lists that each centre edits.** This is item 3(d) of the SaaS queue, the fourth and last step-1 outcome for the « Essentiel » modules in the [SaaS decisions brief](../../saas-decisions-brief.md). Today English Hills' own vocabulary is written into the code and into the database's rules: ten programmes, thirty-six level names, four age categories and four terms. Half of the work was already done in November (migration 140 put the programmes and their levels in two tables), but those tables are only read for prices and for prospects; every form, every database check and several rules still use the typed values. After this work, the lists in the database are the only source, the director edits them in Paramètres, and a second centre runs with its own catalogue. English Hills keeps exactly today's lists and sees no difference.

## What will change

- **Four lists per centre:** programmes (with their levels), age bands and terms. Each item has a **stored value that never changes** (it is what learners' files, groups, enrollments and receipts keep), a name shown on screen, an order, and a state: offered or retired.
- **The database checks read the lists.** Nineteen checks that today contain English Hills' values written out (« the programme is one of these ten », « the level is one of these thirty-six ») become links to the lists. A value that is not in a list is still refused, exactly as today. Two level fields that have no check today (the level of an enrollment and of a charge) get the same link, so that « in use » is true for every place a level is stored.
- **The rules attached to a programme become properties of the programme.** Today the code says « Mise à niveau, Adults, Summer Camp and One-to-One need course dates », « One-to-One has one seat », « Yearly is the programme of a new file ». These become three properties of each programme, filled for English Hills with today's answers.
- **Every form reads the lists** instead of its own typed copy: learners, groups, enrollments, payments, placement tests, notes, portfolios, certificates, the timetable, reports, the portals, the CSV import and the receipt e-mail.
- **Four lines stay the application's own** in every centre: « Autre programme » (the free line of a payment), « Ancien solde » (old balances), and the two online programmes. Their codes are the only programme codes left in the code. One old level name, « CECRL », which only old receipts and old balances may carry, is kept the same way: history only, never offered.
- **English Hills sees no difference.** Its lists start with exactly today's values, in today's order. Tests compare every picker, every rule and every receipt with recordings made from today's code before anything changes. The only exceptions are the ones you choose (D9, D10, D11).

## What staff/users will be able to do

- **Director:** in Paramètres › « Catalogue », add a programme, change the name shown on screen, choose its levels, reorder, retire or bring back an item, and delete an item that was never used. The same for age bands and terms in two new small cards. Each change is written in the activity log.
- **Everyone else:** nothing new. The same screens with the same choices, now read from the lists.
- **A future client centre:** its own programmes, levels, age bands and terms from the first day, once the « new center » script (item 4) has set them.

## What remains restricted

- **Stored values never change.** No learner file, group, enrollment, charge or receipt is rewritten, by the release or by any later edit of a list. An issued receipt keeps its stored programme code, level, school year and amounts.
- **An item that has been used cannot be deleted,** by anyone, the database refuses it. It can only be retired: it is no longer offered for new choices, and everything that already uses it keeps working.
- **A level's or a term's name cannot be changed once used** (D3). A typing mistake is corrected while the item is still unused; later, the item is retired and a new one added.
- **What a programme means cannot change once used** (D6): whether its groups need dates, whether it is an individual course, and its public (children, teens, adults, everyone).
- **The school year stays 1 September to 31 August** for every centre (D7).
- **Payments are not rebuilt.** The payment functions are not touched. The free line « Autre », the old balances and the online programmes keep their fixed codes.
- **Receipts: two rules replaced, nothing else.** The receipts table's two typed rules (programme, level) become links, like those of the other tables. No receipt row, number, counter, trigger or function changes.
- **The online classroom is not touched.** Its two programmes stay as they are; the new commands refuse to change them.
- **The help guide keeps English Hills' examples,** as decided for item 3(b) (D8 there).

## UI impact

- Paramètres › « Catalogue »: the existing card (prices, « Proposé aux prospects ») gains, for each programme, its name, its levels, its state and an « Ajouter un programme » button. Two new cards: « Tranches d’âge » and « Termes ». Other staff do not see these cards, as today.
- The « Terme actuel » tab becomes the « Termes » card (D9). The read-only block « Programmes & services » on the « Informations » tab, which lists five typed lines that are not the real programmes, is removed (D10).
- Everywhere else: no visible change at English Hills. While the lists are loading, a picker is empty and disabled for a fraction of a second instead of showing typed values; if the lists cannot be read, the form says so in French and saves nothing.

## Database impact

- **One migration (149).** It adds two small list tables (age bands, terms) and one list of level names; adds a few columns to the two existing catalogue tables; replaces nineteen typed checks by links to the lists, two of them on the receipts table; adds two links where no rule exists today (the level of an enrollment and of a charge); and **re-creates sixteen existing functions**, each changed only where it names English Hills' values.
- **It rewrites no existing row** in learners, groups, enrollments, charges, receipts or any other business table, and deletes nothing. The release proves it by comparing fingerprints of those tables before and after, inside its own transaction.
- **No payment function is re-created.**

## Important security decisions

- **Only the director changes a list,** through commands that check the role, check that nobody else changed the item in between, and write one activity-log entry. Nobody has direct write access to the list tables. No anonymous access; no new route.
- **The database itself protects history:** an item in use cannot be deleted, and a stored value cannot be renamed, whatever the screen sends.
- **« Retired » is enforced by the database for new choices,** not only hidden in the forms: a new group, enrollment, learner file or charge cannot pick a retired item. A row that already carries it stays valid, editable and payable. One case continues on purpose: paying a balance that already exists in a retired programme still records the learner's enrollment for it. A learner who has neither an enrollment nor a balance in a retired programme cannot be placed in one of its groups (D5).
- **What the director types is untrusted text:** limited in length, refused when the receipt PDF cannot print it, escaped in the e-mail, and never used to build a database command.
- **The receipt e-mail function** reads the programme names from the database when it sends, with the service key it already has. It is redeployed once. If it cannot read them, it sends nothing and marks the e-mail failed, so « Réessayer l’email » works later.

## Risks / owner review points

1. **The migration is wide.** It replaces nineteen checks and re-creates sixteen functions, among them enrollment, placement, the school-year close and one family-invitation rule. Each function changes in one or two lines; a test compares every re-created function with today's text and allows only the named lines to differ; another test asks the old and the new rule the same questions (every programme with every level, valid and invalid) and requires the same answers. A prepared script puts back today's checks and functions.
2. **The release fails closed if Production holds a value that is not in the lists.** Turning a typed check into a link makes the database re-read every stored value. The read-only pre-checks count the stored values first (counts only, no names); any surprise stops the release before it starts. The two level fields that have no rule today are the likeliest place for such a surprise: correcting a stored value would be its own decision.
3. **The receipt e-mail function is redeployed** (a Production step) with the same « no JWT check » setting as today, or receipt e-mails stop. A mistake leaves e-mails « failed » (nothing lost, retryable) and is undone by redeploying today's version.
4. **A reprinted receipt shows the programme's current name** (D4). The receipt stores the programme's code; the name is read when it is printed, as today. If a director renames « Programme annuel », an old receipt reprinted shows the new name, with its original number, date and amounts. The activity log keeps every rename with its date.
5. **A programme's rules are fixed once it is used** (D6). English Hills' ten programmes are all in use, so their rules stay as they are for good. A centre that wants another rule creates a new programme.
6. **Retiring is not deleting.** A retired programme keeps its open groups, its learners and its unpaid balances; only new choices are refused (D5). Staff may be surprised that a retired programme still appears on old records: the card says so. The director's « placement without a paid enrollment » is refused for a retired programme's group unless the learner already has an enrollment or a balance in that programme: bring the programme back first.
7. **A new centre's database starts with English Hills' lists** until the item 4 script replaces them, exactly as for the identity and the receipt settings. In an empty database nothing is in use, so the script can replace them freely.
8. **The backup.** The release drops and replaces checks, so your standing rule asks for a full backup proved by a restore (D14).
9. **Three small visible changes** are proposed at English Hills, each your choice: the « Termes » card instead of the « Terme actuel » tab (D9), the removal of the typed « Programmes & services » block (D10), and the default year of a new certificate or portfolio, which is still « 2025-2026 » today (D11).

---

# What the brief asks for

The coordinator's brief for item 3(d): programmes, levels, age bands and terms as editable lists, so that another centre runs the application with its own catalogue instead of English Hills' typed values. The plan must inventory every place these values are typed or stored (code, migrations, constraints, functions, CRM, finance, reports, portals, guide, tests) with file and line evidence; say what is already a table and what is typed; propose options and a recommended design (where the lists live, who edits them, how existing rows and history stay exact, what happens when an item is renamed, retired or still in use, how finance and enrollment rules keep working); give the security review points, invariants, test strategy, release sequence with owner gates, stop conditions, a pull-request split and the owner decisions with a recommendation each. English Hills must stay identical after the release, with the proof. One database change at a time (148 is the latest applied migration; 149 is the next free number). The online module is never touched. Plan only.

## What changed in EDL-r2

The independent review of EDL-r1 (PR #264 at `f120a0d3`) asked for changes: no blocking finding, three important ones, notes and two test gaps. Each was checked against the migrations before this revision.

| Review point | Correction |
| --- | --- |
| **1 — the receipts table was both changed and forbidden** | The plan now says the same thing in the owner summary, the manifest, the stop conditions, invariant 13 and the contract: **allowed,** the replacement of the two typed checks `receipts_session_type_check` and the level check of `receipts.niveau` by links; **forbidden,** any receipt row, the numbering and its counter, every trigger on the table, every function that writes it, and any other column, constraint, policy or privilege of the table |
| **2 — the « follows another row » exception contradicted invariants 5 and 8** | [Rewritten](#a-newly-chosen-value-must-be-offered). (a) `Legacy` and the history level `CECRL` are refused on learners, groups and enrollments by plain checks that no exception can pass; the exception never applies to a system line. (b) The exception is narrowed: an enrollment **that already exists** may follow its group or a charge; a **new** enrollment may carry a retired programme only when a charge of the same learner and school year already carries it (a payment on an existing balance). A direct placement of a learner with no enrollment and no such charge in a retired programme's group is refused; D5 says so |
| **3 — `enrollments.level` and `charges.level` were missing** | Both are in the [inventory](#what-is-still-typed-in-the-database) (finding 12) and in the L2 census, and are **linked** to the list of level names, so the database's own refusal to delete a level in use covers them. The wrong sentence about a new charge's level is corrected |
| Notes | The [replacement of each function's typed list](#what-each-re-created-function-asks-instead) is named; `CECRL` no longer widens any column (a history level, refused everywhere except receipts and charges); the `Legacy` row is inactive, with the evidence that `get_catalogue()`'s readers filter on it; security point 9 says what decides a race on a programme-and-level pair; `academic_security.egc_cleanup_c5` is in the inventory; the two counts are corrected (28 direct importers, 45 with the indirect ones; `'Yearly'` on 51 lines in 22 files); the CRM's eight-code rules keep refusing the online programmes |
| Test gaps | Added to the [test strategy](#test-strategy): a new enrollment by direct placement in a retired programme; `Legacy` and `CECRL` reaching a learner, a group or an enrollment through the exception |

Decisions D1–D14 keep their recommendations; D5 now states the placement case.

# Verified current state

## Baseline and evidence limits

- **Code:** `origin/main` at `866eaa9` (PR #263, the second pull request of item 3(c), merged on 2026-12-19). Latest migration **148**; next free number **149**.
- **How the database side was measured:** from the text of migrations 001–148, with a script that indexes every function definition (664 names, 1,100 definitions) and keeps the latest body of each, and a second scan of every `create view`, `create policy`, `alter policy`, `create index`, `create trigger`, `create type` and `create domain` statement. **No local database could be built in this session** (the local container engine did not answer), so nothing here was read from a live catalogue. The first step of the implementation repeats the census on a clean local database at 148 (contract, prerequisite 3) and reports any difference.
- **Production, from records only** (this session read nothing in Production): on 2026-11-26 the catalogue held 10 programmes, 78 levels, 0 prices, 11 origins and 14 close reasons ([B2 release record](receptionist-workflow.md#release-record-pr-b2--2026-11-26)). Which stored values exist in Production is not knowable from the repository; step L2 counts them.
- **Line numbers** are those of the files at the baseline.

## What is already a table

Migration [140](../../../supabase/migrations/140_catalogues.sql) (released 2026-11-26) created the catalogue; [141](../../../supabase/migrations/141_desk_academics.sql) added the ages.

| Object | Content | Who uses it today |
| --- | --- | --- |
| `public.programmes` (140:76–87, seed 89–100) | 10 rows: stored code, French label, public (`enfants`, `ados`, `adultes`, `tous`), « proposé aux prospects », enrollable, active, order, version | `crm_leads.session_type` is linked to it (140:190–195); `crm_security.programme_selectable` (140:282); `get_catalogue()`; the « Catalogue » card |
| `public.programme_levels` (140:102–111, seed 113–125) | 78 rows: 13 levels for Yearly, 17 for Adults, 6 (A1–C2) for each of the eight other programmes; minimum and maximum age (141:77–82) | The age rules of learners and placement tests (141:97–113, 130–158, 434, 533); `get_catalogue()` |
| `public.programme_prices` (140:129–139) | Optional price per programme and school year, append-only | Both payment screens (pre-fill) |
| `get_catalogue()` (140:1486), `catalogue_set_price` (140:1513), `catalogue_save_programme` (140:1543) | Read for admin, director and reception; the director sets a price or « proposé aux prospects ». **No command adds, renames or retires a programme or a level.** | `src/lib/useCatalogue.js`, `src/components/settings/CatalogueCard.jsx` |

The product rule since then: stored codes in finance and academic tables never change; every screen, receipt, portal and report shows the French label ([PRODUCT_RULES](../../ai/PRODUCT_RULES.md), « Catalogues »). The catalogue is a core object, visible when the CRM is off ([module switches plan](module-switches.md#relation-to-the-other-essentiel-outcomes)).

## What is still typed in the database

**Checks that list the values (19),** and two level columns with no check. No view, policy, index, trigger condition, type or domain names any of these values; only these checks and the function bodies below do.

| Values | Columns and latest definition |
| --- | --- |
| The ten programme codes | `groups.session_type`, `students.session_type` ([117](../../../supabase/migrations/117_online_learning_pilot.sql):26–32); `enrollments.session_type` (117:34–36); `charges.session_type` and `receipts.session_type`, with `Legacy` (117:38–44); `crm_form_mappings.default_session_type`, eight codes ([086](../../../supabase/migrations/086_crm_meta_ingestion.sql):20) |
| The 36 level names | `groups.niveau`, `students.niveau_cefr`, `teachers.niveaux_autorises` (a list per teacher), `assessments.niveau_actuel`, `assessments.niveau_cible`, `receipts.niveau` (with `CECRL`), `placement_tests.niveau_recommande`, `portfolios.niveau`, `certificates.niveau_complete` ([049](../../../supabase/migrations/049_session_scoped_groups_and_levels.sql):45–154) |
| A level with **no check at all** | `enrollments.level` ([072](../../../supabase/migrations/072_paid_enrollment_without_group.sql):11) and `charges.level` ([055](../../../supabase/migrations/055_receipt_charge_payments.sql):28): free text. The old balances were imported with their receipt's level (055:135), so a charge may carry `CECRL` |
| The level rule by programme | `programme_levels_valid` (140:109), which calls the typed rule below |
| The four age categories | `students.age_category` ([001](../../../supabase/migrations/001_initial_schema.sql):104) |
| The four terms | `groups.terme` (001:81), `portfolios.terme` (001:307). `assessments.terme`, `certificates.terme` and `payments.terme` are free text (001:184, 236, 335) |
| Six group categories | `groups.categorie` (001:83); the old `receipts.categorie` and `receipts.type_cours` (001:144–149, optional since 055:91–93) |

**Column defaults.** `students.session_type` and `groups.session_type` are required and default to `'Yearly'` (029:8, 049:8). The payment function relies on it: it creates the file of a new payer without naming a programme ([144](../../../supabase/migrations/144_unused_features_removal.sql):924–926).

**Function bodies that name the values** (latest definitions).

| Function | Where | What is typed |
| --- | --- | --- |
| `operational_security.valid_session_level` | 117:216–227 | Which levels each programme accepts, as patterns (224–225). Called by `create_enrollment`, `save_enrollment_changes`, `save_receptionist_enrollment`, `save_receptionist_group`, `save_receptionist_student` and the check of `programme_levels` |
| `crm_security.valid_enrollment_level` | [084](../../../supabase/migrations/084_crm_enrollment_and_conversion.sql):126–131 | The same patterns, for prospects' enrollments |
| `crm_start_enrollment`, `crm_reserve_without_payment` | [139](../../../supabase/migrations/139_people_identity.sql):2202, 2876 | The list of programmes an enrollment may name (ten codes; nine without `Other`) |
| `save_receptionist_enrollment` | [127](../../../supabase/migrations/127_enrollment_at_payment.sql):728–729 | The ten codes |
| `crm_get_marketing_cohort` | 140:1361 | Eight codes accepted as a filter |
| `academic_security.course_dates_required` | [128](../../../supabase/migrations/128_course_dates_close.sql):75 | The four programmes whose groups need dates |
| `academic_security.year_close_rows` | 128:173 | The same four plus the two online codes: enrollments that wait for a course across the year close |
| `academic_security.guard_course_group` | 128:269 | `One-to-One` has one seat |
| `academic_security.main_group_for` | [120](../../../supabase/migrations/120_enrollment_group_consistency.sql):140 | A `Yearly` group is preferred as a learner's main group |
| `save_receptionist_student`, `save_receptionist_group` | 144:556–621; 141:727–745 | `'Yearly'` when no programme is sent |
| `academic_security.category_ages`, `academic_security.student_rules` | 141:85–93, 148–149 | The four age categories and their ages |
| `portal_security.check_family_selection` | [123](../../../supabase/migrations/123_portal_readiness.sql):761–764 | A learner in « Young Learners (6-12) » has no account of their own: the parent is invited |
| `create_charge_payment`, `create_charge_payment_financial`, `crm_enroll_and_collect`, `close_school_year_preview` | 139:2485, 2519, 2536, 2714; 144:855, 946, 953; 128:666 | `Other`: the free line of a payment, which needs a description and never becomes an enrollment |
| `create_charge_payment_financial` | 144:856, 997–998 | `Yearly`: two lines kept for charges created before the Premium formula was retired |
| `online_security.is_online_type`, `enforce_online_capacity`, `online_save_course`; `save_receptionist_group` (141:727, 766); `crm_security.d7_rows` (141:855); `year_close_rows` (128:160) | 117:485, 894, 923 | The two online codes (the online module, not touched) |
| `create_public_registration` | 127:967 | `'Yearly'` by default; the public registration path is retired |
| `academic_security.egc_cleanup_c5` | 120:1788 | « Mise à niveau »: a one-time clean-up of October 2026, guarded so that it runs once; inert, not touched |

**The school year** is a fixed rule, not a list: it starts on 1 September in `public.centre_school_year` ([125](../../../supabase/migrations/125_audit_follow_ups.sql):52–55), `academic_security.school_year_on` (120:97–101) and `crm_security.enrollment_year` (125:1001–1010); its written form `YYYY/YYYY` is checked on charges, receipts, enrollments and prices (057:7, 14; 072:12; 140) and inside three functions (139:2204, 2878; 144:945); groups store it as `YYYY-YYYY` (128:195).

## What is still typed in the application

| Values | Where |
| --- | --- |
| Programmes: codes, labels, public, flags | [`src/lib/programCatalog.mjs`](../../../src/lib/programCatalog.mjs):21–31, 37–48, 51–54, imported directly by 28 files and through `src/lib/academicPrograms.js` by 17 more (45 in all); a second copy of the labels in [`supabase/functions/sendReceiptEmail/programmeLabels.mjs`](../../../supabase/functions/sendReceiptEmail/programmeLabels.mjs):5–17; a test keeps the three equal (`scripts/test-catalogue-labels.mjs`) |
| Levels | `programCatalog.mjs`:4–16, 92–106; `src/components/teachers/TeacherForm.jsx`:28–30 |
| Programme rules | `programCatalog.mjs`:76 (course dates), 80 (`Other` has no group); `src/lib/academic/courseClose.mjs`:79–80 and `src/app/(admin)/groups/page.jsx`:64–66 (`One-to-One`); `src/lib/academic/learnerRules.mjs`:8 (ages by public) |
| `'Yearly'` when nothing is chosen | 51 lines in 22 files, for example `src/components/students/StudentForm.jsx`:91, `src/lib/reportData.mjs`:84–101, `src/lib/enrollmentWorkflow.mjs`:28–31, `src/app/(admin)/groups/page.jsx`:49 |
| Other typed programme lists | `src/lib/crm/funnel.mjs`:34 and `src/lib/crm/intake/form.mjs`:2 (eight codes); `src/lib/statusColors.js`:49–58 (a colour per programme) |
| Age categories | `src/lib/academic/learnerRules.mjs`:9–14; `src/lib/ui/presentation.mjs`:15 (French labels); `src/app/(admin)/students/page.jsx`:130; `src/app/(admin)/students/import/page.jsx`:39; `StudentForm.jsx`:39, 50; and four places that test « Young Learners (6-12) » by name: `src/app/(admin)/dismissal/page.jsx`:39, `src/app/(admin)/parent-portal/page.jsx`:187, `src/components/students/FamilyLinksPanel.jsx`:15, `src/lib/portal.js`:99 |
| Terms | `src/app/(admin)/settings/page.jsx`:391; `assessments/page.jsx`:27, 98, 233; `teacher-portal/page.jsx`:51, 123; `portfolios/page.jsx`:26, 42; `certificates/page.jsx`:20, 29; `groups/page.jsx`:188, 347; `timetable/page.jsx`:85 |
| School year | `src/lib/centreClock.mjs`:36–40 and `src/lib/receiptPresentation.js`:6–13 (September); a typed list of years in `settings/page.jsx`:392; a typed default « 2025-2026 » in `portfolios/page.jsx`:42 and `certificates/page.jsx`:29 |
| Group categories | `groups/page.jsx`:49, 78–79, 164 |
| « Programmes & services » | `settings/page.jsx`:26–32: five typed lines, replaced by the `programs` field of the old `app_config` row `center_info` when it exists (483–495) |
| The help guide | Examples only (`src/app/(admin)/helpdesk/GuideContent.jsx`:1153, 1836 and the term filter at 1378–1406) |
| Tests | 145 files under `scripts/` use English Hills' values as their fixtures; they are the regression net of this work and stay as they are |

## Findings

1. **Two sources for the same lists.** The catalogue tables exist, but the forms, the checks and the rules above do not read them. A programme added to the table today would be refused by five checks and unknown to every form.
2. **A stored service line is read through the label list when it is shown.** Charges and receipts store « `Yearly · 2026/2027` » (the code); `serviceLine()` turns the code into the French label when a screen, a PDF or the e-mail prints it (`programCatalog.mjs`:66–72). An issued receipt therefore already shows the label of the day it is printed.
3. **The e-mail function has its own typed copy of the labels.** A renamed or new programme would print the old name, or the bare code, in the e-mail until the function is redeployed.
4. **« Terme actuel » saves a setting nothing reads.** The tab writes `current_term` and `current_year` in `app_config` (`settings/page.jsx`:394–430) and says they are the default of the notes, portfolio and report-card forms; no form reads them. Each form opens on « Sept–Déc » typed in its own code.
5. **A stale default year.** A new portfolio or certificate proposes « 2025-2026 » (`portfolios/page.jsx`:42, `certificates/page.jsx`:29), although the current school year is 2026/2027.
6. **« Programmes & services » is not the catalogue.** The block on the « Informations » tab lists « Young Learners (6–12 ans) — A1 à B1 » and four similar lines, which are neither programmes nor levels of the catalogue.
7. **One age category carries access rules.** « Young Learners (6-12) » decides who appears on the dismissal screen, whether a notice goes to the parent, and that the child gets no account of their own. These rules test the category's name.
8. **A check that calls a rule reading its own table cannot be kept.** `programme_levels_valid` works today because its rule is a typed pattern. Once the rule reads `programme_levels`, a restored backup would refuse its own rows while loading them. The check is dropped in the same migration.
9. **The group « Catégorie » is a fifth typed list** (six French words). No rule reads it. It is not in the brief's four lists (D12).
10. **Old settings rows.** `app_config` still holds `center_info`, the five identity rows of migration 001, `current_term` and `current_year`; nothing reads them after this work, apart from finding 4's tab. Item 3(b) left their removal to this item ([relation section](branding-contacts.md#relation-to-the-other-outcomes)). In a new centre's database the 001 rows would be English Hills' name, e-mail and address (D13).
11. **A new charge may name `Legacy` today.** The check on `charges` accepts the code, and no function has created such a charge since the old balances were imported (055). The design closes this.
12. **Two level fields have no rule.** `enrollments.level` and `charges.level` accept any text. The enrollment commands check the level they are given (`valid_session_level`, `valid_enrollment_level`), but the payment function stores a charge's level as sent: nothing in `create_charge_payment_financial` validates it, and what refuses an unknown level today is the receipt's check, when the receipt copies its charge (144, the receipt insert of the same function). A charge without a payment, or a row written by an older function, may therefore hold a value outside the 36 names; only Production can say (L2).
13. **Lag noted, not fixed here:** [CURRENT_STATE](../../ai/CURRENT_STATE.md) does not yet record the merge of #263; the coordinator's [ledger](../../ai/SAAS_LEDGER.md) does. This plan relies only on the merged code.

# Scope and non-goals

**In scope:** the four lists and their commands; the properties of a programme; the nineteen checks (two of them on the receipts table) and the two unchecked level columns; the sixteen functions of the [manifest](#object-manifest-migration-149); the application's readers of the lists; the receipt e-mail function's labels and its redeployment; the three settings cards; a ratchet that keeps typed values from coming back; the « Terme actuel » tab, the « Programmes & services » block and the stale default year, as D9–D11 say.

**Not in scope:** any change to a stored business row; the payment functions; receipt rows, numbering, voids, corrections, the receipts table's triggers and the delivery rules; the school-year rule (D7); prices (unchanged); a level's age limits per level (they keep following the programme's public); colours per programme (a new programme gets the neutral colour); the group « Catégorie » (D12); the CRM's origins and close reasons (already lists since 140); the online module and its two programmes; the help guide; the public registration path (retired); the « new center » script itself (item 4).

# Options considered

## Where the lists live

- **In each centre's database, edited in Paramètres (chosen).** One database per centre is the SaaS decision; the catalogue tables of migration 140 are already there; the database's own checks can read them.
- **In the code, one file per centre.** Rejected: the brief asks for the same code everywhere, with settings only.
- **In a deployment variable or a file per deployment.** Rejected: a director cannot edit it, nothing records a change, and the database's checks cannot read it.
- **In the key/value table `app_config`.** Rejected: admin can write it directly, it has no version check, and nothing can be linked to a value inside it.

## What a stored value is

- **Keep today's stored codes and names as the keys (chosen).** No business row is rewritten, and English Hills' history stays byte for byte.
- **Replace them by generated identifiers in every table.** Rejected: it would rewrite learners, groups, enrollments, charges and issued receipts.

## How the database refuses an unknown value

- **Links to the lists (foreign keys) (chosen).** Declared in the database's catalogue; the same link refuses to delete an item that a row uses; a restored backup loads cleanly.
- **Checks that call a lookup function.** Rejected (finding 8): a backup restored table by table would refuse rows whose list is not loaded yet.
- **Triggers only.** Rejected as the main mechanism: nothing in the catalogue shows the dependency, and « in use » would have to be re-counted by hand. Kept only where a link is impossible (a teacher's list of levels) and for the rule « a newly chosen value must be offered ».

## How a programme's rules are expressed

- **Properties of the programme row (chosen):** course dates required, individual course, default programme.
- **Keeping the typed codes and asking each centre to reuse English Hills' codes.** Rejected: it is the situation this item removes.
- **A general rules engine.** Rejected: three yes/no properties cover every rule the code attaches to a programme today.

## How renaming works (D3)

- **Programmes and age bands have a fixed code and a name that can change; levels and terms are their own name, fixed once used (recommended).** It is exactly today's model: programmes and age categories already have a French label over a stored code; levels and terms are shown as stored.
- **A separate display name for levels and terms too.** Every screen, certificate, report card and export that prints a level or a term would have to translate it. Possible later; too wide for this item.
- **Renaming by rewriting history.** Rejected: issued receipts and certificates are never rewritten.

## One release or two (D1)

- **One release, migration 149, for the four lists (recommended).** One mechanism, one rehearsal, one set of owner gates.
- **Two releases:** programmes and levels first (149), age bands and terms later (150). Each is smaller, but every gate is passed twice.

## How screens get the lists

- **One read function for every signed-in role, read once with the session and refreshed after an edit (chosen),** as the module switches and the receipt settings are read.
- **Direct table reads from the browser.** Possible today for programmes and levels; rejected for the new tables: one answer, one place for the role check.
- **Typed values kept in the code as a fallback while loading.** Rejected: another centre would see English Hills' values for a moment, and a stale typed list is what this item removes.

## How the receipt e-mail function gets the programme names

- **It reads them when it sends (chosen),** as it reads the identity and the receipt settings since release 148.
- **Its typed copy, redeployed at each change.** Rejected: a director's rename would not reach the e-mail.
- **Names sent by the caller.** Rejected: the function trusts only what it reads itself.

# Design

## One rule for every list

| | Stored value | Name on screen | Order | Offered or retired | What it means | Deleting |
| --- | --- | --- | --- | --- | --- | --- |
| **Programme** | Code, fixed for life | Can change at any time | Can change | Can change | Public, « dates obligatoires », « cours individuel »: fixed once used (D6) | Only if never used |
| **Level** (of a programme) | Its name, fixed once used (D3) | The name itself | Can change | Can change, per programme | — | Only if never used |
| **Age band** | Code, fixed for life | Can change at any time | Can change | Can change | Ages, « enfant »: fixed once used | Only if never used |
| **Term** | Its name, fixed once used (D3) | The name itself | Can change | Can change | — | Only if never used |

« Used » means that any row stores the value: a learner's file, a group, an enrollment, a prospect, a charge, a receipt, a placement test, a note, a portfolio, a certificate, a teacher's list of levels, a CRM form mapping or a price. Every one of these columns is linked to its list (the teacher's list by a guard on both sides), so the database itself knows what is used; the free-text term columns (`assessments.terme`, `certificates.terme`, `payments.terme`) are the one exception, stated under [Terms](#terms).

## Programmes

`public.programmes` keeps its columns and gains four:

| New property | Meaning | English Hills' starting value |
| --- | --- | --- |
| Course dates required | A group of this programme must have a start and an end date; an enrollment waiting for such a course is kept across the year close | Yes for `Mise à niveau`, `Adults`, `Summer Camp`, `One-to-One`; no for the others (today's list, 128:75) |
| Individual course | A group has exactly one seat | Yes for `One-to-One` only (128:269) |
| Default programme | The programme of a file or a group when none is chosen. Exactly one programme has it; it must be offered and enrollable | `Yearly` (029:8, 049:8 and the typed fallbacks) |
| System line | Marks the application's own lines | See below; empty for the other programmes |

**The application's own lines (D8).** Four lines exist in every centre and cannot be deleted. Their codes are the only programme codes that stay written in function bodies.

| Code | Name at English Hills | Role | What the director may change |
| --- | --- | --- | --- |
| `Other` | Autre programme | The free line of a payment: needs a description, never becomes an enrollment (payment functions, unchanged) | Name, order, offered or retired |
| `Legacy` | Ancien solde | Balances carried over from the old system; history only. **New row** in the list (today the code exists only in two checks), created **inactive,** not proposed to prospects and not enrollable; never offered; refused for learners, groups, enrollments and prospects as today, by plain checks (below) | Nothing |
| `Online`, `Online One-to-One` | Cours en ligne, Cours individuel en ligne | The online module's programmes | Only what is possible today (price, « proposé aux prospects »); the new commands refuse everything else |

**The `Legacy` row changes nothing that is read today.** `get_catalogue()` returns every programme with its `active` field (140:1492–1502); its readers that list programmes keep only the active ones (`src/lib/useCatalogue.js`:17, `src/components/settings/CatalogueCard.jsx`:68), and the price pre-fill looks a programme up by its code (`src/lib/catalogue.mjs`:114). So nothing visible changes at step L5. The command that sets « proposé aux prospects » refuses the row.

**What a link cannot say stays a plain check.** A link accepts every row of its list, so three refusals of today's typed checks are kept as small checks that name only system values (no table is read, so a backup restores cleanly):

| Today's typed check | After 149 |
| --- | --- |
| `students`, `groups`, `enrollments`: the ten codes, without `Legacy` (117:26–36) | Link to `programmes`, and a check « not `Legacy` » |
| `crm_leads.session_type`: linked to `programmes` since 140 (190–195) | The same link, and a check « not `Legacy` » (the new row would otherwise be accepted) |
| `crm_form_mappings.default_session_type`: eight codes, without the two online ones (086:20) | Link to `programmes`, and a check « not `Legacy`, not an online code » |
| `charges`, `receipts`: the ten codes and `Legacy` (117:38–44) | Link to `programmes` only |

**A new programme's code** is its first name, as typed and trimmed: 2 to 40 characters, without the separator « · » used in service lines, and different (ignoring case and accents) from every existing code and name. It is fixed for life; the name on screen starts equal to it and can change later. A readable code matters because a charge's service line stores it (finding 2).

**The two column defaults** (`students.session_type`, `groups.session_type`) read the default programme instead of the word `'Yearly'`. At English Hills the result is the same; the payment function, which relies on the default, is not touched.

## Levels

- **A list of level names** (`public.levels`), filled with the distinct names of `programme_levels` (36 at English Hills) and the history level `CECRL` (below). The eight single-value level columns that have a typed check are linked to it, and so are the two that have none, `enrollments.level` and `charges.level` (finding 12): a level stored anywhere is then « in use » for the database itself, and deleting it is refused by the link, not only by the command's count. A teacher's list of levels, which a link cannot cover, is guarded by a trigger with the same rule.
- **The two new links need Production's values to be in the list.** L2 counts, for each of the two columns, the rows whose level is outside the 37 names (and the empty strings, which a link refuses). Zero is the hope, not a known fact: the enrollment commands check the level they are given, but a payment copies a charge's level to an enrollment unchecked (139:2616). The implementation census also shows that no current function writes an empty string to either column. Anything else stops the release before it starts: correcting stored values is its own owner decision, and the fallback (no link on that column; the delete command's own count as the only guard, stated as such) would be a revision of this plan.
- **What the link changes for a new charge:** an unknown level is refused when the charge is written instead of a moment later when its receipt is written, in the same transaction for a payment; a charge created without a payment is refused at once instead of at its first payment. No screen sends an unknown level. This is a [named difference](#english-hills-stays-identical-how-it-is-proven).
- **`programme_levels`** stays the list of levels of each programme, with their order and ages, and gains « offered or retired ». Its typed check is dropped (finding 8); its level becomes a link to the list of names.
- **The level rule reads the table.** `operational_security.valid_session_level` and `crm_security.valid_enrollment_level` answer « is this level one of this programme's levels » from `programme_levels` instead of typed patterns. With the 78 seeded rows the answers are the same as today for every programme and level (the seed is exactly the set the patterns accept: 13 + 17 + 8 × 6); a test asks both versions every combination. `Legacy` has no level and the rule answers no for it, as today. The exact replacement of each rule is [named below](#what-each-re-created-function-asks-instead).
- **`CECRL` is a history level,** the level's counterpart of `Legacy`: today only `receipts.niveau` accepts it (049:116), and an imported old balance may carry it (055:135). It is one fixed row of the list of names in every centre, marked « history only »: it belongs to no programme, is never offered, and no command changes it. So that the shared list does not widen any column, every other level column keeps today's refusal as a plain check « not `CECRL` » (learners, groups, enrollments, the two note levels, placement tests, portfolios, certificates), and the guard of a teacher's list refuses it. Only `receipts.niveau` and `charges.level` may carry it, and a **new** charge may not (the charges trigger refuses a history value; today nothing would refuse it, and no screen sends it: a named difference).
- **Ages** keep following the programme's public, as migration 141 set them: a new level of an adults' programme starts at 18, of a children's or teens' programme ends at 17.

## Age bands

A new list `public.age_bands`: code, name on screen, minimum and maximum age, « enfant », order, offered or retired.

| Code (stored today) | Name on screen | Ages | « Enfant » |
| --- | --- | --- | --- |
| `Young Learners (6-12)` | Enfants (6-12 ans) | 6–12 | Yes |
| `Teens (13-17)` | Adolescents (13-17 ans) | 13–17 | No |
| `Adults (18+)` | Adultes (18 ans et plus) | 18–120 | No |
| `Corporate` | Entreprise | 18–120 | No |

- `students.age_category` is linked to the list. `academic_security.category_ages` and `academic_security.student_rules` read the ages from it instead of the typed cases.
- **« Enfant » replaces the tests on the name « Young Learners (6-12) »** (finding 7): the dismissal screen, the notice sent to the parent, the family panel, and the rule that a child has no account of their own (`portal_security.check_family_selection`). The refusal's sentence is built from the band's ages, so English Hills still reads « Un enfant (6–12 ans) n’a pas de compte apprenant : invitez le parent. »
- A new band's code is its first name, with the same rule as a programme's code.

## Terms

A new list `public.terms`: name, order, offered or retired, and « en cours » on exactly one term (D9).

- Starting rows: « Sept–Déc », « Jan–Mar », « Avr–Juin », « Été », in this order, « Sept–Déc » en cours (today every form opens on it).
- `groups.terme` and `portfolios.terme` are linked to the list. The free-text columns (`assessments.terme`, `certificates.terme`, `payments.terme`) stay free text, as today; their forms offer the list.
- The school year is not a list (D7).

## A newly chosen value must be offered

Hiding a retired item in the forms is not enough. Four small triggers apply one rule on `students`, `groups`, `enrollments` and `charges`: when a row is created, or when one of its list values changes, the new value must not be retired (for a level: not retired in that programme). A value that the row already carries is never re-checked, so a learner, a group or an enrollment of a retired programme can still be edited, moved, closed and paid. Receipts are not checked this way and get no trigger: a receipt copies its charge. This also closes finding 11.

**The triggers refuse retired values only.** Whether a level belongs to a programme stays the functions' rule, as today: the enrollment commands check the pair and tolerate the one a learner already has (139:2263); the payment function stores a charge's level as sent (finding 12), and the link now refuses a name outside the list. The two level rules read `programme_levels` whether a level is retired or not, so a row of a retired level stays valid. With English Hills' starting rows nothing is retired except the two history values, so the triggers never refuse anything there that today's checks accept, apart from the named differences.

**The history values are never newly chosen, with no exception.** `Legacy` and `CECRL` are refused on learners, groups and enrollments by the plain checks above, which no trigger rule can pass; on a charge, the trigger refuses them as a new value and no exception below applies to them. A charge that already carries one stays payable.

**Three cases where a row follows a row that already exists.** Each was read in the current functions; none applies to a system line's history values, to a new charge or to a new group.

| Case | Where | Rule |
| --- | --- | --- |
| **A payment on an existing balance completes the learner's enrollment** | `create_charge_payment`, 139:2600–2610 (update) | An enrollment **that already exists** may take a retired programme or level that a charge of the same learner carries |
| **A payment on an existing balance records the enrollment when there is none** | `create_charge_payment`, 139:2612–2617 (insert, with the charge's programme, level and school year) | A **new** enrollment may carry a retired programme or level only when a charge of the same learner already carries it for the same school year. Nothing new starts: a new charge of a retired programme is refused, so such a charge was created while the programme was offered. Without this, an existing balance could not be paid |
| **A placement gives an existing enrollment its group's level** | `academic_security.place`, 132:221–223 (update; the function first requires the enrollment's programme to be the group's, 132:176–181) | An enrollment **that already exists** may take a retired programme or level that the group it is placed in carries |

A learner's file follows the same idea: it may take a retired value that one of the learner's own enrollments or charges carries.

**What is refused, on purpose.** `academic_security.place` can also create an enrollment for a learner who has none (132:224–227), for the roles that hold the capability « placement without a paid enrollment » (`place_without_paid_enrollment`, 132:196). In a retired programme's group that would be a new enrollment in a retired programme. The trigger refuses it with a French sentence unless the learner already has a charge in that programme for that year; the placement function is not changed, the refusal comes from the trigger and the screen shows it. The owner sees this case in D5.

**The functions refuse first.** The enrollment commands themselves ask « is this programme offered » for a newly chosen programme ([replacements below](#what-each-re-created-function-asks-instead)), so the second row of the table is reachable only by the payment function; the trigger is the last guard for every other path, including a direct write. A re-enrollment request from the portal for a retired programme is refused with the French sentence; the portal shows it.

For notes, portfolios, certificates and placement tests, the forms offer only what is offered and the link refuses what is not in the list.

## What each re-created function asks instead

« In the list » means a row of `programmes`; « offered » means that row is active. The history line is `Legacy`; the free line is `Other`; the online lines are the two online codes. These four codes are the only ones written in the new bodies.

| Function | Today (typed) | After 149 |
| --- | --- | --- |
| `operational_security.valid_session_level` (117:216–227) | The programme is one of ten codes (not `Legacy`), and the level is empty or matches that programme's pattern | The programme is in the list and is not the history line, and the level is empty or a row of `programme_levels` for that programme (retired or not) |
| `crm_security.valid_enrollment_level` (084:126–131) | The level is empty or matches the pattern of the programme; the programme itself is not checked, and an unknown one is treated as a six-level programme | The level is empty or a row of `programme_levels` for that programme. For a programme outside the list the answer becomes « no » when a level is given; both callers refuse such a programme first (139:2202, 2876), and the equivalence test shows it |
| `crm_start_enrollment` (139:2202) | Ten codes, with `Other`, without `Legacy` | In the list, not the history line; offered |
| `crm_reserve_without_payment` (139:2876) | Nine codes, without `Other` and without `Legacy` | In the list, not the history line, not the free line; offered |
| `save_receptionist_enrollment` (127:728–729) | Ten codes, without `Legacy` | In the list, not the history line; offered, unless it is the programme the enrollment already has |
| `crm_get_marketing_cohort` (140:1361) | Eight codes (without the online ones) or `none` | In the list, not the history line, not an online line; or `none`. A retired programme stays a valid filter: reports keep history |
| `academic_security.course_dates_required` (128:75) | Four codes | The programme's property « dates obligatoires »; « no » for an unknown or empty programme, as today |
| `academic_security.year_close_rows` (128:173) | The same four codes and the two online ones | The property « dates obligatoires », or an online line |
| `academic_security.guard_course_group` (128:269) | `One-to-One` | The property « cours individuel » |
| `academic_security.main_group_for` (120:140) | A `Yearly` group is preferred | A group of the default programme is preferred |
| `save_receptionist_student`, `save_receptionist_group` (144:556–621; 141:727–745) | `'Yearly'` when no programme is sent | The default programme |
| `academic_security.category_ages`, `academic_security.student_rules` (141:85–93, 148–149) | Four typed categories and their ages | The band's row |
| `portal_security.check_family_selection` (123:761–764) | The category « Young Learners (6-12) » | The band's property « enfant » |
| `catalogue_save_programme` (140:1543) | Sets « proposé aux prospects » | Extended as [described](#changing-the-lists) |

With English Hills' starting rows every programme except `Legacy` is offered, so « offered » never refuses anything there.

## Reading the lists

One new function, `get_centre_lists()`, returns the programmes with their properties and levels, the age bands and the terms, for every signed-in person whose account is active, and for the service role (the e-mail function). It returns no price. `get_catalogue()` is unchanged and stays the staff's read for prices, origins and close reasons.

## Changing the lists

Director only. Each command checks the role, takes the item's version (a change made by someone else in between is refused with the usual « modifié entre-temps » message, `PT409`), and writes one activity-log entry with the old and the new value.

| Command | What it does |
| --- | --- |
| Add a programme | Name, public, the two rules, « proposé aux prospects », enrollable; the code is derived |
| Change a programme (`catalogue_save_programme`, extended) | Name, order, offered or retired, default, « proposé aux prospects »; the public and the two rules only while unused; refuses the default programme's retirement, and any change to `Legacy` and to the online programmes beyond today's |
| Delete a programme | Only if never used; otherwise refused, saying what uses it (counts by kind, no names) |
| Add, order, retire, bring back, remove a level of a programme | Removing a level **from a programme** is the command's own count: only if no learner, group, enrollment or charge of that programme carries that level, else retire. No link covers a programme-and-level pair (security point 9). Deleting a level **name** from the list is refused by the links while any row stores it |
| Add, change, retire, delete an age band or a term | Same rules; choose the term « en cours » |

The price command is unchanged.

## What happens when an item is renamed, retired, deleted or still in use

| Action | What happens |
| --- | --- |
| **Rename a programme or an age band** | The name changes at once on every screen, report, portal, PDF and e-mail, including reprints of old receipts (D4). The stored code, every stored row and every issued receipt are untouched. The activity log keeps the old and the new name with the date |
| **Rename a level or a term** | Possible only while nothing uses it. Otherwise: retire it and add a new one; old records keep the old name |
| **Retire** | The item leaves every picker for new choices and the database refuses it for a new learner file, group, enrollment or charge. Everything that already carries it continues: groups run, learners stay, balances are paid, reports and filters still show it, marked « retiré ». It can be brought back at any time |
| **Delete** | Only an item that no row has ever used. The database itself refuses otherwise, whatever the screen sends |
| **Change what a programme means** | Refused once the programme is used (D6): create another programme |
| **Retire the default programme, delete a system line** | Refused. Another programme must be made the default first |

## How finance and enrollment rules keep working

- **Payments.** No payment function is re-created. A new charge's programme must be in the list and offered (the link and the trigger replace the typed check), and its level, when it has one, must be a name of the list (a new link). The free line `Other` keeps its rule. The price pre-fill reads the price by code, as today. A retired programme's balances stay payable: a payment on an existing charge creates a receipt, not a charge, and may record or complete the learner's enrollment for that charge.
- **Receipts.** Stored codes, levels, school years, amounts and numbers never change. The table's two typed checks become links; its rows, numbering, triggers and functions are not touched. The service line is still translated when printed (finding 2), from the live names.
- **Enrollment.** The same functions, with their typed list of programmes replaced by « the programme is in the list », and the level rule read from `programme_levels`. An existing enrollment of a retired programme can still be changed.
- **Groups and courses.** « Dates obligatoires » and « cours individuel » are read from the programme. The school-year close keeps waiting enrollments for programmes with course dates and for the online ones, as today.
- **Learners.** The age rule is unchanged; it reads the bands and the levels' ages from the lists.
- **CRM** (English Hills only for now). « Proposé aux prospects » is unchanged. The marketing filter and the Meta form mapping accept any programme of the list except the history and the online lines, which is today's eight codes at English Hills, so a programme English Hills adds works for prospects too.
- **Reports.** They group by stored value and show the name; retired items stay in history.

## The application

- **One provider** in the signed-in layout reads `get_centre_lists()` once, keeps the answer for the session and refreshes it after a director's change. Small pure helpers (a programme's name, a service line, the levels of a programme, the default programme, a band's ages, the terms) take the lists as an argument and contain no value.
- **Every reader of the inventory uses it:** the 45 files that import the typed catalogue (28 directly, 17 through `academicPrograms.js`), the typed term and age lists, the `'Yearly'` fallbacks (the default programme), the CSV import (which accepts a stored value or a name on screen), reports and the three portals.
- **English Hills' values leave the code.** They move to one fixture under `scripts/fixtures/`, equal to the seed of migration 149 (a test), and used only by tests.
- **While the lists load,** pickers are disabled; no document that prints a programme name (receipt, report card, certificate) is produced, with the same kind of French message as for the identity. **If the lists cannot be read,** the form says so and saves nothing.
- **Colours.** The existing colour table by programme code stays, allow-listed; a code it does not know gets the neutral colour.

## The receipt e-mail function

`sendReceiptEmail` reads the programme names with `get_centre_lists()` when it sends, next to the identity and the receipt settings. Its typed copy of the labels is removed; its two pure helpers stay. If the read fails, it raises before contacting the provider, the e-mail is recorded `failed` and « Réessayer l’email » sends it later. Its authentication, its secrets and its « no JWT check » setting are unchanged. It is redeployed once, after the application's pull request is merged (step L7).

## The three cards

- **« Catalogue »** (existing card): per programme, the name, the state, the levels (add, order, retire), the properties (read-only once used, with a sentence saying why) and, as today, the price and « proposé aux prospects »; « Ajouter un programme »; retired programmes folded under « Retirés ».
- **« Tranches d’âge »** and **« Termes »:** the list, add, order, retire, delete when unused; the term « en cours ».
- Director only, as the « Catalogue » tab today. A refusal shows the server's reason in French.

## English Hills stays identical: how it is proven

1. **Same lists.** The starting rows of migration 149 equal today's typed lists, value by value and in order (a test compares the seed with the fixture recorded from the base commit's code; the release re-checks the rows in Production).
2. **Same answers.** For each rule that moves from typed values to a list, a test asks the base version and the new version every combination (each programme, including the system lines and an unknown code, with each level, valid and invalid, and with none) and requires equal answers; where a helper's answer for an unknown programme changes, the test shows that every caller refuses that programme first.
3. **Same text.** Each re-created function is compared with its current body: only the lines named in the manifest may differ.
4. **Same screens.** Before any reader changes, the options of every picker (values, names, order) on every screen of the inventory are recorded from the base commit's code; the new code fed with the seed must reproduce them. The receipt recordings of item 3(c) (PDF, page, e-mail) must stay equal.
5. **Same rows.** Migration 149 writes no business row. The release computes, inside its transaction, a fingerprint of learners, groups, enrollments, charges, receipts, placement tests, notes, portfolios, certificates, teachers and prospects before and after: they must be equal.
6. **The existing tests, unchanged.** The 145 test files that use English Hills' values keep passing with no expectation edited, apart from the named edits of the contract.
7. **Named differences, and only these:** the refusal of a `Legacy` programme or a `CECRL` level on a new charge (finding 11; today nothing refuses them and no screen sends them); an unknown level on a charge or an enrollment written directly, refused by the new link, and for a charge refused when the charge is written instead of when its receipt is (finding 12); the database's error for a value outside the lists sent directly to a table (a link's refusal instead of a check's; no screen sends such a value); and D9, D10 and D11 as you answer them. No column accepts a value that it refuses today.

## The ratchet

A new test scans `src/` and `supabase/functions/` for English Hills' programme codes, level names, age categories and terms. Its allow-list is pinned: the four system codes, the colour table, the help guide and the online module's files. It ships with the application's pull request and reaches its final state with the cards.

## Object manifest (migration 149)

| Kind | Objects |
| --- | --- |
| New tables | `levels`, `age_bands`, `terms`: row security on; no privilege for `PUBLIC`, `anon` or `service_role`; read through `get_centre_lists()` |
| Changed tables | `programmes` (four properties; the inactive `Legacy` row); `programme_levels` (offered or retired, version; its typed check dropped; its level linked) |
| Checks replaced by links (19) | Programme: `groups`, `students`, `enrollments`, `charges`, `receipts`, `crm_form_mappings`. Level: `groups`, `students`, `assessments` (two), `receipts`, `placement_tests`, `portfolios`, `certificates`. Age band: `students`. Term: `groups`, `portfolios`. A teacher's list of levels: a trigger. `programme_levels_valid`: dropped |
| New links where no check exists (2) | `enrollments.level`, `charges.level`, to the list of level names |
| Plain checks kept, naming only system values | « not `Legacy` »: `students`, `groups`, `enrollments`, `crm_leads`. « not `Legacy`, not an online code »: `crm_form_mappings`. « not `CECRL` »: `students`, `groups`, `enrollments`, `assessments` (two), `placement_tests`, `portfolios`, `certificates` |
| **The receipts table: exactly this** | **Allowed:** `receipts_session_type_check` and the level check of `receipts.niveau` are dropped and replaced by two links (to `programmes` and to the list of level names). **Forbidden:** any receipt row; the numbering and its counter; every trigger on the table (none added, changed or dropped); every function that writes it; any other column, constraint, policy or privilege of the table |
| New triggers | « A newly chosen value must be offered » on `students`, `groups`, `enrollments`, `charges`; the guard of a teacher's list of levels; a guard that a stored code never changes |
| Column defaults | `students.session_type`, `groups.session_type` |
| New functions | `get_centre_lists()`; the director's commands; internal helpers in a new schema without any API privilege |
| Re-created functions (16), each changed only where it names a value | `operational_security.valid_session_level`; `crm_security.valid_enrollment_level`; `crm_start_enrollment`; `crm_reserve_without_payment`; `save_receptionist_enrollment`; `crm_get_marketing_cohort`; `academic_security.course_dates_required`; `academic_security.year_close_rows`; `academic_security.guard_course_group`; `academic_security.main_group_for`; `save_receptionist_student`; `save_receptionist_group`; `academic_security.category_ages`; `academic_security.student_rules`; `portal_security.check_family_selection`; `catalogue_save_programme` |
| Not touched | Every payment function; receipt rows, the numbering and the receipts table's triggers and functions (the table changes only as the row above says); `academic_security.place`; every function and table of the online module; the one-time clean-up functions of migration 120; `get_catalogue()` and the price command; `app_config` (D13); the school-year functions; `create_public_registration` |

# Security review points

1. **Who changes a list.** The director only, through commands that run with fixed rights and a fixed search path, check the role first, check the item's version (`PT409`) and write one activity-log entry. Signed-in roles may call them; `anon` executes none of 149's functions ([anonymous role rules](../../ai/SECURITY_RULES.md#anonymous-role-migration-143-live-since-2026-11-28)). No API role can write a list table directly.
2. **Who reads a list.** `get_centre_lists()`, for active signed-in accounts and the service role. It returns no price. The lists are not sensitive: they are printed on screens and receipts. No new route.
3. **History is protected by the database.** The links refuse to delete an item that a row uses; a guard refuses to change a stored code or the name of a used level or term, for every role and path that runs with triggers enabled.
4. **« Retired » cannot be bypassed** by writing to a table directly: the four triggers apply to every API role and to every function. Their exceptions read only rows of the same learner (a charge, an enrollment) or the enrollment's own group, never a value sent by the caller, and never let a history value through.
5. **Untrusted text.** Names are limited in length (a programme's name 1 to 80 characters, as today), free of control characters, and a code never contains « · ». A name that prints on a receipt must be printable by the PDF's font (the check of item 3(c)). Names are escaped in the e-mail's HTML and rely on React's escaping on screen. No command builds a database statement from a name.
6. **Re-created privileged functions** keep their owner, security mode, search path and privileges, restated in the migration. The family-invitation rule changes one condition; the portal suite and a new case with a second « enfant » band cover its refusals. The receptionist function classification, the policy manifest and the anonymous-privileges ratchet are updated only for 149's new objects.
7. **The e-mail function.** Authentication, secrets and the `verify_jwt` setting unchanged; one more read with the service key it already has; no list value in a log; it fails before sending.
8. **Module switches.** The lists are core: `get_centre_lists()` answers whatever the switches say.
9. **Two people at once.** A command refuses a stale version. Deleting an item while someone starts to use it is decided by the link: one of the two is refused. The teacher's list of levels, which has no link, is guarded on both sides and tested with two sessions in both orders. **A programme-and-level pair has no link:** removing a level from a programme is decided by the command, which locks the pair's row and counts under that lock; a first use that commits in the same instant can pass, because the level rule reads the pair without a lock and the payment and placement functions are not changed. The result is then a row whose level is a known name but no longer a level of its programme: the state the enrollment commands already tolerate and that L2 counts, never an unknown value, and the level's name stays protected by its links. The test shows both orders and this outcome. The default programme and the term « en cours » are each unique by an index.
10. **Locks at the release.** Each new link re-reads its table once under a short lock (a few thousand rows at most, well under a second in total); the wrapper's lock timeout is 5 seconds; the release runs outside teaching and payment peaks.
11. **Backups restore cleanly.** No check reads a table after 149 (finding 8); a dump of a 149 database restored through the release kit gives the same catalogue.

# Invariants

1. **English Hills identical.** With the starting rows, every recorded picker (values, names, order), every rule's answer and every receipt output equals the recording of the base commit, apart from the [named differences](#english-hills-stays-identical-how-it-is-proven).
2. **No business row written.** Migration 149 and the application change write no row of learners, groups, enrollments, charges, receipts, placement tests, notes, portfolios, certificates, teachers or prospects; the release's fingerprints are equal before and after.
3. **Stored values are permanent.** No command, role or path changes a programme's or an age band's code, or the name of a used level or term; an item in use cannot be deleted, and « in use » is the database's own knowledge: every column of the inventory that stores a programme, a level or an age band, and the term of a group or a portfolio, is linked to its list, `enrollments.level` and `charges.level` included.
4. **Unknown values are refused, and nothing is widened.** Every column that had a typed check refuses a value outside its list, and refuses every value it refuses today (`Legacy`, `CECRL` and the online codes where today's check excludes them).
5. **Retired means no new use.** A retired item is refused for a new learner file, group or charge, and for a change to one. It is refused for a new enrollment, the direct placement of a learner without an enrollment included, with one case kept: the learner already has a charge in that programme for that school year (a payment on an existing balance). An enrollment that already exists may take a retired value only from its own group or from a charge of the same learner. A row that already carries a retired item stays editable, closable and payable.
6. **Same text.** Each of the sixteen re-created functions differs from its current body only in the lines named in the implementation record.
7. **One default programme and one term « en cours »,** always, each offered.
8. **The system lines** exist and cannot be deleted; `Legacy` and the history level `CECRL` are never offered and are refused for learners, groups, enrollments and new charges on every path, the « follows another row » cases included; `Legacy` is refused for prospects and form mappings; the online programmes are unchanged.
9. **A second centre shows only itself.** With a synthetic second set of lists (other programmes, with no `Yearly`; other levels, bands and terms), every picker, rule, report, receipt and e-mail shows only that centre's values; enrollment, payment, course dates, the year close and the « enfant » rule work; no English Hills value appears outside the four system lines.
10. **The lists' boundary.** No API write privilege on any list table; read through `get_centre_lists()`; changed only through the director's commands (`PT409`, one journal entry) or by the operator; `anon` executes nothing of 149.
11. **Nothing from lists that have not loaded.** No form saves and no document prints while the lists are loading or unreadable; the e-mail function sends nothing when it cannot read them and leaves the e-mail `failed` and retryable.
12. **The ratchet.** No English Hills programme code, level name, age category or term under `src/` or `supabase/functions/` outside the pinned allow-list.
13. **Untouched.** The payment functions; receipt rows, the numbering and its counter, and every trigger and function of the receipts table (the table's only change is the replacement of its two typed checks by links); `academic_security.place`; the online module; the identity, the receipt settings and the module switches; the Content-Security-Policy; the school-year functions; `get_catalogue()` and prices.
14. **Restore-safe.** No check constraint reads a table.

# Test strategy

| Test | Proves |
| --- | --- |
| `scripts/record-lists-baseline.mjs` and `scripts/fixtures/lists-baseline.json` | The recordings of the base commit: every picker of the inventory, the helpers' answers, a report on synthetic rows; re-runnable by a reviewer |
| `scripts/fixtures/english-hills-lists.json` and `scripts/test-lists-seed.mjs` | Invariant 1, lists: the seed of 149 equals the fixture, which equals the base commit's typed lists |
| `scripts/test-lists-equivalence.sql` | Invariant 1, rules: the base bodies (kept under temporary names) and the new ones give equal answers for every combination; the callers' refusal of an unknown programme |
| `scripts/test-lists-149.sql` | Invariants 3, 4, 5, 7, 8 and 10: privileges, director only, `PT409`, the journal, add, rename, retire, delete and their refusals (a level stored only on an enrollment or only on a charge cannot be deleted), the four triggers (creation, change, untouched row), the teacher's list, the text limits; every column refuses what its typed check refuses today (`Legacy`, `CECRL`, the online codes on a form mapping) |
| `scripts/test-lists-follows.sql` | Invariants 5 and 8, through the real functions: with a retired programme, a payment on an existing balance succeeds and records or completes the enrollment; a placement of an existing enrollment in its group succeeds; **a direct placement of a learner with no enrollment and no charge in a retired programme's group is refused** as director, admin and reception, and accepted once the programme is brought back; a new charge, a new enrollment by each enrollment command and a portal re-enrollment are refused. **`Legacy` and `CECRL`:** a learner whose only charge is an old balance with `Legacy` and `CECRL` cannot get either value on the file, on a new or existing enrollment or on a group, by any function or by a direct write; the old balance stays payable |
| `scripts/test-lists-149-upgrade.mjs` | Invariants 2, 6 and 14: a 148 database with synthetic rows carrying every stored value (a `Legacy` charge with level `CECRL` and a `CECRL` receipt included), then 149; a second run with a charge whose level is outside the list shows the migration stopping before any change. First run: fingerprints equal, the seed, the catalogue difference limited to the manifest, the pinned text differences of the sixteen functions; the restore script, both parts; a dump restored through the kit |
| `scripts/test-lists-second-centre.mjs` | Invariant 9, in the database and in the application's helpers |
| `scripts/test-lists-concurrency.py` | Security point 9, with two sessions in both orders: an item deleted while it is first used (programme, level name, band, term, teacher's list), and a level removed from a programme while that pair is first used |
| `scripts/test-lists-client.mjs` | Invariant 1, screens: the new helpers fed with the seed reproduce the recordings; invariant 11 |
| `scripts/test-lists-browser.mjs` | The cards as director (add, rename, retire, delete, the refusals in French), hidden from other staff; a new programme reaches the pickers; a retired one leaves them while its group stays editable; the loading and unavailable states |
| `scripts/test-receipt-email-function.mjs` (extended) and the receipt recordings of item 3(c) | The e-mail with the seed equals its recording; unreadable lists send nothing and record `failed` |
| `scripts/test-lists-ratchet.mjs` | Invariant 12 |
| Existing suites, unchanged | Invariant 13 and the rest: finance and receipts, enrollment, course dates and close, placement, portal, CRM, catalogues, module switches, identity, anonymous privileges, middleware |

# Release sequence and owner gates

| Step | Owner gate | Action |
| --- | --- | --- |
| L0 | Approval of this plan with D1–D14 answered | — |
| L1 | (same approval) | Implementation of the first pull request of the [split](#suggested-split-into-pull-requests); CI with the 148 → 149 rehearsal; independent review launched by the owner. Not merged |
| L2 | « Approve the read-only pre-checks » | On Production, read-only, counts and digests only, no name and no personal data: the ledger exactly 001–148 with the recorded MD5s; no object with a name 149 creates; the sixteen function bodies at their expected digests; the catalogue against a clean build at 148, its known Production-only items explained; `programmes` and `programme_levels` equal to the seed (10 and 78 rows; « proposé aux prospects » may differ and is reported); **the census:** for each column of the inventory, `enrollments.level` and `charges.level` included, its distinct stored values with their counts, and the number of rows outside the lists and of empty strings (expected 0; for the two unchecked level columns this is the first time anything counts them); the number of `Legacy` charges and receipts, of `CECRL` receipts and charges, and of learners, groups, enrollments, notes, placement tests, portfolios and certificates carrying `CECRL` (expected 0); the number of prospects and form mappings carrying `Legacy` or an online code where the new checks refuse it (expected 0); the number of learners, groups and enrollments whose level is not a level of their programme (information only, no link depends on it); the stored `current_term` and `current_year` and the names of the `app_config` keys; the delivery results of receipt e-mails since release 148 |
| L3 | « Approve the backup » as D14 says | D14 = A: full dump proved through `restore_all.sh` ([recipe](../../ai/WORKFLOWS.md#production-backup-and-restore-proof)), the wrapper rehearsed on the restored copy, the copy destroyed the same day. D14 = B: the objects 149 replaces are exported to the owner's private folder |
| L4 | « Approve release 149 » | [Guarded wrapper](../../ai/WORKFLOWS.md#guarded-release-wrapper), outside teaching and payment peaks and any online test window: fresh read-only re-check; dry run ending in `DRYRUN_OK`; one real run (lock timeout 5 s); post-checks: ledger 001–149; the list tables' privileges; every link and every kept check present and valid; the receipts table's triggers, policies and privileges identical to those read before; the sixteen functions at their new expected digests; the starting rows; the business tables' fingerprints equal to those read at the start of the transaction; probes inside a sub-block that always rolls back (an unknown programme refused on each table; a test programme, retired, refused for a new group and accepted on a group that carries it); the catalogue equal to a clean build at 149 |
| L5 | Same gate as L4 | Merge of the first pull request within minutes after L4, then the deployment. Nothing visible changes |
| L6 | — (owner's own check) | As director and as reception: a learner's form, a group, an enrollment, a payment with its pre-filled price, a receipt and its PDF: the same choices and names as before |
| L7 | Owner's merge approval of the second pull request | Merge; deployment; then `sendReceiptEmail` redeployed from the merge commit with `--no-verify-jwt`; checks: the new version active, `verify_jwt` false, a call without the secret and one with a wrong secret answered 401 by the function |
| L8 | — (owner's own check) | The walk of L6 again, plus a portal and the notes form. The next real receipt with an e-mail: its delivery shows « sent » and the e-mail looks as before; until then it is recorded as not observed |
| L9 | Owner's merge approval of the third pull request, at least one day after L7 | Merge; deployment. As director, Paramètres › « Catalogue »: the ten programmes with their levels; « Tranches d’âge »; « Termes ». Optionally, at a quiet moment: add a test level to a programme, see it in the group form, remove it; two journal entries |
| L10 | — | Closeout record in the next pull request that goes to an independent review |

No Supabase project setting, Auth template, secret or deployment variable changes in any step.

# Recovery, and what becomes irreversible when

- **A wrong name, an item added by mistake:** the director corrects it, deletes it while unused, or retires it.
- **Application.** Reverting the third pull request removes the cards; the lists keep their rows. Reverting the second brings back the typed values, which is exact only while the lists still hold the starting rows: before the third pull request nobody can change a list; after it, the lists are compared with the starting rows first.
- **E-mail function:** redeploy it from the commit before the second merge with `--no-verify-jwt`; e-mails marked `failed` meanwhile are sent again with « Réessayer l’email ».
- **Database:** `scripts/rollback/149_editable_lists_restore.sql`, only on the owner's approval, in two parts. **Part A** puts back the sixteen function bodies (digest-checked). **Part B** re-creates the nineteen typed checks, restores the two column defaults and removes the triggers, the links (the two new ones included), the kept plain checks, the new columns, functions and tables and the `Legacy` row, after exporting the lists; it runs only after the application revert and the function's redeployment. Both parts first check that the lists still hold exactly the starting rows and that every stored value is one of English Hills' typed values; otherwise they stop.
- **Irreversible:** nothing at the release: 149 rewrites and deletes nothing. **Once a centre uses a new item** (a new programme on a learner or a charge), the typed checks can no longer come back, and recovery goes forward only, by correcting the lists. That is the feature itself.

# Stop conditions

- An output with the starting rows differs from its recording in anything other than the named differences.
- A function's current body is not the expected one (locally at 148, or at L2).
- The census on a clean local database finds a typed place that this inventory missed and that changes the design.
- A combination where a caller's answer differs between the base rule and the new one.
- A function that writes a list column and that the four triggers would stop for a row that must continue (a payment on an existing balance, a placement of an existing enrollment, the year close), or a path by which a history value (`Legacy`, `CECRL`) or a new use of a retired item gets through other than the cases of the [table](#a-newly-chosen-value-must-be-offered).
- A link that could only be created « not valid », or that would need a row to be corrected first. A data correction is its own owner approval.
- At L2: a stored value outside the lists, the level of an enrollment or of a charge included; a row carrying a value that a kept check refuses; `programmes` or `programme_levels` different from the seed in anything other than « proposé aux prospects »; an object with a name 149 creates; a catalogue difference that cannot be explained; failed receipt e-mails since release 148 that are not explained.
- Any need to change: a payment function; `academic_security.place`; on the receipts table, anything other than the replacement of its two typed checks by links (a row, the numbering or its counter, a trigger, a function that writes it, another column, constraint, policy or privilege); any file, function or table of the online module; the identity, the receipt settings or the module switches; the school-year functions; an existing migration; the Content-Security-Policy or `next.config.mjs`; the middleware; `supabase/config.toml` or `supabase/templates/**`; `scripts/release-kit/**`.
- An existing suite needs an expectation changed other than the named edits of the contract.
- Any guard failure or surprise in the wrapper, or a real receipt e-mail failing after the redeployment (then the function is redeployed from the previous commit and the owner is told).

# Suggested split into pull requests

| PR | Tier | Content | Database |
| --- | --- | --- | --- |
| **1 — the lists in the database** | 3 (migration, enrollment, portal rule) | Migration 149 and its restore script; the seed fixture; the database tests, the equivalence test, the rehearsal; the fixtures of the receptionist classification, the policy manifest and the anonymous-privileges ratchet. No screen changes | 149, released before the merge |
| **2 — the application reads the lists** | 3 (payment screens, receipts, the e-mail function) | The baseline recorder and its fixture, first; the provider and the helpers; every reader of the inventory; the e-mail function; the comparison with the recordings; the ratchet with its first allow-list. No editing yet, so English Hills cannot differ | None; the function is redeployed after the merge |
| **3 — the director edits the lists** | 2 (screens only; the commands and their checks are in the first) | The three cards; the « Terme actuel » tab, the « Programmes & services » block and the default year as D9–D11 say; the ratchet's final allow-list; the product and security rules | None |

Between L4 and L7 English Hills sees no difference: the old screens show the same values the lists hold, and nobody can change a list before the third pull request.

# Relation to the other outcomes

- **Item 4 (« new center » script)** must, before anyone opens the centre's application: replace the lists with the centre's own while the database is empty (nothing is in use yet, so every English Hills item can be deleted); keep the four system lines; choose the default programme and the term « en cours »; retire the two online programmes unless the centre has the online add-on; remove the old `app_config` rows (D13); and refuse to finish while a list still holds an English Hills item the centre did not choose.
- **Item 3(a)** (module switches): the lists are core, like the catalogue; the « Termes » card stays visible when notes, portfolios and certificates are off, because groups use terms.
- **Items 3(b) and 3(c):** not touched; the receipt recordings of 3(c) are part of this item's proof. This item closes the two things they left to it: the « Programmes & services » block and the old settings rows.
- **CRM:** off in client copies; converted here so that a programme English Hills adds also works for prospects.
- **Online:** not touched. When the online module is next opened for change, its two programmes can join the editable rules; recorded as a follow-up.
- **Pilot checklist:** a colour per programme; age limits per level; a display name for levels and terms (D3 = B); the school-year start as a setting (D7 = B); the group « Catégorie » (D12); the programme's name frozen on each receipt (D4 = B); the help guide for another centre.

# Documentation to update

At implementation: [PRODUCT_RULES](../../ai/PRODUCT_RULES.md) (« Catalogues »: the rule for every list, retiring and deleting, the system lines, the default programme, the « enfant » band), [SECURITY_RULES](../../ai/SECURITY_RULES.md) (the lists' boundary, the commands, the triggers, the function's read), [ARCHITECTURE](../../ai/ARCHITECTURE.md), the [feature index](../FEATURE_INDEX.md), [ADR-024](../decisions/ADR-024-editable-lists.md) (status), the [SaaS audit](../../saas-audit.md) (a pointer from its typed-values section), and, when they are recorded, [CURRENT_STATE](../../ai/CURRENT_STATE.md) and [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md).

# Owner decisions required

Each: the question, the options, what follows, the recommendation, what it blocks.

**D1 — One release or two?**
- **A (recommended): one release, migration 149, for the four lists.** One mechanism, one rehearsal, one backup decision, one release window.
- **B: two releases:** programmes and levels first (149), age bands and terms later (150). Each migration is smaller, but the pre-checks, the backup, the release and your checks happen twice, and the forms stay half typed in between.
- Blocks implementation.

**D2 — Who edits the lists?**
- **A (recommended): the director, in Paramètres.** Other staff do not see the cards, as for the « Catalogue » tab today; the item 4 script sets the lists of a new centre. Same rule as the identity, the receipt settings and the prices.
- **B: the director and admin.**
- **C: the operator only, by script, with no cards.** Less to build (no third pull request), but every new programme or level needs an operator step.
- Blocks implementation.

**D3 — Renaming.**
- **A (recommended):** the name on screen of a programme or an age band can change at any time (its stored code is fixed); the name of a level or a term is fixed once it has been used, and can be corrected before.
- **B:** levels and terms also get a separate name on screen. Every screen, certificate, report card and export that shows a level or a term changes. It can be added later without undoing A.
- **C:** nothing can be renamed once used, programmes included. A typing mistake in a programme's name could then never be corrected.
- Blocks implementation.

**D4 — An old receipt reprinted after its programme was renamed.**
- **A (recommended): it shows the programme's current name,** with its stored number, date, amounts, level and school year. Receipts already work this way (finding 2), and so does the letterhead since item 3(c) (D6 there). A rename is for correcting or refreshing a name; a different service is a new programme. The activity log shows what the name was on any date.
- **B: freeze the name on each receipt when it is issued.** It needs a new stored field and a change to the payment function, and receipts issued before would still follow the current name. Its own finance plan.
- Blocks implementation.

**D5 — Retiring an item that is still in use.**
- **A (recommended): allowed.** Nothing new can use it; what already uses it continues until it ends (groups close, balances are paid, and paying an existing balance still records the learner's enrollment for it). The card shows how many groups and learners still use it. **One consequence to know:** a learner who has neither an enrollment nor a balance in a retired programme cannot be placed in one of its groups, even by the director's « placement without a paid enrollment »; the screen says to bring the programme back first, which takes one click and can be undone.
- **A′: the same, but the director's and admin's « placement without a paid enrollment » stays possible in a retired programme's group.** A retired programme could then still receive new learners through that door, so « retired » would no longer mean « no new learner ».
- **B: refused while an open group or an active enrollment uses it.** Tidier lists, but a programme cannot be closed to new learners while its last group finishes.
- Blocks implementation.

**D6 — A programme's rules once it is used** (its public, « dates obligatoires », « cours individuel »).
- **A (recommended): fixed.** Changing them under existing groups and learners would leave rows that break the new rule. A centre creates another programme instead. English Hills' ten programmes keep today's rules.
- **B: changeable at any time.** Existing rows are not re-checked, and staff meet refusals when they next edit them.
- Blocks implementation.

**D7 — The school year.**
- **A (recommended): it stays 1 September to 31 August for every centre,** written in the application. The brief limits version 1 to Morocco.
- **B: the starting month becomes a centre setting.** It reaches the school year of payments, the year close, prices and reports: its own Tier 3 plan.
- Does not block; B would be a separate item.

**D8 — The free line « Autre programme » and the other system lines.**
- **A (recommended): every centre keeps the four system lines with their fixed codes;** the director may rename or retire « Autre programme ». No payment function is touched.
- **B: « free line » becomes a property any programme can have.** The functions that test `Other` (three payment functions and the year-close preview) are re-created. A finance change for little gain.
- Blocks implementation.

**D9 — The « Terme actuel » tab (finding 4).**
- **A (recommended): it becomes the « Termes » card:** the list, and one term marked « en cours » that the forms use as their default. It starts on « Sept–Déc », so English Hills' forms open as today until the director changes it. The year selector, which nothing reads, disappears; the values saved in the old tab stay ignored, as they are today.
- **B: the tab is removed;** the forms open on the first term of the list.
- **C: the tab stays as it is** (it still does nothing) and the list is edited elsewhere.
- Blocks the third pull request only.

**D10 — The « Programmes & services » block on Paramètres › « Informations » (finding 6).**
- **A (recommended): removed.** The « Catalogue » tab shows the real programmes.
- **B: replaced by the names of the offered programmes,** read-only.
- **C: kept as typed.** A client centre would then see English Hills' five lines.
- Blocks the third pull request only.

**D11 — The default year of a new portfolio or certificate (finding 5).**
- **A (recommended): the current school year** (« 2026-2027 » today), computed as everywhere else.
- **B: « 2025-2026 » stays** until someone changes the code.
- Blocks the third pull request only.

**D12 — The group form's « Catégorie » (finding 9).**
*Settled later by [plan GCI-r1](group-category-invitation-cancel.md) (approved 2027-01-01, D1–D4 = A): the category offers the centre's age bands, then Business, Particulier and Préparation aux examens; implemented in its PR 1 (migration 152, released 2027-01-01). The answer below is kept as the record of 2026-12.*
- **A (recommended): left as it is:** six plain French words that no rule reads. On the pilot checklist.
- **B: a fifth editable list in this item** (one more table, link and card).
- Does not block.

**D13 — The old `app_config` rows (finding 10).**
- **A (recommended): left in place at English Hills,** unread; the release deletes nothing. The item 4 script removes them from a new centre's database.
- **B: deleted by migration 149 after an export.** The release then deletes rows.
- Blocks implementation.

**D14 — The backup before release 149.**
- **A (recommended): a full backup proved by a restore,** your standing rule since migration 143 for a release that drops objects: 149 drops nineteen checks to replace them by links. The latest proved full backup is of 2026-12-15, before release 148.
- **B: only the objects 149 replaces are exported** to your private folder. 149 rewrites no row, so a dump would recover nothing the restore script cannot; but it departs from the standing rule.
- Blocks steps L3 and L4; can still change at release time.

# Approval record

**APPROVED, ARCHITECTURE ONLY.** Written by the plan's author on the coordinator's instruction; the owner's words and the review verdicts are as the coordinator recorded and relayed them ([ledger](../../ai/SAAS_LEDGER.md)). This commit adds the record, the bound review notes and the status lines only; the design, the invariants, the manifest and the release steps are the reviewed text.

- **Approver and date:** Maroine (owner), 2026-12-20.
- **Revision and exact head:** EDL-r2 at `f9fbe16a4dee26395f7d97e1de0148ae1f8f11bd` (Verify run 50611191409 green).
- **Independent review:** launched by the owner. EDL-r1 at `f120a0d3f5d20ed17a3eb4f7f5de144cedd9936b`: CHANGES REQUIRED, no blocking finding, three important ones ([what changed](#what-changed-in-edl-r2)). EDL-r2 at the approved head: READY FOR FINAL REVIEW, notes only.
- **Owner's words:** « Approve as recommended ».
- **Answers: D1–D14 = A**, each the recommended option: **D1** one release, migration 149, for the four lists; **D2** the director edits the lists in Paramètres; **D3** the name on screen of a programme or an age band can change at any time, the name of a level or a term is fixed once used; **D4** a reprinted receipt shows the programme's current name; **D5** retiring an item still in use is allowed, **option A and not A′:** a learner with neither an enrollment nor a balance in a retired programme cannot be placed in one of its groups, by any role; **D6** a programme's rules are fixed once it is used; **D7** the school year stays 1 September to 31 August; **D8** the four system lines keep their fixed codes and no payment function is touched; **D9** the « Terme actuel » tab becomes the « Termes » card with one term « en cours »; **D10** the typed « Programmes & services » block is removed; **D11** the default year of a new portfolio or certificate is the current school year; **D12** the group form's « Catégorie » is left as it is; **D13** the old `app_config` rows stay in place at English Hills; **D14** a full backup proved by a restore before release 149.
- **D14 can still change:** the backup is step L3, with its own gate; the owner may answer differently at release time, and the release record then says so.
- **Bound to the implementation:** the two [review notes](#review-notes-carried-into-the-contract) below, carried into the contract without changing the design.
- **Scope of the approval:** architecture only, at the reviewed head. Implementation may start from this plan once this pull request is merged. **Not approved:** the merge of this pull request, any implementation before that merge, the merge of any implementation pull request, the read-only pre-checks (L2), the backup (L3), the release of migration 149 (L4), the redeployment of `sendReceiptEmail` (L7), any other Production read or step; each still needs the owner's own explicit approval.

## Review notes carried into the contract

From the re-review of EDL-r2 at the approved head. They bind the implementation and do not redesign the plan.

1. **A charge with no school year.** The rule « a new enrollment may carry a retired programme only when a charge of the same learner already carries it for the same school year » must say what « the same school year » is when the charge has none. Only charges created before migration 057 have no school year; for such a charge the payment function gives the new enrollment the current school year (139:2573). The implementation writes the rule down for that case, so that a payment on such a balance in a retired programme still succeeds, and `scripts/test-lists-follows.sql` tests it.
2. **Both kinds of old balance.** An imported old balance keeps its real programme code when the old receipt had one of the eight codes of the time, and takes `Legacy` otherwise (055:127–131); either may carry the level `CECRL`. `scripts/test-lists-follows.sql` covers both: an old balance with a real programme code and the level `CECRL`, and one with `Legacy`.

## IMPLEMENTATION CONTRACT

Written for D1–D14 = A, the answers of the [approval record](#approval-record). The two [review notes](#review-notes-carried-into-the-contract) are part of this contract: prerequisites, invariants, acceptance and stop conditions below are read with them. Implementation starts only after the approval is recorded above and this plan's pull request is merged.

### Scope

The three pull requests of the [split](#suggested-split-into-pull-requests). The second starts from a `main` where 149 is released; the third from a `main` where the second is deployed.

### Prerequisites

1. `origin/main` freshly fetched; latest migration 148 and none unreleased; 149 free.
2. The approval record names the answers D1–D14 (done: all A).
3. **Census first.** On a clean local database at 148, list every check, function body, view, policy, index, trigger and column default that names a programme code, a level name, an age category or a term; compare with this plan's [inventory](#what-is-still-typed-in-the-database) and [manifest](#object-manifest-migration-149); record the digests of the sixteen functions; list every function that writes a list column of `students`, `groups`, `enrollments` or `charges` (payment, placement, year close, portal re-enrollment, CRM), `enrollments.level` and `charges.level` included, and show for each that the four triggers let it continue for a retired item, or refuse it as this plan says, and that none can carry a history value to a learner, a group or an enrollment; list the triggers, policies and privileges of the receipts table, to prove after the migration that they are identical. Report any difference in the implementation record before writing the migration; stop if it changes the design.
4. **Recordings first** (second pull request). In its first commit, before any reader changes, add the recorder and record from the base commit's own code: the options (values, names, order) of every picker of the inventory, for each role that sees it; the helpers' answers; the report rows on a synthetic data set. Confirm that the receipt recordings of item 3(c) are unchanged.
5. `export HILLS_LOCAL_STACK=<project_id>` before any database suite ([local stack guard](../../ai/WORKFLOWS.md#local-stack-guard-follow-ups-142)); synthetic data only; external e-mail disabled.

### Module manifest

| Kind | Paths |
| --- | --- |
| New (PR 1) | `supabase/migrations/149_editable_lists.sql`; `scripts/rollback/149_editable_lists_restore.sql`; `scripts/fixtures/english-hills-lists.json`; the database tests of the test strategy |
| Changed (PR 1) | `scripts/fixtures/receptionist-function-classification.json`, `scripts/fixtures/receptionist-policy-manifest.json` and `scripts/test-anon-privileges.sql`, for 149's new objects only. Existing suites only for two named edits: a count of programmes that now includes `Legacy`, and the database error expected when a value outside the lists is written directly to a table (for a charge's unknown level: the charge's link instead of the receipt's check) |
| New (PR 2) | The recorder and its fixture; the provider and the helpers under `src/lib/lists/`; the client tests and the ratchet |
| Changed (PR 2) | `src/lib/programCatalog.mjs` and `src/lib/academicPrograms.js` (the typed values leave; `programmeName` keeps its name and its one-argument form, answering the four system codes from a fixed table, because the two online pages import it and are not edited); the other importing files and the typed lists of the [application inventory](#what-is-still-typed-in-the-application); `src/lib/useCatalogue.js`; the signed-in layout (the provider); `supabase/functions/sendReceiptEmail/index.ts` and `programmeLabels.mjs`; `scripts/test-catalogue-labels.mjs` and `scripts/test-receipt-email-function.mjs` |
| New and changed (PR 3) | `src/components/settings/CatalogueCard.jsx`; two new cards beside it; `src/app/(admin)/settings/page.jsx`; `src/app/(admin)/portfolios/page.jsx` and `src/app/(admin)/certificates/page.jsx` (D11); the browser test; the ratchet's allow-list; the documents of « Documentation to update » |
| Forbidden | Every online path (`src/app/(admin)/online/**`, `src/app/api/online/**`, `src/components/online/**`, `src/lib/online/**`) and every object of `online_security`; migrations 001–148; `create_charge_payment`, `create_charge_payment_financial`, `crm_enroll_and_collect` and every other payment function; `academic_security.place`; on the receipts table, everything except the replacement of its two typed checks by links: no row, no numbering or counter, no trigger, no function that writes it, no other column, constraint, policy or privilege; `supabase/functions/sendReceiptEmail/deliveryWorkflow.mjs`, `receiptState.mjs` and `receiptTemplate.mjs`; `src/lib/centre/**` and `src/lib/receiptTemplate.mjs` (import only); `src/app/(admin)/helpdesk/**`; `next.config.mjs`; `src/middleware.js`; `supabase/config.toml` and `supabase/templates/**`; `scripts/release-kit/**` |

### Invariants

The fourteen [invariants](#invariants), each with a test.

### Acceptance

1. All tests of the test strategy pass in CI on the exact head.
2. Existing suites pass with no expectation edited, apart from the two named edits.
3. The first pull request shows: the census against the inventory; the equivalence results; the pinned text differences of the sixteen functions; the 148 → 149 rehearsal with equal fingerprints; both parts of the restore script; the dump restored through the kit.
4. The second pull request shows the comparison with the recordings, screen by screen: equal, or one of the named differences; and the e-mail function's run with the seed and with unreadable lists.
5. The second-centre run is shown with synthetic values in the database, the helpers and one receipt.
6. The browser walk-throughs are recorded with synthetic data.
7. The concurrency test passes in both orders.

### Stop conditions

The [stop conditions](#stop-conditions), plus: any need for a path outside the manifest; any need for a Production read by the implementation task.

### Docs and status reporting

Update the documents listed under « Documentation to update » for the implementation state. Hand off with the fields of [AGENTS](../../../AGENTS.md#implementation-handoff).

## Implementation record — pull request 1 (#265)

Branch `claude/feat-editable-lists-149-0054c9`, from `origin/main` `e215aa3` (the merge of this plan). Local only: no Production access of any kind; migration 149 applied only to a private local stack (its own project id and ports). Not merged, not released. The independent review is launched by the owner.

**Census at 148 (prerequisite 3), on a clean local database at 148.** It matches the [inventory](#what-is-still-typed-in-the-database) and the [manifest](#object-manifest-migration-149); no difference changes the design.
- **Checks: 20 name a value.** Eighteen are typed checks of the inventory. The two others, `charges_other_description_check` and `portfolios_project_type_check`, name only « Other » of other vocabularies (a charge's description, a portfolio's project type) and stay. `programme_levels_valid` names no value but calls `valid_session_level`. With the eighteen, that makes the nineteen checks 149 replaces.
- **Column defaults: 2.** `students.session_type` and `groups.session_type` (« Yearly »).
- **Function bodies: 29.**
  - The sixteen 149 re-creates. Their 148 digests are pinned by the migration's guard and by `scripts/test-lists-149-upgrade.mjs`.
  - Thirteen that are not changed:
    - one-off data steps that name codes as text: `egc_cleanup_c1`, `c2`, `c3`, `c5`, `egc_revert_cleanup` and `crm_security.d7_rows`;
    - the payment functions, forbidden, which name system codes: `create_charge_payment`, `create_charge_payment_financial` and `crm_enroll_and_collect`;
    - the retired public registration;
    - `close_school_year_preview`, which reads `year_close_rows`;
    - the online module, forbidden: `online_save_course`, `online_security.is_online_type` and `enforce_online_capacity`.
- **Writers of a list column of `students`, `groups`, `enrollments` or `charges`: 18 functions.** Each one continues for a retired item where the plan says, or is refused, and none can carry `Legacy` or `CECRL` to a learner, a group or an enrollment. `scripts/test-lists-follows.sql` shows this through the real functions:
  - payment, placement, the CRM's « Inscrire et encaisser » and reservation, reception's forms and the portal re-enrollment;
  - `sync_student_from_enrollments`, which follows the learner's own enrollments;
  - the one-off data steps, which are not run again;
  - `create_public_registration`, which answers 410.
- **The receipts table.** Its triggers, policies and privileges are identical after 149: the rehearsal's catalogue difference holds no receipts item except its two checks, now links.

**Built.**
- **Migration 149** (`149_editable_lists.sql`):
  - The guard: 149's names absent, the sixteen 148 digests, the 140 catalogue seed.
  - The schema `lists_security`, with no API privilege.
  - `programmes`: four properties and the `Legacy` history line. `levels`, with the history level `CECRL`. `programme_levels.active` and `version`. `age_bands` and `terms`, seeded as English Hills.
  - The nineteen typed checks replaced by links, and the plain checks that name only system values.
  - The guards; the one-default and one-current deferred checks; the teacher's list guard.
  - The four « offered » triggers.
  - The sixteen re-created functions.
  - `get_centre_lists()`, `get_centre_list_usage()`, `centre_default_programme()` and the eleven director commands.
  - Privileges restated.
- **Restore script** `scripts/rollback/149_editable_lists_restore.sql`.
  - **Part A** puts back the sixteen 148 bodies, verbatim and digest-checked.
  - **Part B** (`english_hills.restore_149_part = AB`) prints the lists, removes every 149 object and re-creates the nineteen checks and the two defaults exactly as at 148.
  - Both parts first check two things, and otherwise stop and change nothing:
    - the lists hold their starting items: codes, names, rules and ages;
    - every stored value is one the 148 checks accept, teachers' lists and prospects included.
- **Seed fixture** `scripts/fixtures/english-hills-lists.json`, and the test suites below.
- **Fixtures and the ratchet, for 149's new objects only:**
  - the receptionist classification gains 14 entries: `get_centre_lists()` and `centre_default_programme()` open, the others locked;
  - the policy manifest is unchanged;
  - the anonymous-privileges ratchet gains section F.

**Function texts (invariant 6).** Each re-created body differs from its 148 body only in the lines below: unified diff line counts, added and removed. The 149 digests are pinned in the rehearsal.

| Function | + / − | What changed |
| --- | --- | --- |
| `operational_security.valid_session_level` | 2 / 5 | the typed programme and level lists → the pair in `programme_levels`, retired or not (no programme: false) |
| `crm_security.valid_enrollment_level` | 2 / 3 | the same, for the CRM (its callers refuse an unlisted programme first) |
| `crm_start_enrollment` | 2 / 1 | the programme test reads `programmes` (offered, not `Legacy`); a link refusal answers as before |
| `crm_reserve_without_payment` | 5 / 1 | the same, plus « Autre » excluded as before |
| `save_receptionist_enrollment` | 2 / 2 | the programme and level tests read the lists |
| `crm_get_marketing_cohort` | 1 / 1 | the programme filter reads `programmes` |
| `academic_security.course_dates_required` | 1 / 1 | the typed list → `programmes.dates_required` |
| `academic_security.year_close_rows` | 1 / 1 | the online codes kept, the dates rule read |
| `academic_security.guard_course_group` | 2 / 2 | « One-to-One » → `programmes.individual` (message names the programme) |
| `academic_security.main_group_for` | 1 / 1 | « Yearly » → the default programme |
| `save_receptionist_student` | 5 / 5 | typed defaults and lists → the default programme and the lists |
| `save_receptionist_group` | 4 / 4 | the same, for groups |
| `academic_security.category_ages` | 1 / 5 | the typed bands → `age_bands` |
| `academic_security.student_rules` | 1 / 3 | the bands' ages read from `age_bands` |
| `portal_security.check_family_selection` | 5 / 4 | « Young Learners (6-12) » → the bands marked « enfant », the message with their ages |
| `catalogue_save_programme` | 78 / 8 | extended as « Changing the lists » says; « proposé aux prospects » still changed alone, as at 140 |

**Results (local, synthetic data).**
- **`scripts/test-lists-seed.mjs`.** The fixture equals the base commit's typed lists: programmes, levels by programme, course dates, bands and their labels, the terms of the three pages. The seed of 149 equals the fixture, and `get_centre_lists()` returns it with no price.
- **`scripts/test-lists-equivalence.sql`.** The four value helpers' 148 bodies are embedded verbatim, their digests checked, and asked every combination: 13 programmes × at least 40 levels.
  - `valid_session_level` gives the same truth everywhere. Its value changes only from NULL to false for « no programme » with A1–C2. Its five callers read it only with `is not true` or `case when`, as the test counts.
  - `valid_enrollment_level` is equal for every listed programme. It differs only for Legacy, an unknown code and none, which both callers refuse before asking it.
  - `course_dates_required`, `category_ages`, the year-close rule, the course of one, the default and the « enfant » band give the 148 answers.
- **`scripts/test-lists-149.sql`** covers:
  - the boundary;
  - each of the 19 columns accepting exactly its 148 list;
  - reads by role, and 42501 for every non-director role on the 12 commands;
  - add, rename, labels, default, delete, `PT409`, the journal and the owner-side guards;
  - retired items, terms and bands.
- **`scripts/test-lists-follows.sql`** covers review notes 1 and 2:
  - payments on balances in a retired programme, dated and undated, record the enrollment for the current year;
  - placements; a direct placement refused for director, admin and reception, and accepted once the programme is back;
  - new uses refused on every path (payment, reception form, direct writes, CRM « Inscrire et encaisser » and reservation, portal);
  - `Legacy` and `CECRL` refused by every path for a learner whose only charges are the two kinds of old balance, which stay payable.
- **`scripts/test-lists-149-upgrade.mjs`** (148 → 149):
  - Synthetic rows carry every value each 148 check accepts, 20 columns in all (the census counts), with a Legacy/CECRL charge and a CECRL receipt.
  - A charge level outside the list stops the migration with nothing changed.
  - After 149, no business row is written: only the five list tables' rows differ. The catalogue difference is exactly the manifest: 119 added, 19 removed, 20 changed (the sixteen functions and four relations).
  - The pinned 149 bodies keep their owner, security mode, search path and privileges.
  - No check constraint calls a function that names a table; the functions checks call are 148's minus `valid_session_level`.
  - The seed equals the fixture, and a second apply is refused.
  - Restore part A alone keeps the lists. Both parts stop on a changed list and on a stored value outside 148. Part B gives back the 148 catalogue and rows. 149 applies again.
  - **A dump restored through the release kit's `restore_all.sh`:**
    - no check refused a row while loading;
    - the kit's privilege comparison shows 0 differences;
    - rows are equal, and the ledger is restored;
    - the catalogue is equal apart from dump wording, the storage policy « reserved asset insert » included (asserted present before and after, same definition; see below).
  - A clean reset to 149 equals the upgraded database.
- **`scripts/test-lists-second-centre.mjs`** (database side; the helpers join in PR 2). It is described under the second-centre deviation below.
- **`scripts/test-lists-concurrency.py`.** Two sessions, both orders:
  - A programme, a band, a term and a level name, each deleted while first used (learner file, group, teacher's list). The second session waits, then is refused. For a level name used first, the programme's level goes and the name stays, held by the row.
  - A pair removed while first used: no wait, both pass, and the group keeps a known level that is no longer its programme's. This is the named outcome of security point 9.
  - No deadlock in any race.
- **Existing suites.**
  - Locally, the receptionist classification, the locked items, the anonymous privileges, the catalogues, online learning and teacher pay pass. So do the suites an early draft had broken (desk payments, receptionist security, enrollment workflow and group consistency, CRM RCC-A2), plus attendance and phone.
  - `npm test`, lint and the build pass.
  - GitHub Verify is the reference for the six shards.

**Deviations from the plan.**
1. **Named test edit (coordinator-approved): `scripts/test-teacher-pay-fields-removal.sql`.** The exact list of teacher triggers gains `teachers_levels_guard` once 149 is in the ledger. The check stays exact: five triggers before 149, six from 149. It depends on the ledger because the 145 upgrade rehearsal (`test-teacher-pay-fields-145-upgrade.mjs`) runs the same suite on a database at 145; Verify's first run caught this. This follows from the design: the teacher's list has no link, so a guard trigger replaces its check.
2. **Named test edit (coordinator-approved): `scripts/test-online-learning.sql`, the D1 block.**
   - The old block asserted that each column's 148 check « lists both online values ». That assertion only proved membership, and with links there is no check left to read.
   - It is replaced, inside a rolled-back block, by:
     - both online values accepted in each of the five columns;
     - an unknown code refused;
     - each column's accepted set equal to its 148 list (`Legacy` on charges and receipts only);
     - NULL behaving as at 148 for each column.
   - The direct-write lines for groups and students now expect 23503 (the link): the second named edit of the manifest. The enrollments « Online Plus » line still expects 23514, because since 127 a statusless direct enrollment is refused by `eap.status_retired` before the link. The block above proves the link's refusal of that column.
3. **Named count edit, `scripts/test-catalogues.sql`.** 11 programmes, `Legacy` included, in the table and in `get_catalogue()`, where it is inactive.
4. **Four helpers are `STABLE`, not `IMMUTABLE`:** `valid_session_level`, `valid_enrollment_level`, `course_dates_required` and `category_ages`. They now read tables.
5. **`SELECT` on `age_bands` for `authenticated`, with a read policy.** The learner trigger runs with the writer's rights (plan « Age bands »).
6. **`crm_start_enrollment` and `crm_reserve_without_payment` turn a link refusal into their previous 22023 answer.** The CRM suites stay unchanged.
7. **The charges « offered » trigger skips `legacy = true` rows.** Imported old balances carry history values by design, and existing suites insert them.
8. **`public.centre_default_programme()`**, executable by `authenticated` and `service_role`, because a column default runs with the writer's rights. **`get_centre_list_usage()`** is added for the cards (director only, counts and no names).
9. **`catalogue_save_programme`.** « Proposé aux prospects » is still changed alone, as at 140; `guard_course_group`'s course-of-one message names the programme.
10. **The restore script's starting-items check leaves out labels and « proposé aux prospects ».** Labels were not editable before 149; the 148 command changes only « proposé aux prospects ». Codes, names, rules, ages and stored values are compared.
11. **Second centre.** This pull request runs the database side: the director's commands build the lists, English Hills' items are deleted where unused and otherwise retired, and the database part of the « one receipt » is checked. On those lists the test checks:
    - only that centre's values and the four system lines are offered;
    - the default programme;
    - the learner rule;
    - the « enfant » rule with the new band's ages;
    - a payment that records the enrollment, with its receipt carrying the new programme and level;
    - course dates, the course of one and the year close.

    The application's helpers and an actual receipt document are part of PR 2.
12. **`.github/workflows/verify.yml`** wires the new suites (upgrade lane after 148; SQL-and-concurrency lane). The manifest does not list the workflow file. **`docs/ai/SAAS_LEDGER.md`** is copied unchanged from `origin/docs/saas-ledger-catch-up` on the coordinator's instruction.

**Not verified.**
- Anything in Production: L2–L7 are not done.
- The screens, the e-mail function and the helpers: PR 2 and PR 3.
- The six Verify shards were not replayed locally; GitHub Verify on the exact head is the reference.

**Found during this pull request, fixed outside it (release tooling).** The kit restore proof of `scripts/test-lists-149-upgrade.mjs` first showed one difference on a full local stack, independent of 149: the storage policy « reserved asset insert » (`storage.objects`, migration 046) was not restored by `restore_all.sh`, because the CLI schema dump does not carry the storage schema's policies. It was reported as a gap in the backup recipe for D14 (step L3) and fixed in the release kit by #266 (main `eff70f6`), merged into this branch. **Owner-approved test edit (2026-12-22, « Yes, fix both »):** the test no longer pins that policy as missing. It asserts the policy is present before the dump and after the restore, with the same definition, so the gap cannot come back silently.

On a database-only stack the three storage `receptionist_no_truncate` triggers also differ. This comes from the stack, not the kit: the migration adds them only where `authenticated` already holds TRUNCATE, which the storage service grants, while `restore_post.sql` always adds them. Verify's second run showed this; the test now expects them exactly according to what the stack held before the dump.

## Implementation record — pull request 2

Branch `claude/feat-editable-lists-app-reads-b7880c`, from `origin/main` `0430f79f684b65ef3087a786ec7eb50dacdde45f` (the merge of PR 1, released 2026-12-23). Local only: no Production access of any kind, no migration, no database object change, no Edge Function deployment, no online path touched. Not merged. Synthetic data only.

**Recordings first.** The first commit (`66338285`) holds `scripts/record-lists-baseline.mjs` and `scripts/fixtures/lists-baseline.json`, made from the base commit's own code before any reader changed: 14 screens and the role that sees each picker, 32 pickers, 4 defaults, 25 helpers, 6 receipt and finance lines, and the academic report on a synthetic set (4 filters). The recorder refuses to run once the typed lists are gone (exit 2). The item 3(c) receipt recordings are unchanged: `scripts/record-receipt-template-baseline.mjs` rebuilt `scripts/fixtures/receipt-template-baseline.json` from its base `b1028afa` byte for byte, and `scripts/test-receipt-template.mjs` passes on this branch with the seed lists.

**What the application reads.** One provider in the signed-in layout (`src/lib/lists/CentreListsProvider.jsx`) reads `get_centre_lists()` once per session; pure helpers (`src/lib/lists/centreLists.mjs`) take the lists as an argument and hold no value of English Hills; the screens, the receipt PDF, the finance export, the reports, the CRM and the intake read them. While the lists load or cannot be read, pickers are empty, the forms show a French notice and refuse to save, and the receipt PDF actions refuse before any window opens (invariant 11). `sendReceiptEmail` reads `get_centre_lists` with the service key before the provider is contacted; its typed label copy is removed.

**Comparison with the recordings (screen by screen).** `scripts/test-lists-client.mjs` rebuilds every recorded entry from the new code fed with the seed (`scripts/fixtures/english-hills-lists.json`): **71 of 71 equal, 0 differences.** The recordings are the pickers each screen builds (the recorder's `screens` table names them per screen and role), so a screen's comparison is the comparison of its entries. One entry is compared as a set: `courseDatePrograms`, the programmes that need course dates, which the base code only read with `includes()` and no screen shows (same four codes, order from the lists). The term screens are checked to read `termNames(lists)` and `currentTerm(lists)` and to type no term. The plan's named differences (database refusals, D9–D11) are not outputs of these screens, so none appears. Browser suites replayed locally on a private stack with the built app: `test-french-labels-browser`, `test-desk-academics-browser` and `test-mobile-reception-browser` (the end of `npm run test:reception-browser`, which Verify had not reached), all PASS; the other browser suites are judged by Verify.

**E-mail function.** `scripts/test-receipt-email-function.mjs` (Node; Production runs Deno):
- with the seed: every recorded e-mail equal, with the three reads (identity, receipt settings, lists) for each shape;
- with unreadable lists, five cases (answers 500 and 401, a null answer, an answer without programmes, an array): nothing sent, the delivery `failed` and retryable, the error naming the centre lists;
- a renamed programme shows its new name; no typed programme name remains in the function;
- a second centre's lists: its own programme name (« Anglais général Atlas »).

**Second centre.** `scripts/test-lists-client.mjs` section 3, on synthetic lists with no English Hills value: the pickers, levels, bands, terms, defaults, teacher sections, the import example, the CRM and intake lists, the course-dates rule, a form mapping naming another centre's programme refused, and an actual receipt PDF showing only that centre's programme name and service line. The database side is PR 1's `scripts/test-lists-second-centre.mjs`.

**Retired level.** `scripts/test-lists-retired-level.sql`, beside `scripts/test-lists-follows.sql`, on a private local stack at 149: « Advanced 5 » of « Adults » retired by the director (the programme stays offered). A payment on a balance at that level records the enrollment at that level; a payment completes an existing enrollment that had no level (no second enrollment); a new charge with the level is refused by `create_charge_payment` and by a direct write (`23514`, `lists.retired`), with a control at an offered level; `save_enrollment_changes` (director and reception) and direct writes to an enrollment and a learner file are refused; rows at the level stay editable. **PASS** (4 groups).

**Ratchet.** `scripts/test-lists-ratchet.mjs`: 326 files of `src/` and `supabase/functions/` carry none of English Hills' 49 list values (programme codes other than the four system lines, level names other than A1–C2, age band codes and names, term names) as a whole string literal. Pinned allow-list: `src/lib/statusColors.js` (colours by code), the help guide, the online module, and `src/app/(admin)/settings/page.jsx` until PR 3 (its « Terme actuel » tab and « Programmes & services » block, D9/D10). The test fails if the settings entry stops being needed.

**Local runs.** The 64 commands of `npm test`, `test:crm-intake`, `test:crm-lifecycle`, `test:crm-insights`, `test:navigation`, `test:crm-opportunities` and `test:crm-work-calendar`: all pass. `test:lists`, `test-receipt-template`, `test-receipt-email-function`, `test-catalogue-labels`, `test-online-room-unit`, `test-lists-follows.sql` and the retired-level suite pass. `npm run build` passes (Sentry DSN empty). ESLint with `no-undef` and `rules-of-hooks` on the changed files: 0 errors. The six Verify shards were not replayed locally; GitHub Verify on the exact head is the reference.

**Deviations.**
1. **Existing tests edited, owner-approved (« Allow fixture-only edits »).** Each change only passes the seed lists to the code; every expected value and check is unchanged, apart from the one relaxed check named at the end of this item: `test-academic-rules`, `test-conflict-errors`, `test-course-close`, `test-crm-intake-admin`, `test-crm-opportunities`, `test-crm-phase11`, `test-crm-rcc-a2`, `test-payment-panel`, `test-public-programs`, `test-receipt-client-regressions`, `test-receipt-template`, `test-ui-foundation`, `test-ui-foundation-browser`, `test-french-labels-browser` (its programme and age band maps built from the seed: the same pairs as the base maps), `test-course-close-browser`, `test-crm-intake-admin-local`, `test-receipt-email-function` and `test-catalogue-labels` (the last two are in the manifest); `record-receipt-template-baseline.mjs` stubs the lists provider with the seed, and `render-synthetic-receipt-pdf.mjs` passes the seed to the PDF. Source-text patterns that now name the lists: `financeExportRows(data, undefined, lists)`, `form.session_type !== FREE_LINE`, `levelsFor(lists, next)`, `programmeBreakdown(…, lists)`. **The one relaxed check:** `test-course-close` compared the four course-date programmes in order and now compares them as a set (same four codes; the order comes from the lists and no screen shows it). Approved by the owner on 2026-12-23 (« Allow both changes »).
1b. **Pinned calls of the Students page, owner-approved (2026-12-23, « Allow both changes »).** `test-receptionist-browser.mjs` lists the calls the Students page may make; the signed-in layout now also reads `get_centre_lists`, which is added to that list (one line). By reading the check, it fails without that line; Verify run 51338524644 on `e6c7462` showed it.
2. **Wiring.** `package.json` gains `test:lists` (`test-lists-client`, `test-lists-calls`, `test-lists-ratchet`); `.github/workflows/verify.yml` gains its step and the retired-level suite in the SQL lane. Those lines only.
3. **Rules written for the lists' properties, reproducing the base answers.** Online programmes last in the session pickers; TeacherForm's level sections group programmes with the same level list (one programme keeps its code as heading, several share « Autres programmes »); the group category proposal follows the individual and adult properties (« Particulier », « Adultes »); the import example is derived from the default programme and the first adult programme; an empty, unknown or history programme offers the free line's levels (the base `getLevelsForSession`); the course of one's name takes the programme's name (« Cours individuel » for English Hills); the import accepts a programme or band by its code or its name.
4. **The intake worker** reads the lists once per run and only for a mapping that maps a form question to the programme; a failed read fails the job as `storage_unavailable`, so it is retried.
5. **The provider wraps `ProtectedRoute`** in the admin layout, so the boxes the online room harness copies are unchanged; it reads nothing until the profile has a role.
6. **Paramètres** (`settings/page.jsx`): only the invite form's age-band label reads the lists; the rest stays for PR 3.
7. **Certificates and portfolios:** a new record's level starts at the default programme's first level (typed « Pre-Child » before, the same value for English Hills).
8. **The ratchet leaves out the CEFR levels A1–C2 by value.** The plan's ratchet names every level of the lists; the test leaves out the six CEFR names because they are shared by every centre and by the placement tests, so an exact « A1 » in code is not English Hills' list. Two such values stay typed as defaults: `niveau_actuel: 'A1'` and `niveau_cible: 'A2'` in the assessment form (`assessments/page.jsx`) and `niveau_actuel: 'A1'` in the teacher portal's assessment form (`teacher-portal/page.jsx`), both unchanged from the base.
9. **While the lists load, labels and programme pills show the stored code.** `programmeName(lists, code)` and `ageBandLabel(lists, code)` find no item in the empty lists and return the stored code (the four system lines keep their own name); the name appears once the lists are read. Pickers stay empty and the forms refuse to save as invariant 11 says. Behaviour kept as it is; recorded here because the plan does not name it.
10. **Ledger.** `docs/ai/SAAS_LEDGER.md` is the exact copy of `de1e2711294d59934b6c1433ee1246cf7f835b8b` on `origin/docs/saas-ledger-catch-up` (the coordinator's freeze), replacing the earlier copy of `026a9590`.

**Local runs after the review.** `npm run test:lists`, `test-payment-panel`, `test-receipt-client-regressions`, `test-receipt-template`, `test-receipt-email-function`, `test-catalogue-labels` and `test:ui-foundation`: all pass. `npm run build` passes, and ESLint passes on the changed files. On a private stack at 149 with the built app, `test-payment-screens-browser` (the payment form with an open balance) and `test-reception-forms-browser` both pass.

**Not verified.** Anything in Production; the browser suites locally other than the five named above; the e-mail function on Deno; the screens by hand.

**Earlier red Verify runs.** Run 51338524644 (`e6c7462`): the presentation harness had no answer for `get_centre_lists` (fixed in `3aac77c`: the harness answers with the seed); the course close browser flow named a programme through the removed one-argument path (fixed in `3aac77c`: it reads the seed lists); the intake director panel acceptance published without the lists (fixed in `3aac77c`); the Students page's pinned calls (fixed in `95c0a7f`, owner-approved). Run 51391736490 (`3aac77c`) was cancelled by the push of `95c0a7f`. Run 51393134104 (`95c0a7f`): `test-french-labels-browser` still imported two removed maps (fixed by the fixture-only edit above); every other shard passed. A static check of every `src/` import of every script then found no other removed export in use, except `scripts/record-lists-baseline.mjs` (runs on the base commit only, by design) and `scripts/test-receipt-a5-layout.mjs` (below).

**Independent review of `ff264e3` (CHANGES REQUIRED) and the answer.**
- **B1, blocking:** `ReceiptForm.jsx` called the lists-first `programmeName` with the code only, on the balance card of a selected open balance (line 412) and in each option of « Inscription à rattacher » (line 416): the card lost the programme name and every option read « session non renseignée ». Both calls now pass the lists first.
- **Test gap:** `test-lists-client` rebuilds the recordings by calling the helpers itself, so it could not see a screen's wrong call. New `scripts/test-lists-calls.mjs` (in `npm run test:lists`):
  - a source scan of every `.js`, `.mjs`, `.jsx`, `.ts` and `.tsx` file of `src/` and `supabase/functions/`, parsed with `@babel/parser`. The helpers are derived from the modules: every exported function with a parameter named `lists`, or an options parameter with a `lists` property. That is the 31 lists-first helpers of `centreLists.mjs` plus the wrappers of 15 other modules, re-exports followed. Calls are tied to helpers by import (aliases and namespace imports included), so the one-argument `programmeName(code)` of `programCatalog.mjs` and the functions injected into `receiptTemplate.mjs` are not helpers by construction;
  - each call must give the lists in the helper's position, as an identifier or member ending in « lists »; a lists-first call must also give every argument without a default; a helper named as a value (callback, stored, bound) fails. Multi-line calls are single nodes;
  - it cannot see a dynamic `import()`, a computed member or a call with a spread (these are listed when met; there are none);
  - 319 calls checked (234 lists-first);
  - the two `ReceiptForm` labels are run as the screen writes them, from their own source text, with the seed: « Programme annuel » in both places.

  On `ff264e3` the scan fails on lines 412 and 416, and the labels show « » and « session non renseignée ». After the fix both parts pass.
- **Notes:** deviations 8–10 above; `CentreListsProvider` now logs an unreadable read once per failure instead of on every render.
- **Each changed screen compared with the base, call by call.** All 45 changed screen files (the online module, the help guide and `settings/page.jsx` left out), about 237 helper calls on added lines. The base `src/lib` (from `0430f79`) and the new one were run side by side with the seed: 58 checks, 1,661 comparisons. Inputs: every seed programme code with the four system lines, empty, null and unknown values, the four age bands, level and term values, and 14 stored service lines. Checked: each screen's own expression with its fallback (« Programme à préciser », « Programme non renseigné », « session non renseignée », the raw code), every option list's values, labels and order, the defaults, the teacher form's level sections, the import example and the academic report. Result: no display difference other than B1, with these findings:
  - **Fixed:** the two assessment forms (`assessments/page.jsx`, `teacher-portal/page.jsx`) filled an empty term with the current term when an existing assessment was edited, so saving an old assessment without a term would have stored one. Only a new assessment now takes the current term; an existing one keeps its stored term, as at the base.
  - **Kept, recorded:** a picker now keeps a stored value that is outside the lists as an extra option, where the base dropped it and the browser showed the first option. The database rules of 149 prevent such values everywhere but one: `assessments.terme` has no link to the terms. There, an assessment whose term is outside the lists shows its stored term, where the base showed « Sept–Déc » while keeping the stored value.
  - Not rendered: no React screen was drawn and no PDF was opened for this comparison. The strings the PDF uses were compared.

**Found, not fixed here.** `scripts/test-receipt-a5-layout.mjs` (not run in Verify) already failed at the base commit: it expects the programme code on the receipt, which prints the programme's name. It now also imports a removed export. Left unchanged.

## Release record — steps L1–L8

Written from the coordinator's [ledger](../../ai/SAAS_LEDGER.md) (entries of 2026-12-20 to 2026-12-23), each step on the owner's own words as relayed there. Private evidence stays in the owner's release kits, outside the repository; this record holds counts, digests and times only.

- **L1 — PR 1 implemented and reviewed.** Built from `e215aa3` (owner « Yes, start the build », 2026-12-20). Independent review READY FOR FINAL REVIEW at `059566e` (2026-12-21); the owner accepted both deviations (« Accept both »): the two existing test edits, and the charges trigger leaving `legacy = true` rows alone. After main moved (#266 changed the ledger), « Yes, update #265 »: main merged into the branch, nothing else; re-reviewed and READY at `9acf624`.
- **L2 — read-only pre-checks (2026-12-21, 20:56:53–20:57:07 UTC), PASS** (« Yes, start the check »). Ledger 001–148 as recorded; no name 149 creates; 16/16 function bodies at the expected digests; catalogue against a clean 148 build: only the 4 known Production-only items; programmes 10 and levels 78 equal to the seed; census of 26 columns: 0 values outside the lists, 0 empty strings (`enrollments.level` 169 rows, `charges.level` 352); 22 `Legacy` charges and 0 receipts; 177 charges and 181 receipts `CECRL`, 0 elsewhere; 0 programme/level mismatches; 1 prospect on `Online` (allowed); `current_year` stale « 2024–2025 », read by nothing. Found: the kit's restore did not bring back the storage policy `reserved asset insert` (046); fixed in the kit before L3 (#266).
- **L3 — backup, D14 = A (2026-12-22, 20:18:50–20:21:19 UTC), PASS** (« Yes, start the backup »). Full dump with no application write during it; restore proof all equal (ledger 148, privileges 0 differences, 3 platform policies equal); the L4 wrapper rehearsed on the restored copy; the copy destroyed the same day.
- **L4 — release 149 (2026-12-23)** (« Approve release 149 »). Re-check equal to L2 apart from 4 new CRM leads and 1 placement test; `DRYRUN_OK`; one real run, `M149_COMMITTED` between 11:43:13 and 11:43:22 UTC; post-checks PASS (ledger 001–149, 85 business tables unchanged, catalogue 119/19/20 equal to the manifest, 377 receipts, counter 486). Deviation: post-check reads started in parallel locked each other out (each CLI call resets the shared temporary login's password); rerun one at a time, no effect on Production.
- **L5 — merge of PR 1.** #265 squash-merged as `0430f79f684b65ef3087a786ec7eb50dacdde45f` at 11:47:25 UTC from the reviewed head `9acf624`; deployment `8789825198` success at 11:48:58 UTC; public pages clean.
- **L6 — owner's walk:** « All looks right » (learner form, group, enrollment, payment price without saving, an existing receipt and its PDF; director and reception).
- **L7 — PR 2 merged and `sendReceiptEmail` redeployed** (« Yes, release part 2 », which also accepted the recorded difference on old assessments). #269 squash-merged as `a6aaa5bdeb5ce6cda4e634d8815bf67a7a238c96` at 22:48:46 UTC from the reviewed head `dc87e23`, tree identical; deployment `8805766107` success at 22:50:42 UTC; public pages 200 with nothing echoed. `sendReceiptEmail` v22 active since 22:51:47 UTC, deployed once from `a6aaa5b` with `--no-verify-jwt`; v21 saved and equal to `48dc8dd`; `verify_jwt` false; calls without and with a wrong secret answered 401; deployed files equal to the merge commit; 377 receipts, counter 486 and the 149 ledger rows unchanged. No e-mail sent.
- **L8 — owner's check:** « All looks right » (learner file, group, enrollment, a new payment with the balance card and « Inscription à rattacher », a receipt and its PDF, the notes form; reception and a portal were asked « if you can », and the accounts used were not stated).
- **Open:** **the first real receipt e-mail since `sendReceiptEmail` v21 and v22, shown « sent », has not been observed.** The last receipt dates from 2026-12-18, before v21, so the next one tests both versions. The command that goes back to v21 is in the private kit and needs the owner's yes.
- **Not done:** a restore of 149 (`scripts/rollback/149_editable_lists_restore.sql` never run on Production). L9 (merge of PR 3, not before 2026-12-24 22:50 UTC) and L10 (closeout) are still to come.

## Implementation record — pull request 3 (#270)

Branch `claude/feat-editable-lists-cards-33ac2a`, from `origin/main` `d1b7dd3463406de025d4176a2291bcceb54a3744`. Started on the owner's « Start both » (2026-12-24), building only. Local only: no Production access of any kind, no migration, no database object, no Edge Function, no online path touched, no secret. Synthetic data only. Not merged. The coordinator's brief names it Tier 3 (the split table above says 2, screens only); it is handled as Tier 3.

**What changed.**
- **« Catalogue »** (`src/components/settings/CatalogueCard.jsx`, rewritten). The price rows are kept exactly (same test ids, labels and year picker). Each programme gets « Modifier »: its usage (« 3 apprenants, 1 groupe »), rename, order, public and rules (locked with a sentence once used), « Choisir comme programme par défaut », « Retirer », and « Supprimer » while unused and not a system line. Its levels: add, rename while the name is unused and not shared, order, retire and restore, delete while unused. « Ajouter un programme » (name, public, the three rules, open for enrolment, « proposé aux prospects » when the CRM is on). Retired programmes are folded under « Retirés (n) » with « Rétablir », « Supprimer » when unused, or « Toujours utilisé : … ». The online lines show only their price and « Proposé aux prospects », with a sentence; « Ancien solde » is not shown.
- **« Tranches d’âge »** (`AgeBandsCard.jsx`) and **« Termes »** (`TermsCard.jsx`), new: list, add, rename (a band always, a term while unused), order, retire and restore, delete while unused; a band's ages and « Enfant » locked once used; « Mettre en cours » for a term, and the term « en cours » cannot be retired or deleted.
- **Shared parts.** `listCards.mjs` (pure: French usage counts, error messages, the « none » refusal, the order swap) and `ListCardParts.jsx` (the reads, a one-at-a-time runner, the rename field, the order buttons, the error line).
- **Paramètres** (`src/app/(admin)/settings/page.jsx`). D9: the « Terme actuel » tab, its typed terms and years and its `app_config` write are removed; « Termes » is a director tab. D10: the « Programmes & services » block and its `center_info` read are removed. « Tranches d’âge » is a director tab. Director tabs: Horaires du centre, Catalogue, Tranches d’âge, Termes, Modules.
- **D11.** The portfolio and certificate forms default to `groupYear(currentSchoolYear())`, the current school year, instead of the stale typed year.
- **Ratchet.** `src/app/(admin)/settings/page.jsx` leaves the allow-list: 6 entries remain (`statusColors.js`, the help guide, the online module); this is the final state the plan names.

**Review notes carried.**
1. **« none ».** The card refuses a programme named or renamed « none » (accents, case and spaces ignored), before any call, with « « none » est réservé : il désigne « sans programme » dans les rapports. Choisissez un autre nom. ». The code is made from the name by the server, so a refused name cannot become the code. **The database does not refuse it** (a migration would be needed, out of scope): a direct command call can still create it, with the only effect that the marketing report's « no programme » filter would also match it.
2. **Two directors changing the default (or the term « en cours ») at once.** The second gets `23505` from the one-default index. The card shows « Un autre directeur vient de faire ce choix en même temps : les listes ont été relues. Vérifiez puis réessayez. » and re-reads the lists. The browser test holds a second session's transaction that moves the default, makes the card choose another default meanwhile, then commits: the message appears and the other director's choice is shown.
3. **`test-lists-calls`.** The cards call no lists-first helper of `centreLists.mjs` (they read the raw answer with versions), and `listCards.mjs` exports no helper with a `lists` argument, so the scan's limits do not hide any call of this PR. `scripts/test-list-cards.mjs` checks the cards' own calls: the set of command names is exactly 149's thirteen card commands, there is no direct table access, and both reads sit under the provider's key prefix.
4. **Every open screen uses the new lists.** The cards read under `['centre-lists', …]`, the provider's prefix; after every saved change (and after a refused one that re-reads), they await the invalidation of that prefix and of the CRM catalogue. The browser test adds a programme, a level and a term, then moves to the group and portfolio forms by client navigation (no page load event) and finds them there. Limit: another browser or another director's session keeps its read (the provider's `staleTime` is infinite since PR 2) until it reloads or signs in again.
5. **The three wording errors of the PR 1 record** (deviation 10 on labels; the marketing function's filter; `valid_session_level` reading the pair whether retired or not) were already corrected by PR 2 (#269); none remained, so nothing was changed.

**Tests.**
- `scripts/test-lists-browser.mjs` (new, Verify shard `browser-security`, after the receipt-template walk): on a private stack at 149 with the built app, as director, in each list: add, rename, order, retire, restore, delete; each refusal with its French message: item in use (« Ce niveau est utilisé ; retirez-le au lieu de le supprimer. (1 groupe) », the age band and the term likewise), the default programme and the term « en cours » not retirable, a system line (the card offers no such action; the server's refusals for deleting « Autre programme » and renaming an online line are mapped to French by the card's mapper), « none » (no request sent), the concurrent default; reception, admin and teacher see no tab and no card, and admin's command answers `42501`; a changed list shows in the group and portfolio forms without a reload; D9/D10/D11; a 375-pixel phone width (no horizontal overflow; add, rename and delete a term); labels (every input and button of the three cards has a name); the keyboard (« Modifier » opened with Enter, a rename typed and submitted with Enter). Cleanup puts the lists back as seeded.
- `scripts/test-list-cards.mjs` (new, in `npm run test:lists`): the helpers and the call boundary above.
- `scripts/test-lists-ratchet.mjs`: the final allow-list.

**Local runs** (private stack `edlcards`, ports 588xx, Sentry DSN empty, built app on port 3311): `npm run test:lists` (client, calls, ratchet 331 files, list-cards) PASS; `test-lists-browser` PASS; `test-french-labels-browser` (it scans the director's Catalogue for raw codes) PASS; `test-centre-identity-browser` and `test-receipt-template-browser` (they share the Paramètres page) PASS; `python3 scripts/ci/test_verify.py` 15 OK; `next build` passes; ESLint with `no-undef` and `rules-of-hooks` on the changed files: no new finding. The six Verify shards were not replayed locally; GitHub Verify on the exact head is the reference.

**Deviations.**
1. **Three files outside the manifest's literal list:** `src/components/settings/listCards.mjs`, `src/components/settings/ListCardParts.jsx` (shared by the three cards) and `scripts/test-list-cards.mjs` (their unit test). No other path.
2. **The cards read `get_centre_lists()` themselves,** not through the provider, because the provider drops the versions of levels, bands and terms that the commands need. The read sits under the provider's key prefix, so one invalidation refreshes both.
3. **Admins and teachers no longer see a term tab** (D9 removes « Terme actuel »; the « Termes » card is the director's). The page no longer reads or writes `app_config` (D9, D10).
4. **« Tranches d’âge » and « Termes » are two separate director tabs** beside « Catalogue », as the page shows one card per tab.
5. **« none » is refused by the card only** (review note 1).
6. **A move is two commands** when the two items have different orders (each item's new order, one after the other). If the second fails, the lists are re-read and the director sees the state; no data is lost.
7. **The history line « Ancien solde » is not shown** in the « Catalogue » card (it takes no change).
8. **The system-line refusals are tested through the server's answer and the card's mapper,** because the card offers no action that would trigger them.
9. **`package.json` (`test:lists`) and `.github/workflows/verify.yml` (one step)** carry this PR's lines only.

No existing test's expected value was changed, apart from the ratchet's own allow-list and its end assertions (the ratchet is in the manifest). English Hills' other screens: no difference found beyond D9–D11 and deviation 3.

**Not verified.** The cards on Production (L9 lets the owner try them at a quiet moment); a second real director session in another browser (deviation of note 4); screen readers other than the accessibility names the test reads; the Verify shards locally.

## Release record — step L9 (#270) and L10

Written from the coordinator's brief of 2026-12-25 and checked on GitHub. No Production access by the session that wrote it.

- **L9 — merge of PR 3** (owner's approval; he agreed to publish it as reviewed, with the independent review's notes fixed in a separate small update afterwards). #270 squash-merged as `02e355e88f71aa238c11b3685eb245d8735fbb6f` at 2026-12-24T23:52:14Z; GitHub `Production` deployment `8832636636` for that commit, `success` at 23:53:28Z. **No migration and no Edge Function change**: the ledger stays 001–149 and `sendReceiptEmail` stays v22.
- **L9 — owner's check (2026-12-25):** « All looks right ». Whether the optional test level (and its two journal entries) was tried, and which accounts were used, was not stated.
- **L10 — this closeout** goes with the follow-up below (#272), which goes to an independent review.
- **Still open:** the first real receipt e-mail since `sendReceiptEmail` v21 and v22, shown « sent », has not been observed. A restore of 149 was never run on Production.

## Follow-up — pull request #272 (the review notes of #270)

Branch `claude/fix-list-cards-follow-up-f19d5b`, from `origin/main` `02e355e88f71aa238c11b3685eb245d8735fbb6f`. Tier 2: shared screens of the director's cards and their tests, no migration, no database object, no Edge Function, no finance, role or permission rule, no Production access; one manual SQL file removed on the owner's decision. Item 4 (PR #271) untouched.

**What changed in the cards** (`src/components/settings/`):
1. **The usage read.** While `get_centre_list_usage()` is pending or has failed, no card says « Jamais utilisé », unlocks a programme's rules or a band's ages, renames a level or a term (allowed only while unused) or offers « Supprimer ». Each card says so in a line: « Utilisation en cours de chargement : … » or « Utilisation indisponible : … Rechargez la page pour réessayer. » A failed re-read is not trusted even if an older answer is kept.
2. **Ages.** An emptied age field is refused with « Indiquez les deux âges : un champ vide ne vaut pas 0. … » (it was sent as `Number('')`, that is 0), when adding and when editing a band; 0 typed on purpose stays valid; anything other than a whole number from 0 to 120 is refused with « Un âge est un nombre entier de 0 à 120. ». Which age is larger stays the server's check. The add form's two age fields lost the browser's own `required`, so the French sentence shows instead of the browser's bubble. Checked for the same fault: the levels' ages are not edited by any card (a level gets its ages from the programme's public on the server); the price already refuses anything but a positive amount; the order numbers are computed, never typed. No other number field.
3. **Out-of-date refusals.** `22023` with `catalogue.rules_locked`, `catalogue.name_locked`, `catalogue.default_retire` or `catalogue.current_term_retire` shows the server's sentence and re-reads the lists. Also, when a refusal follows an applied command (the second half of a move), the lists are re-read whatever the refusal, so the screen shows what was really saved (deviation 6 of PR 3 said so; the code re-read only for some refusals).
4. **Comments:** the browser test's file name in `scripts/test-list-cards.mjs`; the « Catalogue » comment on the online lines (they are not ordered because 149 changes nothing of them but « Proposé aux prospects »; `sessionTypes()` lists them after the others, the CRM's marketing filter leaves them out).

**Tests.** `scripts/test-list-cards.mjs`: the usage states and their sentences; the ages (empty, spaces, invalid, out of range, 0, 120); the four refusals re-read and keep their sentence, other `22023` refusals do not re-read; the command runner (`runListCommands`, now used by the cards) with a two-command move whose second command fails (a stale version, a plain refusal and a network error): both sent, the lists re-read; the call boundary now also catches a direct `crmRpc('…')`, `.rpc('…')` or `read('…')` with a name outside the thirteen commands and the two reads, or with a computed name (checked against made-up sources, then the real ones); every « Supprimer » of the three cards waits for the usage read; no age is read with `Number()` of a field. `scripts/test-lists-browser.mjs` (additions only): after the default and term « en cours » refusals, the card shows the new state without a reload; an empty « De » when adding and an emptied « à » when editing are refused and send nothing, 0 is saved; a move whose second command is made to fail (intercepted) shows « Ordre invalide. », the lists are re-read and the next change carries the new version; the usage read held, then failed (intercepted): the loading line, then the unavailable line, no « Supprimer », ages and rules locked, no « Jamais utilisé »; once it answers, « Supprimer » is offered again. No existing expected value changed and no check was removed.

**Local runs** (private stack `lcfix`, ports 594xx, Sentry DSN empty, built app on port 3412; stopped afterwards, no other stack touched): `npm run test:lists` PASS; `test-lists-browser` PASS (all earlier steps and the new ones); `test-french-labels-browser` PASS; ESLint on `src/components/settings/`: no finding. Every new source check was seen to fail on a broken copy (a « Supprimer » without the usage guard; a card calling `crmRpc('catalogue_hack')`). Not run locally: the browser checks against #270's own code, and the six Verify shards (GitHub Verify on the exact head is the reference).

**The old undo script.** `supabase/manual/batch_e_d1_reverse.sql` is removed, as the owner decided on 2026-12-24 (« Retire it », in answer to « Retire the old undo script for receipt numbers? »): it removed the numbers of the 54 old receipts and the rule that every receipt has a number, which migration 150 (PR #271) relies on. The D1 file's comment and the [D1–D3 evidence](../evidence/batch-e-d1-d3-production-2026-10-28.md#reverse-scripts-read-only-count-not-run-034541) say so; the evidence itself is kept as history.

**Out of scope, unchanged:** any migration (the grammar of the « in use » sentence of 149 stays), « Ouvert aux inscriptions » after creation, Edge Functions, the online module, payment functions, `src/lib/centre/**`, `scripts/centres/**`, `docs/ai/SAAS_LEDGER.md`.
