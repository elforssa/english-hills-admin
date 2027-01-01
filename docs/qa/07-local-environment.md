# 7. Local testing environment

**Read [page 9](09-isolation-and-external-services.md) first.** This page is the how; that page is the why and the rules.

The repository's own setup notes are in the [README](../../README.md) and in [WORKFLOWS](../ai/WORKFLOWS.md#local-stack-guard-follow-ups-142). The private-stack and seeding steps in 7.3 and 7.5 come from earlier sessions on this project (October to December 2026); they worked then and were not re-run for this handover, so check each step's output.

## 7.1 Tools

| Tool | Version | Used for |
| --- | --- | --- |
| Node.js | 22 or newer | App and test scripts |
| Supabase CLI | 2.116.0 (the version CI pins) | Local database, Auth, storage |
| Docker | Running, with memory to spare | The local stack. Each full stack is large; check `docker ps` and `docker stats` before starting one. |
| `psql` | Any recent | SQL suites |
| Python 3 | Any recent | Concurrency and replay suites |
| Playwright browsers | `npx playwright install chromium webkit` | Browser suites |

## 7.2 The default stack, and why QA should not use it

`supabase/config.toml` declares the stack `hills-admin-next`: API on 54321, database on 54322, Studio on 54323, mail catcher on 54324. The test scripts hard-code those values.

That stack is **shared** by every session working in this repository on this machine. Suites reset it, and another session's half-finished migration may be on it. A permanent QA agent needs its own.

## 7.3 A private stack for QA

The goal: a separate checkout whose Supabase stack has its own name and its own ports, so that nothing QA runs can touch the shared stack, and nothing another session runs can touch QA's.

1. **Clone the repository into a folder of its own** (a plain clone, not a worktree: some suites read `.git/HEAD` as a file). Check out a **named branch**; several suites refuse `main` or a detached checkout. A fresh clone has no Supabase link, which removes risk 1 of page 9.
   ```bash
   git clone --shared /Users/elforssa/Desktop/hills-admin-next ~/eh-qa && cd ~/eh-qa && git checkout -b qa/local origin/main
   ```
2. **Give the stack its own name and ports, in the clone only, never committed.** In `supabase/config.toml`, change `project_id` (for example `ehqa`) and move every `543xx` port to a free range (for example `583xx`). The scripts and `next.config.mjs` hard-code `54321`, `54322`, `3101` and the container name `supabase_db_hills-admin-next`; remap the same values there too, so the suites and the page's security headers agree with the new ports.
   ```bash
   grep -rlE '\b543[0-9]{2}\b|_hills-admin-next|"hills-admin-next"' scripts supabase/config.toml next.config.mjs
   ```
   lists the files to change. Keep these edits out of every commit and every pull request.
3. **Start it.**
   ```bash
   supabase start --exclude studio,logflare,vector
   ```
   ```bash
   supabase migration up --local
   ```
   Then confirm the folder points at your stack, not the shared one:
   ```bash
   supabase status
   ```
   The addresses printed must carry **your** ports.
4. **Name it for the guard and prove it.**
   ```bash
   export HILLS_LOCAL_STACK=ehqa
   ```
   ```bash
   node scripts/lib/local-stack.mjs assert --db-port 58322 --api-url http://127.0.0.1:58321
   ```
   Expect `PASS local-stack guard: ehqa …`.

For SQL-only work, `supabase db start` starts the database alone (much lighter); the guard accepts it only on a private name and non-default ports.

To stop it, from the clone's folder:

```bash
supabase stop --no-backup
```

This stops only the stack named in that folder's config.

## 7.4 The app's local configuration

Write the clone's `.env.local` from the stack itself, never by copying the owner's file:

```bash
supabase status -o env
```

prints the local API address and the local keys. The app needs exactly three values from it:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:<your api port>` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the local publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | the local secret key |

Add `DISABLE_EXTERNAL_EMAIL=true`. Leave everything else out: no e-mail provider key, no Sentry address, no Meta token, no Zoom credential, no Turnstile secret, no online or CRM « live » switch. A minimal file is the safest file.

The local keys are the CLI's published defaults; they open nothing but a local stack. They still do not belong in documentation, commits or reports.

Start the app:

```bash
DISABLE_EXTERNAL_EMAIL=true NEXT_PUBLIC_SENTRY_DSN= SENTRY_DSN= npm run dev
```

For browser suites, build and start instead (page 5, section 5.5), on a port of your own, and use `localhost` rather than `127.0.0.1` as the app's address in the browser, or sign-in redirects can land on the other host and lose the session.

Online lessons locally: use the fake provider only (`ONLINE_VIDEO_PROVIDER=fake` with `ONLINE_LEARNING_LIVE_ENABLED=true`) and only when a scenario needs the online pages. Never put the real provider's values in the QA clone.

## 7.5 Test accounts and data

There is no seed file: a fresh stack has the schema, the centre's lists and no person.

- **Staff accounts.** Create each through the local Auth admin endpoint (`/auth/v1/admin/users` on your API port, with the local secret key), then set its role in `profiles`. One account per role: director, admin, receptionist, teacher, parent, student. Use addresses on `example.test`.
- **The first director** must exist before most CRM commands work, and the director must publish a follow-up policy (opening hours and call cadence) before any prospect command is accepted.
- **Prospects, learners, groups, payments.** Create them through the screens or the real database commands, as a user would. That is also the most faithful test. Constraints are strict (statuses, programmes, age categories, phone format); read the refusal, do not bypass it.
- **E-mail.** Invitations and sign-in links arrive in the local mail catcher (the `[local_smtp]` port of your stack), not in a real mailbox.
- **Clean-up.** The « last director » guard blocks deleting the only director. Prefer resetting your own stack (`node scripts/lib/local-stack.mjs db-reset`) over hand deletion.

Rules for data: invented people only; no real name, phone, address or payment; no Production export; no copy of the owner's Google Sheet.

## 7.6 Daily checklist

1. `docker ps`: is my stack up, and only mine touched?
2. `supabase status` from my clone shows my ports.
3. `echo $HILLS_LOCAL_STACK` is my stack's name; the guard assert passes.
4. `.env.local` names a loopback address and has no provider key.
5. The app was started with e-mail and monitoring off.
6. I am on a named branch, with the port edits uncommitted.
7. At the end: stop my app by its process id (`lsof -iTCP:<port> -sTCP:LISTEN -t`), never by name.

## 7.7 Known traps

| Trap | Avoid it by |
| --- | --- |
| A clone whose config still says `hills-admin-next` runs CLI-based suites on the shared stack. | Changing `project_id` first, and checking `supabase status`. |
| Replaying a CI line that uses `docker exec -i supabase_db_hills-admin-next …`. | Writing your own `psql -h 127.0.0.1 -p <port>` line. |
| The page's security headers block a Supabase port other than 54321. | Remapping `next.config.mjs` in the clone (step 2), or launching the test browser with the policy bypassed. |
| `npm run test:middleware` replaces `.next`. | Rebuilding before the next browser run. |
| Docker out of memory with several stacks up. | Starting with the `--exclude` list; stopping your own stack when idle. |
| Suites that refuse `main` or a detached checkout. | Working on a named branch. |
