> **Status: APPROVED, ARCHITECTURE ONLY** (Maroine, 2026-11-30, at head `1ecbaecaab000830fb7f577290dc3737e3753848`, in the owner's words « Approve as recommended »; see the [approval record](#approval-record)). Revision **TPF-r1** (2026-11-30). Owner: Maroine. Risk tier: **3** (a destructive migration on Production data; staff pay and bank fields; the teacher table that the HR isolation of migration 043 protects). Baseline: `origin/main` `659ec91eaebc64b507749b469c14d0ebb1feb3f5` (PR #242), latest migration 144 on `main` and on Production, next free number **145** (re-verify at implementation). **RELEASED 2026-12-02** (migration 145 applied, PR #246 merged as `6c4cb47` and deployed, verified read-only; director-side on-screen check 2026-12-05), with two owner deviations: no backup for this release (step T3 skipped) and the reception part of the on-screen check waived; see the [release record](#release-record-t2t6--2026-12-02). Planned, implemented, merged, deployed and Production-verified are distinct states.

# Owner summary

**Removing the three teacher pay fields.** The hourly rate, the monthly salary and the IBAN leave the teacher records completely: the form, the database columns and the tests. The contract type (« Employé » / « Freelance ») stays. This is queue item 2b, the small step you scheduled after Release B.

## What will change

- **The teacher form (direction only).** The fields « Salaire mensuel (MAD) », « Taux horaire (MAD) » and « IBAN (virement salaire) » disappear. « Type de contrat » stays where it is.
- **The database.** One migration (145) drops three columns of the `teachers` table: `taux_horaire`, `salaire_mensuel`, `iban`. Nothing else in the database names them: no function, view, policy, index, constraint, trigger or grant (measured, see below).
- **The help guide.** Six sentences that say the direction completes « le contrat et la rémunération » now say « le type de contrat »; the guide version moves up.
- **What Production holds today** (read-only counts of 2026-11-30, no value and no name read): 10 teacher records (9 active, 1 archived). **1** has an hourly rate. **0** have a monthly salary. **0** have an IBAN: the column holds an empty text on all 10 records, never an account number. The activity log holds no pay value either.

## What staff/users will be able to do

- Everything they do today on teachers, except entering or reading a rate, a salary or an IBAN. Reception already never saw these fields; nothing changes for her. Teachers, parents and students never saw them.

## What remains restricted

- No role gains anything. The full teacher record stays limited to admin and director; reception keeps her own safe command; the capability list is unchanged.

## UI impact

- One form loses three inputs. One hint under the reception form and six guide sentences are reworded. No page, menu entry or route is added or removed.

## Database impact

- One forward migration in one transaction, without `CASCADE`. It refuses to run if the number of records that hold a value differs from the number you approved, so a value typed between your decision and the release cannot be deleted by surprise.
- Dropping a column rewrites no row. The migration proves it: the other columns of every teacher record, and the row versions, are compared before and after.
- The lock on `teachers` lasts a fraction of a second (the table has 10 rows and nothing is rewritten).

## Important security decisions

- The backup is a full manual dump proved by a private restore **through the kit's `restore_all.sh`** (the finding of 2026-11-30: the dump files alone lose the migration ledger, the privileges and four triggers). The plan asks to rehearse migration 145 on that restored copy first (decision D5).
- The release uses no psql-only command anywhere, so the reviewed files run unchanged through the usual guarded path (the lesson of step B6 of Release B).
- No policy, grant or capability changes. The tests that prove reception, teachers, parents and students cannot read the full teacher record are kept, re-pointed at the sensitive columns that remain (`notes`, `contract_type`).

## Risks / owner review points

1. **Irreversible point.** After migration 145 commits, the one hourly rate exists only in the backup dump (and in an export if you ask for one, decision D1). The columns themselves can be re-created empty at any time.
2. **A short gap for the direction (decision D4).** With one release, between the migration and the new application (minutes), saving a teacher record from the direction's form is refused with an error message. Nothing is lost; reloading the page after the deployment fixes it. A tab left open on the old form behaves the same until it is reloaded.
3. **Old backups still hold the fields.** Every dump taken before this release contains the three columns (and the one rate). They stay private until their retention date (decision D2).
4. After this release the application cannot be rolled back to an older build without also re-creating the three (empty) columns; a small script for that is part of the release.

---

# Verified current state

## Baseline and evidence limits

- **Code and tests:** static search of `origin/main` `659ec91` for `taux_horaire`, `salaire_mensuel`, `iban` (case-sensitive and case-insensitive), then for the wider words « salaire », « rémunération », « salary », « hourly ». Every match is listed below.
- **Database catalogue:** read from the system catalogues of a private local database at migrations 001–144 (database container of the Release B author's stack, synthetic data, `teachers` empty; read-only selects, nothing changed there). The ledger of that database reads 144 rows, ceiling 144; it was not rebuilt from scratch by this task, so the implementation re-verifies the inventory on its own clean database (prerequisite 3).
- **Production:** three read-only query files on 2026-11-30 (`supabase db query --linked`, `transaction_read_only` = on each time, one query per file, counts only). No value, name, e-mail address or identifier was read. Results in the next section.
- **Not measured by this task:** that `DROP COLUMN` on `teachers` rewrites no row. The same mechanism was measured for `charges` in [UFR-r1](unused-features-removal.md#baseline-and-evidence-limits) and held on Production for migration 144; the rehearsal of 145 asserts it again for `teachers`.

## Production counts (2026-11-30, read-only, counts only)

| Measure | Count |
| --- | --- |
| Ledger | 144 rows, ceiling 144 |
| Teacher records | 10 (9 active, 1 archived) |
| `taux_horaire` not null | **1** (non-zero; the record is active) |
| `salaire_mensuel` not null | **0** |
| `iban` not null | 10, all of them empty text; **0** with any character after trimming |
| `contract_type` not null | 10 |
| Activity-log rows about teachers | 13; **0** list a pay column among the changed columns; **0** hold a pay value that is not `<redacted>` |
| Objects that depend on the three columns (`pg_depend`) | 0 |
| Functions whose body names one of the three | 0 |
| Column-level grants on `teachers` | 0 |
| Policies on `teachers` / triggers on `teachers` | 6 / 5 (equal to the local catalogue) |
| Columns of `teachers` | 15 |

The ten empty IBAN texts come from the form, which sends an empty text when the field is left blank. The B2 pre-check of Release B (2026-11-30) had found the same: 1 hourly rate, 0 monthly salary, 0 real IBAN.

## Database inventory (catalogue at 144)

`public.teachers` has 15 columns: `id`, `created_at`, `updated_at`, `full_name`, `photo_url`, `telephone`, `email`, `contract_type`, `certifications`, `niveaux_autorises`, `taux_horaire` (numeric 12,2), `salaire_mensuel` (numeric 12,2), `iban` (text), `notes`, `deleted_at`. The three pay columns are nullable, have no default, no check, no index and no comment. They were created by [001](../../../supabase/migrations/001_initial_schema.sql) and no later migration names them.

| Kind | Finding |
| --- | --- |
| Dependencies (`pg_depend`) on the three columns | None |
| Functions naming them (every schema, body and arguments) | None |
| Views and materialized views | None names them; no view reads `teachers` at all |
| Policies | None names them. `teachers` has six: restrictive `teachers soft delete filter`, `receptionist_deny`, `teachers HR staff only`; permissive `teachers admin insert`, `teachers admin select`, `teachers admin update` (the HR and admin policies were last re-created by [124](../../../supabase/migrations/124_speed_as_the_centre_grows.sql); the implementation reads the live definitions from the catalogue). They work on whole rows and are not touched |
| Constraints, indexes, defaults, comments | None names them. The check on `contract_type` (« Employé », « Freelance ») is on a kept column |
| Triggers on `teachers` (5) | `set_teachers_updated_at`, `log_activity_t`, `storage_teacher_binding`, `receptionist_no_truncate`, `portal_normalize_emails`. None has a column list; none names a pay column |
| Grants | Table-level only: `postgres`, `service_role`, `authenticated` (no `anon` since 143). No column-level grant exists on `teachers` |
| Other tables | No other table has a column of these names. The `payroll` table, which had its own `taux_horaire`, was dropped by 144 |
| Capabilities | `view_teacher_compensation` (JavaScript `canViewTeacherCompensation`; admin and director; latest SQL definition in [144](../../../supabase/migrations/144_unused_features_removal.sql)) gates the full teacher record and the contract type. It **stays**, with its name (see design) |

### Retained functions that read whole teacher rows (not rebuilt)

| Function | Latest definition | Why it is safe |
| --- | --- | --- |
| `public.save_receptionist_teacher_operations(uuid, timestamptz, jsonb)` | [133](../../../supabase/migrations/133_receptionist_dossier_teaching.sql) | Declares `t public.teachers%rowtype` and runs `select * into t`. It reads only kept fields of `t`, inserts and updates with explicit kept columns, and its key allowlist already refuses `taux_horaire`, `salaire_mensuel` and `iban`. PL/pgSQL resolves the row type again after the table changes. Lesson of UFR-r1 review note 1: the rehearsal calls it after 145 from a new session **and** from a session that had already called it before 145 |
| `public.log_activity()` | [144](../../../supabase/migrations/144_unused_features_removal.sql) | Uses `to_jsonb(new)` / `to_jsonb(old)` and an allowlist per table. For `teachers` the allowlist is `id`, `contract_type`, `deleted_at`, `created_at`, `updated_at`; every other value, the pay values included, has always been stored as `<redacted>`. After 145 the three keys simply no longer appear |
| `storage_security.bind_record()`, `portal_security.normalize_emails()`, `public.set_updated_at()` | read from the catalogue at 144 | Generic trigger functions; they name no pay column |
| `public.get_teacher_directory(uuid)`, `public.get_teacher_operations(uuid, integer, integer)` | 124, 133 | Fixed projections with named kept columns |

The other functions that mention `teachers` (online, portal, messaging, storage, `soft_delete_teacher`, `get_my_teacher_id`, `apply_pending_role`, `save_receptionist_group`) select named kept columns. The online functions are listed for completeness and are not touched.

### Past activity-log rows

`activity_log` keeps, for each teacher change, the list of changed column names and a redacted before/after picture. Production holds 13 teacher rows; none lists a pay column and none holds a pay value. Nothing is to be cleaned.

## Application inventory (main at `659ec91`)

| Kind | File | Finding |
| --- | --- | --- |
| The only reader and writer | [`src/components/teachers/TeacherForm.jsx`](../../../src/components/teachers/TeacherForm.jsx) | Initial state carries the three keys (lines 45–46); the direction's save turns the two numbers into values (line 123) and sends the whole form to `entities.Teacher.create` / `update`; three inputs (lines 168–173), shown only to roles with `canViewTeacherCompensation`. The reception path (`saveViaCommand`) never sends them. The hint for reception (line 161) says « Le contrat et la rémunération sont complétés par la direction. » |
| Pages that load the full record | `src/app/(admin)/teachers/page.jsx`, `src/app/(admin)/teachers/[id]/page.jsx`, `src/app/(admin)/reports/page.jsx`, `src/app/(admin)/dashboard/page.jsx` | They read `select *` or a count for admin and director and **display** only kept fields (contract type badge and line, names, counts). No pay value is shown anywhere outside the form. Not changed |
| Lists, exports, API routes | — | No list column, no CSV or PDF export, no API route (`src/app/api/admin` holds only `invite` and `update-role`) and no Edge Function names the three fields |
| Help guide | [`src/app/(admin)/helpdesk/GuideContent.jsx`](../../../src/app/(admin)/helpdesk/GuideContent.jsx) | Eight sentences speak of teacher pay (lines 124, 276, 1345, 1363, 1524, 1661, 2048, 2120 at this baseline). Six describe pay as something the direction completes or holds in the platform and are reworded; two (lines 124 and 276: reception never handles « les salaires ») stay true as general statements and are reworded only if the implementer finds them misleading |
| Kept on purpose | [`src/lib/sentry-scrub.js`](../../../src/lib/sentry-scrub.js) | Its redaction list names `iban`, `salaire` and `taux_horaire`. Redacting more is harmless and protects old events; unchanged |
| Not touched | `src/app/(admin)/online/page.jsx` | The sentence « Base de la paie manuelle » describes pay done outside the platform; online module, not touched |
| Capability | [`src/lib/roleAccess.mjs`](../../../src/lib/roleAccess.mjs) | `canViewTeacherCompensation` is used by the form, the two teacher pages, the reports page and the dashboard. Unchanged |

## Tests, fixtures and scripts that name the three fields

| File | What names them | Handling |
| --- | --- | --- |
| `scripts/test-batch3a-security.mjs` | The « hidden » column list; the synthetic HR fixture; reads by privileged roles that compare `iban` and `salaire_mensuel`; forged updates of the three; REST probes `select=iban`, `iban=eq.…`, `order=salaire_mensuel` | The three names leave the list and the fixture. Every probe is kept and re-pointed at `notes` and `contract_type`, the sensitive columns that remain, so the denial matrix per role checks as much as before. One new case: a request that names a removed column is answered as an unknown column for every role, director included |
| `scripts/test-receptionist-batch1.sql` | Fixture insert; the check that her projection has none of the four HR keys; refusal of `{"iban":"changed"}` by her command; a direct `update … set iban` | Fixture without the three. The projection check keeps `contract_type` and still names the three (absent keys stay absent). The command refusal **stays unchanged** (an unknown key is still refused). The direct update is re-pointed at `notes` |
| `scripts/test-receptionist-browser.mjs` | Fixture insert (line 105); a raw REST read of the pay columns as reception (line 633); two stored-value checks after her create and edit (lines 727, 735); a forbidden-keys pattern (line 848) | Fixture without the three; the raw read asks for `notes` and `contract_type`; the stored-value checks compare `contract_type` and `notes`; the forbidden-keys pattern is unchanged |
| `scripts/test-receptionist-dossier-teaching.sql` | Refusal of a create that carries `taux_horaire` (line 236); a check that the three are null on the record she created (line 249) | The refusal stays unchanged. The null check becomes: `contract_type` is null and the three columns do not exist |
| `scripts/test-unused-features-removal.sql` | « teacher pay columns kept » (line 194, expects four columns) | Becomes: `contract_type` kept, the three absent |
| `scripts/test-premium-retirement-absence.mjs` | A comment about the pay fields of the form | The guard gains three rules for `src/` (below); the comment is updated |
| `scripts/test-speed-as-the-centre-grows-fixture.sql`, `scripts/test-unused-features-removal-144-upgrade.mjs` | `salaire_brut` / `salaire_net` of the dropped `payroll` table, at pinned versions | Unchanged: they name payroll columns, not teacher columns, and run at their own pinned version |
| Pinned upgrade rehearsals (`*-upgrade.mjs`, `test-receptionist-permissions-equivalence-local.mjs`) | Any that insert a teacher with pay columns do so at a pinned version where the columns exist | Unchanged; ceilings are read from the migration folder since 142 |
| `scripts/rollback/*`, `scripts/fixtures/*`, `supabase/manual/*`, `supabase/seed*`, Edge Functions, `scripts/migrateData.js` | No match | Unchanged |
| Historical documents | [receptionist Batch 1 permissions](completed/receptionist-batch1-permissions.md) (the HR column list of 2026-09), [receptionist permissions](receptionist-permissions.md) (item 18) | Unchanged: dated records |

# Owner decisions already made (binding)

From the owner's messages recorded in [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md#saas-work-queue--decisions-2026-11-28) and the [ledger](../../ai/SAAS_LEDGER.md):

1. Payroll is deleted permanently (Release B, 2026-11-30). The `teachers` table and the directory stay.
2. The three pay columns were kept through Release B; their removal is the next small step after it (2026-11-28). `contract_type` stays.
3. Backup means a full manual dump proved by a private restore. Since 2026-11-30 the proof uses the kit's `restore_all.sh`.
4. One database change at a time. Migration 144 is released and no other migration is unreleased, so this step may take 145.
5. The online module is not touched.
6. Ledger and closeout records ride in the next pull request that goes to an independent review.

# Scope and non-goals

**In scope:** the three columns, the form, the guide sentences, the tests and guards that name them, the release steps, the closeout documents.

**Non-goals:** `contract_type` and its check; the capability `canViewTeacherCompensation` / `view_teacher_compensation` (kept, same name, same roles); any policy, grant or role; the reception teacher command; the teacher directory; the Sentry redaction list; the online module; any other SaaS step; any Production read or change by the implementation task.

# Design

## Application (same pull request as the migration, see D4)

- `TeacherForm.jsx`: remove the three keys from the initial state, the number conversion on save, and the three inputs. « Type de contrat » keeps its place. The reception hint becomes « Le type de contrat est complété par la direction. ».
- The new form works against **both** database shapes: it never names the three fields, and an edit only sends back what the loaded record contains. So the new application is safe before and after migration 145. *Post-review correction (T-N1):* that sentence holds for a form opened after 145, not for an edit form opened **before** 145 and saved **after** it: the loaded record still carries the three keys and the save sends them back, so it is refused. This happens under either option of D4. The new form must therefore remove the three keys from a loaded record before it saves (requirement in the implementation contract); with that, the sentence is true.
- The old form does **not** work against the new database for one action: the direction's save sends `taux_horaire`, `salaire_mensuel` and `iban`, which the API then refuses as unknown columns. It fails closed, with the ordinary error message, and writes nothing. This is the gap of risk 2 and the subject of D4.
- `GuideContent.jsx`: reword the six sentences (« le contrat et la rémunération » → « le type de contrat »; « contrat et salaire : direction » → « type de contrat : direction »; « Contrats, salaires, archivage » → « Contrats, archivage »), raise the guide version and date. Check the pictures under `public/helpdesk/`: reception's form never showed the fields, so none is expected to change.
- The capability keeps its name. It still means « sees the full teacher record, contract type included ». Renaming it would change both capability lists, migration 145 and five screens for no behaviour; it is left out on purpose.
- The absence guard (`scripts/test-premium-retirement-absence.mjs`) gains three rules over `src/`: the tokens `taux_horaire`, `salaire_mensuel` and the whole word `iban`. One line-precise exception: the redaction pattern of `src/lib/sentry-scrub.js`.

## Migration 145

File `supabase/migrations/145_teacher_pay_fields_removal.sql` (number re-verified at implementation). It holds its own `begin` / `commit`, as 122 and 144 do; the release wrapper strips those two lines. No `CASCADE`. No function, policy, grant or trigger is created, replaced or dropped.

### Order of operations

1. `set local lock_timeout = '5s'`, then `lock table public.teachers in access exclusive mode`.
2. **Catalogue preconditions (fail closed).** Raise unless all hold:
   - the three columns exist on `public.teachers` with the types of the inventory;
   - no object depends on any of them (`pg_depend`);
   - no function body, view, policy, constraint, index, trigger definition, default or comment in any schema (except `pg_catalog`, `information_schema`, `pg_toast*`, `pg_temp*`) names `taux_horaire`, `salaire_mensuel` or the whole word `iban`;
   - `teachers` has no column-level grant.
3. **Data guard (fail closed).** Count the records with a value: `taux_horaire` not null; `salaire_mensuel` not null; `iban` with at least one character after trimming. Raise unless the three counts are all zero **or** equal the counts the operator declared in the setting `tpf.acknowledged_values` (a JSON object, column name to count). On a new or CI database the counts are zero and nothing is declared. On Production the release wrapper declares the counts the owner approved (today 1, 0, 0), so a value added after the approval stops the release.
4. **Starting picture** into a temporary table: the count of `teachers`; a SHA-256 over the twelve kept columns of every record ordered by id; a SHA-256 over `id`, `xmin`, `ctid`; the count of `activity_log` rows about `teachers`; the table's ACL, policies (names, commands, roles, expressions) and trigger definitions as one hash.
5. `alter table public.teachers drop column taux_horaire, drop column salaire_mensuel, drop column iban;`
6. **Ending picture** compared with step 4; raise on any difference. Equal row-version hashes prove no record was written; an equal activity-log count proves no trigger fired.
7. **Catalogue scan:** the search of step 2 again, now also over column names. Expected result: nothing, with **no** named exception. `teachers` must have exactly the twelve kept columns and the `contract_type` check.
8. `notify pgrst, 'reload schema';`

### Why a declared count instead of a separate data step

Release B emptied its one Premium student first, through its own exported and reversible step. Here that would mean an update of teacher records, which moves their `updated_at` (the version the forms compare), writes activity-log rows and fires the storage and e-mail triggers, all to blank fields that are dropped a moment later. The declared count gives the same protection (nothing is deleted that you did not see as a count) without writing any record. *Post-review correction (T-N2):* « the same protection » claims too much. A count protects the numbers, not **which** record holds a value or what the value is: a rate moved to another teacher, or changed, after the approval would pass. The guard therefore also checks a hash of the records that hold a value, computed by the server at step T2 (requirement in the implementation contract), as step B6 of Release B did for its student.

### What stays physically in the table

Dropping a column removes it from the catalogue; the old bytes stay inside each stored record until that record is next rewritten by an ordinary change. No SQL can read them. For 10 records, with one rate and no IBAN, the plan recommends leaving it so (decision D6).

### Lock impact

`teachers` is locked exclusively from step 1 to the commit. Every read of the table (teacher directory, group pages, reports, the online and portal functions) and every insert that references a teacher waits for that moment. Nothing is rewritten and the table has 10 rows. Migration 144 took 0.19 s in rehearsal and 0.90 s on Production, so the rehearsal figure is a floor: expect well under two seconds, with a 5-second lock timeout that aborts the whole migration, changing nothing, if another session holds the table. Finance tables are not locked. Run it outside reception hours (release note B-N3 of Release B).

## Restore script

`scripts/rollback/145_teacher_pay_fields_restore.sql`: re-creates the three columns, nullable and **empty**, with the 001 types, and reloads the API schema. It lets the previous application build save a teacher again. It does not bring any value back and says so in its header; values return only from an export or the dump, by hand, with their own approval. It is rehearsed in CI and never run without approval.

## Release shape

**Recommended: one pull request, one release** (migration first, application merged within minutes), decision D4.

- The change is one form and three columns that nothing else reads. A separate application release would need its own pull request, independent review, merge approval and waiting day for a ten-line change.
- The new application is correct on both database shapes, so the order « migration, then merge » leaves no moment where data can be wrong. The only effect of the short gap is a refused save on one form used by two roles, shown as an error.
- It keeps the rule « no merge before the migration is applied » that 143 and 144 followed.

The two-release shape of UFR-r1 (application first, database a working day later) removes that gap completely and is offered as option B.

## Backup

A full manual dump (`supabase db dump`: roles, schema, data including sign-in data), taken with no application write in progress, in a new private kit folder outside the repository, **restored through the kit's `restore_all.sh`** into a private database and compared with Production: table list, per-table row counts, the migration ledger, and privileges for tables, functions and columns. The recipe is written in [WORKFLOWS](../../ai/WORKFLOWS.md#production-backup-and-restore-proof). Production offers no automatic backup, so this dump is the only copy of the one hourly rate after the release (unless D1 = B) and the only way back for anything else.

## Release sequence and owner gates

| Step | Owner gate | Action |
| --- | --- | --- |
| T0 | Approval of this plan, with D1–D6 answered | — |
| T1 | (same approval) | Implementation on one pull request; CI including the 144 → 145 rehearsal; independent review launched by the owner. The pull request is not merged yet |
| T2 | « Approve the read-only pre-checks » | Counts of this plan again (the three value counts, ledger ceiling 144, dependencies, column grants, catalogue preconditions) and the starting picture of step 4. Counts only, to the owner. A count different from the one approved in D1 is a stop: you decide again |
| T3 | « Approve the backup » | Full dump and restore proof through `restore_all.sh`. If D5 = A, the rehearsal of the wrapper on the restored copy follows under the same gate; the copy is destroyed the same day |
| T4 | « Approve the export » (only if D1 = B) | One file by a read-only query: teacher id and the three values, only for records that hold a value. Row count and SHA-256 computed by the server and compared by hand with the saved file (release note B-N2 of Release B). The file goes to the private kit folder, never to the repository, a pull request, a log or a chat |
| T5 | « Approve release 145 » | Guarded wrapper built from the reviewed file: ledger guard (ceiling exactly 144), the body without its own `begin` / `commit`, the declared counts, ledger row 145, a dry run that must end in `DRYRUN_OK`, then one real run. Read-only checks afterwards: ledger 001–145, twelve columns, the scan empty, the pictures equal, anonymous privileges unchanged |
| T6 | Same gate as T5 | Merge within minutes; deployment; on-screen check by the owner: open and save a teacher as director (no pay field, contract type still there), and reception's « Ajouter » form |
| T7 | — | Closeout record, carried by the next pull request that goes to an independent review (standing rule) |

No psql-only command (`\copy`, `\set`, `\i`) appears in the migration, the export query or the restore script, so every reviewed file runs as written through `supabase db query --linked` and its wrapper differs from it only by the guard header, the two transaction lines and the ledger row. No step runs during an online test window if one is scheduled by then.

# Security boundaries

- Roles, RLS policies, grants and capabilities are unchanged; the migration compares the table's ACL, policies and triggers before and after and raises on a difference.
- `anon` gains nothing: the anonymous-privileges suite of 143 passes after 145.
- The HR isolation of 043 keeps its tests. Every probe that used a pay column as its « secret » is re-pointed at `notes` or `contract_type`; none is deleted. The pull request lists each changed assertion and states that none checks less about a kept object.
- The reception command keeps refusing the three keys (they are simply unknown keys now); those two refusals stay in the suites unchanged.
- An export (D1 = B) and every dump contain staff personal data. They stay in the owner's private storage. No Production credential is stored in the repository.
- No RLS is disabled, no test is weakened, no `service_role` shortcut is added.

# Invariants

1. `contract_type`, its check and every other kept column of `teachers` are unchanged, for every record. Proved by the hash inside the migration and read again after it.
2. Migration 145 writes no teacher record and no activity-log row.
3. No function, policy, grant, trigger or capability is created, changed or dropped.
4. No value is deleted that the owner did not approve as a count (data guard).
5. The JavaScript and SQL capability lists stay equal (neither changes).
6. No `CASCADE`. Every guard fails closed.
7. Every Production read, backup, export, migration and merge has its own owner approval.

# Test strategy

- **144 → 145 upgrade rehearsal** (`scripts/test-teacher-pay-fields-145-upgrade.mjs`, wired into `verify.yml`): reset to 144; seed synthetic teachers through the real paths (one with a rate, one with a salary, one with an IBAN text, one with an empty IBAN, one archived) and their activity-log rows; open a session that calls the reception teacher command once. Then:
  - 145 refuses with values present and no declaration; refuses with a wrong declaration; in both cases the table, the data and the catalogue are unchanged;
  - 145 applies with the right declaration; the three columns are gone; the scan is empty; the before/after pictures are equal (kept columns, row versions, activity-log count, ACL, policies, triggers);
  - the reception command works after 145 from a new session and from the session opened before it; `get_teacher_directory` and `get_teacher_operations` answer as before;
  - through the API: the direction creates and edits a teacher without the three keys; a request naming a removed column is refused for every role; the denial matrix of the full record is unchanged for reception, teacher, parent, student and signed-out callers;
  - a second apply is refused (the columns are absent: precondition); the restore script re-creates three empty columns and a payload of the previous form is accepted again; 145 then applies again with no declaration;
  - a clean 001 → 145 database and the upgraded one have the same catalogue (objects, definitions, grants).
- **Fresh database:** a reset to the head passes with nothing declared.
- **Permanent suite** `scripts/test-teacher-pay-fields-removal.sql` (rollback-only block): the scan query; the exact twelve columns; the `contract_type` check; no column-level grant on `teachers`; table ACL without `anon`; six policies and five triggers by name; `view_teacher_compensation` still held by director and admin only.
- **Capability parity** (`scripts/test-capability-parity.mjs`): unchanged and green, since neither list changes.
- **Column privileges:** the permanent suite's grant checks above, plus the anonymous-privileges suite of 143, unchanged and green.
- **Existing suites after their listed edits:** `test-batch3a-security.mjs`, `test-receptionist-batch1.sql`, `test-receptionist-browser.mjs`, `test-receptionist-dossier-teaching.sql`, `test-unused-features-removal.sql`.
- **Application:** `npm test` (with the extended absence guard), `npm run lint`, `npm run build`; local browser walk-through with synthetic data: the direction's create and edit, reception's create and edit, the teacher page and the list badge.
- Local runs follow the [local stack guard](../../ai/WORKFLOWS.md#local-stack-guard-follow-ups-142) on a private stack; GitHub Verify is the reference for the full shards.

# Recovery, and what becomes irreversible when

| Step | Undo | Irreversible? |
| --- | --- | --- |
| Pre-checks, backup, export | Nothing to undo | No |
| Migration 145, failure during the run | The transaction rolls back; nothing changed | No |
| Migration 145, after commit: the shape | The restore script re-creates three empty columns, with approval | No |
| Migration 145, after commit: the values | Only from the export (D1 = B) or the dump, typed back by hand | **Yes** for the stored values |
| Merge | Redeploy the previous build **and** run the restore script; otherwise the previous form cannot save | — |

# Stop conditions

Stop and report, without trying another approach, if:

- the catalogue at implementation differs from this inventory (an object that depends on or names a pay column, a column-level grant, a ledger ceiling other than 144);
- a value count at T2 or at release differs from the count approved in D1;
- the before/after pictures differ in any rehearsal;
- a denial test fails for a reason other than a removed column name;
- the private restore does not match Production, privileges included;
- a wrapper run answers anything other than `DRYRUN_OK` on its dry run;
- an online test window is scheduled over a release step;
- Production access, a credential or real data would be needed by the implementation task;
- the owner changes a decision.

# Documentation to update at closeout

After Production verification, in the next reviewed pull request: [CURRENT_STATE](../../ai/CURRENT_STATE.md) (release record, ledger 001–145), [SECURITY_RULES](../../ai/SECURITY_RULES.md) (the sentences on teacher pay fields and compensation rows), [FEATURE_INDEX](../FEATURE_INDEX.md) (the Teachers row), this plan (implementation and release records, then moved to completed), the [plans index](README.md), [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md) and the [ledger](../../ai/SAAS_LEDGER.md).

# Owner decisions required

Each: options, consequence, recommendation, what it blocks.

**D1 — The values that exist today: export them privately first, or simply delete them.**
Production holds one hourly rate, no monthly salary and no IBAN.
- **A (recommended): delete, with no export file.** The one rate stays readable on screen (the teacher's form, director account) until the release, so you can note it yourself if you want it; it also stays inside the backup dump until that dump's retention date.
- **B: export first.** One private file with the teacher's id and the value, with a count and a checksum (step T4).
- Blocks: the release (T4, T5), not the implementation. Your answer also fixes the counts the migration will accept: 1 rate, 0 salary, 0 IBAN.

**D2 — Where such private copies are kept, and for how long.**
This covers the export of D1 = B and, in any case, the new backup dump; the earlier dumps (the kit of 2026-11-30 and the older ones) also contain the three columns.
- **A (recommended): in the private release-kit folder on your computer, access limited to you, until the 2026/2027 school-year closure,** the rule you chose for Release B (D5 of UFR-r1). Then deleted.
- **B: another place or date you name.**
- Blocks: T3.

**D3 — Does anything outside the platform still need a teacher's IBAN?**
The platform holds no IBAN today, so nothing can be lost. The question is whether anyone (you, an accountant, a bank file) expected to find or enter IBANs here in the future.
- **A (recommended): no. Bank details live outside the platform,** with whoever pays the teachers; the platform stops offering the field.
- **B: yes, somewhere.** Then tell us where they are needed, and the field is not removed until that place exists outside the platform. The rate and the salary can still go.
- Blocks: implementation (the scope of the migration).

**D4 — One release or two.**
- **A (recommended): one pull request, one release:** migration 145, then the merge within minutes. For those minutes, and in any tab left open on the old form, a save of a teacher record by the direction is refused with an error; nothing is lost and a reload fixes it. Done outside reception hours.
- **B: two releases, as for UFR-r1:** first the form (no database change), then the migration at least one working day later. No refused save at all; one more pull request, review and approval. *Post-review correction (T-N1):* « no refused save at all » is too strong. An edit form opened before 145 and saved after it is refused under this option too, unless the new form removes the three keys from the loaded record, which the implementation now must do; a tab still showing the **old** form after the working day would also be refused.
- Blocks: implementation.

**D5 — Rehearse migration 145 on the private restored copy of Production before applying it.**
- **A (recommended): yes,** as for 144 (D2 of UFR-r1). The copy exists anyway for the backup proof; the rehearsal shows the real counts, the real guard and the real timing. The copy is destroyed the same day.
- **B: no;** rely on the synthetic rehearsal and the dry run inside the wrapper.
- Blocks: T3 only.

**D6 — The old bytes inside the stored records.**
After the drop, the removed values stay physically inside the 10 stored records until each is next changed; no query can read them.
- **A (recommended): leave it.** One rate, no IBAN; ordinary edits rewrite the records over time.
- **B: rewrite the table once after the release** (a separately approved maintenance step, exclusive lock on `teachers` for a moment). Whether the usual guarded path can run that command is not verified; it would be checked on a private copy first.
- Blocks: nothing.

# Approval record

**APPROVED, ARCHITECTURE ONLY.** Written by the plan's author on the coordinator's instruction; the owner's words, the review verdict and the review notes are as the coordinator recorded and relayed them ([ledger](../../ai/SAAS_LEDGER.md), entries of 2026-11-30). This commit adds the record, the status lines, three marked post-review corrections (T-N1 twice, T-N2) and the bound requirements in the implementation contract; the rest of the design is the reviewed text.

- **Approver and date:** Maroine (owner), 2026-11-30.
- **Revision and exact head:** TPF-r1 at `1ecbaecaab000830fb7f577290dc3737e3753848` (base `659ec91eaebc64b507749b469c14d0ebb1feb3f5`; Verify run 46446702932 green).
- **Independent review:** READY FOR FINAL REVIEW on that head (2026-11-30), launched by the owner; no blocking finding; notes T-N1 to T-N6 and two test gaps.
- **Disclosure on the review:** the reviewer stated that it ran on Opus 5.5, while the owner's standing rule names Fable 5.2 for independent reviews. The coordinator put this to the owner, who was offered « Re-review on Fable » and chose to approve.
- **Owner's words:** « Approve as recommended », in answer to the coordinator's question « Approve the teacher pay fields plan as recommended (D1–D6), with the review notes bound in? ».
- **Answers:** **D1 = A** (the existing values are deleted with no export file; the accepted counts are 1 hourly rate, 0 monthly salary, 0 IBAN); **D2 = A** (private copies stay in the private release-kit folder, access limited to the owner, until the 2026/2027 school-year closure); **D3 = A** (the owner confirms that nothing outside the platform expects IBANs to be stored here; the field is removed); **D4 = A** (one pull request, one release: migration 145, then the merge within minutes); **D5 = A** (migration 145 is rehearsed on the private restored copy); **D6 = A** (the old bytes inside the stored records are left).
- **Review notes bound into the implementation** (the plan text above is left as reviewed, except the three marked corrections; the requirements are written out in the [implementation contract](#requirements-bound-by-the-review)):
  1. **T-N1.** An edit form opened before 145 and saved after it sends the three old keys back and is refused, under either option of D4. The new form removes the three keys from a loaded record before saving. The two sentences that claimed otherwise are corrected in place.
  2. **T-N2.** The data guard also checks a server-computed hash of the records that hold a value, taken at T2. The reviewer offered this as optional; the coordinator bound it as a requirement when it asked the owner. The sentence that claimed « the same protection » is corrected in place.
  3. **T-N3.** The plan must say what follows if the restore script is ever run on Production.
  4. **T-N4.** A reviewed copy of `restore_all.sh` and its helper files is kept in the repository, with the way each new kit obtains and verifies it (the coordinator's recommendation, told to the owner). It is added by the implementation pull request, not by this one.
  5. **Test gaps.** The catalogue comparison skips dropped-column entries and compares columns by name; the all-schema name scan may meet platform schemas, to be caught by the D5 rehearsal.
  6. **T-N5** (the ledger copy in this pull request lacked the coordinator's later entries) is settled in this commit. **T-N6:** the three read-only Production count queries of this plan were asked for by the coordinator's brief to the architecture task, under the owner's rule that read-only work may run; no other Production access was made.
- **Scope of the approval:** architecture only. Implementation may start from this plan. **Not approved:** the merge of this pull request, the review of the implementation, the read-only pre-checks (T2), the backup (T3), the release of migration 145 (T5), the merge of the implementation (T6), and a restore; each still needs the owner's own explicit approval.

---

## IMPLEMENTATION CONTRACT

### Scope

Remove the three teacher pay fields exactly as designed above, in the release shape the owner chooses in D4, applying D3 as answered. Do not widen scope to `contract_type`, the capability name, any policy or grant, the online module or any other SaaS step.

### Prerequisites

1. This plan approved by the owner at an exact head SHA, with D1–D6 answered (D1, D2, D5 and D6 may stay open for the implementation; D3 and D4 may not). *Met on 2026-11-30: all six answered A, see the approval record.*
2. Fresh `origin/main`; a dedicated branch; never `main`. No other migration unreleased.
3. Re-verify the next free migration number, and re-run the inventory queries of this plan on a clean local database at the head before writing the migration. Any difference is a stop condition.
4. Local Supabase on a private stack, synthetic data, external e-mail off. No Production access.

### Requirements bound by the review

Binding on the implementation, from the approval record. Where one differs from the design text above, this section wins.

1. **Form (T-N1).** `TeacherForm.jsx` removes `taux_horaire`, `salaire_mensuel` and `iban` from what it sends on every save by the direction, whether or not the loaded record carried them, so that a form opened before 145 saves correctly after it. The rehearsal and the walk-through cover it: a record loaded with the three keys present (database at 144), saved after 145, is accepted. The pull request states that a tab still showing the previous build's form is refused until reloaded.
2. **Guard on which records hold a value (T-N2).** Besides the three counts, the operator declares one SHA-256 in `tpf.acknowledged_values`, computed by the server over the ordered lines of teacher id and the three values, for the records that hold a value. Step T2 reads that hash with a read-only query that returns the counts and the hash only, never a value; the owner's go-ahead for T5 is given on those counts. The migration recomputes it under its lock and raises on a difference. With no valued record nothing is declared and the hash is not checked. The 144 → 145 rehearsal adds: same counts with the value moved to another teacher, and same counts with the value changed, are both refused.
3. **After a restore on Production (T-N3).** The restore script's header and this plan's release record must say, and the implementation record must repeat: the script needs its own owner approval; it does **not** remove ledger row 145, so the ledger keeps saying 145 is applied while the three (empty) columns exist again; from that moment Production no longer equals a clean build at the head, so the permanent suite's « exactly twelve columns » check and the catalogue-digest precondition of the next guarded release would refuse; therefore no other migration is released until a forward migration (the next free number) brings the repository and Production back to the same shape, either dropping the columns again or re-adding them in the migration history; CURRENT_STATE and the plan record the restore with its date and reason.
4. **Reviewed copy of the restore tooling (T-N4).** The implementation pull request adds, under `scripts/release-kit/`, the kit's `restore_all.sh` and the helper files it calls (the restore driver, the post-restore triggers file, the read-only queries for ledger, privileges, counts and platform triggers, the privilege alignment generator and comparer), with a `README.md` that says: each new kit copies these files from a named commit of `main` and records their SHA-256 in the kit's `SHA256SUMS`; before a restore the operator compares them with the repository; the dump, the ledger export, the privilege snapshot and every count stay in the kit and never enter the repository. Checked for this record on the files of the kit of 2026-11-30: they hold no secret and no personal data; the only credentials in them are the default local database user and password of a local Supabase stack on `127.0.0.1`. The implementer checks again before committing, parameterises that connection string if the secret heuristics object, regenerates nothing from Production, and updates the recipe in [WORKFLOWS](../../ai/WORKFLOWS.md#production-backup-and-restore-proof) to point at the repository copy. The trigger list in the post-restore file is the one read from Production for that kit; the README says a new kit reads it again.
5. **Test gaps.** The clean-build versus upgraded catalogue comparison ignores `pg_attribute` entries of dropped columns and compares columns by name, not by position (an upgraded `teachers` keeps three dropped entries and its column numbers). The name scan over every schema may match objects in platform schemas (`auth`, `storage`, `extensions` and the like) on Production that a local build does not have: the D5 rehearsal on the restored copy runs the scan first, and any platform match is reported to the owner and handled by a named exception in the migration **before** T5, never by weakening the scan at release time.

### Allowed paths (D4 = A)

- Add: `supabase/migrations/145_teacher_pay_fields_removal.sql`; `scripts/rollback/145_teacher_pay_fields_restore.sql`; `scripts/test-teacher-pay-fields-145-upgrade.mjs`; `scripts/test-teacher-pay-fields-removal.sql`; their steps in `.github/workflows/verify.yml` (wiring only; a workflow change uses the full lane); the files of `scripts/release-kit/` named in requirement 4.
- Modify: `src/components/teachers/TeacherForm.jsx`; `src/app/(admin)/helpdesk/GuideContent.jsx`; a picture under `public/helpdesk/` only if it shows a pay field; `scripts/test-batch3a-security.mjs`; `scripts/test-receptionist-batch1.sql`; `scripts/test-receptionist-browser.mjs`; `scripts/test-receptionist-dossier-teaching.sql`; `scripts/test-unused-features-removal.sql`; `scripts/test-premium-retirement-absence.mjs`; this plan (implementation record), the [plans index](README.md), [CURRENT_STATE](../../ai/CURRENT_STATE.md) (an « implemented on a pull request » entry), [WORKFLOWS](../../ai/WORKFLOWS.md) (the backup recipe, requirement 4 only) and the [ledger](../../ai/SAAS_LEDGER.md).
- Not changed: deployed migrations 001–144; `src/lib/roleAccess.mjs`; `src/lib/sentry-scrub.js`; `src/lib/entities.js`; the teacher pages, reports and dashboard; everything under `src/**/online*`, the Zoom code and the online migrations and tests; the receptionist manifests and fixtures; historical rollback scripts; pinned upgrade rehearsals.
- If D4 = B: the first pull request holds only the two `src/` files, the absence guard and its documents, with no file under `supabase/`; the second holds the rest. (D4 = A was approved; this line is kept as reviewed.)

### Invariants

The seven invariants above, in full.

### Acceptance

1. The 144 → 145 rehearsal passes every bullet of the test strategy; the scan is empty with no exception; the pictures are equal; a clean database and an upgraded one end with the same catalogue.
2. The permanent suite, the capability parity test, the anonymous-privileges suite and the edited suites pass; `npm test`, lint and build pass; the walk-through evidence is in the pull request.
3. The pull request description lists: the migration file name, the answers to D3 and D4 applied, every removed or changed test assertion with its reason and a statement that none checks less about a kept object, and the Production steps left to the release task.
4. Changed-Markdown link, secret and whitespace checks pass.

### Stop conditions

As listed in « Stop conditions ».

### Docs and status reporting

Report per [AGENTS](../../../AGENTS.md#implementation-handoff): branch, exact head SHA, pull request, tier and reason, checks with results tied to the SHA, self-check done, plan revision (TPF-r1), migration file name, open decisions. Add an implementation record to this plan. Do not mark any Production state before a dated release record exists. Independent review is mandatory and is launched by the owner.

---

# Implementation record

**IMPLEMENTED ON A PULL REQUEST** (2026-11-30; released on 2026-12-02, see the [release record](#release-record-t2t6--2026-12-02); the text below is the record as written before the release). Author session `teacher-pay-impl` (Opus 5.5), branch `claude/feat-teacher-pay-fields-removal-8cb0fc`, PR #246, one pull request (D4 = A). Base `origin/main` `a0e32ba` (PR #245), rebased on 2026-12-02 onto `origin/main` `e48af54` (#244, #247, #249; no migration, no file in common). Migration 145 is not applied anywhere but private local databases; nothing is merged; no Production access of any kind was made by this task. The exact head, the CI run and the local evidence are in the pull request's handoff.

## Prerequisites re-verified

- Next free number: **145** (`supabase/migrations` ends at 144 on fresh `origin/main` `a0e32ba`; no other migration unreleased).
- Inventory on a clean private local database at 001–144 (stack `tpf145`, synthetic data): the 15 columns and types of the inventory; 0 dependencies on the three columns; 0 functions in any schema naming them (body, name or arguments); 0 policies, constraints, indexes, triggers, defaults or comments naming them; 0 views reading `teachers`; 0 column-level grants; ACL `postgres`, `authenticated`, `service_role` (no `anon`); the six policies and five triggers by name; no other table with a column of these names; `view_teacher_compensation` held by director and admin. Equal to the plan: no stop condition.

## What was built

| Requirement | Where |
| --- | --- |
| Migration 145: lock first (`lock_timeout` 5 s), fail-closed preconditions (types, `pg_depend`, all-schema name scan, column grants), data guard with declared counts **and** the T-N2 hash, starting and ending pictures, drop without `CASCADE`, scan again over column names with no exception, exactly twelve columns and the `contract_type` check, `notify pgrst`; its own `begin` / `commit`; no psql-only command | [`145_teacher_pay_fields_removal.sql`](../../../supabase/migrations/145_teacher_pay_fields_removal.sql) |
| T-N2: the T2 query is written in the migration header (counts and hash only); the operator declares `{"taux_horaire": n, "salaire_mensuel": n, "iban": n, "sha256": "…"}` in `tpf.acknowledged_values`; the migration recomputes both under its lock. With no valued record nothing is declared and the hash is not checked | same file, header and step 3 |
| T-N1: the direction's save sends an explicit list of the kept editable fields (`DIRECTION_FIELDS`), so a record loaded before 145 never sends the three keys back; the three inputs are gone; the reception hint says « Le type de contrat est complété par la direction. » | [`TeacherForm.jsx`](../../../src/components/teachers/TeacherForm.jsx) |
| T-N3: restore script (lock first with `lock_timeout` 5 s, like the migration), with the header on what follows a restore on Production, repeated below | [`145_teacher_pay_fields_restore.sql`](../../../scripts/rollback/145_teacher_pay_fields_restore.sql) |
| T-N4: reviewed copy of the kit's restore tooling, byte-identical to the kit of 2026-11-30 (its `SHA256SUMS` lists six of the ten files and they match), and how a new kit obtains and verifies it | [`scripts/release-kit/`](../../../scripts/release-kit/README.md); recipe in [WORKFLOWS](../../ai/WORKFLOWS.md#production-backup-and-restore-proof) |
| Guide 2.9: the six sentences of the plan, plus the two of lines 124 and 276 (« Jamais les salaires » and « les salaires des enseignants » among the things that « existent dans la plateforme »), which became misleading once the platform holds no salary | [`GuideContent.jsx`](../../../src/app/(admin)/helpdesk/GuideContent.jsx) |
| 144 → 145 rehearsal and permanent suite, wired into Verify (shard `upgrades-from-129-to-141` and `sql-and-concurrency`) | [`test-teacher-pay-fields-145-upgrade.mjs`](../../../scripts/test-teacher-pay-fields-145-upgrade.mjs), [`test-teacher-pay-fields-removal.sql`](../../../scripts/test-teacher-pay-fields-removal.sql) |
| Test gap 1: the clean-versus-upgraded comparison keys columns by relation and name and skips dropped entries; the rehearsal shows the two tables hold a different number of dropped entries while the catalogue compares equal | rehearsal, step 6 |
| Test gap 2: the scan runs over every schema but the system ones and found nothing locally (Supabase platform schemas included). A platform match on Production can only be seen on the restored copy (D5 rehearsal, step T3), before T5 | migration steps 2 and 7 |

Implementation choices within the design: T-N1 is met by an allow-list of kept fields rather than by deleting the three keys, so the form never names them and the absence guard needs no exception for it; the permanent suite carries the migration's scan function byte for byte and the rehearsal compares the two texts; the rehearsal extracts the T2 query from the migration header and uses its answer as the declaration, so the documented query and the migration's computation cannot drift apart.

## After a restore on Production (T-N3)

Repeated here as requirement 3 asks; the restore script's header says the same:

- The restore script runs only with its own owner approval, never as part of a release.
- It does **not** remove ledger row 145. The ledger keeps saying 145 is applied while the three (empty) columns exist again.
- From that moment Production no longer equals a clean build at the head of `main`: the permanent suite's « exactly twelve columns » check and the catalogue-digest precondition of the next guarded release would refuse.
- Therefore no other migration is released until a forward migration (the next free number) brings the repository and Production back to the same shape, either dropping the three columns again or re-adding them in the migration history.
- CURRENT_STATE and this plan record the restore with its date and reason.

## Deviation from the approved plan: three test files outside the allowed paths

The plan says « pinned upgrade rehearsals: unchanged » (test inventory and the implementation contract's « Not changed » list). **That was wrong.** Three rehearsals pin their *starting* version but, for their final checks, apply every later migration or reset to the head, so once 145 exists they run it and fail (Verify 46456866186 on `c504415`, and reproduced locally):

- `scripts/test-online-room-reliability-upgrade.mjs` (128 → 129, **online module test script**) and `scripts/test-online-session-evidence-upgrade.mjs` (129 → 130, **online module test script**): their row hash of `teachers` changes because the three empty columns are gone (« the acceptance left no row »).
- `scripts/test-unused-features-removal-144-upgrade.mjs` (143 → 144): `supabase migration up` also applies 145, and its last section resets to the head, while both assert ledger 144.

Edited by **owner decision of 2026-11-30**, in the owner's words « Yes, all three », relayed by the coordinator, and nothing wider:

| File | Change | What it still proves |
| --- | --- | --- |
| `test-online-room-reliability-upgrade.mjs`, `test-online-session-evidence-upgrade.mjs` | Before the starting hash, a new assertion that no teacher holds a value in any of the three columns; the `teachers` row hash leaves out the three keys (as these files already do for `groups.class_days` of 141). No other assertion and no other online file changed | Every other column of every teacher row, and every other table, unchanged by the acceptance |
| `test-unused-features-removal-144-upgrade.mjs` | `supabase migration up` runs from a temporary copy of the checkout's `supabase` folder (same `config.toml`, so the same local stack) holding migrations up to 144 only, since the CLI has no target version for `migration up`; the last section resets with `--version 144` | The same 143 → 144 rehearsal, unchanged in its assertions |

## Changed test assertions (none checks less about a kept object)

| File | Change | Reason |
| --- | --- | --- |
| `test-batch3a-security.mjs` | The three names leave `hidden` and the HR fixture; the two privileged reads compare `notes` and `contract_type`; the embedded read compares `notes`; the five forged patches become `contract_type` (twice), `notes` (twice) and `email`; the four directory probes use `notes` and `contract_type`. **Added:** for every role and the signed-out caller, `select` of each removed column answers 400 / `42703`, and a PATCH naming one answers 400 / `PGRST204` and writes nothing | Columns gone; every probe kept and re-pointed at the sensitive columns left. `safe()` still asserts the exact key set of the directory |
| `test-receptionist-batch1.sql` | Fixture without the three; direct `update … set iban` → `set notes` | Columns gone. The projection check still names the three keys, and the command's refusal of `{"iban":"changed"}` is unchanged |
| `test-receptionist-browser.mjs` | Fixture without the three; the raw REST read as reception asks for `contract_type,notes`; the two stored-value checks compare `contract_type` and `notes` | Columns gone. The hidden-label check and the forbidden-keys pattern are unchanged |
| `test-receptionist-dossier-teaching.sql` | « the three are null » → `contract_type` null **and** the three columns do not exist | Columns gone; the refusal of a create carrying `taux_horaire` is unchanged |
| `test-unused-features-removal.sql` | « four columns kept » → `contract_type` kept, and the three present while the ledger has no 145, absent once it has | The suite also runs at 144 inside the 143 → 144 rehearsal |
| `test-premium-retirement-absence.mjs` | Three new rules over `src/` and the Edge Functions (`taux_horaire`, `salaire_mensuel`, the word `iban`); three line-precise exceptions, all in `src/lib/sentry-scrub.js` (the redaction pattern and the comment on long numbers) | Plan; the old form fails the extended guard |
| `test-online-room-reliability-upgrade.mjs`, `test-online-session-evidence-upgrade.mjs` (online) | `teachers` hashed without the three keys; **added:** the three are empty on every teacher before the hash | See the deviation above (owner decision of 2026-11-30) |
| `test-unused-features-removal-144-upgrade.mjs` | Applies only up to 144; last reset `--version 144` | See the deviation above |

## Browser walk-through (acceptance item 2, T-N1)

Run on 2026-12-02 on the rebased head, on private stack `tpf145` (ports 615xx; only the database, auth, REST and gateway containers), with the production build of the branch (`next build` with the Sentry DSN unset) and Playwright (headless Chromium, requests to any host other than the local ones refused). Synthetic data only: two staff accounts and three teacher records with generated names and `@example.invalid` addresses; the hourly rate of the legacy record is a test value.

| Step | What was done | Result |
| --- | --- | --- |
| A1, at 144 | Direction opens the edit form of a teacher record that holds an hourly rate; the tab stays open | The form loads the record (whose row still carries the three pay keys) and shows no pay field |
| B | 145 applied with `supabase migration up --local` and the T2 declaration (counts 1 / 0 / 0 and the hash), while that tab stays open | Ledger 145; the three columns are gone |
| A2, after 145 | In the same tab, the direction changes the notes and saves | « Enseignant mis à jour »; `PATCH /rest/v1/teachers` with keys `full_name, telephone, email, contract_type, certifications, niveaux_autorises, photo_url, notes` only; the notes are stored (T-N1) |
| C1 | Direction creates a teacher (contract « Employé ») | « Enseignant créé »; `POST /rest/v1/teachers` with the same eight keys; contract stored |
| C2 | Direction edits it (contract « Freelance », new phone) | « Enseignant mis à jour »; the same eight keys; both stored |
| D1 | Reception creates a teacher | The form shows « Le type de contrat est complété par la direction. » and no contract control; « Enseignant créé » through `rpc/save_receptionist_teacher_operations` with `full_name, telephone, email, certifications, niveaux_autorises, notes, photo_url`; contract left empty |
| D2 | Reception edits it (notes) | « Enseignant mis à jour » through the same command; notes stored |
| D3 | Reception opens the teacher page and the list | No « Type de contrat », no contract badge, no pay field |
| E | Direction opens the teacher page and the list | Page: « Type de contrat : Employé », no pay field. List badges: « Employé », « Freelance », and « Contrat à compléter » for the record reception created |

No form, page or list showed an hourly rate, a salary, an IBAN or a remuneration label, no request carried a pay key, and the Supabase API answered no request with an error during the run. The walk-through script and its screenshots stayed in the author's scratch folder; they are not committed.

## Review round 1 (2026-12-02)

Independent review of `392c7f71bc7bf9b71f68263488a0ed9208244881`: **CHANGES REQUIRED**, one evidence gap (I1), no finding in the code, the migration or the tests. Corrected on the new head:

- **I1** (acceptance item 2, requirement 1): the browser walk-through above, now in the pull request.
- **N1**: the branch is rebased onto `origin/main` `e48af54`; Verify runs on the new head, lint and build included (#249 changed the toolchain).
- **N3**: the restore script takes its lock with `lock_timeout` 5 s, like the migration; the 144 → 145 rehearsal (restore, then re-apply) passes on it.
- **N7**: the T-N3 consequences of a restore are repeated in this record (section « After a restore on Production (T-N3) »).
- N2, N4, N5 and N6 need no change here; N4 goes to the release brief.
- The ledger is the coordinator's copy of `docs/saas-ledger-catch-up` (`8dcf1ed`) with this round added.

## Not done by this task

The release steps T2–T7 (pre-checks, backup and D5 rehearsal, release of 145, merge and deployment, closeout), each on its own owner approval. A tab still showing the previous build's form is refused on save after 145 until it is reloaded (the rehearsal proves the refusal writes nothing).

---

# Release record (T2–T6) — 2026-12-02

**RELEASED: MIGRATION 145 APPLIED / PR #246 MERGED AND DEPLOYED / PRODUCTION VERIFIED READ-ONLY (2026-12-02); DIRECTOR-SIDE ON-SCREEN CHECK (2026-12-05).** Closeout step T7, written on 2026-12-05 by the architecture session of the next reviewed pull request (the module switches plan), under the standing rule that closeout records ride in the next pull request that goes to an independent review. **Sources:** the coordinator's [ledger](../../ai/SAAS_LEDGER.md), entries of 2026-12-02 and 2026-12-05, and GitHub (pull request, deployment, Verify runs). This session made no Production access and read no file of the private kit; every Production fact below is as the ledger states it, and nothing from the kit goes beyond what the ledger states.

## Two owner deviations from this plan

Both were the owner's own decisions, recorded by the coordinator in his words. They are stated here plainly because the plan above says otherwise.

1. **Step T3 was skipped: no backup.** On 2026-12-02 the owner asked « do we need the backup? or can we skip it ». The coordinator told him what it protects (the one hourly rate, which exists nowhere else after 145; two days of Production work since the dump of 2026-11-30, Production having no automatic backup) and what it does not (145 is one transaction that undoes itself on any failure; the dry run on Production proves the Production-only checks), and recommended keeping it. The owner answered « skip it ». Consequences:
   - no dump was taken for this release and no restore was proved;
   - **the D5 rehearsal on a restored copy did not happen** (there was no copy), although D5 = A was approved; the only rehearsals were the synthetic one in CI, a local one on a private 144 copy with synthetic data, and the dry run on Production;
   - **the latest proved full backup is the kit of 2026-11-30** (taken before migration 144);
   - the one hourly rate is not recoverable from anything later than that kit, unless the owner noted it himself; the restore script re-creates the three columns empty only;
   - the two points the re-review said could only be proved on Production data (the all-schema name scan and the exact text of the `contract_type` check) were proved by the read-only pre-check T2 and by the dry run, not by a rehearsal on a restored copy.
2. **The reception part of the T6 on-screen check was waived.** T6 asks for a check as director and of reception's « Ajouter » form. The director part was done on 2026-12-05 (below). The reception account was not checked on Production; on 2026-12-05 the owner said « skip the receptionist test ». Reception's form was covered before the release by the pull request's browser walk-through on synthetic data (review round 1, I1) and by CI.

A third difference, already recorded in the [implementation record](#deviation-from-the-approved-plan-three-test-files-outside-the-allowed-paths): three test files outside the allowed paths were edited on the owner's « Yes, all three » (2026-11-30).

## Steps

| Step | Owner's words | What happened |
| --- | --- | --- |
| T1 review | — | Round 1 at `392c7f71bc7bf9b71f68263488a0ed9208244881`: CHANGES REQUIRED (one evidence gap, I1). Re-review at `5489a2a5fe17146e998fbbbfcb25d36b1d19bd77`: READY FOR FINAL REVIEW, no blocking or important finding. Verify 46877726051 green on that head |
| T2 pre-checks | « Approve pre-checks » | 2026-12-02, 19:40:55–19:41:00 UTC: five read-only queries built from the reviewed file (SHA-256 `9ba1b45a…`). Value counts 1 / 0 / 0, equal to D1; the T-N2 hash taken; ledger 144; no dependency, default, index, constraint, trigger column list or column grant on the three columns; 6 policies, 5 triggers; column shapes and the `contract_type` check as the migration requires; name scan empty apart from the three columns; 15 columns; 10 teachers (9 active). No name, id or value selected |
| T3 backup | « skip it » | **Not run** (deviation 1) |
| T4 export | — | Not applicable (D1 = A) |
| T5 preparation | — | Wrapper files built in the private kit from the reviewed file; the wrapper body differs from it only by the lines `begin;` and `commit;` (review note N4). Local proof on a private 144 copy with synthetic data: wrong hash, wrong count and second run refused; dry run `DRYRUN_OK` leaving 144 and fifteen columns; real run committed. The pull request was closed and reopened at the same head to run Verify 46978124940 on its merge with `main` `b274cc5`: green |
| T5 release | « Approve 145 + merge » (T3's absence restated to him first) | 2026-12-02: fresh read-only re-check 22:12:31–34 UTC (counts 1 / 0 / 0, hash equal to the declaration, ledger 144); dry run 22:12:37–40 UTC, `DRYRUN_OK` (transaction 1283 ms), ledger and columns unchanged; **one real run, committed between 22:12:51 and 22:12:52 UTC** (transaction 409 ms), no retry |
| T5 post-checks | — | 22:12:57–59 UTC, read-only, all pass: ledger 001–145 complete with row 145 `teacher_pay_fields_removal`; twelve `teachers` columns; name scan empty; `contract_type` check unchanged; no column grant; privileges, policies, triggers, the 10 teachers, their kept columns, their row versions and the activity log equal to T2; anonymous privileges unchanged. The coordinator's own read-only check agreed (ceiling 145, 145 rows, twelve columns, no pay column) |
| T6 merge | same approval | Squash merge of the reviewed head as `6c4cb471cd057f6cce88740ee27197d3c953cbf6` at 22:13:50 UTC; GitHub `Production` deployment `8239978499` `success` at 22:15:20 UTC; Verify 46982802425 on `6c4cb47` green |
| T6 on-screen check | « can you test that by yourself », « Yes, save one »; then « skip the receptionist test » | 2026-12-05, by the coordinator in the owner's open director session on the Production application: teacher list, « Ajouter » form, one teacher's page and its edit form show no pay field or wording, contract type present, no console error; one test teacher record saved with no field changed (« Enseignant mis à jour »), the only write. Reception part waived (deviation 2) |
| T7 closeout | — | This record, with [CURRENT_STATE](../../ai/CURRENT_STATE.md#removing-the-teacher-pay-fields-tpf-r1--released-2026-12-02-migration-145), [SECURITY_RULES](../../ai/SECURITY_RULES.md#sensitive-data-and-privileged-code), [FEATURE_INDEX](../FEATURE_INDEX.md), the [plans index](README.md), [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md#saas-work-queue--decisions-2026-11-28) and the ledger |

## Notes carried from the re-review

- Whitespace-only IBANs were dropped without a declaration, as the plan defines a value (note 3).
- The help guide carries version 2.9 dated 30 novembre 2026 (note 4, cosmetic).
- Test gaps the reviewer named and that remain: the browser walk-through is not repeatable in CI; the restore script's `lock_timeout` path is not exercised.

## State after the release

- Production ledger 001–145; no migration is unreleased. `teachers` has twelve columns. The capability `view_teacher_compensation` is unchanged.
- The restore script `scripts/rollback/145_teacher_pay_fields_restore.sql` was not run. If it ever is, the consequences in « After a restore on Production (T-N3) » apply.
- Retention (D2 = A) now concerns the kit of 2026-11-30 and older dumps, which still hold the three columns; no new private copy was created by this release.
- **Not moved to `completed/`:** the plan's closeout section asks for it. It is left in place by this documents-only pull request because three test scripts (`scripts/test-teacher-pay-fields-145-upgrade.mjs`, `scripts/test-teacher-pay-fields-removal.sql`, `scripts/test-premium-retirement-absence.mjs`) name the plan by file name in their comments, as happened for the Premium retirement plan; moving it belongs to a pull request that may edit scripts.
