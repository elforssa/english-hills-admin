# Centre release tools (`centres status`, `centres update`)

Tools of plan [NCS-r3](../../docs/architecture/plans/new-centre-scripts.md), pull request 2, under
[ADR-025](../../docs/architecture/decisions/ADR-025-one-project-per-centre-and-fleet-releases.md): one
Supabase project and one hosting project per centre, every centre at the same migration ceiling, one
release reaching every centre, database first. `centres new` and `centres repair` come with pull request 3.

Nothing here has been run against a hosted project. The first hosted use is a gate of the plan, with its
own approval; until then the hosted transports are built from the suppliers' documentation and tested with
recorded answers only (see « Not proven on a hosted project » below).

## Files

| File | What it is |
| --- | --- |
| `status.mjs` | `centres status`: a read-only report on every centre; `baseline` writes a centre's first state record; `digests` writes the nine digests of a local clean build |
| `update.mjs` | `centres update`: `check` (U0–U1), `rehearse` (U3), `apply` (U0–U6), `verify` (U7), `after-merge` (U8), `function` (U9) |
| `make-wrapper.mjs` | The wrapper generator: from one reviewed migration, one pair of files (dry run, apply) with the centre key left as `{{CENTRE_KEY}}`, as WORKFLOWS « Guarded release wrapper » describes |
| `digests/01_schemas.sql` … `09_default_acl.sql` | The nine read-only catalogue digests of the application schemas |
| `lib/register.mjs`, `lib/state.mjs` | The register and the state records, both in the private folder |
| `lib/target.mjs` | The target guard: local and hosted names, the local stack guard, the pinned CLI, the token's reach, the mark, the typed key |
| `lib/transport.mjs` | The database, platform, hosting (reads only) and web transports |
| `schema/*.json` | The forms of the register and of a state record, and a synthetic example register |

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
| `centres status` | `SUPABASE_ACCESS_TOKEN`: one token limited to the projects of the centres given (all `live` and `setup` centres when none is named). Refused if it reaches any other project | `CENTRES_HOSTING_TOKEN_<KEY>`: one token per centre, limited to that centre's hosting project. Refused if it reaches another project | None. Local stacks need no token |
| `centres update check`, `apply`, `verify` | The same token, limited to the projects of **the centres named in the approval**. Refused with « the token reaches a project that is not one of the centres named in the approval » | Not read | — |
| `centres update after-merge` | As `verify` | One per centre, as `status` | — |
| `centres update function` | As `check` (the deployment goes through the pinned CLI) | Not read | — |
| `centres update rehearse` | None: a private local stack only | None | — |

Supabase's scoped tokens: `supabase.com/docs/guides/platform/personal-access-tokens` (read 2026-12-23)
says an access token can be limited to chosen projects; it does not say on which plans, nor how mature the
feature is. If the platform or a command of the pinned CLI refuses such a token, that is stop condition 7
or 8 of the plan: stop and report, never use a wider token. The hosting offers a project scope and no
read-only token (`vercel.com/docs/accounts/access-tokens`, read 2026-12-23): the limit to reads is the
scripts' own, and a test fails if the hosting transport sends anything but `GET`.

The Supabase CLI must be version `2.121.0` (risk 8). Every hosted call names the project reference
explicitly and runs from an empty folder, so no linked state of a checkout is ever read.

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
against the repository and by fingerprint against the state record; the nine digests against a clean build
(a private local stack at the same ceiling, or a digests file taken from one); the scheduled jobs; for a
hosted centre, the receipt function's version and JWT setting and the Auth templates' fingerprint (platform
reads), the hosting's setting names and environments, preview deployments and branch rule (hosting reads,
client and demonstration centres), and the public address (`/login` and its security headers, a protected
page redirecting to `/login`, the CRM schedulers answering « skipped, module off » outside the home centre).
It writes nothing in any centre. Exit 0: no drift; 4: drift, reported line by line; 3: refused before
reading.

## `centres update`

One approval file (in the private folder) names the release (`<version>_<name>`), the migration's MD5, the
wrapper pair (its folder and SHA-256), the clean builds before and after (two digests files), the release's
read-only data pre-check (or none), the window, **every `live` centre** by key, the backup (`export`: one
folder; `full`: one folder per centre holding real data) and the function to redeploy (or none). The
script refuses a centre that is not named, a `live` centre left out, a migration or wrapper that is not the
approved file, and anything outside the window for `apply` and `function`.

| Step | Command | What it does |
| --- | --- | --- |
| U0–U1 | `check` | Every centre against the clean build before and its state record (drift stops: exit 4); the pre-check on every centre (`{"ok": …, "counts": {…}}`; one `false` stops: exit 4). Changes nothing |
| U2 | (in `apply`) | The backup folders: each has a `SHA256SUMS` that its files match. Taking the dumps is the release kit's work ([`scripts/release-kit`](../release-kit/README.md)), before the run |
| U3 | `rehearse --stack local:<s>` | On a private local stack that is not a centre, at the clean build, with a mark live and a key: dry run (`DRYRUN_OK`), apply, the clean build after, a second apply refused by the ledger guard. Writes the rehearsal record of this wrapper pair |
| U4–U6 | `apply` | U0–U2 again, then the rehearsal record, then per centre in order (demonstration, the home centre, clients in register order): the mark through the centre's own reference; the dry run; the typed key; the apply; the clean build after; the state record. **Stops at the first failure** (exit 5) and says which centres are upgraded, how the failed one stands and which were not touched |
| U7 | `verify` | Every centre at the new ceiling, equal to the clean build after and to its state record |
| U8 | `after-merge --commit <sha>` | Per centre: the production deployment is Ready on the merged commit, and the anonymous checks pass. Reads only |
| U9 | `function` | Per centre in the same order: the register line `live`, the mark (key, `live`), the token's reach, the version read, the mark again immediately before, the typed key; then the deployment (`--no-verify-jwt`) and the version read back. A mismatch before the call sends no platform request; a failure is reported with the version the centre runs |

No option skips the handshake, a dry run, a target check or the typed key; the operator types each centre's
key before each write. Drift is never corrected by hand: `status` reports it and `update` refuses to start.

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

## Tests

```bash
node scripts/test-centres-tools.mjs
```

No database, no network: the register, state records, target guard, transports (recorded shapes, hosting
reads only), the wrapper for migration 150 against WORKFLOWS statement by statement, the digest files, the
option lists, and a scan for references, addresses, keys and names.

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

- The output form of `supabase db query --linked --output-format json` (anything but a list of rows is
  refused).
- The platform paths and answers (`/v1/projects`, `/v1/projects/{ref}/functions/{slug}`,
  `/v1/projects/{ref}/config/auth`) and the hosting paths (`/v9/projects`, `/v10/projects/{name}/env`,
  `/v6/deployments`), taken from the suppliers' documentation.
- Scoped Supabase tokens with the pinned CLI.
- The digests of a hosted project against a clean local build (stop condition 2 of the plan).
