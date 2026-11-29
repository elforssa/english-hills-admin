# SaaS decisions brief

Owner decisions, 2026-11-28 (Maroine). Saved verbatim from the owner's message to the coordinator session on 2026-11-28 so that sessions working in worktrees can read it. The measurements behind it are in the [SaaS readiness audit](saas-audit.md); the work queue is tracked in the [coordinator ledger](ai/SAAS_LEDGER.md). A decision here is not implemented behaviour; [OWNER_DECISIONS](ai/OWNER_DECISIONS.md) is the register and [CURRENT_STATE](ai/CURRENT_STATE.md) holds the evidence.

## Goal

- Sell the English Hills admin platform as a monthly subscription to other language centers in Morocco (French, German, English). Language centers only.
- First client assumed to be a center similar to English Hills.
- Each center's director changes their own settings without code edits.

## Architecture

1. One separate database per center (own Supabase project, own address), same code. Not a shared database with center_id. Reason: 442 functions need a center check, 266 bypass RLS, identity is global by e-mail, one receipt counter. Accepted costs: about $10 per center per month, updates applied to every center by script, no cross-center dashboard. Revisit at roughly 20-30 centers.
2. One repository for everyone, no fork. English Hills and clients differ by settings only.
3. Morocco only: Casablanca time, MAD and Moroccan phone formats stay.
4. Supabase Pro with backups before the first client.
5. Clients onboarded and billed by hand at first.

## What is sold

- Version 1 = Essentiel only: students and families; groups, levels, timetable; enrollment and placement tests; attendance by reception; fees and receipts; settings, roles, activity log.
- A module joins the offer only after English Hills has used it for real: teacher portal, family portal with announcements and messages, assessments and report cards, certificates, online classes.
- CRM stays for English Hills only, switched off in client copies.
- Online classes become a paid add-on later.

## Keep, switch off, remove

- Remove entirely: Premium leftovers, payroll, learning-style assessments, leave requests.
- Keep: portfolios.
- Keep, switched off: dismissal and authorized adults; teacher portal, family portal, messages, announcements, assessments, report cards, certificates until used at English Hills.

## Order of work

1. Migration 143 (done).
2. The four removals: release A app and code, release B database.
3. Step 1 for Essentiel modules only: module on/off switches; branding and contacts from settings; one receipt template with the prefix as a setting; programmes, levels, age bands and terms as editable lists.
4. A "new center" script and an "update all centers" script.
5. Pilot with one center.

## Clean-up data steps (list, do not run)

- Test data created 2026-11-21 by an account that is now a parent (2 students, 3 receipts, 3 placement tests, 2 attendance rows).
- One attendance row with a future session date.

## Still open

Product name and domain, price.
