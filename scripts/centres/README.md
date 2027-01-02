# Centre release tools (`centres status`, `centres update`)

Tools of plan [NCS-r3](../../docs/architecture/plans/new-centre-scripts.md), pull request 2, under
[ADR-025](../../docs/architecture/decisions/ADR-025-one-project-per-centre-and-fleet-releases.md): one
Supabase project and one hosting project per centre, every centre at the same migration ceiling, one
release reaching every centre, database first. `centres new` and `centres repair` come with pull request 3.

One hosted run so far: the owner's `status.mjs baseline --centre home` of 2026-12-26 (gate G2), which stopped
at its first database read with the transport of the time (see « Not proven on a hosted project » below). The
hosted transports are built from the suppliers' documentation and tested with recorded answers, and the reads
also as the platform's read-only role on a private local stack.

## Files

| File | What it is |
| --- | --- |
| `status.mjs` | `centres status`: a read-only report on every centre; `baseline` writes a centre's first state record; `digests` writes the nine digests of a local clean build |
| `update.mjs` | `centres update`: `check` (U0–U1), `rehearse` (U3), `apply` (U0–U6), `verify` (U7), `after-merge` (U8), `function` (U9), `source` (the function's reviewed source, for the approval) |
| `make-wrapper.mjs` | The wrapper generator: from one reviewed migration, one pair of files (dry run, apply) with the centre key left as `{{CENTRE_KEY}}`, as WORKFLOWS « Guarded release wrapper » describes |
| `digests/01_schemas.sql` … `09_default_acl.sql` | The nine read-only catalogue digests of the application schemas |
| `lib/register.mjs`, `lib/state.mjs` | The register and the state records, both in the private folder |
| `lib/target.mjs` | The target guard: local and hosted names, the local stack guard, the pinned CLI, the token's reach, the mark, the typed key |
| `lib/transport.mjs` | The database, platform, hosting (reads only) and web transports |
| `lib/platform-request.mjs` | The one HTTPS request of a hosted database read or write, sent once from a child process (the token in its environment only) |
| `lib/known-differences.mjs` | The one reviewed, named difference from a clean build (the three storage TRUNCATE guards of migration 077 on the home centre), used by every comparison and rendered into the wrapper |
| `schema/*.json` | The forms of the register and of a state record, and a synthetic example register |
| `releases/<v>_precheck.sql`, `releases/<v>_probes.sql` | A release's read-only data pre-check (named in the approval; counts and yes/no values only, one JSON line `{"ok", "counts"}`) and its post-check probes (given to `make-wrapper.mjs` with `--probes`). 151: plan CRF-r2, P1–P8. 152: plan GCI-r1, K1–K4 (ceiling 151; `groups_categorie_check` as 001 wrote it and the four new names absent; groups per category, none outside the six words; age bands, information) and probes (the rule gone; the two functions owner-run, pinned, executable by no client role; the two triggers as written; no group or band row written; nothing for the anonymous role). 153: plan GCI-r1 PR 2, V1–V9 (ceiling 152 and no ledger row 153; `queue_role_invitation` as 135 wrote it and the four new names absent; V3, the database's own role may delete from `auth.users` and no Auth table refuses the deletion — the `ok` value needs these three; V4–V9 are counts for information: invitation lines by role and state, waiting accounts, accounts without a profile and whether a row refers to them, profile addresses that differ, waiting family links) and probes (the five functions owner-run and pinned, the invitation command's new body, the three commands executable by `authenticated` only and the helper by no client role; nothing for `anon`, `service_role` or PUBLIC; no invitation, profile or journal row written by the release) |

## The private folder

The register, the state records, the approvals, the digests files, the wrapper pairs and the backup folders
live in a folder **outside any git checkout**, readable by its owner only (files `600`, folders `700`). The
scripts refuse a register, an approval or a digests file inside a git checkout or readable by others. No file
in the repository names a real centre, a project reference, an address or a key; the example register uses
synthetic values.

- `CENTRES_REGISTER`: the register file (form: `schema/register.schema.json`; example:
  `schema/register.example.json`). A centre is named by its key; its `supabase_ref` is a hosted project
  reference (20 lower-case letters) or `local:<stack>` for a private local stack. The two forms never
  overlap: a local name never reaches a hosted project and a reference never reaches a local stack.
- `CENTRES_STATE_DIR`: one `<key>.state.json` per centre (form: `schema/state.schema.json`): the ledger's
  rows by fingerprint, the nine digests, the scheduled jobs, the function's version, the Auth templates'
  fingerprint, the hosting settings' names. Never a value, never a token. `rehearsals/` holds the U3 records,
  one per wrapper pair (by its SHA-256).

## Credentials, per command

Review note 3 of the plan. Each token is created for the run, given an expiry and revoked after it.

| Command | Supabase | Hosting | Other |
| --- | --- | --- | --- |
| `centres status` | `SUPABASE_ACCESS_TOKEN`, required and read: one token limited to the projects of the centres given (all `live` and `setup` centres when none is named). Refused if it reaches any other project. Permissions, all **Read only**: Projects (account-wide), Database, Edge Functions, Auth config | `CENTRES_HOSTING_TOKEN_<KEY>`, required and read: one token per centre, limited to that centre's hosting project. Refused if it reaches another project | None |
| `centres update check`, `apply`, `verify` | `SUPABASE_ACCESS_TOKEN`, required and read: the same token, limited to the projects of **the centres named in the approval**. Refused with « the token reaches a project that is not one of the centres named in the approval ». Permissions: as `status`; `apply` also **Database: Read and write** (the wrapper) | `CENTRES_HOSTING_TOKEN_<KEY>`, required and read: U0 and U7 run the whole check of `status` on each centre, hosting settings, deployments and branch rule included; without it the command stops (`token-missing`) | — |
| `centres update after-merge` | `SUPABASE_ACCESS_TOKEN`, required and read: as `verify`. Permissions: as `status` | `CENTRES_HOSTING_TOKEN_<KEY>`, required and read: the production deployment of the merged commit, and the checks of `status` | — |
| `centres update function` | `SUPABASE_ACCESS_TOKEN`, required and read: as `check`; the deployment itself goes through the pinned CLI with the same token. Permissions: as `status`, plus **Edge Functions: Read and write** (see the CLI's token check below) | `CENTRES_HOSTING_TOKEN_<KEY>`, required, not read: each centre's transports are built with it (`token-missing` without it), and U9 sends no hosting request | — |
| `centres update rehearse` | None: a private local stack only | None | — |
| `centres new` | `SUPABASE_ACCESS_TOKEN`, required and read: one token limited to **the new centre's project only**; every platform write checks first that it reaches no other project (`token-reach`). Permissions: Projects (account-wide) Read only; **Read and write** on Database, Edge Functions, Edge function secrets, Auth config, Data API config and Project settings (Supabase's table puts the Auth settings' update under Auth config and Project settings) | `CENTRES_HOSTING_TOKEN_<KEY>`, required and read: limited to the new centre's hosting project; N8 checks its settings, N10 and N11 read its technical and own addresses, the seal records its setting names; without it the steps stop (`token-missing`) | After N7 the owner enters the function's e-mail key and sending address; the scripts never see them |
| `centres repair` | `SUPABASE_ACCESS_TOKEN`, required and read: limited to the repaired centre's project only, checked before the Auth and API settings, the function and its secret (`token-reach`). Permissions: as `centres new` | `CENTRES_HOSTING_TOKEN_<KEY>`, required, not read: the centre's transports are built with it (`token-missing` without it), and the repair sends no hosting request | — |

A centre on a local stack needs no token at all. The list above is also in the code
(`COMMAND_CREDENTIALS` in `status.mjs`), and `test-centres-tools` fails if this table and that list differ.

Supabase's scoped tokens: `supabase.com/docs/guides/platform/personal-access-tokens` (read 2026-12-23 and
2026-12-26) says an access token can be limited to chosen projects and permissions, and that tokens created
with a scope start with `sbp_fc`; it does not say on which plans, nor how mature the feature is. The
permissions above are taken from that page's table (read 2026-12-26): « Read only query » and « Run a query »
are listed under Database, Read only; « Run a query » also under Read and write. Only the `status` set has met
a hosted project (2026-12-26: its project list passed; nothing after it was reached). Which permission the
general query form needs for a write is not proven: give Database Read and write to the commands that write. If the platform or a command of the pinned CLI refuses such a token, that is stop condition 7
or 8 of the plan: stop and report, never use a wider token. The hosting offers a project scope and no
read-only token (`vercel.com/docs/accounts/access-tokens`, read 2026-12-23): the limit to reads is the
scripts' own, and a test fails if the hosting transport sends anything but `GET`.

The Supabase CLI must be version `2.121.0` (risk 8). Since 2026-12-26 it carries only the function's
deployment (U9, N7, repair); the database reads and writes go straight to Supabase's query interface (see
« The hosted database transport » below). The CLI's deployment names the project reference explicitly; the
CLI refuses on the computer any token that does not match `^sbp_(oauth_|v0_)?[a-f0-9]{40}$` (its source at
tag v2.121.0, `apps/cli/src/auth/access-token.ts:6`, checked before any request of `functions deploy`). Since
2026-12-27 the tools check the same pattern themselves before the first write of U9, N7 and `centres repair`
(`deploy-token-form`; the token is never shown): a scoped token starts with `sbp_fc` and Supabase does not
document its length, so whether it passes is unproven. A refusal there is stop condition 8: deploying the
function another way is the owner's decision (plan record of 2026-12-27, « The function's deployment »).
With Docker running, the pinned CLI bundles the function locally and uploads the bundle; without Docker it
falls back to Supabase's server-side bundling.

