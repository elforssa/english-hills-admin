# 9. Isolation and external services — read before running anything

This page answers one question: **can a local test run reach Production Supabase, Meta, e-mail or WhatsApp?**

Inspection date 2027-01-01, main at `6e69cdb`, on the owner's machine. Method: reading the code, the test scripts, the CI workflow and the local configuration (variable names and hosts only; no secret was printed or copied). **No database-changing test was run.** No local Supabase container was running at inspection time.

## 9.1 Verdict

| Service | Can a local test run reach Production? | Why |
| --- | --- | --- |
| **Supabase database** | **No, when the rules below are followed.** | Every database suite targets `127.0.0.1` with hard-coded ports; a guard refuses anything else. The local app configuration points to `http://127.0.0.1:54321` with the Supabase CLI's local keys. One real route to Production remains: the Supabase CLI on this machine is **linked** to the hosted project (9.3, risk 1). |
| **Meta** (leads, Insights, lifecycle feedback) | **No.** | No Meta token exists in the local configuration. Every automated test stubs the network call. The outbound feedback has its own switch, off by default. |
| **WhatsApp** | **No automated sending exists.** | WhatsApp is only a `wa.me` link that opens the person's own WhatsApp. Nothing is sent by the server. A click on such a link during a browser test would open a chat with whatever number is in the test data (risk 6). |
| **E-mail** (Resend) | **Yes, unless one variable is set.** | The local configuration holds a real e-mail provider key and does **not** set `DISABLE_EXTERNAL_EMAIL`. The app started plainly can send real e-mail (risk 2). CI sets the variable; a local run must too. |
| **Sentry** (error monitoring) | **Yes, unless the address is emptied.** | The local configuration holds the real monitoring address (risk 3). |
| **Zoom** | **Only the seven real-Zoom scripts.** | Real Zoom developer credentials are in the local configuration. The online routes stay closed unless the online switch is set; the real-Zoom scripts use the credentials on purpose (risk 4). |
| **Cloudflare Turnstile** | Possible, harmless. | A real secret is present locally; the website inquiry route calls Cloudflare's verification when a token is posted. |

**Isolation of the database is verified by design and by configuration. It is not unconditional.** The mandatory rules in 9.2 close the remaining routes.

## 9.2 Mandatory rules for the QA agent

