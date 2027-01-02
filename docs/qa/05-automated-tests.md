# 5. Existing automated tests and how to run them

Read from `package.json`, `scripts/` and [verify.yml](../../.github/workflows/verify.yml) on main at `6e69cdb`. Nothing on this page was run during the handover inspection.

**Read [page 9](09-isolation-and-external-services.md) first.** Only section 5.2 is safe without a local database.

## 5.1 Shape of the test suite

There is no test framework configuration and no Playwright config file. Every suite is a script under `scripts/`, run by name: about 335 files (202 `.mjs`, 101 `.sql`, 28 `.py`, 4 `.sh`).

| Kind | About | Recognised by | Needs |
| --- | --- | --- | --- |
| Pure Node suites | 85 | No database, no browser. Network calls are stubbed. | Node 22. |
| Local-database suites | 101 `.sql`, 25 `.py`, 4 `.sh`, 68 `.mjs` | `.sql` files; names ending `-local.mjs`, `-upgrade.mjs`, `-concurrency.py`, `-replay.py`; the `test-batch*-security.mjs` and storage suites | A running local Supabase, Docker, `psql`, `HILLS_LOCAL_STACK`. |
| Browser suites | 35 | Names ending `-browser.mjs` | Local Supabase, plus the built app running on port 3101, plus Playwright browsers. |
| Real-Zoom suites | 7 | `test-online-zoom-*.mjs` | Real Zoom credentials. Local only, never in CI. Owner's say-so. |
| Other | — | `scripts/ci/*.py`, `perf-*.mjs`, audit policy | See 5.6. |

## 5.2 Safe without a database

```bash
npm ci
```
```bash
npm test
```
```bash
npm run lint
```
```bash
npm run build
```

`npm test` runs about 48 pure suites: attendance, academic rules, pagination, receipt client regressions, payment panel, enrollment workflow, grades, course close, help guide content, public input bounds, online room units, headers, query retry, conflict errors, centre clock, phones, catalogue labels, and the unit tests of the local-stack guard itself.

Other pure npm scripts:

| Script | Covers |
| --- | --- |
| `npm run test:crm-intake` | Meta reconciliation, intake scheduler and workflow (stubbed network). |
| `npm run test:crm-lifecycle` | Lifecycle feedback units. |
| `npm run test:crm-insights` | Meta Insights units. |
| `npm run test:crm-opportunities` | Opportunities and follow-up units. |
| `npm run test:crm-work-calendar` | Tasks and calendar units. |
| `npm run test:navigation` | Menu and navigation by role. |
| `npm run test:middleware` | Route protection on a built app against a stub Auth server on a loopback port. Needs Playwright Chromium. It replaces the local `.next` build. |
| `npm run test:lists`, `test:css-toolchain`, `test:ui-foundation` | Lists, styles, UI primitives. |
| `npm run test:centres-tools` | Centre release tools with fakes. |
| `npm run test:audit-policy` | The dependency audit policy, offline. |

For `npm run build` outside CI, set the two protections of page 9 rule 5.

## 5.3 Database suites