## The hosted database transport

Plan record « Implementation record — hosted database transport » (2026-12-26). A hosted project is reached
over HTTPS, one request per file, sent once by a child process (`lib/platform-request.mjs`):

| Use | Request | Runs as |
| --- | --- | --- |
| Every read (`status`, `update`, `new`, `repair`, the proof's snapshot) | `POST /v1/projects/{ref}/database/query/read-only`, body `{"query": <file>}` | `supabase_read_only_user` (« Run a sql query as supabase_read_only_user », Supabase's API description): reads every table through `pg_read_all_data`, bypasses row security, starts every transaction read-only |
| The proof's facts (decrypts two vault entries) | `POST /v1/projects/{ref}/database/query`, body `{"query": <file>, "read_only": true}` | not documented; the file's own `set transaction read only;` stays. Since 2026-12-27 the role is read and printed, and the facts read, before any write of N7, `centres repair` and the proof (`facts-unreadable` otherwise, nothing written) |
| Every write (wrappers, step files, the proof's two cancelled transactions: the learner, group, payment and booking; since 152, a group with the centre's own age band as its category) | `POST /v1/projects/{ref}/database/query`, body `{"query": <file>}` — the request of the pinned CLI's `db query --linked` | `postgres`, as in the releases since 117 |

- Each read file starts with `set transaction read only;` (refused otherwise, before anything is sent).
- Before its first read, each hosted transport proves the role: `supabase_read_only_user`, bypassing row
  security, member of `pg_read_all_data`, starting read-only, the read in one read-only transaction. A
  read-all role without the bypass reads a centre without mark, account or job **and no error** (shown on a
  local stack), so any other answer stops the command (`read-role`).