1. **Never run a Supabase CLI command with `--linked`, `--db-url` or `--project-ref`, and never run `supabase db push`, `supabase functions deploy`, `supabase secrets set`, `supabase migration repair` or `supabase link`.** Use `--local` forms only.
2. **Never use a hosted connector or dashboard for QA.** Any Supabase, Meta, Gmail, Vercel or Zoom connector or dashboard available to an agent acts on the real accounts. QA uses the local stack only.
3. **Work on your own stack, not the shared one.** The default stack (`hills-admin-next`, ports 54321 and 54322) is shared by other sessions on this machine, and several suites reset it. Use a private stack ([page 7](07-local-environment.md#73-a-private-stack-for-qa)).
4. **Export `HILLS_LOCAL_STACK`** to your stack's `project_id` before any database suite, and reset only with `node scripts/lib/local-stack.mjs db-reset`.
5. **Start the app with e-mail and monitoring off, every time:**
   ```bash
   DISABLE_EXTERNAL_EMAIL=true NEXT_PUBLIC_SENTRY_DSN= SENTRY_DSN= npm run dev
   ```
   The same two settings apply to `npm run build` and `npm run start`. `NEXT_PUBLIC_` values are fixed at build time, so they must be set for the build as well.
6. **Before the first statement of any session, prove the target:**
   ```bash
   node scripts/lib/local-stack.mjs assert --db-port <your db port> --api-url http://127.0.0.1:<your api port>
   ```
   and confirm that `.env.local` in your checkout names a `127.0.0.1` address. Stop if either fails.
7. **Use invented data only.** Invented names, addresses on `example.com` or `example.test`, and phone numbers you made up. Never copy a real student, parent, teacher, payment or account. Never import a Production export.
8. **Never click a `tel:` or WhatsApp link in a test,** and never type a real address into an e-mail field.
9. **Do not set** `ONLINE_LEARNING_LIVE_ENABLED`, `CRM_META_LIFECYCLE_LIVE_ENABLED`, `CRM_META_INSIGHTS_LIVE_ENABLED`, or any `CRM_META_*` token locally. Do not create `supabase/functions/.env`.
10. **Do not run the real-Zoom scripts** (`scripts/test-online-zoom-*.mjs`) without the owner's say-so; they use a real Zoom account.
11. **Do not run operator scripts:** `scripts/migrateData.js`, `scripts/sync-payment-tracking.mjs`, `scripts/backfill-storage-assets.mjs`, `scripts/inventory-storage.mjs`, anything under `scripts/release-kit/`, `scripts/rollback/` or `scripts/centres/` outside its own `-local` test, and the `crm-intake-scheduler` GitHub workflow. These exist to act on hosted projects.
12. **Stop only what you started.** Record the process id of your own app server and your own stack; never stop processes by name and never stop another stack.

## 9.3 Risks found, in order of severity

### Risk 1 — the Supabase CLI is linked to the hosted project
The main checkout has a CLI link to a hosted project (`supabase/.temp/`, ignored by git). With it, a command such as `supabase db push` or any `--linked` command acts on Production without asking for an address. The repository's guard covers `db reset` only: it refuses `--linked`, `--db-url`, `--project-ref` and `--workdir`. Other CLI commands have no guard.

A fresh clone or a git worktree has no link and is therefore safer for QA. **Recommendation:** QA works in its own clone and never runs `supabase link`.

### Risk 2 — real e-mail from a local app
[src/lib/email.js](../../src/lib/email.js) sends through the provider whenever a key is present, unless `DISABLE_EXTERNAL_EMAIL` is exactly `true`. The local `.env.local` has a real key and a real sender, and no such variable. What can send when the app is started without it:

- messages and announcements (`/communications`, `/notifications`, portal message tabs),
- the certificate e-mail, the pick-up e-mail, placement-test e-mails,
- cancelling or rescheduling an online lesson.

Not affected: invitations and sign-in links, which go through the local Auth service to the local mail catcher (port 54324 on the default stack); and the receipt e-mail function, which has no key locally and fails closed.

**Recommendation for the owner:** add `DISABLE_EXTERNAL_EMAIL=true` to the local `.env.local`, or remove the real key from it. This page does not change that file.

### Risk 3 — test traffic in Production monitoring
The local `.env.local` carries the real Sentry address. A local app then reports test errors to the real project, and a slow network makes browser suites hang on `networkidle`. CI builds with the address empty. Rule 5 covers it.

### Risk 4 — real Zoom credentials
Present locally for supervised checks. The online routes and the room stay closed unless `ONLINE_LEARNING_LIVE_ENABLED` is exactly `true`, and local and CI runs use the fake provider. Only the real-Zoom scripts use the credentials.

### Risk 5 — SQL suites carry no guard of their own
The 101 `scripts/test-*.sql` files are plain SQL. Their only protection is the `psql` command that runs them. Run them only as `psql -h 127.0.0.1 -p <your db port> …`, after rule 6. Most roll back; ten commit data (set-up and fixture files, listed on [page 5](05-automated-tests.md#54-destructive-suites)).

Two related traps, both seen in this project's history:

- Some CI lines run a suite with `docker exec -i supabase_db_hills-admin-next psql …`. Replaying such a line on a private stack with only the port changed runs it on the **shared** stack. Write your own `psql` line instead.
- Suites that call the Supabase CLI or read `supabase status` take the stack of the current folder's `supabase/config.toml`. A clone whose config still says `hills-admin-next` will hit the shared stack, and two concurrency suites end with a full reset.

### Risk 6 — links that open a phone or WhatsApp
Prospect and learner screens show `tel:` and `wa.me` links built from the stored phone. The phone check refuses obvious placeholders, so test numbers must look real, and a made-up number may belong to a real person. Nothing is sent automatically; the risk is only a click. Rule 8 covers it.

### Risk 7 — the scheduled GitHub workflow calls Production
`.github/workflows/crm-intake-scheduler.yml` calls the Production intake endpoint on a schedule. It is not a test. Do not trigger it by hand.

### Lower risks
- The dependency audit (`npm run audit:policy`, `npm audit`) contacts the npm registry. Harmless.
- A page view on a deployed build sends a Vercel Speed Insights beacon; not on a local run.
- The browser's content security policy allows `https://*.supabase.co`; this permits a connection but nothing local makes one.

## 9.4 How the database guard works

[scripts/lib/local-stack.mjs](../../scripts/lib/local-stack.mjs) is called by every script that resets or writes a local stack (and by the Python suites through `scripts/lib/local_stack.py`). It refuses unless all of these hold:

1. `HILLS_LOCAL_STACK` is set and equals the `project_id` in this checkout's `supabase/config.toml`.
2. The database port, the API address and the container the script names are the ones that config declares, and the API address is a loopback address.
3. Docker shows that stack's containers publishing exactly those ports.
4. A database-only stack is accepted only for a private stack on non-default ports when the script needs no API.

A second guard, `scripts/lib/assert-local-feature-branch.mjs`, refuses to run several suites on `main`, `master` or a detached checkout.

The browser helpers add their own check: they refuse a `.env.local` whose Supabase address is not `127.0.0.1`.

## 9.5 What CI does, as the reference

The CI workflow ([verify.yml](../../.github/workflows/verify.yml)) starts its own Supabase on the runner, writes `.env.local` from `supabase status`, asserts the guard first in every database shard, and sets `DISABLE_EXTERNAL_EMAIL=true` with empty Sentry and Turnstile values. It never holds a Production credential. A green « Verify » run on a pull request is the safest full-suite evidence, and needs no local database at all.

## 9.6 If something looks wrong

Stop, change nothing, and report to the owner: what command ran, from which folder, what address or project it named. Do not try to « undo » anything on a hosted project.