They find their database by fixed values, not by a connection variable: `psql -h 127.0.0.1 -p 54322 -U postgres -d postgres` (password `postgres`, the CLI's local default), the container `supabase_db_hills-admin-next`, and the API at `http://127.0.0.1:54321`. Keys come from `.env.local` or from `supabase status`. Ports can be overridden per suite (`CRM_LOCAL_DB_PORT`, `*_UPGRADE_PORT`, `*_CONCURRENCY_PORT`, and similar); all default to 54322.

Before any of them:

```bash
export HILLS_LOCAL_STACK=<project_id of your supabase/config.toml>
```
```bash
node scripts/lib/local-stack.mjs assert --db-port <db port> --api-url http://127.0.0.1:<api port>
```

A SQL suite is run as:

```bash
psql -X -q -h 127.0.0.1 -p <db port> -U postgres -d postgres -v ON_ERROR_STOP=1 -f scripts/test-attendance-rules.sql
```

Run database suites one after another, never in parallel. Several need a given order or a given migration level; the CI workflow is the reference for order and set-up.

npm scripts that need the database:

| Script | Covers | Resets the database |
| --- | --- | --- |
| `test:crm-opportunities-local` | Opportunities commands | No |
| `test:crm-work-calendar-local` | Tasks and calendar commands | No |
| `test:crm-next-action-local` | One next action: concurrency, time travel, sequences | No |
| `test:crm-intake-admin-local` | Director's intake panel commands | No |
| `test:email-links-local` | Auth e-mail links with the local mail catcher | No |
| `test:conflicts-local` | Conflict behaviour across an upgrade | **Yes** |
| `test:crm-reconciliation-repair-local` | Reconciliation repair | **Yes** |
| `test:crm-h3-04-local` | Provider seed and upgrade | **Yes** |
| `test:centre-mark-upgrade-local` | Upgrade 149 → 150 | **Yes** |
| `test:centres-update-local`, `test:centres-read-role-local`, `test:centres-new-local` | Centre tools | Start and reset their **own** private stacks |

Most `.sql`, `.py`, `.sh` and `-upgrade.mjs` suites have no npm script; they are run by file name, as in CI.

## 5.4 Destructive suites

**Reset the whole local database:**

- 11 of the 34 `-upgrade.mjs` suites (the others expect a reset in the step before).
- `test-crm-h3-04-local.mjs`, `test-crm-meta-reconciliation-repair-local.mjs`.
- `test-crm-meta-funnel-r4-concurrency.py`, `test-crm-r4-advisory-concurrency.py` (they end with a reset).
- `test-receipt-migration-rehearsal.sh`, `test-receipt-school-year-migration.sh`.

**Commit data instead of rolling back** (10 of the 101 SQL files; the other 87 that write end with a rollback): `test-crm-batch2-upgrade-097.sql`, the `test-crm-*-upgrade-10x-setup.sql` files, `test-premium-retirement-upgrade-112-setup.sql` and `-113-current.sql`, `test-premium-retirement-open-charges-check.sql`, `test-crm-phase12-load.sql`, `test-speed-as-the-centre-grows-fixture.sql` and `-scale.sql`.

**Order-sensitive:**

- `test-centre-mark.sql` needs a database with no account and no business row; it runs first.
- The batch 2 security suite needs zero directors.
- `test-receipt-concurrency.sh` leaves a synthetic director behind; it runs last.

**Not runnable today:** `test-crm-phase12-plans.py` and `test-crm-phase12-rehearsal.py` name a container and a branch that no longer exist, and carry no guard. Leave them.

## 5.5 Browser suites

Set-up, in this order:

1. Local stack up, migrations applied, guard asserted.
2. `.env.local` with the local address and the local keys (page 7).
3. Build and start the app with e-mail and monitoring off:
   ```bash
   DISABLE_EXTERNAL_EMAIL=true NEXT_PUBLIC_SENTRY_DSN= SENTRY_DSN= npm run build
   ```
   ```bash
   DISABLE_EXTERNAL_EMAIL=true NEXT_PUBLIC_SENTRY_DSN= SENTRY_DSN= npm run start -- --hostname 127.0.0.1 --port 3101
   ```
4. `npx playwright install chromium webkit` once.

| Script | Covers |
| --- | --- |
| `test:reception-browser` | Reception forms, a reception day, payment screens, people search, French labels, desk academics, mobile reception. |
| `test:crm-opportunities-browser` | Opportunities board, panel, follow-up phases (Chromium and WebKit). |
| `test:crm-work-calendar-browser` | Tasks, calendar, row labels, UI foundation. |
| `test:crm-lifecycle-browser`, `test:crm-intake-admin-browser` | Director's Meta screens. |
| `test:ui-foundation-browser` | UI primitives in the browser. |
| By file name, as in CI | `test-batch*-security.mjs`, storage, receptionist, online learning (fake provider), placement, course close, portal, identity, receipt template, lists. |

Exceptions: `test-receipt-deletion-browser.mjs` expects the app on port 3017. The reception suites accept `CRM_LOCAL_APP` (default `http://localhost:3101`). `test-online-room-lifecycle-browser.mjs` uses a fake toolkit and needs neither database nor Zoom. Several suites refuse to run on `main` or a detached checkout; work on a named branch.

## 5.6 Other checks

- `npm run audit:policy` and `npm audit` contact the npm registry. A failure here is a dependency advisory, not a product regression.
- `npm run perf:baseline` (database and app) and `npm run perf:bundle` (build only) produce reports; they assert nothing about speed.
- `scripts/ci/verify.py` classifies a change and checks documentation (links, anchors, secrets, whitespace).

## 5.7 Continuous integration

A pull request from a named branch runs « Verify »:

| Job | Runs |
| --- | --- |
| `classify` | Decides docs-only, policy, tooling or full. |
| `docs` | Markdown links, anchors, secrets and personal data, whitespace. |
| `app` | `npm ci`, `npm test`, the pure npm scripts, middleware, lint, build, audit. No database. |
| `local-database` (nine shards, 60 minutes each) | Five upgrade shards, `sql-and-concurrency`, `browser-security`, `browser-crm-opportunities`, `browser-crm-work-and-reception`. Each starts its own Supabase on the runner. |
| `required` | The gate over the others. |

CI is the reference for the nine database shards. The owner's standing preference: locally, run only what is new or changed; do not replay all nine shards on this machine (they exhaust Docker's memory). Ask before a full local replay.

## 5.8 Reading a failure

1. Check the flaky list on [page 6](06-known-issues.md#flaky-tests-and-harness-traps).
2. Re-run the single suite alone.
3. Run it on main. If it fails there too, it is not the change.
4. Only then report it, with the suite name, the failing assertion, the branch and commit, and the stack it ran on.
