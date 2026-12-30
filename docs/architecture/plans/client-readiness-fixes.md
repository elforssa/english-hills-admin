> **Status: RELEASED 2026-12-30 — plan complete.** Migration 151 applied to English Hills on 2026-12-30 (state record and `verify` 13:21:47–13:22:00 UTC), after its pre-checks (2026-12-29) and a small backup (decision **D5 changed by the owner for 151 only**: the two replaced rules exported instead of a full dump; see the [release record](#release-record--migration-151-c2c7)); PR #281 squash-merged from the reviewed head `8c540133391e087b1addbf94c9a4c7edbddda03d` as `8092bfc377bba8caa06a6b833dd144f30ddfe451` at 13:24:03 UTC and deployed (deployment `8959738273` success 13:26:26 UTC); the owner's own look as director: « All looks right ». Step C7 is this record.
>
> **Status before release: APPROVED, ARCHITECTURE ONLY — not implemented** (Maroine, 2026-12-28, at head `92ff89569a0f344e8c610f2e7b4b5572c96b3cb2`, in the owner's words « Approve as recommended », D1–D5 = A; see the [approval record](#approval-record)). *(Not approved: the backup, the release of migration 151 and any merge.)* Revision **CRF-r2** (2026-12-28): CRF-r1 at head `9abcf21df296a44ce871718c2fe6905d6ed97593` was independently reviewed CHANGES REQUIRED with no blocking finding (I1, I2, N1, N2, one test gap); this revision applies them ([what changed](#what-changed-in-crf-r2)). No decision or recommendation moved. It was re-reviewed READY FOR FINAL REVIEW with four notes, written in as [clarifications](#clarifications-bound-at-approval). Owner: Maroine. Risk tier: **3** (page access for every role, a migration on Production and on every centre, a uniqueness rule on a table that the teacher sign-in link relies on, release tooling). Baseline: `origin/main` `ddf875820b9907db10f9507fb9561d872370a04c` (PR #277), latest migration **150** on `main`; next free number **151** (re-verify at implementation). Architecture only: no application file, no migration file, no script and no Production or hosted access were made for this plan. Planned, implemented, merged, deployed and Production-verified are distinct states.

# Owner summary

**Two small fixes before the first client centre.** A first invented centre, created on a computer with the « new center » script, showed two problems. This plan fixes both with one small database change and a few lines of application code.

1. **« Cours en ligne » per centre.** A centre without the online add-on still shows « Cours en ligne » in the menu, and the page opens with a red banner about missing keys. You already decided how to settle it ([item 4, decision D15 = A](new-centre-scripts.md#owner-decisions-required)): one more switch that hides the menu entry and closes the pages, like the eight module switches.
2. **Teachers without an e-mail.** The director can save one teacher without an e-mail address, but the second one fails with a raw database message. The database treats « no address » as an address that must be unique.

## What will change

- **A ninth switch, « Cours en ligne ».** Off in a centre without the add-on: no role sees the menu entry, and the online pages send the person back to their home page, exactly as for the other modules that are off. On at English Hills: nothing changes.
- **Several teachers can have no e-mail.** A real address stays unique among all teachers, archived ones included, and is now compared without regard to capitals or spaces.
- **A clear message** when an address is really already used: « Cette adresse e-mail est déjà utilisée par un autre enseignant (actif ou archivé). Vérifiez l’adresse ou laissez le champ vide. »
- **The « new center » script** sets the ninth switch off, proves it, and the status report compares it with the centre's register line.

## What staff/users will be able to do

- **Director (any centre):** add as many teachers without an e-mail as needed; read a French message instead of a database error when an address is taken.
- **Staff, teachers, families and learners of a centre without the add-on:** no « Cours en ligne » anywhere; nothing else changes for them.
- **Everyone at English Hills:** exactly what they do today. The only visible difference is one more line in Paramètres › Modules for the director (decision D1).

## What remains restricted

- No role gains anything. The switch only closes; the role rules run first, as today.
- A teacher without an address still cannot be invited to an account and cannot receive an e-mail: an account needs an address.
- Reception still must give an e-mail when it creates a teacher (decision D4 leaves this as it is).
- An archived teacher's address stays reserved, as today (decision D2).
- The director of a centre without the add-on cannot turn the online switch on: the supplier lock (`available`) refuses it, as for the CRM.

## UI impact

- Menu: « Cours en ligne » is not drawn when the switch is off, for staff, teachers, parents and learners.
- Three portal home pages (teacher, parent, learner) and the groups page: their link to the online pages is hidden when the switch is off.
- Paramètres › Modules: a ninth line, « Cours en ligne ». Greyed with « Non inclus dans votre offre » in a centre without the add-on.
- Teacher form: the French message above, and one line under the e-mail field for the direction: « Facultatif. Sans adresse, pas d’invitation ni d’e-mail. »
- **No online file changes.** The classroom, the lessons, the Zoom room and their server routes are untouched.

## Database impact

- **One migration (151), three small changes, no function, no rule (policy), no permission and no existing row changed:**
  1. the list of allowed switch names gains `online`;
  2. one new row, the ninth switch: **on** where the centre's two online programmes are offered (English Hills), **off** where the « new center » script retired them;
  3. on the teachers table, the rule « the raw address is unique » is replaced by « a real address is unique among all teachers, archived included ». « No address » is no longer counted.
- Applied first, to every centre, with `centres update`; the application is merged after. The application that runs today works on the new database.
- Neither outcome can be reached without a database change (see [options](#options-considered)); both changes are as small as the database allows.

## Important security decisions

- **The switch closes pages, not the engine.** As for the eight other switches (the limit you accepted for item 3(a)), a signed-in person with technical skill could still call the online server routes or database functions by hand, within what their role already allows. In a centre without the add-on those routes answer « closed » anyway, because the online keys are not installed.
- **Database first, always.** The new application treats a missing ninth row as « off ». Merged before the migration, it would close « Cours en ligne » at English Hills. The release order forbids it and the restore order is the reverse (application first).
- **Real addresses are not weakened.** Today two teachers can hold the same address written with different capitals if one of them is archived; after 151 they cannot. Nothing that matches an account to a teacher changes: that link is checked by the invitation commands against active records, and they are not touched.
- **No reader of a teacher's address changes.** Every function, trigger, rule, screen and e-mail route that reads the column was checked ([table](#every-reader-and-writer-of-the-teachers-address)); « no address » is already stored and handled as an empty text everywhere.

## Risks / owner review points

1. **The director of English Hills can turn « Cours en ligne » off** from the Modules card, with the usual confirmation. That would hide the pages from teachers and families until it is turned on again. Nothing is deleted. If you prefer that nobody can do this on screen, choose D1 = B.
2. **A real data conflict would stop the migration.** If a centre holds two teacher records whose addresses differ only by capitals or spaces (one of them archived), the pre-check finds it as a count before anything changes, and the release waits for your decision.
3. **Going back has one limit.** Once two teachers without an address exist, the old rule cannot be put back as it was without giving one of them a value. Nothing is lost; the restore script refuses and says so.
4. **Backup.** The migration deletes no row, but it replaces two rules, and your written rule asks for a proved backup when a release « drops objects ». Decision D5.
5. **Not seen on a hosted centre.** Everything here was checked in the code and on a private local database built from the migrations. No Production value was read.

---

# What is asked, and where it was decided

- **Outcome 1.** [Item 3(a)](module-switches.md#owner-decisions-required) decided D8 = A: « no switch for online in this step … To be settled before the first client centre ». [Item 4](new-centre-scripts.md#owner-decisions-required) decided D15 = A (2026-12-23): « a small separate item before the first client … a switch that only hides the menu entry and closes the pages, written in the shared menu and route files, with no change to any online file. The « new center » script then sets it off like the eight others (one more line in R1) ». This plan is that item. On 2026-12-28 the owner answered « yes start the fixes », as the coordinator relayed, after being told that only the menu entry and access to the page would change and that the online classroom and English Hills' online classes stay as they are. His standing rule « Do not touch the online module » stays in force for everything else.
- **Outcome 2.** New, found on the invented centre. The owner was told that a needed database change would first come to him as a plan. This is that plan.

# What changed in CRF-r2

The independent review of CRF-r1 (launched by the owner, relayed by the coordinator) returned CHANGES REQUIRED. Each point was checked against the code before the text was changed; all four were right.

| Point | Checked against | Answer | Where |
| --- | --- | --- | --- |
| **I1** — the new `centres status` comparison would stop release 151 at its own first step | `update.mjs`: `check` and `apply` both run `checkCentre` on every centre with the reference of the ceiling **before** the release. At 150 the `online` row cannot exist, so every centre would have reported drift | Accepted. The comparison of the row applies only to a centre whose ledger holds 151 | [`scripts/centres`](#scriptscentres), steps C2 and C4, tests |
| **I2** — pre-check P3 cannot compare with the register | `update.mjs`, `runPrechecks`: one read-only file for every centre, the answer is `{"ok", "counts"}`; the register is never in it | Accepted. The comparison moves to `centres status`, on a fact that exists **before** the release: the centre's two online programmes against its register line. It runs at U0, in `check` and again at the start of `apply`, so a disagreement stops before any write, with nothing for the operator to compare by eye. `update.mjs` stays unchanged. Reason for this choice over a named operator step or a change to the pre-check's form: it fails before the write, needs no new mechanism and no human comparison, and sits in the one tools file this plan already changes | Same sections; P3 |
| **N1** — « existing expectations stand » for `moduleForPath` | `scripts/test-module-parity.mjs`, the list of paths that belong to no module, holds `/online` and `/online/room/x` | Accepted. Sentence corrected; both listed among the expected values that change | [Application](#application---cours-en-ligne-), [tests](#test-strategy) |
| **N2** — invariant 6 holds only for an empty text | Migration 133: the reception command trims the value it receives and compares it with the stored one, so a teacher stored with spaces only is refused on edit by reception | Accepted. Invariant narrowed; the case is counted in P4 and pinned by a test. It exists today and 151 does not change it | [Invariants](#invariants), P4, tests |
| **Test gap** — no `centres update check` on a centre at 150 with the new tools | — | Added, with its negative case | [Tests](#test-strategy) |

**The same kind of mistake, searched in the whole plan** (a release step that relies on something that exists only after the release; an existing expected value that would change):

- **Post-check of C4.** It said « the `online` row equals the register line ». The wrapper's probes are one text for every centre and cannot read the register either. Corrected: the probe compares the row with the centre's own programmes; the register comparison is `centres status` at U7.
- **Acceptance line 4.** It asked that « the previous build's module suites pass against 151 ». The previous build's SQL suite expects eight rows and would fail by design. Corrected to what must be shown: the previous **application** works on 151.
- **Existing centres tests.** The new status comparison reads the online programmes of every `live` test centre. The stacks of `scripts/test-centres-update-local.mjs` are registered without the add-on (all but `home`) and built clean, with the programmes offered. They would report drift. Added to the expected values that change, with every other centres suite that calls the status check.
- **A centre in set-up.** Its programmes are still offered until N4. The new comparison therefore applies to a centre whose mark is `live` only. Stated.
- **The « new center » tools around the release.** Checked, no change needed: the tools on `main` before the merge (eight names) refuse N4 and fail R1 on a database already at 151, and the new tools refuse every step on a centre still at 150 (« not at the fleet's ceiling »). Both are refusals, never a wrong write. Stated under [`scripts/centres`](#scriptscentres).

# Verified current state

## Baseline and evidence limits

- **Code:** read at `origin/main` `ddf8758` on 2026-12-28: [modules.mjs](../../../src/lib/modules.mjs), [middleware](../../../src/middleware.js), [roleAccess](../../../src/lib/roleAccess.mjs), [Sidebar](../../../src/components/layout/Sidebar.jsx), [ProtectedRoute](../../../src/components/ProtectedRoute.jsx), [ModulesCard](../../../src/components/settings/ModulesCard.jsx), [TeacherForm](../../../src/components/teachers/TeacherForm.jsx), [entities](../../../src/lib/entities.js), the three portal pages, the groups page, and [scripts/centres](../../../scripts/centres/README.md).
- **Database:** a private local database built from migrations 001–150, with no data; the catalogue was read from it (table definition, indexes, constraints, triggers, rules, and every function whose text names both `teachers` and `email`). The two proposed changes were tried there inside a transaction that was cancelled. The private database was removed afterwards. The shared local stack and the demonstration on this computer were not touched.
- **Production and hosted centres:** not read. Whether a hosted centre other than English Hills exists is not recorded in the repository; the plan works either way.
- **Not run:** the application with the proposed changes (none was written).

## Outcome 1 — what exists

| Fact | Where |
| --- | --- |
| Eight switches, none for online; a parity test asserts « D8 = A: no online switch » | `center_modules` (146); `scripts/test-module-parity.mjs` |
| The table's check lists the eight names: a ninth row cannot be inserted without changing it | constraint `center_modules_module_key_check` |
| The menu, the server page gate and the browser page gate all ask one function, `isPathClosed`, which reads the registry | `Sidebar.jsx`, `middleware.js`, `ProtectedRoute.jsx` |
| The settings card draws one line per registry entry and reads each line's row | `ModulesCard.jsx` |
| Online pages: `/online`, `/online/<id>`, `/online/room/<id>`, `/teacher-portal/online` (and `/<id>`), `/parent-portal/online`, `/student-portal/online` | `src/app/(admin)/…` |
| Menu entries « Cours en ligne »: one for staff (`/online`), one each for teacher, parent, learner | `Sidebar.jsx` |
| Links to online pages from shared pages: one on each portal home page; two on the groups page (only on a group of an online programme) | portal pages, `groups/page.jsx` |
| A path belongs to **one** module today: `/teacher-portal/online` belongs to teacher accounts | `moduleForPath` |
| The application ignores a switch row it does not know | `effectiveModules` (« Unknown rows are ignored ») |
| The online server routes are opened by hosting settings (`ONLINE_LEARNING_LIVE_ENABLED` and the video keys); the status route reports what is missing, which is the red banner | `src/lib/online/gate.mjs` |
| « New center »: the sheet has a field `online` (true is refused in version 1); the script retires the two online programmes (R12), sets the eight switches (R1), and refuses any `ONLINE_*` hosting setting | `scripts/centres/steps/sheet.mjs`, `steps/sql.mjs`, `proof.mjs`, `reference-settings.json` |
| `centres status` does not read the switches of a `live` centre | `scripts/centres/status.mjs` |

## Outcome 2 — what exists

On the teachers table (catalogue at 150):

| Object | What it does |
| --- | --- |
| `email text not null` | « No address » is stored as an empty text |
| `teachers_email_key` — unique on the raw value, every row (migration 020) | **The defect:** a second empty text is a duplicate. It also keeps an archived teacher's address reserved, but only when written identically |
| `teachers_active_email_normalized` — unique on the address in lower case without outer spaces, only for teachers that are not archived and have an address (123) | The rule the invitation relies on |
| trigger `portal_normalize_emails` (123) | Lower-cases and trims a real address on every write; keeps an empty value as stored |
| check `teachers_email_normalized` (123) | The stored address is normalised, or empty |

**Reproduced on the private database:** a first teacher with an empty address is saved; the second is refused with `duplicate key value violates unique constraint "teachers_email_key"`. The director's form sends an empty text and shows the database's message as it is (`Teacher.create failed: …`).

### Every reader and writer of the teacher's address

| Reader or writer | What it does with the address | With several empty addresses | With the old rule replaced |
| --- | --- | --- | --- |
| `get_my_teacher_id()` | Does **not** use the address: it follows the account's link to a teacher record (`profiles.linked_teacher_id`, since 123) | Unaffected | Unaffected |
| `portal_security.check_teacher_record` (called by `prepare_teacher_invitation`, `link_teacher_account`) | The address must be that of exactly one **active** record, and that record must be the chosen one | An empty address never matches: such a teacher cannot be invited, as today | Relies on the active index (kept) |
| `apply_pending_role`, `bind_teacher` | Link by record, not by address | Unaffected | Unaffected |
| `portal_security.check_family_address`, `message_party`, `can_message_recipient` | « Is this address a teacher's? », over every record, archived included; each refuses or ignores an empty input | An empty address never matches | Unaffected (they do not need uniqueness) |
| `save_receptionist_teacher_operations` (133) | Requires an address at creation; refuses to empty one; compares with the stored value | Reception can still edit a teacher that has none (empty equals empty) | A duplicate still answers `23505`, which the form already translates |
| `get_teacher_directory`, `get_teacher_operations` | Return the address | Return an empty text, as today for the one such teacher | Unaffected |
| `portal_normalize_emails` trigger, `log_activity` | Normalise; journal | Unaffected | Unaffected |
| `portal_security.readiness_failures` | Reads whether the check `teachers_email_normalized` is validated | Unaffected | Unaffected (the check is not touched) |
| Rule « notifications self read » | Compares the **account's** address, not the teacher record's | Unaffected | Unaffected |
| Screens: teacher list and file, « Messages & Annonces » recipient list | Show « — » or leave out a teacher without address | Unaffected | Unaffected |
| `api/admin/invite`, `api/email/send` | Go through the functions above | Unaffected | Unaffected |
| Import paths | The only import is for learners; none writes teachers | — | — |
| `soft_delete_teacher` | Archives; keeps the address | Unaffected | The address stays reserved (D2 = A) |

No database function, trigger or rule names either index or the constraint in its text (searched in the catalogue: none).

# Scope and non-goals

**In scope:** migration 151 and its restore script; the ninth registry entry and the « any owner off » rule; hiding five links in four shared pages; the teacher form's message and hint; the four `scripts/centres` changes; tests; the release steps.

**Non-goals:**

- Any file under `src/components/online`, `src/lib/online`, `src/app/(admin)/online`, `src/app/api/online`, `src/app/api/webhooks/online`, or the three `…-portal/online` folders; any online database object; `roleAccess.mjs` (its online entries are pinned).
- Refusals inside the online server routes or database functions (the deeper layer, option B of item 3(a)).
- Making the online add-on available to a client centre (the sheet keeps refusing `online: true`).
- Allowing reception to create a teacher without an address (D4), an « un-archive » for teachers, any change to invitations.
- The help guide's online chapter (as decided for the other modules in item 3(a), D11).
- [SAAS_LEDGER](../../ai/SAAS_LEDGER.md): kept by the coordinator.

# Options considered

## Outcome 1 — where « online off » is stored

| Option | For | Against |
| --- | --- | --- |
| **A ninth row in the switches table (recommended; it is D15 = A)** | One mechanism for nine modules; the menu and both page gates need no new code path; set and proved by the « new center » script like the others | Needs a migration: the table's check lists the allowed names |
| A hosting setting read by the application | No migration | The scripts never write to the hosting; a centre's setting and its database could disagree silently; item 3(a) rejected this for switches |
| Deduce it in the application from the retired online programmes | No migration | A second, hidden meaning for a catalogue line; one more read on every page |
| « A missing row means on » for this one module | No migration at English Hills | Breaks the rule « unknown or missing means off »; a client centre would then need a row that the check forbids |

**No option without a database change meets D15 = A.** The change is one check and one row.

## Outcome 1 — the starting value of the ninth row

| Option | For | Against |
| --- | --- | --- |
| **From the centre's own online programmes (recommended):** on if both are offered, off if both are retired, stop if one of each | Right in every centre without a step by hand, including a centre created before this release: the script retired its programmes (R12), so its switch starts off | The migration reads two catalogue rows; guarded by a pre-check and a stop |
| On everywhere, then a separate correction in each centre without the add-on | Same as migration 146 | A second approved write per centre; between the two the entry is still visible |
| Off everywhere, then on at English Hills | — | Closes English Hills' online pages if the second step is late |

## Outcome 2 — how several teachers can have no address

| Option | For | Against |
| --- | --- | --- |
| **Replace the raw unique rule by « a real address is unique among all teachers » (recommended)** | One object replaced; no function, trigger or screen changes, because an empty text is already the stored form of « none » everywhere; real addresses are protected at least as well as today | Needs a migration |
| Make the column optional and store « nothing » instead of an empty text | The old rule could stay | Rebuilds the shared normalising trigger and the reception command (it compares with an empty text and would refuse to edit such a teacher), and changes what five readers return |
| Only drop the old rule | Smallest | An archived teacher's address becomes free again: this is D2 = B, an access question, not a repair |
| No database change: invent a placeholder address per teacher | No migration | False data in a column that messages and invitations read |

# Design

## Migration 151

File `supabase/migrations/151_online_switch_teacher_email.sql` (number and name re-verified at implementation). One transaction with its own `begin` / `commit` (the release wrapper strips them), `set local lock_timeout = '5s'`, no psql-only command.

**It stops before any change (SQLSTATE `55000`) unless all of these hold:**

1. `center_modules` holds exactly the eight known names, none is `online`, and its check has the expected definition.
2. Exactly two programmes carry the system role `online`, and they are both offered or both retired. **« Offered » means `programmes.active` is true and « retired » that it is false, here and everywhere in this plan** (the column the « new center » script writes for R12). Never `crm_selectable` (« Proposé aux prospects »), which the director can change on an online line.
3. `teachers_email_key` is the unique rule on `teachers(email)`; `teachers_active_email_normalized` exists; no object is named `teachers_email_reserved`.
4. No real address (lower case, without outer spaces, not empty) is carried by more than one teacher record, archived ones included.

**Changes, in order:**

1. `center_modules_module_key_check` is dropped and re-created under the same name with nine names (the eight, and `online`).
2. One row is inserted: `online`, with `available` and `enabled` both true when the two online programmes are offered (`programmes.active`), both false when they are retired; `updated_by` empty.
3. `teachers_email_key` is dropped. A unique index `teachers_email_reserved` is created on `lower(btrim(email))` for rows where the address is not empty, archived rows included, with a comment naming this plan.

**Unchanged:** every function (`get_module_switches`, `set_module_switch` and `module_security.is_on` handle any row), every rule, every trigger, every permission, `teachers_active_email_normalized`, the `not null` on the column, the check `teachers_email_normalized`, every existing row. **Privileges:** none granted, none revoked; the new index and the re-created check inherit their table's.

**Locks:** two short exclusive locks on two small tables. Every page load reads the switches; it waits for the lock for the duration of the migration, a fraction of a second, or the migration gives up after five seconds and changes nothing.

**Tried on the private database, then cancelled:** with these changes a second and a third teacher without address are saved (an empty text and one made of spaces both); the same real address is refused for a second active teacher (by the kept index) and for a new teacher when the holder is archived (by the new index), also when written with capitals and outer spaces; the ninth row is on in a database whose online programmes are offered.

## Application — « Cours en ligne »

All in shared files; the list is closed ([manifest](#module-manifest)).

- **Registry (`src/lib/modules.mjs`):** a ninth entry, last in the list: key `online`, label « Cours en ligne », description « La page Cours en ligne, les cours en ligne des espaces enseignant, parent et élève, et la salle de cours. Les cours, les séances et leurs données sont conservés. », routes `/online`, `/teacher-portal/online`, `/parent-portal/online`, `/student-portal/online`, no role of its own.
- **A path may now belong to two modules.** `/teacher-portal/online` belongs to teacher accounts and to online. `isPathClosed` becomes « **any** module that owns the path is off ». `moduleForPath` keeps returning the first owner, so `/teacher-portal/online` still answers teacher accounts; but `/online` and `/online/room/<id>`, which belong to no module today, now answer `online`, and the test that says otherwise changes ([expected values](#test-strategy)). This is the only change of logic.
- **Two more callers of `isPathClosed`,** which follow the new rule through the import with no edit of their own: `loginDestination` in `src/lib/roleAccess.mjs` (a requested online page becomes the role's home at sign-in when the switch is off; the file itself is not edited and its pinned online entries keep their values), and the quick links of the dashboard (`src/app/(admin)/dashboard/page.jsx`; none points to an online page today).
- **Menu, server gate, browser gate:** no change expected; they already ask `isPathClosed`. A closed path goes to the person's home page (`/dashboard`, `/crm/leads`, the portal), as for the other modules. The lesson room `/online/room/<id>` is under `/online` and closes with it for every role.
- **Links in shared pages:** the « Cours en ligne » / « Mes cours en ligne » link of the three portal home pages, and the two links to `/online/<id>` on the groups page, are drawn only when the switch is on, through the same check the portals already use for their tabs.
- **Settings card:** no code change; it draws the ninth line from the registry (D1 = A). Under D1 = B the registry entry carries a mark and the card leaves that line out.
- **Not changed:** `roleAccess.mjs`, every online file, the online server routes, the help guide.

**Result with the switch on:** every menu, page, redirect and answer is identical to today, for every role.

## Application — the teacher form

- **Message.** Only for a save refused as a duplicate (`23505`) whose error names `teachers_email_reserved` or `teachers_active_email_normalized`, both paths of the form (direction and reception) show: « Cette adresse e-mail est déjà utilisée par un autre enseignant (actif ou archivé). Vérifiez l’adresse ou laissez le champ vide. » Reception's sentence ends at « Vérifiez l’adresse. », since reception must give one. The direction path today shows the wrapper's raw message; the wrapper's `create` and `update` gain an optional « quiet » argument, used by this form only, that skips the wrapper's own toast (it still logs and throws). Every other caller is unchanged. Any other `23505` on the table (for example the record's own identifier, or reception's « already created » answer, which keeps its present handling) shows the general « Enregistrement impossible. Réessayez. », never the address sentence.
- **The archived case.** The director cannot see archived teachers, so the message says « actif ou archivé ». There is no « un-archive » today; reusing an archived teacher's address needs D2 = B or a later item.
- **Hint.** Under the e-mail field, for the direction only: « Facultatif. Sans adresse, pas d’invitation ni d’e-mail. »

## Interaction with the online module's own checks

| Switch | Online keys in the hosting | Result |
| --- | --- | --- |
| On | Present and correct | Today's English Hills. Unchanged |
| On | Absent | Today's red banner. Cannot occur in a centre made by the script: it sets the switch off and refuses `ONLINE_*` settings |
| Off | Absent | A client centre: no entry, pages closed; the online server routes answer « closed » as they do today |
| Off | Present | English Hills if its director turns the switch off: pages closed for everyone; the server routes, the Zoom webhook and the daily purge job keep working. A lesson already open in a tab continues until its next page load |

- The online gate (`gate.mjs`), the status route and the webhook gate are not read or changed by the switch, and the switch is not read by them.
- `scripts/test-receptionist-online-pinned.mjs` must pass **unchanged**: no online function or rule changes, and the online capabilities and routes of `roleAccess.mjs` keep their values.
- The scheduled job `online-evidence-purge` stays expected and active in every centre.
- The real-Zoom check scripts are not part of this release: no file they exercise changes. They read the real switches, and at English Hills the ninth is on.

## `scripts/centres`

| File | Change |
| --- | --- |
| `reference-settings.json` | `modules` gains `online` (nine names). `modules_never_on` stays `["crm"]`. `forbidden_prefixes` and `online_programmes` unchanged |
| `steps/sql.mjs` (N4) | The switch that is turned on is « the sheet's modules, plus `online` when the sheet's `online` is true »; the refusal `NEW_N4_MODULES` compares with the nine names |
| `proof.mjs` (R1) | The expected value of `online` is the sheet's `online` field; wording « the nine switches » |
| `status.mjs` | One more read, for a centre whose mark is `live`, with two comparisons against the register line's `online`. **(a) At any ceiling:** the centre's two online programmes are both offered (`programmes.active` true) when the register says `online`, both retired (`active` false) otherwise. **(b) Only when the centre's ledger holds 151:** the `available` value of the `online` row equals the register's `online`. A difference is drift. At 150 comparison (b) is not made, so the release's own first step passes; comparison (a) is what stops, before any write, a centre whose programmes and register disagree |
| `README.md` | Wording |
| **Unchanged** | The sheet's form and its validator (the field `online` exists; the list `modules` does not gain `online`, so the add-on has one place only and **every existing sheet keeps its fingerprint**); the register; `update.mjs`, `repair.mjs`, the wrapper generator, the nine digest queries |

**A centre created before this release** needs no step of its own: its two online programmes were retired by the script, which `centres status` confirms against the register at U0, before the apply; migration 151 then inserts its ninth row off, and `centres status` compares the row with the register from U7 on. **A centre still in set-up** catches up through the release's wrapper, as item 4 describes; if its N4 has not run yet, N4 sets the ninth row with the others. **The demonstration centre and English Hills:** the row is on only where the online programmes are offered, which per the register is English Hills.

**The « new center » tools around the release.** Between a centre's apply and the merge, the tools on `main` still name eight switches: on a database at 151 their N4 refuses and their R1 fails, until the merge. After the merge, the new tools refuse every step on a centre still at 150. Both are refusals; neither writes a wrong value.

# Release

## One migration or two (D3)

**One.** Both changes are small, neither depends on the other's data, and every centre's apply is one transaction: a centre either gets both or stays exactly as it was. One migration means one window, one approval and one review per centre instead of two. What it costs: a teacher-address conflict in one centre (pre-check P5) holds back the online switch for that release too. Two migrations are offered as D3 = B.

## Order of database and code

Binding, from [item 4's release rule](new-centre-scripts.md#the-release-rule-for-a-shared-codebase):

1. **Database first, in every `live` centre** (`centres update`, U0–U7).
2. **Then the merge** (U8).

- **Today's application on the new database works:** it ignores the ninth row it does not know, its settings card draws its own eight lines, and saving a teacher without address simply stops failing.
- **The new application on the old database does not:** a missing ninth row means « off », so « Cours en ligne » would close at English Hills, and the settings card would look for a row that is not there. Never merge before U7.

## Pre-checks on real data (U1) — counts only, read-only, per centre

| # | Count | Expected | If different |
| --- | --- | --- | --- |
| P1 | Ledger ceiling; rows for 151 | 150; 0 | Stop |
| P2 | Rows in `center_modules`; rows named `online`; the check equals its expected definition (yes / no) | 8; 0; yes | Stop |
| P3 | Programmes with the system role `online`: total; offered (`active` true) | 2; 0 or 2 | Another total, or 1 offered: stop. The pre-check cannot see the register; the comparison « offered where the register says `online`, retired elsewhere » is made by `centres status` at U0, just before, in `check` and again in `apply` |
| P4 | Teachers: total; archived; without address and active; without address and archived; with an address made of spaces only | Any (information). The last one tells whether a record exists that reception cannot edit (invariant 6) | — |
| P5 | Real addresses carried by more than one teacher record, archived included (number of such addresses) | 0 | Stop; owner decision |
| P6 | Real addresses not stored in normalised form; whether `teachers_email_normalized` is validated (yes / no) | Information | — |
| P7 | Teacher accounts linked to an archived teacher record | Information, for D2 | — |
| P8 | At a centre with the add-on: online lessons planned in the release window | 0 | Choose another window |

No name, address or record content is selected.

## Steps and owner gates

| Step | Owner gate | Action |
| --- | --- | --- |
| C0 | Approval of this plan with D1–D5 answered | — |
| C1 | (same) | Implementation on one pull request; CI with the 150 → 151 rehearsal; independent review launched by the owner. Not merged |
| C2 | « Approve the pre-checks » | `centres update check`, run from the reviewed commit of the pull request: U0 (each centre at 150, equal to the clean build, its online programmes agreeing with its register line) and P1–P8 on every `live` centre. Reads only |
| C3 | « Approve the backup » (if D5 = A) | Proved dump of each centre that holds real data |
| C4 | One approval naming release 151, the migration's fingerprint, the window and the centres by key | `centres update`: local rehearsal (U3); then per centre in the script's order: dry run (`DRYRUN_OK`), apply, post-checks. `apply` runs U0 again first. Post-checks in the wrapper (the same text for every centre): ledger 001–151; nine rows; the `online` row is on exactly when the centre's two online programmes are offered (`programmes.active`); the eight other rows unchanged; `teachers_email_key` absent, `teachers_email_reserved` present and valid, `teachers_active_email_normalized` unchanged; the digests of every other object unchanged; the anonymous role's picture unchanged. Then U7, where `centres status` compares each centre's `online` row with its register line |
| C5 | Same approval as C4 | Merge, **after** U7; deployment Ready per centre (U8) |
| C6 | — (owner's own look) | English Hills: « Cours en ligne » in every menu as before; the ninth line in the Modules card, on. A centre without the add-on: no entry; `/online` returns to the home page. Any centre: two teachers without address saved |
| C7 | — | Closeout record in the next pull request that goes to an independent review |

No step runs during an online lesson or an online test window.

## Restore, and what becomes irreversible when

- **First remedy for the switch:** turn it back on (director), or set the row (operator, on approval). Nothing is deleted.
- **Application:** revert the pull request first. The previous build ignores the ninth row.
- **Database:** `scripts/rollback/151_online_switch_teacher_email_restore.sql`, only on the owner's approval, only **after** the application is reverted, through the same handshake, dry run and real run as an apply. It deletes the `online` row, puts back the eight-name check, drops `teachers_email_reserved` and re-creates `teachers_email_key`.
- **The one limit:** the restore **stops before any change** when two teacher records hold the same raw value, which is the case as soon as a second teacher without address exists. Then the old rule cannot return as it was; the restore script says how many such records there are, and the choice (leave 151 in place, or give those records a value) is the owner's. No data is lost in either direction.

# Security boundaries

- **No role gains reach.** The module check runs after the role rules and only closes; `roleAccess.mjs` is not edited.
- **Fail closed** is kept: an unknown or missing row is off; a failed read is the « Connexion impossible » page.
- **The supplier lock** (`available`) for `online` is written only by the migration, the « new center » script and the operator; no screen changes it.
- **Limit, unchanged from item 3(a):** an off switch closes screens and pages. The online server routes and database functions decide by role and by the hosting settings, and are not touched.
- **Teacher identity:** the link between an account and a teacher record stays the invitation commands' check against exactly one active record. The rule they rely on (`teachers_active_email_normalized`) is not touched. The new index is at least as strict as the rule it replaces for every real address.
- **No new permission, function or rule.** The anonymous role gets nothing.
- **Not a wall between centres.** Each centre has its own database.

# Invariants

1. With the `online` switch on, every role's menu, reachable pages, redirects and server answers equal `main` at the baseline.
2. With it off, no role is offered a link to an online page and every online page redirects; no other page changes.
3. A switch never widens what a role can reach.
4. No online file and no online database object changes; the pinned online test passes unchanged.
5. A real teacher address is carried by at most one teacher record, archived included, compared in lower case without outer spaces.
6. Any number of teachers may have no address. Such a teacher cannot be invited, and can be edited and archived by the direction. Reception can edit one whose address is stored as an empty text, which is what both forms save; a record whose address is made of spaces only (possible only by a write outside the forms) is refused on edit by reception, today and after 151.
7. Migration 151 changes no function, rule, trigger, permission or existing row; the digests of every object other than the two replaced rules and the new row are equal before and after.
8. In every `live` centre at 151, the ninth row's `available` equals the register line's `online`.

# Test strategy

**New:**

- `scripts/test-client-fixes-151.sql`: the nine rows and the check; the seed in three databases (programmes offered → on; retired → off; one of each → the migration's own stop, in the upgrade test); `set_module_switch('online', …)` by the director, refused for others and when not available. Teachers: two and three without address (direct write as director, and edit through the reception command); the same real address refused active/active, active/archived, and in capitals or with spaces; a teacher stored with spaces only is refused on edit by the reception command and accepted for the direction (the existing limit of invariant 6, pinned); reception's creation without address still refused; invitation of a teacher without address refused (`teacher_mismatch`); an archived teacher's address still refused as a family address.
- `scripts/test-client-fixes-151-upgrade.mjs`: 150 → 151 on the usual fixture and on an empty database; each of the four stops; second apply refused; digests of untouched objects equal; the restore script, including its stop when two teachers without address exist.
- Registry unit cases: a path with two owners is closed when either is off; look-alike paths (`/onlinex`, `/online-x`, `/teacher-portal/onlinex`).
- Middleware and browser-gate cases: for each of the six roles, with online off, each online path redirects to the role's home and nothing else changes; with teacher or family accounts off and online on, today's behaviour.
- `loginDestination`: for each role, with online off, a requested online page (`/online`, the room, the portal's online page) answers the role's home; with online on, today's answers.
- Menu cases: per role, with online off, no « Cours en ligne »; all on equals today's pinned menu.
- `centres update check` **with the new tools on centres at 150** (no `online` row anywhere): passes U0 and U1 on the home centre (programmes offered, register `online`) and on a centre without the add-on (programmes retired); stops at U0, nothing written, on a `live` centre whose programmes are offered while its register line says no add-on, and on the reverse; a centre in set-up with its programmes still offered is not reported.
- `centres`: a new centre has the ninth row off and passes R1; a sheet with `online: true` is still refused; at 151, `centres status` reports drift when the row's `available` differs from the register; a centre one migration behind, with retired programmes, ends with the row off.
- Browser, on synthetic data: in the new-centre walk-through, no « Cours en ligne » and `/online` returns to the dashboard; as director, two teachers without address saved, and the French message on a taken address. Form unit case: the address sentence for a `23505` naming either address index, the general sentence for any other `23505`.

**Existing expected values that must change (each listed in the implementation record):**

| File | Today | After |
| --- | --- | --- |
| `scripts/test-module-parity.mjs` | Reads the check and seed of 146 only; `MODULE_KEYS.length` 8; the eight-name list; `!MODULE_KEYS.includes('online')` (« D8 = A: no online switch »); `isModuleOn(ALL_ON, 'online')` false as « unknown key » | Reads 146 and 151; 9; nine names; `online` is present (D15 = A); another name is used for the unknown key |
| `scripts/test-module-parity.mjs` | `/online` and `/online/room/x` are in the list of paths that belong to **no** module | Both answer `online`; they leave that list and join the owned paths |
| `scripts/test-module-switches.sql` | 8 rows and the eight-name array, in four places | 9 |
| `scripts/test-navigation-components.mjs` | `MODULES.length === 8` | 9 |
| `scripts/test-email-links.mjs`, `scripts/test-ui-foundation-browser.mjs`, and every other test that answers `get_module_switches` itself | Eight rows | Nine rows, `online` on (otherwise the test's menu would lose « Cours en ligne »). No expectation removed |
| `scripts/test-centres-new-local.mjs`, `scripts/test-centres-tools.mjs` | « eight switches » | Nine; the `online` row from the sheet's field |
| `scripts/test-centres-update-local.mjs` and every other centres suite that runs the status check (`test-centres-tools`, `test-centres-known`, `test-centres-read-role-local`, `test-centres-new-local`) | Stacks registered without the add-on are clean builds, with the online programmes offered; fake databases answer the reads of today | Those stacks have their two online programmes retired, as a real centre without the add-on has; the fakes answer the new read. No expectation removed |
| Upgrade tests that would now also apply 151 | Run to the newest migration | Bounded at their own ceiling, as the 145 test was for 146. No assertion removed |

**Must pass unchanged:** `scripts/test-receptionist-online-pinned.mjs`; the function-classification fixture, the rule manifest and the anonymous-privileges ratchet (151 adds no function, rule or table); `scripts/test-portal-readiness-upgrade.mjs` (it stops at 123; its comment about the old rule is history).

# Stop conditions

Stop and report, without working around it, when:

1. Any online file, online database object or `roleAccess.mjs` would have to change.
2. With the switch on, anything differs from the baseline for any role.
3. The menu, the middleware or the browser gate needs more than the registry change to close an online path.
4. A function, trigger or rule turns out to depend on `teachers_email_key`, or a reader not in the [table](#every-reader-and-writer-of-the-teachers-address) is found.
5. A pre-check differs from its expected value (P1–P3, P5), in any centre.
6. Any guard, dry run or post-check of `centres update` fails; any drift in `centres status`.
7. A path outside the manifest is needed, or a Production read by the implementation task.
8. The pinned online test fails.

# Documentation to update

At implementation: [ADR-020](../decisions/ADR-020-module-switches.md) (nine switches; D8 of item 3(a) replaced by D15 = A of item 4), [SECURITY_RULES](../../ai/SECURITY_RULES.md) (the online switch and its limit), [PRODUCT_RULES](../../ai/PRODUCT_RULES.md) (a teacher may have no address; real addresses unique, archived included), [FEATURE_INDEX](../FEATURE_INDEX.md), [WORKFLOWS](../../ai/WORKFLOWS.md) only if the operator's steps change, the `scripts/centres` README, [item 4's plan](new-centre-scripts.md) (R1 « nine », finding 5 settled), this plan's implementation record. At closeout: [CURRENT_STATE](../../ai/CURRENT_STATE.md), [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md), the [plans index](README.md). No new ADR: the durable decision is ADR-020's, amended.

# Owner decisions required

**D1 — Does « Cours en ligne » appear in the Modules card?**
- **A (recommended): yes, like the eight others.** At English Hills the director sees a ninth line, on, and can turn it off with the usual confirmation. In a centre without the add-on the line is grey: « Non inclus dans votre offre ». No special case in the code.
- B: no line on screen. The switch exists but only the operator changes it, on your approval. Safer against a wrong click at English Hills; one more special case, and a client never sees that the add-on exists.
- Blocks implementation.

**D2 — An archived teacher's e-mail address.**
- **A (recommended): it stays reserved, as today.** Nobody else can be saved with it. The message says « actif ou archivé ». Reusing it needs a later item (for example an « un-archive »).
- B: it becomes free when the teacher is archived. Simpler for a returning teacher, but the old account of the archived teacher would be attached to the new record at the next invitation. This changes who an account belongs to and needs its own check.
- Blocks implementation.

**D3 — One migration or two.**
- **A (recommended): one migration, one release** for both fixes: one window, one approval, one review per centre.
- B: two migrations, 151 for the switch and 152 for the teachers. Each can be released or put back alone; twice the release steps in every centre.
- Blocks implementation.

**D4 — Reception and a teacher without e-mail.**
- **A (recommended): unchanged.** Reception must still give an address when it creates a teacher (your decision of 2026-11-21 on what reception may do with a teacher's address stays as it is). The director can save without.
- B: reception may also save a teacher without address. This rebuilds the reception command in the database and is a larger change; better as its own item if a client asks.
- Blocks implementation (scope).

**D5 — A backup before migration 151.**
The migration deletes and rewrites no row. It replaces two rules, and your written rule asks for a proved backup before a release that « deletes data or drops objects ».
- **A (recommended): a proved dump first** of each centre that holds real data (today: English Hills), with the reviewed kit.
- B: no dump. The two rules can be re-created from the repository; the accepted risk is the usual one of a release without a fresh backup.
- Blocks step C3 only.

# Approval record

**APPROVED, ARCHITECTURE ONLY.** Written by the plan's author on the coordinator's instruction; the owner's words and the review verdict are as the coordinator recorded and relayed them.

- **Approver and date:** Maroine (owner), 2026-12-28.
- **Revision and exact head:** CRF-r2 at `92ff89569a0f344e8c610f2e7b4b5572c96b3cb2` (Verify run 52287884493 green).
- **Independent review:** READY FOR FINAL REVIEW on that head, launched by the owner, notes only; after one CHANGES REQUIRED round on CRF-r1 at `9abcf21df296a44ce871718c2fe6905d6ed97593` ([what changed](#what-changed-in-crf-r2)). The four notes are written in as [clarifications](#clarifications-bound-at-approval).
- **Owner's words:** « Approve as recommended », in answer to « Approve the plan with its five recommended choices? ».
- **Answers: D1–D5 = A**, each the recommended option: **D1** « Cours en ligne » appears in the Modules card like the eight others; **D2** an archived teacher's address stays reserved; **D3** one migration, one release; **D4** reception still must give an address; **D5** a proved dump before migration 151 of each centre that holds real data.
- **Scope of the approval:** architecture, the implementation from this plan, and the changes to existing expected test values that the plan [lists](#test-strategy). **Not approved:** the backup (step C3), the release of migration 151 (C2, C4), and any merge, of this pull request or of the implementation; each needs the owner's own explicit yes.

## IMPLEMENTATION CONTRACT

Written for D1–D5 = A, the answers of the [approval record](#approval-record). Implementation starts only after this pull request is merged.

### Scope

One pull request, Tier 3: migration 151 and its restore script; the registry entry and the « any owner off » rule; the five links; the teacher form's message, hint and the wrapper's « quiet » argument; the `scripts/centres` changes; tests; documentation.

### Clarifications bound at approval

The four notes of the re-review of `92ff8956…` (READY FOR FINAL REVIEW), each checked against the code and binding on the implementation. None changes a decision, a barrier or the release order.

1. **The pull request's title and body** named CRF-r1; corrected to CRF-r2, approved for architecture only, not implemented.
2. **« Offered / retired » is the column `programmes.active`,** never `crm_selectable`: in guard 2 of the migration, the seed, P3, the wrapper's post-check and comparison (a) of `centres status`.
3. **`isPathClosed` has five callers:** the middleware, `ProtectedRoute`, the menu, `loginDestination` in `src/lib/roleAccess.mjs` and the dashboard quick links. The last two follow the new rule through the import; `roleAccess.mjs` stays forbidden to edit. A `loginDestination` case with online off is in the tests.
4. **The address sentence of the teacher form** shows only for a `23505` that names `teachers_email_reserved` or `teachers_active_email_normalized`.

### Prerequisites

1. `origin/main` freshly fetched; latest migration is 150, none unreleased, 151 free.
2. The approval record names D1–D5 (done: all A).
3. On a clean private local database at 150: repeat the catalogue search for readers of the teacher's address and for the names `teachers_email_key`, `teachers_active_email_normalized`, `center_modules_module_key_check`; compare with this plan; record differences.
4. `export HILLS_LOCAL_STACK=<project_id>` before any database suite; synthetic data only; external e-mail disabled; never the shared stack for a reset.

### Module manifest

| Kind | Paths |
| --- | --- |
| New | `supabase/migrations/151_online_switch_teacher_email.sql`; `scripts/rollback/151_online_switch_teacher_email_restore.sql`; `scripts/test-client-fixes-151.sql`; `scripts/test-client-fixes-151-upgrade.mjs` |
| Changed | `src/lib/modules.mjs`; `src/app/(admin)/teacher-portal/page.jsx`, `src/app/(admin)/parent-portal/page.jsx`, `src/app/(admin)/student-portal/page.jsx`, `src/app/(admin)/groups/page.jsx` (the links only); `src/components/teachers/TeacherForm.jsx`; `src/lib/entities.js` (the optional argument only); `scripts/centres/reference-settings.json`, `scripts/centres/steps/sql.mjs`, `scripts/centres/proof.mjs`, `scripts/centres/status.mjs`, `scripts/centres/README.md`; the existing tests of the [table above](#test-strategy) and the module, navigation, middleware, session and centres suites for their new cases; `.github/workflows/verify.yml` for the two new suites; `package.json` only if a script entry is needed; the documents listed above. Under D1 = B also `src/components/settings/ModulesCard.jsx` |
| Not expected to change; a need is stop condition 3 | `src/middleware.js`, `src/components/ProtectedRoute.jsx`, `src/components/layout/Sidebar.jsx` |
| Forbidden | Every online path of the non-goals; `src/lib/roleAccess.mjs`; any existing migration; any database function, trigger, rule or permission; `scripts/release-kit/**`; the sheet and register schemas; `docs/ai/SAAS_LEDGER.md` |

### Invariants

The eight [invariants](#invariants), each with a test.

### Acceptance

1. Every test of the test strategy passes in CI on the exact head.
2. Every changed assertion of an existing test is listed with its old and new value and the statement that it does not check less.
3. The 150 → 151 rehearsal, the four stops and the restore script (with its own stop) pass.
4. The proof that today's application works on 151: the digests of every object it uses are unchanged apart from the two replaced rules; the previous commit's registry, given nine rows, returns its eight values unchanged; and the previous commit's application build, run against a database at 151 with synthetic data, signs in, draws today's menu and its eight-line Modules card, and saves a teacher. (The previous commit's SQL suite expects eight rows and is not part of this proof.)
5. The two browser walk-throughs are recorded with synthetic data.
6. The pre-check file (P1–P8) and the post-check probes are in the pull request, as reads that select counts and yes/no values only.

### Stop conditions

The eight [stop conditions](#stop-conditions).

### Docs and status reporting

Update the documents listed under « Documentation to update » for the implementation state. Hand off with the fields of [AGENTS](../../../AGENTS.md#implementation-handoff): branch, exact head SHA, pull request, tier, checks with evidence tied to that SHA, self-check, documentation changes, remaining blockers.

# Implementation record

**IMPLEMENTED ON A PULL REQUEST, NOT APPLIED, NOT MERGED** (as of 2026-12-28). *(Released 2026-12-30: 151 applied, #281 merged as `8092bfc`; see the [release record](#release-record--migration-151-c2c7).)* Pull request [#281](https://github.com/elforssa/english-hills-admin/pull/281), Tier 3, branch `claude/client-readiness-151-6567c4`, started from `origin/main` at `31cf85a5e1ad59db11addda4536d5265fad5edca` (this plan, #278); `origin/main` at `247957ea0bce528940f3393081b9740ab1e306bb` (#280) merged in on 2026-12-28, the one conflict in `src/app/(admin)/groups/page.jsx` resolved by keeping #280's `groups` argument and warning and this plan's links. The exact head and its Verify run are in the pull request. No Production or hosted access, no backup, no release.

## Prerequisites

1. `origin/main` at `31cf85a…`; latest migration 150; no open pull request holds a migration; 151 free.
2. D1–D5 = A (approval record).
3. Catalogue search on a clean private stack at 150: the readers and writers of the teacher's address and the three names agree with this plan. One note: `portal_send_message` matches a text search for « teachers » and « email » but reads only `teachers.full_name` and the profiles' addresses, never the teacher record's address. No object depends on `teachers_email_key`; `scripts/portal-readiness-cleanup.sql` names it in a comment only (a historical one-time script).
4. Private stacks only (`crf151` and the suites' own), synthetic data, external e-mail disabled.

## What was built

As the [module manifest](#module-manifest) lists: migration 151 and its restore script; the ninth registry entry, `modulesForPath` and the « any owner off » rule in `isPathClosed` (`moduleForPath` answers the first owner); the five links (three portal pages, the group form and the group list) behind `isModuleOn(modules, 'online')`; `teacherSaveErrorMessage` and the hint in the teacher form, and the `{ quiet }` argument of the entity wrapper's `create` and `update`; `scripts/centres` (nine switches in N4 and R1, `ONLINE_SQL` and its two comparisons in `centres status`); the tests; the documents. `src/middleware.js`, `ProtectedRoute.jsx`, `Sidebar.jsx` and `roleAccess.mjs` are unchanged.

## Changed expected values of existing tests

Each keeps every check it had; none checks less.

| File | Before | After |
| --- | --- | --- |
| `scripts/test-module-parity.mjs` | reads 146 only; 8 keys; the eight-name list; `online` absent (« D8 = A »); `online` the unknown key; `/online`, `/online/room/x` owned by no module | reads 146 and 151; 9 keys; nine names; `online` present (D15 = A); `library` the unknown key; both paths answer `online` and join the owned paths |
| `scripts/test-module-switches.sql` | 8 rows and the eight-name array, in four places | 9 rows and the nine-name array |
| `scripts/test-navigation-components.mjs` | `MODULES.length === 8`; the single-switch loop asks `moduleForPath(h) !== key` | 9; the loop asks `!modulesForPath(h).includes(key)` (difference 3 below, accepted by the owner; the same answers for the eight old keys; a portal online page now has two owners) |
| `scripts/test-email-links.mjs`, `scripts/test-ui-foundation-browser.mjs` | the faked `get_module_switches` answers eight rows | nine, `online` on |
| `scripts/test-centres-tools.mjs`, `scripts/test-centres-new-local.mjs` | « eight switches » | nine; the `online` row from the sheet's field |
| `scripts/test-centres-known.mjs`, `scripts/test-centres-tools.mjs` | the fake databases answer today's reads | they also answer `ONLINE_SQL`; the register lines carry `online` |
| `scripts/test-centres-update-local.mjs`, `scripts/test-centres-read-role-local.mjs` | stacks registered without the add-on keep the online programmes offered | those stacks have their two online programmes retired and, from 151, the `online` row off |
| Upgrade rehearsals 146–150 | — | unchanged: each stays at its own ceiling (rerun at 151: all pass) |
| `scripts/test-module-switches.sql` line 79 (difference 1 below) | `insert … values ('online', true, true)` refused `23514`, « the check refuses an unregistered key » | `'library'`; the same expected `23514` and label |
| `scripts/test-module-switches.sql` line 112 (difference 1) | `set_module_switch('online', false, now())` refused `22023` `modules.unknown` | `'library'`; the same expected `22023` `modules.unknown` |
| `scripts/test-module-switches.sql` line 148 (difference 1) | `not module_security.is_on('online')`, « unknown or null → off » | `'library'`; the same expectation |

## Differences from the plan, accepted by the owner

The owner answered « Allow both », in answer to « Allow both small additions to the plan? » (2026-12-28, as the coordinator relayed it). Nothing else is covered.

1. **Three lines of `scripts/test-module-switches.sql`** used `online` as their unregistered key. With 151 that key exists, so the insert would hit the primary key (`23505`), the command would answer « stale » (`PT409`) and `is_on` would answer true. The unknown key becomes `library` in those three checks; their expected results are unchanged (table above). The plan listed this change for `test-module-parity.mjs` only.
2. **Two files outside the manifest:** `scripts/centres/releases/151_precheck.sql` (P1–P8; first statement `set transaction read only;`; prints `{"ok", "counts"}`; counts and yes/no values only) and `scripts/centres/releases/151_probes.sql` (the wrapper probes of C4: nine rows and the nine-name check, the « online » row following the online programmes, the eight other rows not written, the three address rules, no anonymous privilege; counts and yes/no values only). The P8 count covers the online lessons planned from now to three hours ahead, so the approved window must not be longer than that. Both are used by L13 of `scripts/test-centres-update-local.mjs`, the real release 151 on centres at 150.

Difference 3 was put to the owner separately. The owner answered « Accept it », in answer to « Accept the extra test change in #281? » (2026-12-28, as the coordinator relayed it). That covers difference 3 only.

3. **`scripts/test-navigation-components.mjs`, the single-switch loop.** The plan lists only `MODULES.length` 8 → 9 for this file. The loop that turns one switch off at a time and checks which paths close asked `moduleForPath(h) !== key`; it now asks `!modulesForPath(h).includes(key)`. With two owners a portal online page (for example `/teacher-portal/online`) closes when either `teacher_portal` or `online` is off, while `moduleForPath` answers only the first owner, so the old question would expect that page to stay open when `online` is off. For the eight old keys the answers are the same. The code is unchanged since it was put to the owner.

## Local evidence (synthetic data, private stacks, 2026-12-28)

| Acceptance | Evidence |
| --- | --- |
| 1 (new and changed suites) | `test-client-fixes-151.sql` PASS at 151; `test-module-switches.sql` PASS at 151; `test-module-parity` PASS (170 checks); `test-navigation-components` PASS (68); `test-middleware-security` PASS (18606); `test-email-links` PASS (314); `test-ui-foundation-browser` PASS (Chromium and WebKit); `test:centres-tools` (tools, transport, known) PASS; `test-centres-update-local` PASS (15 parts, L13 the real 151 with `releases/151_precheck.sql` and `151_probes.sql`); `test-centres-new-local` PASS (135 + 5); `test-centres-read-role-local` PASS (22 reads, `ONLINE_SQL` included); the rollback-only SQL suites of the sql-and-concurrency shard at 151 PASS; `test-capability-parity`, `test-receptionist-online-pinned` (unchanged: 64 functions, 6 policies) and `test-receptionist-function-classification` PASS; `npm test` PASS apart from `test-css-toolchain`, which fails locally only because the shared `node_modules` is older than the lockfile (7.1.6 against 7.1.8; Verify installs from the lockfile); lint and build PASS. Verify on the exact head is the reference. |
| 2 (changed values) | The table [above](#changed-expected-values-of-existing-tests). |
| 3 (rehearsal) | `test-client-fixes-151-upgrade.mjs` PASS: eight stop cases covering the four guards, each changing nothing; `supabase migration up` 150 → 151 on an empty database and with business rows; catalogue difference exactly `teachers_email_key` (rule and index) removed, `teachers_email_reserved` added, `center_modules_module_key_check` changed; only `center_modules` rows differ; second apply refused; restore stops with two teachers without address, then restores the 150 catalogue and rows, and a second restore changes nothing; seed off with retired programmes; clean reset equal. Rehearsals 146–150 rerun at their own ceilings: PASS. |
| 4 (today's application on 151) | Digests: the rehearsal's catalogue difference above. Registry: the previous commit's `modules.mjs` (`31cf85a`), given the nine rows, returns its eight values unchanged (in the rehearsal, also in CI). Application: the build of `31cf85a` against my stack signed in as a synthetic director, landed on `/dashboard`, drew the same menu and the same eight-line Modules card at 150 and at 151, and saved a teacher (« Enseignant créé ») at both. |
| 5 (walk-throughs) | New centre (`test-centres-new-browser.mjs`, this branch's build): PASS, six checks, including « online off: no « Cours en ligne » in the menu; /online returns to the dashboard ». Director at 151 (this branch's build): a teacher with an address and two without saved; the hint « Facultatif. Sans adresse, pas d’invitation ni d’e-mail. » shown; the same address in capitals with a space refused with « Cette adresse e-mail est déjà utilisée par un autre enseignant (actif ou archivé). Vérifiez l’adresse ou laissez le champ vide. » |
| 6 (pre-check and probes) | `scripts/centres/releases/151_precheck.sql` and `151_probes.sql`, counts and yes/no values only, used by L13 (pre-check OK on three centres at 150; probes pass in the dry run and the apply). |

**After merging `origin/main` at `247957e` (#280), 2026-12-28:**
- PASS: lint (one existing warning), build, `test-navigation-components` (68), `test-module-parity` (170), `test-schedule-conflicts`, `test-middleware-security` (18606), `test-email-links` (314).
- Browser check of « Groupes » (this branch's build, a director on a private stack at 151): with « online » on, the list shows « Ouvrir le cours en ligne » and the online group's form shows « ouvrir la fiche ». With it off, neither link is shown and the form's note reads « … se règlent sur la fiche du cours en ligne. ». In both cases #280's warning names the other group (« l’enseignant … est déjà pris le lundi, de 10h à 11h ») and offers « Enregistrer quand même ».
- The finished online course behind the list link was supplied by a faked `list_courses_to_close` answer in the browser; the groups were synthetic rows.

**Not tested:** anything on Production or a hosted project; the backup (C3); the release (C2, C4); `centres update` against a hosted centre; the three storage TRUNCATE guards with the real 151 (L12 covers them with a synthetic release; this machine's image grants none). In the new-centre walk the existing « the dashboard shows the sheet's address » check failed once and passed on the rerun (a timing difference, not changed here).

## Release record — migration 151 (C2–C7)

Steps C2–C6 were run on 2026-12-29 and 2026-12-30, each on the owner's own approval as the coordinator relayed it ([ledger](../../ai/SAAS_LEDGER.md), entries of 2026-12-28 to 2026-12-30). This record is written from the coordinator's relayed facts; private evidence stays in the owner's private release kit, outside the repository. It holds counts and digests only, no personal data and no key. The owner created and used the temporary keys; none was seen by a session.

- **Review.** #281 reviewed READY FOR FINAL REVIEW at `8c540133391e087b1addbf94c9a4c7edbddda03d` (Tier 3, owner-launched, no blocking or important finding; 2026-12-29). Notes carried: the pre-check file does not cover the migration's third guard (the definitions of `teachers_email_key` and `teachers_active_email_normalized`, the free name `teachers_email_reserved`), so the dry run at C4 would stop safely if one differed; the approved window is at most three hours (P8); the help guide describes « Cours en ligne » even when the switch is off (follow-up, a non-goal of this plan). The owner had accepted difference 3 (« Accept it ») and the two additions (« Allow both ») before the review.
- **C2 — read-only pre-checks (2026-12-29, 09:16 UTC, result 0).** « Approve pre-checks ». `centres update check` from the reviewed commit: English Hills at 150, equal to the clean build (with the three known storage guards) and to its state record; P1–P3 as expected, P5 = 0 shared addresses, P8 = 0 online lessons in the three hours after the run. Information only: one active teacher without an address, one address value not in normalised form.
- **C3 — backup, decision D5 changed (2026-12-29).** The owner first answered « Not now » to the proved full dump, then « Use the small backup », in answer to « Use the small backup instead of the full one? ». C3 became the `export` kind of `centres update`: the two rules 151 replaces, exported from a clean local build at 150 (equal to the reference), with the reviewed restore script, `SHA256SUMS` and the backup record (kind export, taken 10:53 UTC). Nothing was read on Production. Risk told and accepted: Production has no automatic backup; the latest full dump is of 2026-12-22. See [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md) (an exception for 151 only).
- **U3 — local rehearsal (2026-12-29).** On a throwaway local stack: dry run `DRYRUN_OK`, apply, second apply refused; the restore script brought the nine digests back to those of 150; the whole `apply` with the small backup refused without a rehearsal record and on a wrong typed key (nothing changed), applied on the right one, `verify` clean. Stack removed.
- **C4 — release (approved 2026-12-29: « Approve release 151 »; migration MD5 `e87824c707cfd12f6aa00f1c2c99ee43`, centre `home` only, small backup).** Two runs ended before anything was sent: on 2026-12-30 at 09:06 UTC the approved window had passed (`approval-window`, result 3); a new window (« start the release now ») was then used at 09:41 UTC, but the typed centre key did not match and the tool refused before the apply (result 5; state record still 150). A third window (« Approve new window », 12:31:56–15:31:56 UTC): run of 12:39 UTC, all checks passed again, dry run `DRYRUN_OK`, the owner typed the key; apply finished and state record written 13:21:47 UTC, `verify` done 13:22:00 UTC, result 0. English Hills is at 151, its nine digests equal the clean build (known storage guards kept), its state record is at 151. Live application after it: sign-in, identity and public pages 200, protected pages redirect as before. Deletion of the two temporary keys was not confirmed to the coordinator.
- **C5 — merge (« Merge #281 »).** #281 squash-merged from `8c540133391e087b1addbf94c9a4c7edbddda03d` as `8092bfc377bba8caa06a6b833dd144f30ddfe451` at 13:24:03 UTC, tree equal to the expected one; deployment `8959738273` success 13:26:26 UTC; anonymous checks as expected (public pages 200 without echo, protected pages redirect). Migration ceiling 151 on main and on Production, same MD5.
- **C6 — the owner's own look, signed in as director (2026-12-30):** « All looks right », after the three points asked: the ninth line on in the Modules card, the online courses present, a teacher without an address.
- **C7 — this closeout,** carried by the pull request of the first group of walk-through findings, with [CURRENT_STATE](../../ai/CURRENT_STATE.md#client-readiness-fixes-crf-r2-migration-151--released-2026-12-30), [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md) and [PRODUCT_RULES](../../ai/PRODUCT_RULES.md).
- **Not done:** a restore (never run on Production); a check of a centre without the add-on on a hosted project (no such centre exists yet); the help-guide follow-up named in the review notes.
