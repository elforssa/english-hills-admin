# ADR-025: One hosting project and one database per centre, a mark in each database, and releases that reach every centre database-first

## Status

**Proposed** (2026-12-23) with the [new centre scripts plan](../plans/new-centre-scripts.md), revision NCS-r3 (item 4 of the SaaS queue; corrected after two independent reviews). **Approved by the owner for architecture only on 2026-12-23** at head `5b521d6416bf6d1439193d0d9e73d720129a018e` ([approval record](../plans/new-centre-scripts.md#approval-record)), with D1–D15 = A, as this record assumes. Not implemented. It becomes « Accepted » when the first centre other than English Hills has been set up and one release has reached every centre through the scripts.

## Date

2026-12-23.

## Context

- The owner's decision is one separate database per centre, one repository, no fork, settings only ([SaaS decisions brief](../../saas-decisions-brief.md)). Items 3(a) to 3(d) put each centre's switches, identity, receipt settings and lists in its own database ([ADR-020](ADR-020-module-switches.md), [ADR-021](ADR-021-centre-identity.md), [ADR-023](ADR-023-receipt-template-and-prefix.md), [ADR-024](ADR-024-editable-lists.md)).
- The application takes its database address when it is built, so one build serves one database.
- A database built from the migrations starts with English Hills' identity, logo, receipt prefix, lists and switches, and with one scheduled job that fails without English Hills' secrets.
- Releases are applied to one Production database through a guarded wrapper whose files, and the catalog comparison they rely on, have been rewritten by each release session.
- Nothing in a database says which centre it belongs to or whether it is in use.

## Decision (proposed)

1. **One hosting project per centre, all built from the same branch of the same repository,** a client's keys entered for the live deployment only and no other branch built in its project. A centre differs from another only by its rows, its platform settings from one reference list, and its secrets.
2. **Each database carries a mark:** a centre key, fixed once set, and a state, « set up » or « in use ». A database is « in use » unless it was explicitly opened for set-up, and the database itself refuses to open one that holds an account or a record, and refuses any way back. The guard fires even when ordinary triggers are switched off; it protects against a script on the wrong target, not against the database's owner acting on purpose.
3. **A script never trusts a file alone for its target.** Every write in a database begins, in the same transaction, by reading the mark and stops unless it shows the expected centre in the expected state. Before the mark exists, while an empty database is being built, the check is « blank »: no account, and a migration ledger that is exactly the beginning of the repository's. A write to the platform (Auth settings, e-mail templates, the function and its secrets) cannot share a transaction: it is sent only after a read of the mark through the same project reference immediately before, and is read back after; that check is not atomic with the write. Remote calls always name their project. A dry run of the same step precedes every write in a database except that build, which is rehearsed on a local copy; platform writes cannot be cancelled and have no dry run.
4. **A new centre is built from the same migrations, file by file, with a ledger that can be compared with the repository for ever,** and its starting values are replaced through the director's own commands wherever a command exists, in the first director's name at the handover; direct writes are kept for values that have no command by design.
5. **Releases are database-first across all centres.** One reviewed wrapper is applied centre after centre in a fixed order (a demonstration centre with invented data, English Hills, then clients), stopping at the first failure; code that needs a migration is merged only when every centre has it; the running code must work on the new database; a migration must be right for any centre's data.
6. **The register of centres holds no secret and no personal data and lives outside the repository;** the release tools (catalog comparison, wrapper generator, target guard) live in the repository as reviewed files.
7. **Secrets are per centre and never copied;** the scripts read no secret of a centre back and create one. They run with access tokens limited to the centres concerned, and they only read the hosting.

## Consequences

- A release takes one application per centre instead of one, and one centre's data can hold back the merge for all; every centre is therefore checked before the first one changes.
- A code change reaches every centre at the merge.
- English Hills' database receives one small migration and is otherwise unchanged.
- Drift between centres becomes a reported error instead of an unknown.
- The model costs one database fee per centre, and a few manual steps per new centre that are kept in the owner's hands on purpose.

## Alternatives considered

One deployment serving every centre by its address; a register in the repository; no mark, with only row counts and a local progress file; set-up by direct writes or by new operator commands; `supabase db push` for the first build; per-centre promotion of deployments. The plan's [options](../plans/new-centre-scripts.md#options-considered) and decisions give the reasons.
