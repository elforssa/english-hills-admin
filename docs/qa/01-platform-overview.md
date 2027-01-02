# 1. Platform overview and architecture

The master technical document is [ARCHITECTURE](../ai/ARCHITECTURE.md). This page is the short version a tester needs.

## 1.1 What the platform is

English Hills is a language centre in Casablanca. The platform is its school-management application, in production, in French. It covers four things:

1. **Acquisition and CRM** — inquiries from Meta lead ads and the website become prospects; the front desk follows them up to an enrollment.
2. **Admissions and finance** — enrollment at payment, charges, payments, numbered receipts, balances, corrections.
3. **Teaching operations** — learners, groups, timetable, attendance, level tests, grades, portfolios, certificates.
4. **Portals and online lessons** — restricted spaces for teachers, parents and students, and an online lesson room on the Zoom Video SDK.

The same code is being prepared to serve other centres, one deployment per centre (own database, own identity, own lists, own module switches). There is no shared multi-tenant database.

## 1.2 Technology

| Layer | Choice |
| --- | --- |
| Web application | Next.js 15 (App Router), React 19, on Vercel; main deploys to Production |
| UI | Tailwind, shadcn/ui, lucide icons, sonner notices |
| Browser data | TanStack Query over Supabase |
| Database | Supabase Postgres 17: tables, row-level security, guarded functions, triggers |
| Sign-in | Supabase Auth; the role lives in `profiles.role` |
| Files | Supabase Storage behind an asset registry and signed addresses |
| Background | Database cron calling protected routes; one Supabase Edge Function for the receipt e-mail |
| E-mail | Resend, server side only |
| Leads | Meta Graph API (inbound leads, ad spend); outbound feedback built but closed |
| Online lessons | Zoom Video SDK UI toolkit in the browser; the server only signs a pass |
| Monitoring | Sentry (through a same-origin tunnel), Vercel Speed Insights |

## 1.3 How a request flows

```mermaid
flowchart TD
  B[Browser: staff and portals] --> M[Middleware: signed in? role? module on?]
  M --> P[Pages and components]
  P --> Q[Supabase under row-level security]
  P --> R[Guarded database commands: CRM, finance, placement]
  P --> A[API routes: invitations, e-mail, storage, online]
  W[Website form] --> A
  F[Meta webhook and schedulers] --> A
  A --> R
  R --> D[(Postgres)]
  Q --> D
  D --> E[Edge function: receipt e-mail]
```

What matters for testing:

- **The database is the authority.** Screens hide buttons, but the rules (who may do what, one next action, gap-free receipts, one enrollment per programme and year) are enforced by functions, constraints and triggers. A rule that holds on screen but not on a direct call is a defect.
- **CRM and finance writes are commands**, not table edits. Each checks the caller's role, the record's version, and is idempotent where money is involved.
- **Conflicts are never retried.** A stale or concurrent change is refused once, with a conflict, and the screen re-reads.
- **One centre clock.** Business dates come from the database at a fixed offset (UTC+0), never from the browser's time zone.
- **History is append-only.** Receipts, payments, CRM activities and merges are never rewritten; corrections add rows.

## 1.4 Main records

| Record | Meaning |
| --- | --- |
| Contact | An adult who can be called; may stand for several learners. |
| Prospect (lead, opportunity) | A commercial inquiry for a learner and a programme, with a stage, one next action and a history. |
| Learner (student) | The school file. Siblings are separate files. |
| Enrollment | A learner in a programme for a school year: Confirmed, Validated or Ended. |
| Group | A class: programme, level, teacher, room, class days, optional course dates. |
| Charge, payment, receipt | What is agreed, what was collected, and the immutable numbered proof. |
| Attribution | Where a prospect first came from; never rewritten. |

## 1.5 Environments

| Environment | What it is | May QA touch it? |
| --- | --- | --- |
| Production | The hosted Supabase project and the Vercel deployment at the centre's admin address. Real families, real money. | **No.** Not for reading, not for a « quick check ». |
| CI | GitHub runners; each database shard starts its own throwaway Supabase. | Yes, by opening a pull request from a named branch. |
| Local | Supabase CLI stack in Docker on this machine, app on a loopback port. | Yes, on a private stack ([page 7](07-local-environment.md)). |

There is no staging environment.

## 1.6 How changes are made

The rules are in [AGENTS.md](../../AGENTS.md). In short: never push to main; work on a named branch and open a pull request; changes carry a risk tier (1 small, 2 normal, 3 high-risk such as migrations, money or access); Tier 3 needs a plan, an independent review and the owner's approval; Production migrations are applied only by an operator under a named approval. Deployed migrations are never edited; a fix is a new migration.

A QA agent reports findings. It does not change application code, migrations, Production settings or another session's stack.

## 1.7 Where to look

| Question | Document |
| --- | --- |
| What is live today, with dates and evidence? | [CURRENT_STATE](../ai/CURRENT_STATE.md) |
| What did the owner decide? | [OWNER_DECISIONS](../ai/OWNER_DECISIONS.md) |
| What is the rule? | [PRODUCT_RULES](../ai/PRODUCT_RULES.md) |
| Who may do what? | [SECURITY_RULES](../ai/SECURITY_RULES.md) |
| How does staff do the job? | [WORKFLOWS](../ai/WORKFLOWS.md), and the in-app guide at `/helpdesk` |
| Why was it built this way? | [ADRs](../architecture/decisions/README.md) |
| What is being built now? | [Active plans](../architecture/plans/README.md) |
| Which code holds a feature? | [FEATURE_INDEX](../architecture/FEATURE_INDEX.md) |