- An answer other than 201 with a list of rows, or an empty list, stops the read. A write succeeds only on
  201 with a list of rows: any other status, a 201 holding an error or anything but rows, or a lost answer is
  a failure, never a success. A refusal names its cause:
  key refused (401), permission missing (403), not found (404), rate limited (429), server error (5xx), a
  database error's SQLSTATE (with its first line only for classes whose messages hold names, never values),
  an unreadable answer, or no complete answer. It never quotes a token or an answer body.
- A write whose answer is lost after sending (timeout, connection cut, interrupted answer) is reported as
  « the outcome is unknown » and is never sent again; the command reads the centre's state and stops.
- The interface returns values typed (a boolean, a number, a json column as an object, null). A read gives
  them as psql prints them, except a boolean, which reads « true »/« false » where psql prints « t »/« f »:
  every true/false answer is compared through `isTrue` (`steps/database.mjs`), which takes both.
- No request follows a redirect (the request process and the vault write alike).

Local stacks: `HILLS_LOCAL_STACK` names this session's stacks (one, or several separated by commas), and
`CENTRES_LOCAL_ROOTS` lists the folders (separated by `:`) whose `supabase/config.toml` carries their
`project_id`; each stack then goes through the [local stack guard](../../docs/ai/WORKFLOWS.md#local-stack-guard-follow-ups-142).

## `centres status`

```bash
node scripts/centres/status.mjs --reference-file <private>/pre.json
```

```bash
node scripts/centres/status.mjs baseline --centre <key> --reference-file <private>/pre.json
```

```bash
node scripts/centres/status.mjs digests --target local:<stack> --out <private>/pre.json
```

Per centre it reads: the mark (migration 150: the centre's key and state); the ledger, by version and name
against the repository and by fingerprint against the state record; for a `live` centre, its online add-on
against its register line's `online` (plan CRF-r2): at any ceiling, its two online programmes are both
offered (`programmes.active`) when the line says `online` and both retired otherwise; once its ledger holds
151, also the `available` value of the « online » switch (a centre in set-up is not compared: its
programmes stay offered until N4); the nine digests against a clean build
(a private local stack at the same ceiling, or a digests file taken from one); the scheduled jobs; for a
hosted centre, the receipt function's version and JWT setting and the Auth templates' fingerprint (platform
reads), the hosting's setting names and environments, preview deployments and branch rule (hosting reads,
client and demonstration centres), and the public address (`/login` and its security headers, a protected
page redirecting to `/login`, the CRM schedulers answering « skipped, module off » outside the home centre).
It writes nothing in any centre. Exit 0: no drift; 4: drift, reported line by line; 3: refused before
reading.

### The known difference (2026-12-27)

Two decisions of 2026-12-27 (OWNER_DECISIONS, item 4 and its follow-up). First, asked by the coordinator to
accept exactly these three rules as a known difference on the home centre and still stop for anything else,
the owner answered « Yes, start it ». Then, asked « Accept the three storage rules on new centres too, and
start that fix? », the owner answered « Yes, start it ». Migration 077 creates `receptionist_no_truncate` on
every table of `public` and `storage` on which `authenticated` holds TRUNCATE. Whether a platform grants that
on storage depends on the platform: the hosted platform did when the home centre received 077, the
operator's local image of 2026-12-27 grants it on none (a clean build has no trigger on `storage`), Verify's
fresh stack of the same day grants it on three tables, and there 077 creates the three in the clean build. A
centre built on a granting platform therefore holds the three from 077 on, whatever its kind. Against a
clean build that holds them, such a centre simply equals it (no `KNOWN` line).
`lib/known-differences.mjs` holds the one rule, and every comparison with a clean build takes it from there:

- accepted for a centre of any kind the register knows (`home`, `demo`, `client`; a missing or unknown kind
  is refused), and only whole: the trigger digest holds exactly the three entries `storage.buckets`,
  `storage.buckets_analytics` and `storage.objects` . `receptionist_no_truncate`, each
  `BEFORE TRUNCATE … FOR EACH STATEMENT EXECUTE FUNCTION role_security.block_receptionist_truncate()`,
  enabled, and the rest of that digest equals the clean build; a centre without them equals the clean build;
- reported on its own line (`KNOWN <key>: …`), never silently: `status`, `baseline`, `centres update` U0,
  U4 and U7, the build of `centres new` (at the ceiling and at a resumption), its catch-up and its proof;
- anything else stays a difference, on every kind: another trigger, a fourth table, one of the three
  disabled or altered, only one or two of them, a difference in another digest;
- a release keeps the form a centre had before it: the wrapper records it in R2_PRE_DIGEST and R2_POST_DIGEST
  refuses another; `centres update` compares the same way before and after the apply, and `centres new`'s
  catch-up refuses a form after that is not the form before;
- in a build, the three appear only from 077: a build stopped before 077 is compared without them on both
  sides, one stopped after 077 takes the rule;
- after a state record exists (baseline, seal, update), it holds the digest as read: losing, disabling or
  changing one of the three is a drift against the record, on every kind;
- a table of `public` or `storage` on which `authenticated` holds TRUNCATE with no enabled guard is a drift
  (« authenticated holds TRUNCATE on … »), on every centre.

The rule accepts these three tables only. A hosted platform that granted TRUNCATE on another storage table
would get a fourth guard from 077, and every comparison would then stop: that case is reported, never
accepted by widening the rule.

The trigger digest prints its entries since 2026-12-27 (count, MD5 and identities unchanged): a digests file
taken earlier still serves `status`, `baseline`, the wrapper and the build; only the completion of an apply
that stopped before its state record, on a centre holding the three, needs a pre-image file taken since
(`reference-entries` otherwise).

### What the nine digests cover

Application schemas only (every schema but `pg_*` and the platform's own; the same list in all nine files),
members of an extension left out. Each file's first statement makes the transaction read-only, the second
fixes the search path (`pg_catalog, pg_temp`) for the transaction, so that names never depend on the
session's path; each prints the path it ran under and a digest read under another path is refused. The
wrapper sets the same path around its embedded queries and puts the transaction's own back afterwards.

| Digest | Covers |
| --- | --- |
| `schemas` | Owner, privileges, publications of the whole schema; each type (enum labels in order; domain base type, not-null, default, collation; composite attributes; range subtype, collation, operator class, functions) |
| `functions` | Full arguments with modes and defaults, result, body (source, SQL-standard body, object file), owner, privileges, security mode, settings, volatility, parallel safety, leak-proofness, strictness, cost, rows, support function, language, kind; an aggregate's functions, state type and initial values |
| `relations` | Kind, owner, privileges, row security on and forced, persistence, options (`security_invoker`, `security_barrier`, `check_option`, storage parameters), replica identity, parents, partition key and bound, publications holding it (column list, row filter), view definition, a sequence's type, start, increment, bounds, cache, cycle and owning column (not its current value), a foreign table's server and options |
| `columns` | Type, not-null, default or generation expression, privileges, identity, generation, collation, column options |
| `constraints` | Kind, full definition (actions, `NO INHERIT`), validated, deferrable, initially deferred |
| `indexes` | Full definition (method, columns, expressions, predicate, storage options), valid, replica identity |
| `policies` | Command, permissive, roles, both expressions; on application tables and on `storage` tables |
| `triggers` | Definition and enabled state (also application triggers on platform tables); rules other than a view's own select rule; event triggers whose function is the application's |
| `default_acl` | Default privileges, global or for an application schema |

**Not covered:** extensions and their versions (the platform's, and they differ between a local and a hosted
build); publication definitions themselves (only which application tables and schemas they hold); roles,
role memberships and settings at role or database level (cluster-wide, the platform's); operators, casts,
collations, text-search configurations, foreign servers, statistics objects and comments; sequence current
values and table data. The scheduled jobs are compared separately (names and active state).

## `centres update`

One approval file (in the private folder) names the release (`<version>_<name>`), the migration's MD5, the
wrapper pair (its folder and SHA-256), the clean builds before and after (two digests files), the release's
read-only data pre-check (or none; its first statement is `set transaction read only;`), the window,
**every `live` centre** by key, the backup (`export`: one folder; `full`: one folder per centre holding real
data; `max_age_hours`: how old a backup may be), the centres already upgraded when continuing after a
failure (`upgraded`, or none) and the function to redeploy with its reviewed source (or none). The script
refuses a centre that is not named, a `live` centre left out, a migration or wrapper that is not the
approved file, and anything outside the window for `apply` and `function`.

| Step | Command | What it does |
| --- | --- | --- |
| U0–U1 | `check` | Every centre against the clean build before and its state record (drift stops: exit 4); the pre-check on every centre (`{"ok": …, "counts": {…}}`; one `false` stops: exit 4). Changes nothing |
| U2 | (in `apply`) | The backup folders: each has a `SHA256SUMS` that its files match, and the operator's signed-off record `BACKUP.json` beside it (below). Taking the dumps is the release kit's work ([`scripts/release-kit`](../release-kit/README.md)), before the run; the kit's files are not changed |
| U3 | `rehearse --stack local:<s>` | On a private local stack that is not a centre, at the clean build, with a mark live and a key: dry run (`DRYRUN_OK`), apply, the clean build after, a second apply refused by the ledger guard. Writes the rehearsal record of this wrapper pair |
| U4–U6 | `apply` | U0–U2 again, then the rehearsal record, then per centre in order (demonstration, the home centre, clients in register order): the mark through the centre's own reference; the dry run; the typed key; the apply; the clean build after; the state record. **Stops at the first failure** (exit 5) and says which centres are upgraded, how the failed one stands and which were not touched |
| U7 | `verify` | Every centre at the new ceiling, equal to the clean build after and to its state record |
| U8 | `after-merge --commit <sha>` | Per centre: the production deployment is Ready on the merged commit, and the anonymous checks pass. Reads only |
| U9 | `function` | First, before any platform request: the checkout holds exactly the function's reviewed source (below). Then per centre in the same order: the register line `live`, the mark (key, `live`), the token's reach, the version read, the mark again immediately before, the typed key; then the deployment (`--no-verify-jwt`) and the version read back. A mismatch before the call sends no platform request; a failure is reported with the version the centre runs |

No option skips the handshake, a dry run, a target check or the typed key; the operator types each centre's
key before each write. Drift is never corrected by hand: `status` reports it and `update` refuses to start.

### After a failure at U4–U6: two routes, each with its own approval

The failed centre is unchanged, the centres before it are upgraded, the centres after it untouched; the
merge waits. The owner chooses:

- **Correct and continue.** The cause is corrected (a data row, a setting; never the migration). A new
  approval names, in `upgraded`, the centres already upgraded, with the **same migration** (same MD5). For
  each of these, `check` and `apply` prove, read-only, that it is at the new ceiling, that its ledger row
  holds the approved text, that its nine digests equal the clean build after, that the mark is unchanged
  and that its state record was written by this release and agrees; it is then skipped and nothing is sent
  to it (no pre-check, no backup, no dry run, no state record). Every other centre must be at the previous
  ceiling, as in a first run. A centre named as upgraded that is not, an upgraded centre left out, or any
  other difference stops at U0. If an upgraded centre received another text of the migration, continuing
  is refused (`continue-text-differs`).
- **Restore.** If the migration itself must change, or a centre received another text, the upgraded
  centres are put back with the release's prepared restore script (a database write like the apply:
  handshake, dry run, then real), and the corrected release is a new migration with its own approval.

### An apply stopped between its commit and its state record

If `apply` stops after a centre's apply has committed but before the line « state record written » (a
lost connection, the terminal closed, the machine stopped), that centre holds the release while its state
record is still the one before. A first run then reports it as drift (`ahead`), and nothing must be done to
the centre by hand: **do not** run the wrapper again, edit or delete its state record, or take a new baseline.

1. Run `status` (read-only) and note which centres are at the new ceiling.
2. Ask the owner for a « correct and continue » approval that names, in `upgraded`, every centre at the new
   ceiling, the stopped one included, with the same migration (same MD5).
3. `check` proves the stopped centre read-only: its ledger row holds the approved text in one part, its
   nine digests equal the clean build after, its mark is unchanged and every other check of the centre
   passes; and its state record is **exactly** the one before this release (the previous ceiling, the
   digests of the clean build before, every other field equal to what is read now). It reports « its apply
   stopped before the state record » and writes nothing.
4. `apply` repeats that proof, skips the centre (nothing is sent to it), writes the state record the
   stopped apply would have written (keeping the function, Auth and hosting fields) and goes on with the
   centres still at the previous ceiling. `verify` (U7) then passes.
5. If the stop came on the last centre of the order, or the fleet has one centre, the approval names every
   centre in `upgraded`. `apply` then sends nothing to any centre, needs no backup or rehearsal (it says
   « U2–U3 not needed »), writes the proven record(s), and ends with « nothing applied; … state record(s)
   completed », pointing to `verify`. With no record to complete, such an approval is refused as before
   (`approval-upgraded`, « nothing to apply »).

Any other case stays refused at U0: no state record, a record of another release or ceiling, a record that
differs in any field, a digest that differs from the clean build after, a mark that changed, or another text
of the migration (`continue-text-differs`, the restore route). Tested in L10 and L11 of `test-centres-update-local`.

### Backup records

Each backup folder holds, beside `SHA256SUMS`, a `BACKUP.json` written and signed off by the operator:
`kind` (`full` or `export`), `centre` and `supabase_ref` (the centre's key and reference; `null` for an
export), `ceiling` (the ledger ceiling it was taken at: the previous ceiling of the release), `taken_at`,
`restore_proved` (`at` and `how`, for a full dump: the restore proof of the release kit, after the dump;
`null` for an export), `sums_sha256` (the SHA-256 of the `SHA256SUMS` it vouches for) and `signed_off_by`.
U2 refuses a folder without it, a record for another centre or project, another `SHA256SUMS`, a date in the
future or older than `max_age_hours`, a full dump whose restore is not recorded as proved after it was
taken, and one folder named for two centres.

### The function's reviewed source

```bash
node scripts/centres/update.mjs source --slug sendReceiptEmail
```

prints the commit and the fingerprint (`source_sha256`) for the approval's `function`, after checking that
the checkout is clean there. The fingerprint covers everything the deployment takes in: every file of
`supabase/functions/<slug>/` on disk, the files of `supabase/functions` it imports by a relative path
(followed through), an import map or Deno file of `supabase/functions`, and the function's section of
`supabase/config.toml`. `function` refuses before any platform request if a file there is changed,
untracked or ignored, if the fingerprint differs, or if the approved commit does not hold that source.

`centres repair` redeploys the same function, so its approval names it the same way (deviation 13 of pull
request 3): the operator runs the command above on the reviewed commit and copies the printed `slug`,
`commit` and `source_sha256` into the repair approval's `function`, next to `centre` (the key, `live`) and
`reason`. For a hosted centre the repair checks the checkout against those approved values before any
platform request, with the same refusals; an approval without them is refused (`approval-form`). A local
stack has no function to deploy: its repair writes the two vault entries only.

## The wrapper generator

```bash
node scripts/centres/make-wrapper.mjs --migration supabase/migrations/<v>_<name>.sql --pre <private>/pre.json --post <private>/post.json --out <private>/wrapper --probes <private>/probes.sql
```

The pair holds: `begin`, `lock_timeout` 5 s, a `statement_timeout`; the handshake (`R2_PRE_MARK`); the
preconditions (`R2_PRE_LEDGER`, `R2_PRE_LEDGER_ROWS`, `R2_PRE_LEDGER_MD5`, `R2_PRE_ABSENT`, nine
`R2_PRE_DIGEST`); the migration body verbatim without its own `begin`/`commit`; the ledger row
(`statements = array[<file text>]`, `created_by` copied from the previous row where the ledger has that
column); the postconditions (`R2_POST_LEDGER`, `R2_POST_MD5`, `R2_POST_CREATED_BY`, `R2_POST_MARK`, nine
`R2_POST_DIGEST`); the release's probes; then `raise exception 'DRYRUN_OK …'` and `rollback` (dry run) or
`commit` (apply). The key is the only difference between two centres' files.

## Set-up notes for a new centre

Three facts found while a new centre was set up (checked in the code on 2027-01-02). They describe the
application and the tools as they are; they add no step to, and remove none from, the procedures above.

- **The centre's address on its receipts.** No code and no release: the director types it in
  Paramètres › « Reçus », in « Ligne 1 sous le logo » and « Ligne 2 sous le logo ». Each line holds up to
  80 characters (the form stops there, and the database refuses longer: `finance_security.receipt_line_ok`,
  migration 148). Only the characters the receipt PDF can print are accepted (Latin letters with their
  accents, digits, ordinary punctuation; no Arabic script). Both lines are printed under the logo of every
  receipt, reprints and e-mailed receipts included (`src/lib/receiptTemplate.mjs` and its copy in
  `supabase/functions/sendReceiptEmail/`).
- **A centre run on the operator's own computer, with its database on another port.** The application's
  security policy (the browser's list of addresses the page may reach) names the local database's port
  54321 in one place: [`next.config.mjs`](../../next.config.mjs) line 8, the four addresses
  `http://127.0.0.1:54321`, `ws://127.0.0.1:54321`, `http://localhost:54321` and `ws://localhost:54321`
  (the lesson room's policy is built from the same list). A private stack whose API answers on another port
  (its `supabase/config.toml`, `[api] port`) needs that port in those four addresses, as a local change that
  is never committed, then a new `npm run build` before `npm start`, or a restart of `npm run dev` (the
  policy is read from that file when the application is built or started). Without it the browser refuses
  every request to the database. Nothing else in
  `src/` names the port; the application reads the database's address from `NEXT_PUBLIC_SUPABASE_URL`.
- **`centres new` needs a live centre with a state record.** Before any step it works out the fleet's
  ceiling (`fleetCeiling` in `new.mjs`): the register must hold at least one centre in the state `live`
  (refusal `fleet-empty`), every live centre must have a state record in the private state folder
  (`fleet-state-missing`), they must all name one ceiling (`fleet-ceiling-split`), and that ceiling must be
  the last migration of the checkout it runs from (`repo-ceiling`). The first state record of a centre is
  written by `node scripts/centres/status.mjs baseline --centre <key>` (« `centres status` » above).

## Tests

```bash
node scripts/test-centres-tools.mjs
```

No database, no network: the register, state records, target guard, transports (recorded shapes, hosting
reads only), the wrapper for migration 150 against WORKFLOWS statement by statement, the digest files, the
option lists, and a scan for references, addresses, keys and names. `npm run test:centres-tools` also runs
`scripts/test-centres-transport.mjs`: the hosted database transport against recorded answers (success,
several statements, 401, 403, 404, 429, 5xx, database errors, a non-JSON body, an empty result, an interrupted
connection, a lost answer, the role proof, `runSecretSql`), and a read can leave only through the read-only
form; typed answers (`centres new check` on them), no redirect, the deploy token's form. It also runs
`scripts/test-centres-known.mjs`: the known difference (the rule, status, update's forms, the wrapper).

```bash
CENTRES_TEST_START_STACKS=ncsro HILLS_LOCAL_STACK=ncsro npm run test:centres-read-role-local
```

One database-only stack of its own (ports 258xx), started and removed (or given with `CENTRES_TEST_ROOTS`).
Every read of the tools through the hosted read path, run as `supabase_read_only_user`, equals the read as
`postgres` (the nine digests, the mark, the ledger, the jobs and the rest), also under an empty search path;
the proof's facts are refused loudly by that role and equal through the vault form; a role that would hide
rows is stopped before any read; typed answers backed by the stack give the same decisions (R5); the three
guards created as 077 does are recognised on home, client and demo (refused for an unknown kind), and the wrapper's digest blocks refuse a release that
drops, disables or adds them (R6). About half a minute.

```bash
CENTRES_TEST_ROOTS=<a>:<b>:<c> HILLS_LOCAL_STACK=<a id>,<b id>,<c id> node scripts/test-centres-update-local.mjs
```

Or let the test start its own three stacks and remove them at the end (as Verify does, at the end of the
`sql-and-concurrency` shard):

```bash
CENTRES_TEST_START_STACKS=ncsci HILLS_LOCAL_STACK=ncscia,ncscib,ncscic npm run test:centres-update-local
```

Three private database-only stacks, each in its own folder with its own `project_id` and ports (the started
ones use 253xx, 254xx and 255xx). The test resets them several times through the local stack guard, adds a
synthetic next migration (151 while the ceiling is 150) in a scratch copy of the repository, and runs:
digests equal and different, the rehearsal, a fleet without state records (drift, never a pass), the
refusals, a centre changed by hand, a pre-check failure, an apply failure at the second centre, a clean run
and a second apply, the U9 target checks with a recorded platform, and status with recorded hosting and web
answers. About three minutes with stacks given, four when it starts them.

A centre with no state record is reported as drift (« its ledger rows' text, jobs and settings were NOT
compared »), never as a pass, and `centres update` refuses to start; take its `baseline` first.

## Not proven on a hosted project

What the second hosted run proved (2026-12-27 13:20Z, the owner's `status.mjs baseline --centre home` with
the transport of #275 and the same limited token): the read-only form, its role proof and the text answers
work on the hosted project. Read and equal: the mark, the ledger 001–150, eight of the nine digests, the
function's version (22), the 30 hosting setting names and the anonymous web checks. One difference, exit 3,
no state record written: « digest triggers differs from the clean build: 181 vs 178; 3 added
(storage.buckets.receptionist_no_truncate, storage.buckets_analytics.receptionist_no_truncate,
storage.objects.receptionist_no_truncate), 0 removed », the known difference above. The next run should
report it on its own line; whether `authenticated` holds TRUNCATE on another storage table there (a new drift
line, never accepted) is not known.

What the first hosted run proved (2026-12-26, `status.mjs baseline --centre home`, token limited to the one
project, Read only on Projects (account-wide), Database, Edge Functions and Auth config): the token's reach
check (`GET /v1/projects` listed exactly that project). Its first database read, through the pinned CLI's
`supabase db query --linked`, stopped with `read-failed` and no cause; nothing was written and nothing after
it was reached. The cause is not proven. Two candidates were found in the CLI's source without contacting any
project: its token-format check (scoped tokens start with `sbp_fc`), and a missing permission. The transport
now in place no longer uses the CLI for the database and names the cause of any refusal.

Still not proven:

- The general form with `read_only: true` (the proof's facts: which role, and whether it may decrypt the
  vault; the tools now read and print the role before any write) and the general form for writes with a
  scoped token: never used with such a token. With a full-access token, the same request is the one every
  release since 117 sent through the CLI.
- Typed answers other than text on a hosted project: the reads `status` makes all return text; the true/false
  and count reads of `centres new` and the release pre-checks take both forms (tested on recorded and
  stack-backed answers only).
- The limits of one request. Size: none documented; the largest request is the build file of migration 139
  (about 476 kB of JSON). Time: each file sets its own statement timeout (wrapper 60 s, build file 300 s) and
  the tools wait 600 s, but Supabase's timeouts page caps « Dashboard and Client queries » at 60 s; whether
  that cap applies here is not documented. A cut answer is reported as « the outcome is unknown ».
- The platform paths and answers (`/v1/projects/{ref}/functions/{slug}`, `/v1/projects/{ref}/config/auth`)
  and the hosting paths (`/v9/projects`, `/v10/projects/{name}/env`, `/v6/deployments`), taken from the
  suppliers' documentation.
- Scoped Supabase tokens with the pinned CLI's `functions deploy`: the tools refuse a token that does not
  match the CLI's pattern before any write; whether the limited token matches is not known.
- The digests of a hosted project against a clean local build with the known difference accepted: proven on
  a local stack only (the three created as 077 does); the second hosted run showed exactly the three.
