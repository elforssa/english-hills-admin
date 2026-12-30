# ADR-020: Module switches live in each centre's database and close screens and doors

## Status

**Proposed** (2026-12-05) with the [module switches plan](../plans/module-switches.md), revision MSW-r2 (MSW-r1 was reviewed CHANGES REQUIRED on 2026-12-05 and corrected). The plan was approved by the owner for architecture only on 2026-12-05 (D1–D11 = A); this record stays proposed until the owner accepts it or the implementation is released. Implemented on a pull request (migration 146 not applied, not merged) as of 2026-12-05; see the plan's [implementation record](../plans/module-switches.md#implementation-record). **Implemented and released on 2026-12-06** (migration 146 applied, PR #254 merged as `e8b9c6e` and deployed; [release record](../plans/module-switches.md#release-record-m2m6--2026-12-06)). By this record's own rule above, the decision is in force since that release; no separate sentence of the owner accepting the ADR is recorded.

## Date

2026-12-05.

## Context

The owner's [SaaS decisions brief](../../saas-decisions-brief.md) sells an « Essentiel » core to other language centres, one separate database per centre with the same code, and asks for module on/off switches that a centre's director can change without code edits. Today no module switch exists: access is decided by role in the menu, the middleware, the browser guard and the database, and the only switches are environment variables for single integrations. The repository reading for the plan found three facts that shape the decision: part of what the code names CRM is core machinery (opening hours, catalogue, placement tests, people search); teachers share core pages with reception; and the modules' table rules and functions do not pass through one gate in the database.

## Decision (proposed)

1. **One table per centre database** holds one row per optional module with two booleans: `available` (set by the supplier) and `enabled` (set by the centre's director). A module is on only when both are true. The table is reached only through functions; changes go through one director-only command with a version check and an activity-log entry.
2. **One registry in the application** (`src/lib/modules.mjs`) names each module's routes, menu entries, roles and server routes. A test keeps it equal to the database seed.
3. **« Off » closes screens and doors:** the menu, the pages on the server and in the browser, the module's pieces inside core pages, its server routes, invitations and role changes for roles that exist only for it, and its automatic jobs and uploads. The module check runs after the role rules and can only remove access.
4. **The database rules of a module are not changed by this decision.** Refusals inside module functions and table policies are a later hardening, one module at a time.
5. **Fail closed:** a failed read of the switches renders no protected page; a missing row or unknown key means off. The role is decided first: an account with no real role is handled as today and the switches are not consulted for it.
6. **The core has no switch.** The prospect side of the CRM is a module; the shared machinery under the CRM name is core.

## Consequences

- A director can change the offer of a centre without a developer; the supplier decides what a centre may turn on.
- Switches are packaging inside one centre, not isolation between centres; that remains the separate database.
- With a module off, a signed-in person with technical skill can still call that module's existing database functions within what their role already allows. This limit is accepted for the first step and recorded.
- Every new page, menu entry or server route of a module must be added to the registry; a module's piece placed in a core page must use the shared check.
- The middleware makes one more read per page, in parallel with the role read.

## Amendment — the ninth switch « Cours en ligne » (CRF-r2, migration 151)

**Status:** released 2026-12-30: migration 151 applied to English Hills and [#281](https://github.com/elforssa/english-hills-admin/pull/281) merged and deployed ([release record](../plans/client-readiness-fixes.md#release-record--migration-151-c2c7)). Plan: [client readiness fixes, CRF-r2](../plans/client-readiness-fixes.md) (D1–D5 = A, approved 2026-12-28 for architecture only).

- **D8 = A of item 3(a)** (« no switch for online in this step ») **is replaced by D15 = A of item 4**: the online pages get a ninth switch, `online`, like the eight others. The table holds nine rows; the check of `center_modules.module_key` lists nine names. Migration 151 writes the row from the centre's own data: on when the two programmes of the system line `online` are offered (`programmes.active`), off when both are retired; one of each stops the migration.
- **A path may have two owners.** `/teacher-portal/online`, `/parent-portal/online` and `/student-portal/online` belong to `online` and to the portal's own module; a path is closed when **any** of its owners is off (`isPathClosed`). The menu, the middleware, the browser gate, `loginDestination` and the dashboard quick links follow through the registry; none of them changed.
- **Same limit as decision 4:** the switch closes the menu entry, the pages and the five links to them. The online server routes, the room and the database functions are not changed and decide by role and by the hosting settings, as before.
- Decision 6 (« the core has no switch ») no longer lists online in the core.
