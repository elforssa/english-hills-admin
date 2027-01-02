> **Status: PR 1 RELEASED (2027-01-01, [release record](#release-record--migration-152-2027-01-01)); PR 2 RELEASED (2027-01-02, [release record](#release-record--migration-153-2027-01-02)); plan complete.** Approval: (Maroine, 2027-01-01, revision **GCI-r1** at the reviewed head `198babbd93b1fe3b501d0243863c353f260c5427`, in the owner's words « Ready, approve plan », D1–D11 = A; see the [approval record](#approval-record)). *(Not approved: any start of implementation, any pre-check, backup, release or merge; each is asked for separately.)*
>
> **Status before approval: PROPOSED — not approved.** Revision **GCI-r1** (2027-01-01). Owner: Maroine. Risk tier: **3** (two migrations on Production and on every centre; a rule on existing Production rows; invitations, roles and the removal of sign-in accounts; release tooling). Baseline: `origin/main` `6e69cdbc49072d7e01b094c29ab61860cba53248` (PR #285), latest migration **151**; next free numbers **152** and **153** (re-verify at implementation). Written on the owner's « Yes, start both » of 2027-01-01, which approved **the writing of this plan only**. Architecture only: no application file, no migration file, no script and no test is changed by this document; nothing was read from or written to Production. Decisions **D1–D11** are open.

# Owner summary

**Two points from the rehearsal with an invented second centre.** Both need a small change in the database, so both need your decision before anything is built.

1. **The group « Catégorie ».** The group form offers six fixed words: Enfants, Ados, Adultes, Business, Particulier, Préparation aux examens. Another centre has its own age bands, and the database refuses anything but these six words.
2. **Cancelling an invitation.** When someone is invited by mistake, the app cannot take the invitation back. The person keeps a working link for as long as the link lives, and a second invitation is the only way to change anything.

## What will change

- **The group « Catégorie » offers the centre's own age bands** (the ones in Paramètres › Listes) in place of Enfants, Ados and Adultes, followed by Business, Particulier and Préparation aux examens. This is what you approved on 2027-01-01.
- **Every existing group keeps its category**, word for word. Nothing is rewritten at English Hills.
- **A « Annuler » action on a waiting invitation**, in Paramètres › Inviter and on the learner's file (« Comptes famille »).
- **Cancelling removes the invitation and the sign-in account that never received a role.** The e-mailed link stops working, and the address can be invited again like a new one.
- **An old sign-in account left without a profile no longer blocks a new invitation** (the case noted in the open pull request #140).

## What staff/users will be able to do

- **Director:** cancel any waiting or expired invitation; remove an account that is still « En attente d’activation » and has no invitation left.
- **Admin:** the same for parent, learner and teacher invitations. Staff invitations (admin, director, accueil) stay with the director, as for sending them.
- **Accueil:** cancel a parent or learner invitation from the learner's file, where she sends them today.
- **Everyone who fills the group form:** choose the category among the centre's age bands and the three other words.

## What remains restricted

- **No role gains a new kind of power.** Whoever may send an invitation for a role may cancel one for that role, and nobody else.
- **An account that has a role is never removed by a cancellation.** Taking access away from an active account stays what it is today (changing the role, « Retirer l’accès » on a family link).
- **Teachers, parents and learners** can cancel nothing.
- **An e-mail already sent cannot be taken back.** Its link simply stops working.
- **Nothing about the online classes changes.**

## UI impact

- Group form: the « Catégorie » list. Group list and group page: a band is shown by its name (« Enfants (6-12 ans) »); an old word is shown as it is.
- Paramètres › Inviter › « Invitations en attente »: « Annuler » on each line you may cancel, with a confirmation.
- Paramètres › Utilisateurs: on an account « En attente d’activation », « Annuler l’invitation », or « Supprimer ce compte » when no invitation is left (decision D7).
- Learner's file › « Comptes famille »: « Annuler l’invitation » on a line « Invitation en attente ».
- The sentence « Pour la renvoyer, invitez à nouveau la même adresse » stays.

## Database impact

- **Migration 152 (category):** the fixed six-word rule on `groups.categorie` is replaced by a rule that accepts the six words and the centre's age bands. One small guard on the age-band list. No row is changed.
- **Migration 153 (invitations):** three new commands (cancel an invitation, cancel a family invitation, remove a waiting account), one private helper, and one added step in the existing invitation command. No table, no column, no row is changed by the migration itself.
- Each migration goes to every centre with the existing « update all centers » tool, database first, then the application.

## Important security decisions

- **The cancellation removes a sign-in account from inside the database**, in the same transaction as the invitation. It can only ever remove an account that has no role. This is new: until now no command of the app deleted a sign-in account.
- **A cancellation and an acceptance at the same moment cannot both succeed.** The first one to finish wins; the other one is told so. Tried on a local database, both orders.
- **The journal keeps who cancelled, when and which role, not the e-mail address** (decision D9), as the rest of the journal does.

## Risks / owner review points

- **One fact about the hosted database is assumed, not confirmed:** that the database's own role may delete a sign-in account there, as it may on a local database. A read-only pre-check answers it before release; if the answer is no, the release of 153 stops and the plan comes back to you.
- **At English Hills, old and new category names will sit side by side** in the group list (« Enfants » on an old group, « Enfants (6-12 ans) » on a new one), and the word « Business » will sit next to your age band « Entreprise » (decision D3).
- **A removed account cannot be brought back**, only invited again. That is the purpose, but a wrong click cancels a real invitation; the confirmation names the address.
- **Undo of 152 has a limit:** once a group carries an age band as its category, the old six-word rule cannot come back as it was.

# What is asked, and where it was decided

- **Finding 4 of the local demonstration centre** (2026-12-28): « hard-coded group categories ». On 2027-01-01 the owner approved, for a client-only fix: « the group category offers the centre's own age bands in place of Enfants, Ados and Adultes, and keeps Business, Particulier and Préparation aux examens, at English Hills too; existing groups keep their category » ([ledger](../../ai/SAAS_LEDGER.md)). The fix stopped before any code, because the database refuses other values; [PRODUCT_RULES](../../ai/PRODUCT_RULES.md) records « waits for a planned migration ».
- **Cancelling an invitation**: left out of PR #282 (« needs a database command, Tier 3 »). [PRODUCT_RULES](../../ai/PRODUCT_RULES.md) records « There is no cancel action: none exists in the database ».
- **Open pull request #140** (documents only, not merged): a sign-in account whose profile was deleted blocks a new invitation.
- **Earlier decision that this plan replaces in part:** [EDL-r2 D12 = A](editable-lists.md#owner-decisions-required) left the group « Catégorie » « as it is … on the pilot checklist ». This plan is that pilot item.

# Verified current state

## Baseline and evidence limits

**Confirmed in the code** at the baseline, and **confirmed on a local database** built from the baseline's 151 migrations (a throwaway database-only stack with invented rows, removed afterwards). Each statement below says which. Changes were tried there inside transactions that were cancelled, or on invented rows that were deleted.

**Not confirmed, assumed:**

1. Every Production and hosted value: counts, the privileges of the hosted database's roles, the Auth settings (lifetime of an invitation link, lifetime of a session). The [pre-checks](#pre-checks-on-real-data--counts-only-read-only-per-centre) list what must be read.
2. How Supabase Auth answers a second invitation for an account that exists but never confirmed its e-mail (assumed: it sends a new link, as plan [ELW-r3](email-links-that-work.md) relies on). No Auth service ran on the throwaway stack.
3. That deleting the row of a sign-in account in the database has the same effect on Supabase Auth as its own « delete user » call. On the local database the account's sessions, identities and one-time links go with the row, because every Auth table that points to an account does so with « delete together »; this was read from the local Auth schema, which may differ from the hosted version.
4. No browser run was made. Screen statements come from reading the code.

## Subject A — what exists

| Fact | Evidence |
| --- | --- |
| `groups.categorie` carries the rule `groups_categorie_check`: one of the six words (an empty value is allowed) | Code: `001_initial_schema.sql:83–85`. **Local database at 151: the rule is present**, with exactly this definition. No later migration drops it |
| A group saved with an age band as category is refused | Local database: `violates check constraint "groups_categorie_check"` |
| **No rule, report, price, filter or function decides anything from the category.** It is a label | Local database: one function only contains the word, `save_receptionist_group` (it copies the value); no view depends on the column |
| Two ways to write it | Code: the direction writes the `groups` table directly (`groups/page.jsx`, rule « groups admin all »); accueil goes through `save_receptionist_group` (latest definition in 149, lines 1351–1437) |
| Two places show it | Code: the group list (`groups/page.jsx:411`, `:456`) and the group page (`groups/[id]/page.jsx:252`) |
| The form offers the six words, starts a new group on « Enfants », and proposes « Particulier » for an individual programme and « Adultes » for an adult programme with its own levels | Code: `groups/page.jsx:59`, `:98`, `:191–193`; `proposedGroupCategory` in `centreLists.mjs:162–166` |
| Age bands: a fixed code, a name that can change, ages, « enfant », offered or retired. English Hills has four: Young Learners (6-12) « Enfants (6-12 ans) », Teens (13-17) « Adolescents (13-17 ans) », Adults (18+) « Adultes (18 ans et plus) », Corporate « Entreprise » | Code: 149, lines 170–189; a code never changes (`lists_security.guard_age_band`) |
| A band used by a learner cannot be deleted, only retired; a retired band is refused for a new choice | Code and local database: `catalogue_delete_age_band`, `lists_security.band_usage` (counts learners only), `lists_security.refuse('age_band', …)` |

**What the field is.** Three of the six words are ages (Enfants, Ados, Adultes) and three are kinds of course (Business, Particulier, Préparation aux examens). The field is a free description of the group's public. Migration 049 used it once, to give the « Adults » programme to the groups then marked « Adultes »; nothing has read it since.

**Corrections to the brief that started this plan.**

- `src/components/students/StudentForm.jsx` and `src/lib/studentImport.mjs` do not read or write the group category. Their « catégorie » is the learner's age band (`students.age_category`).
- Migration 055 concerns `receipts.categorie`, another column. Migrations 096, 119, 125, 128 and 141 hold earlier definitions of `save_receptionist_group`; 149 holds the latest.
- `scripts/lib/payment-tracking-sync.mjs` also writes a « categorie », on receipts, not on groups.

## Subject B — what exists

**How an invitation lives today** (code: `api/admin/invite/route.js`; migrations 042, 077, 123, 135; local database for the table shapes):

1. Staff send it. One of three commands (`prepare_role_invitation`, `prepare_family_invitation`, `prepare_teacher_invitation`) checks the sender and writes **one line per address** in `pending_roles`: the role, who invited, an expiry seven days later. A family invitation also writes waiting links to the chosen learners (`family_links`, status `pending`); a teacher invitation names the teacher record. These go away with the line.
2. The route then asks Supabase Auth to send the e-mail. **Auth creates the sign-in account at that moment**, and a trigger (`handle_new_auth_user`) creates its profile with the role `pending`.
3. The person clicks the link, chooses a password and a name; `apply_pending_role` gives the role, activates the links and deletes the line.
4. A new invitation for the same address replaces the line (same line, new role, new expiry).

| Fact | Evidence |
| --- | --- |
| No command deletes a waiting invitation, and no role may delete a line of `pending_roles` directly | Local database: `authenticated` and `service_role` hold no delete right on `pending_roles`; the read rule is admin and director only; accueil is refused everything on that table |
| Who may invite whom: director, any role; admin, parent / learner / teacher; accueil, parent / learner for an address on a learner's file | Code: `role_security.assert_transition` (077), `portal_security.queue_role_invitation` (135) |
| An account with the role `pending` opens no page and reads no business row | Code: `middleware.js:143–150`; the access rules test the role |
| Nobody can be moved back to `pending`: an account with that role never held another one | Code: `assert_transition` refuses `pending` as a requested role |
| Deleting a **profile** leaves the sign-in account (the orphan of #140) and takes the invitation line with it | Local database |
| Deleting the **sign-in account** takes its profile, its invitation line and its links with it, and the journal notes the deleted profile with the person who did it | Local database, as the database's own role, inside a command run by a signed-in director |
| The database's own role may delete a sign-in account; `service_role` may not | Local database: `has_table_privilege` yes / no. **Hosted: assumed** |
| Rows that would **refuse** the deletion of an account: finance rows, CRM rows, list edits (they name their author) | Local database: the links from `public` to accounts and profiles. An account with the role `pending` cannot have written any of them |
| Every role change, invitation and acceptance already passes one at a time through one lock (`role_security.director_guard`); invitations for one address also take a lock on that address | Code: 042, 123, 135 |
| The journal keeps identifiers and a short list of safe values; names and addresses are masked | Code and local database: `log_activity` shows `<redacted>` for a profile's address |
| An acceptance of a cancelled invitation gives nothing, and the page says « Votre invitation n’est plus valide… » | Code: `apply_pending_role` returns nothing without a line; `inscription-compte/page.jsx`, `authLinks.mjs` |

**The open pull request #140.** Its first point is confirmed by the code: the invitation commands look for a profile; when the profile is gone and the sign-in account remains, the line is written, Auth refuses to invite an address it already knows, and the screen shows « Envoi non confirmé ». Its second point (the activation page and an existing browser session) concerns a page that plan ELW-r3 rebuilt afterwards; it is **not** re-examined here.

# Scope and non-goals

**In scope:** the rule and the picker of the group category; cancelling a waiting or expired invitation; removing an account that never received a role; the orphan of #140; the release tools for 152 and 153.

**Not in scope:** any change to an existing group; a list of « kinds of course » that a centre could edit (offered as D1 = B); the learner's age band; taking access away from an account that has a role; changing who may invite whom; the e-mail templates; the activation page; the second point of #140; the online module and its files; payments and receipts.

# Options considered

## A — what the database accepts as a category

| Option | What it is | Assessment |
| --- | --- | --- |
| **A1 (recommended)** | Drop the six-word rule. A small trigger accepts: no value; one of the six historic words; or the code of one of the centre's age bands. A retired band is refused for a new choice. An unchanged value always passes | Widens only. Every existing row and every existing test value stays valid. No existing function changes |
| A2 | Drop the rule and accept any text | Simplest, but a typing error or a crafted call stores anything; the list shown on screen stops meaning something |
| A3 | A fifth editable list of categories (table, link, settings card) | The real « list » answer, but a much larger item (EDL-r2 D12 = B). Not needed for a first client |
| A4 | Store the band's name instead of its code | The name can be changed at any time (EDL-r2 D3); stored copies would go stale |

**Why the code and not the name:** a band's code never changes and its name can. The screens already turn a code into its name (`ageBandLabel`), and show an unknown value as it is, which is exactly right for the old words.

## B — what removes the sign-in account

| Option | What it is | Assessment |
| --- | --- | --- |
| **B1 (recommended)** | The cancel command deletes the invitation line and the role-less account **in one database transaction** | All or nothing. No moment where the invitation is gone and the link still opens an account. No server key involved. Depends on assumption 1 |
| B2 | The command deletes the line; then a server route asks Supabase Auth to delete the account with the service key | Uses the documented call. Two steps that cannot be one: if the second fails, the account and its working link remain and nothing is left to retry from; a re-invitation made between the two steps would be deleted with the account |
| B3 | Delete the line only (decision D5 = B) | Smallest. The link still works and leads to an account without a role; the address still shows « En attente d’activation » |

# Design

## Migration 152 — the group category

File `supabase/migrations/152_group_category_age_bands.sql` (number and name re-verified at implementation). One transaction, `set local lock_timeout = '5s'`.

**It stops before any change** unless: the ledger's ceiling is 151; `groups_categorie_check` exists with the expected definition; no object carries the new names; no group holds a value outside the six words (impossible under the rule, checked all the same).

**Changes, in order:**

1. `groups_categorie_check` is dropped.
2. A function `lists_security.group_category()` and a trigger on `groups`, before an insert or an update of `categorie`. When the value is new or has changed, it must be: empty; one of the six historic words; or the `code` of a row of `age_bands`. A retired band is refused with the existing sentence (`lists_security.refuse('age_band', …)`, « La tranche d’âge « … » est retirée. »). Any other value: « Catégorie de groupe inconnue. » (SQLSTATE `23514`, hint `lists.group_category`).
3. A function `lists_security.band_in_groups()` and a trigger on `age_bands`, before a delete: refused while a group carries the band's code, with the existing sentence « Cette tranche d’âge est utilisée ; retirez-la au lieu de la supprimer. » (`23503`, hint `catalogue.in_use`) (decision D4).

**Unchanged:** every row; every existing function, `save_receptionist_group` and the list commands included; every access rule and privilege. `lists_security.band_usage` is **not** widened: it also locks a band's ages, which have nothing to do with a group's label.

**Locks:** one short exclusive lock on `groups` (dropping a rule, adding a trigger) and one on `age_bands`. A page that reads groups waits a fraction of a second, or the migration gives up after five seconds and changes nothing.

**Tried on the local database, then cancelled:** with the rule dropped and the trigger in place, a group is saved with an age band's code.

## Application — the group category

- **The picker** (`groups/page.jsx`): the centre's offered age bands in their order, shown by name and stored by code; then Business, Particulier, Préparation aux examens. A value no longer offered stays shown on the group that holds it (the existing `keepCurrent` rule), so an old group opens on « Enfants », « Ados » or « Adultes » and can be saved without touching it. A word that is both a band's code and one of the three is listed once.
- **A new group** starts on the first line of the picker (today: « Enfants »).
- **The proposal when the programme changes** (`proposedGroupCategory`): « Particulier » for an individual programme, as today; for an adult programme with its own levels, the first offered band that is not « enfant » and starts at 18 or more (at English Hills: « Adultes (18 ans et plus) »; today: the word « Adultes »); otherwise no proposal.
- **The group list and the group page** show a band's name for a band's code, and any other value as stored.
- Nothing else reads the field.

## Migration 153 — cancelling an invitation

File `supabase/migrations/153_cancel_invitation.sql`. One transaction. Functions only.

**It stops before any change** unless: the ceiling is 152; `portal_security.queue_role_invitation` is byte for byte the definition of 135; none of the new names exists; the database's own role may delete from the Auth accounts table.

**New objects.** All run with the owner's rights and a pinned search path, check the signed-in caller themselves, and are executable by `authenticated` only (not `anon`, not `service_role`, not `PUBLIC`).

| Object | Who | What |
| --- | --- | --- |
| `public.cancel_invitation(p_invitation_id)` | Director: any role. Admin: parent, learner, teacher | Cancels that line of `pending_roles` |
| `public.cancel_family_invitation(p_link_id)` | Director, admin, accueil (the capability `invite_family`) | From a waiting family link, cancels the invitation it belongs to; only when that invitation is for a parent or a learner |
| `public.remove_pending_account(p_user_id)` (decision D7) | Director, admin | Removes an account with the role `pending` that has no invitation line. With a line, it refuses and names « Annuler l’invitation » |
| `portal_security.remove_roleless_account(p_user)` | Private; no role can call it | **The only place that deletes a sign-in account.** See its rules below |
| `portal_security.queue_role_invitation` | Re-created from the definition of 135 with one added step (decision D8) | After the address lock: a sign-in account at that address with **no profile** is removed by the private helper; if it cannot be removed, the invitation is refused with « Un ancien compte existe encore pour cette adresse. Contactez le support. » (`PT409`, hint `portal.orphan_account`) |

**What one cancellation does, in order:**

1. Reads the caller's role. Reads the line's address; no line: refusal « Cette invitation n’existe plus : elle a été acceptée, remplacée ou déjà annulée. Rechargez. » (`PT409`, hint `portal.invitation_gone`).
2. Takes the lock on that address, then the role lock, **in the order the invitation commands take them**. Reads the line again, for update; gone: the same refusal.
3. Checks the caller against the line's role, as it is **now** (a line replaced since the screen was loaded is judged on its current role). Not allowed: `42501`.
4. Finds the sign-in account of that address and locks its profile.
5. Deletes the line. Its waiting family links and its teacher record reference go with it.
6. If the account has **no role** (profile `pending`, or no profile): removes it through the private helper (decision D5 = A). If it has a role, it is left alone.
7. Writes one journal line, and answers `{ cancelled, role, accountRemoved, linksRemoved }` (accueil receives `{ cancelled }` only).

**The private helper's rules.** It removes the account only when, read under lock at that moment: it is not the caller; its profile is absent or has the role `pending`. The deletion runs in its own protected block: if any row refuses it (an author of finance, CRM or list rows, which a role-less account cannot be), the account is **kept**, the cancellation still succeeds, and the journal and the answer say the account was not removed.

**What happens to each thing.**

| Thing | After a cancellation |
| --- | --- |
| The invitation line | Deleted |
| Waiting links to learners; the teacher record named | Deleted with the line. The teacher record itself is untouched; accueil may edit its address again (the lock of migration 133 looks for a live invitation) |
| The sign-in account that never had a role | Removed, with its profile, sessions and one-time links (D5 = A) |
| The e-mailed link | Opens the existing page « Ce lien a déjà été utilisé ou a expiré… ». The sentence is not changed, so the page still says nothing about what happened to an address |
| A page the person already had open | Their session token stays technically valid until it expires (one hour in the repository's local settings; Production value to read), but it belongs to no profile and no role: every page sends them away and every read returns nothing. It cannot be renewed |
| An account with a role | Never touched |
| The person | Receives no message |

## Cancelling at the same moment as the person accepts

Both commands take the role lock first, so they run one after the other.

- **The cancellation finishes first:** the line and the account are gone. The acceptance then finds no profile and gives no role. The person sees « Votre invitation n’est plus valide… » or the expired-link page.
- **The acceptance finishes first:** the person has the role and the line is gone. The cancellation answers « Cette invitation n’existe plus… » and changes nothing. Staff then use the existing tools for an active account.

**Tried on the local database with two connections, both orders**, with a throwaway copy of the cancel command: results as above; in the second order the account kept its new role.

The same lock orders the cancellation against a new invitation for the same address and against a role change. No new lock order is introduced, so no new deadlock.

## Inviting the same address again afterwards

- **After a cancellation with the account removed:** the address is as new. The invitation creates a new account and sends a new link. The old link stays dead.
- **After a cancellation where the account was kept** (D5 = B, or a refused deletion): as today for a waiting account, a new link is sent and the old one stops working at that moment.
- **An orphan (#140):** with D8 = A the invitation removes it and continues. The route also stops answering « Envoi non confirmé » when Auth says the address already exists: it shows « Un compte existe déjà pour cette adresse. Contactez le support. »

## What the journal keeps (decision D9)

One line per cancellation in `activity_log`, written by the command: action `DELETE`, table `pending_roles`, the line's identifier, the person who cancelled, and: the role, who had invited, when it had been sent and when it expired, how many waiting links went with it and for which learners (identifiers), the teacher record (identifier), whether an account was removed or kept. **Not the e-mail address**, as for every other journal line about people. The removal of the profile writes the existing journal line (« profil supprimé », role `pending`) in the canceller's name. No reason is asked: a mistake is the reason.

The journal screen needs a French sentence for the new line (« Invitation annulée »); PR #286 is rewriting that screen's wording, so the implementation adds its sentence on top of it.

## Application — invitations

- `src/lib/portal.js`: three calls, with the French sentences of the refusals.
- `src/lib/invitations.mjs`: who may cancel which line (pure, tested), for the two settings lists.
- `settings/page.jsx`: « Annuler » in « Invitations en attente »; on a waiting account in « Utilisateurs », « Annuler l’invitation » or « Supprimer ce compte ». Confirmation: « Annuler l’invitation de {adresse} ? Le lien déjà envoyé ne fonctionnera plus. »
- `FamilyLinksPanel.jsx`: « Annuler l’invitation » on a waiting line, for the roles that may invite a family.
- `api/admin/invite/route.js`: the sentence for an address Auth already knows; the refusal `portal.orphan_account` passes through like the other `portal.*` refusals. **No new use of the service key.**
- The cancel actions are direct database calls with the caller's own session, like « Retirer l’accès » today. They work when the role's module is switched off: a cancellation only closes.

## `scripts/centres`, a new centre's build and the reference digests

| Item | Effect |
| --- | --- |
| A new centre's build | Applies 152 and 153 with the other migrations. Its group form offers the bands of its own sheet from the first day. No step of « new center » changes |
| `releases/152_precheck.sql`, `152_probes.sql`, `153_precheck.sql`, `153_probes.sql` | New, in the form of the 151 files: counts and yes / no values only |
| The release wrapper of each migration | Generated by `make-wrapper.mjs` from two local builds (before and after), as for 151. No change to the generator |
| **The nine digests** | They are computed from a clean build at the centre's ceiling, not stored in the repository, so nothing is re-recorded by hand. 152 changes the digests of constraints, functions and triggers; 153 changes the digest of functions. The wrapper's pre and post images carry the expected values |
| `proof.mjs` | One more named check: a group saved with one of the centre's own bands is accepted, in the transaction that is always cancelled. `pending_roles` stays in its list of tables that must be empty |
| `status.mjs`, `update.mjs`, `repair.mjs`, the sheet, the register, the known differences | Unchanged |
| The demonstration centre and any centre still in set-up | Catch up through the wrappers, as item 4 describes |

# Release

## One migration or two (decision D10)

**Two, in two pull requests, the category first.** The subjects share no object. 152 cannot lose anything and unblocks a first client. 153 removes accounts, rests on an assumption that only a pre-check on the hosted database can settle, and will draw the longer review. Keeping them apart means a question on 153 never holds 152 back, and each can be put back alone. The cost: two windows and two reviews per centre. One migration is offered as D10 = B.

## Order of database and code

Binding, from [item 4's release rule](new-centre-scripts.md#the-release-rule-for-a-shared-codebase): **database first in every `live` centre, then the merge.**

| | Today's application on the new database | The new application on the old database |
| --- | --- | --- |
| 152 | Works: it offers the six words, all still accepted | **Does not:** a band chosen as category is refused by the old rule. Never merge before the apply |
| 153 | Works: it does not know the new commands. One visible change at once: an invitation now clears an orphan account (D8) | **Does not:** « Annuler » calls a command that is not there. Never merge before the apply |

## Pre-checks on real data — counts only, read-only, per centre

To be run by `centres update check` on an approval of yours. **Described here, not run.** No name, address or record content is selected.

**Before 152**

| # | Count | Expected | If different |
| --- | --- | --- | --- |
| K1 | Ledger ceiling; rows for 152 | 151; 0 | Stop |
| K2 | `groups_categorie_check` has its expected definition; the new names are absent (yes / no) | yes; yes | Stop |
| K3 | Groups per category: each of the six words, and none | Information; no other value can exist | Another value: stop |
| K4 | Age bands: total; offered; whose code equals one of the six words | Information. Zero offered bands means the picker shows the three words only | — |

**Before 153**

| # | Count | Expected | If different |
| --- | --- | --- | --- |
| V1 | Ledger ceiling; rows for 153 | 152; 0 | Stop |
| V2 | `queue_role_invitation` equals the definition of 135; the new names are absent (yes / no) | yes; yes | Stop |
| V3 | **The database's own role may delete from the Auth accounts table (yes / no); Auth tables that point to an account and would refuse its deletion (number)** | yes; 0 | **Stop; the plan comes back to the owner (option B2)** |
| V4 | Invitation lines: per role; still valid and expired; without inviter or without expiry (lines from before migration 042) | Information | — |
| V5 | Accounts with the role `pending`: total; with a line; without; with a name already filled | Information, for D7 | — |
| V6 | Sign-in accounts with no profile: total; of which named by a finance, storage or CRM row | Information, for D8. The second number is the accounts an invitation would refuse to clear | — |
| V7 | Role-less accounts named by any row that refuses their deletion | 0 | Information; such an account would be kept by a cancellation |
| V8 | Profiles whose address differs from their sign-in account's address | Information (the invitation commands already refuse these) | — |
| V9 | Waiting family links; of which on an expired invitation | Information | — |
| V10 | Auth settings, read by the operator on the platform, not by SQL: lifetime of an e-mailed link; lifetime of a session | Information, for the table « What happens to each thing » | — |

## Steps and owner gates

Each line is asked for separately, for 152 and again for 153.

| Step | Owner gate | Action |
| --- | --- | --- |
| G0 | Approval of this plan, D1–D11 answered | — |
| G1 | (same) | Implementation on its own pull request; CI with the upgrade rehearsal; independent review launched by the owner. Not merged |
| G2 | « Approve the pre-checks » | `centres update check` from the reviewed commit. Reads only |
| G3 | « Approve the backup » (decision D11) | The small export, or a proved dump |
| G4 | One approval naming the release, the migration's fingerprint, the window and the centres by key | `centres update`: local rehearsal, then per centre dry run, apply, post-checks in the wrapper |
| G5 | Same approval as G4 | Merge, after the apply; deployment Ready per centre |
| G6 | — (the owner's own look) | 152: a new group with one of the bands; an old group opened and saved unchanged. 153: with an address of your own, invite, cancel, open the link (expired page), invite again |
| G7 | — | Closeout record in the next pull request that goes to an independent review |

No step runs during an online lesson.

## Undo, and what cannot be undone

- **Application:** revert the pull request first, in both cases.
- **152:** `scripts/rollback/152_group_category_age_bands_restore.sql` drops the two triggers and their functions and re-creates the six-word rule. **It stops before any change when a group carries a value outside the six words**, which is the case as soon as one group was saved with a band. Then the choice is yours: leave 152 in place, or give those groups one of the six words first. No data is lost either way.
- **153:** `scripts/rollback/153_cancel_invitation_restore.sql` drops the four new functions and puts `queue_role_invitation` back to its definition of 135. **A cancelled invitation and a removed account do not come back**; the person is invited again. The journal lines stay.
- Both restores run only on your approval, after the application is reverted, through the same dry run and real run as an apply.

# Security boundaries

- **Who may cancel equals who may send.** Director: all. Admin: parent, learner, teacher. Accueil: parent and learner, and only through a waiting link on a learner's file. The check is made in the database on the line's current role; the screens only hide what would be refused.
- **Accueil still cannot read the invitation list.** She acts from the family link she can already see, and learns only that the invitation is cancelled.
- **A removal can only reach a role-less account.** The condition is read under lock in the one private helper. An account with any role, the caller's own account and the last director cannot be reached by it.
- **New standing capability:** a command of the application can delete a sign-in account. It is bounded by the point above, holds no key, and is closed to `anon` and to `service_role`.
- **No address is disclosed.** The commands take identifiers, never an address, and answer nothing about whether an account existed, except to the direction.
- **The expired-link page is unchanged,** so a stranger who receives a cancelled invitation learns nothing more than from any old link.
- **A cancelled person's open session** is described above: valid for its remaining minutes, without any role.
- **The group category stays a label.** The new rule is checked in the database for both ways of writing; nothing decides access, price or placement from it.
- **The anonymous role gets nothing** from either migration. Each centre keeps its own database; this is not a wall between centres.

# Invariants

1. No existing group's category changes, in any centre, at either release.
2. Every value accepted today for a group category is accepted after 152.
3. After 152, a group category is empty, one of the six historic words, or the code of an age band of that centre.
4. A cancellation never changes or removes an account that holds a role.
5. After a successful cancellation, no later sign-in can obtain the cancelled role from that invitation.
6. A cancellation and an acceptance of the same invitation never both succeed.
7. Nobody cancels an invitation for a role they may not invite.
8. No command of the app leaves a sign-in account without a profile.
9. No online file and no online database object changes.
10. Migration 152 changes no function that exists today; migration 153 changes one, by one added step.

# Test strategy

**New, migration 152:**

- `scripts/test-group-category-152.sql`: each of the six words, an empty value, an offered band, a retired band (refused for a new choice, kept on a group that already has it), an unknown text (refused); through the direct write as director and through `save_receptionist_group` as accueil; deleting a band a group uses is refused, retiring it is not; a band's ages can still be edited while only a group uses it.
- `scripts/test-group-category-152-upgrade.mjs`: 151 → 152 on the usual fixture and on an empty database; every existing group unchanged; each stop; a second apply refused; digests of untouched objects equal; the restore script, including its stop once a band is in use.
- Unit cases for the picker: English Hills' lists give four bands then three words; an invented centre's lists give its own bands; an old word stays shown on its group; a word that is also a band's code appears once; no band offered.
- Browser, synthetic data: a new group saved with a band; an old group opened and saved with its old word; the list shows the band's name.

**New, migration 153:**

- `scripts/test-cancel-invitation-153.sql`: the full table of who may cancel which role, by each of the six roles and a signed-out caller; accueil through a link only, refused on a teacher or staff invitation; a line replaced by a staff invitation is refused to an admin; an expired line; a line whose account has a role (line deleted, account kept); an account named by a row that refuses its deletion (kept, reported); waiting links and the teacher reference gone, the learners and the teacher record untouched; accueil may edit the teacher's address again; the journal line and its content, with no address in it; `remove_pending_account` refused on an account with a role, on oneself, and when a line exists; the orphan cleared by a new invitation, and refused when it cannot be.
- `scripts/test-cancel-invitation-concurrency.py`: cancellation against acceptance, both orders; against a new invitation of the same address; against a role change of the same account; two cancellations of the same line; none may deadlock, each ends in one of the two described states.
- `scripts/test-cancel-invitation-153-upgrade.mjs`: 152 → 153 on a fixture with waiting, expired and old-format lines, waiting accounts and one orphan; every line and account unchanged by the migration itself; each stop; the restore script.
- Local end to end with the Auth service and the mail catcher: invite, cancel, the link opens the expired page, no account is left, invite again, the new link reaches the activation form; and a person who had the activation form open at the moment of the cancellation.
- Browser, synthetic data: the three screens, per role; the confirmation; the refusal sentences.
- `centres`: a new centre at 153 passes its proof with the new check; `update check` with the new files on centres at 151 and 152.

**Existing expected values that must change (each comes back to the owner before it is changed):**

| File | Today | After |
| --- | --- | --- |
| `scripts/record-lists-baseline.mjs` (line 163) and `scripts/fixtures/lists-baseline.json` | A new group starts on `categorie: 'Enfants'` | The first line of the picker |
| `scripts/test-lists-client.mjs` (line 223) | An adult programme proposes « Adultes » | The adult band's code |
| `scripts/fixtures/receptionist-function-classification.json` | — | The new functions, classified |
| `scripts/test-client-first-days.mjs` | The invitations list has no action | « Annuler » present |
| Upgrade tests that would now also apply 152 or 153 | Run to the newest migration | Bounded at their own ceiling. No assertion removed |

**Must pass unchanged:** `scripts/test-receptionist-online-pinned.mjs`; the anonymous-privileges ratchet; `scripts/test-portal-readiness*.{sql,mjs,py}`, `scripts/test-receptionist-family-invitations.sql`, `scripts/test-invitation-activation-equivalence.sql` and `scripts/test-email-links*.mjs` (no invitation or acceptance behaviour changes, except the orphan step); every test fixture that inserts a group with one of the six words.

# Stop conditions

Stop and report, without working around it, when:

1. Any existing group's category would have to change, or a reader of the category that this plan does not list is found.
2. A function other than `queue_role_invitation` would have to be re-created.
3. Pre-check V3 answers no, or the deletion of a sign-in account on a hosted database behaves differently from the local one.
4. A cancellation could reach an account that holds a role, in any test.
5. Any online file or online database object would have to change.
6. A pre-check differs from its expected value, in any centre; any guard, dry run or post-check of `centres update` fails.
7. A path outside the manifest is needed, or a Production read by the implementation task.
8. An existing test's expected value other than those listed above would have to change.

# Documentation to update

At implementation: [PRODUCT_RULES](../../ai/PRODUCT_RULES.md) (the group category; invitations can be cancelled), [SECURITY_RULES](../../ai/SECURITY_RULES.md) (who may cancel; the one place that removes a sign-in account), [ARCHITECTURE](../../ai/ARCHITECTURE.md) and [FEATURE_INDEX](../FEATURE_INDEX.md), [WORKFLOWS](../../ai/WORKFLOWS.md) (the operator no longer removes a wrong invitation by hand), the `scripts/centres` README, the help guide's page on invitations if it describes them, a new ADR for « the app removes role-less sign-in accounts in the database » (next free number, proposed until accepted), a note in [EDL-r2](editable-lists.md) that D12 is settled here. At closeout: [CURRENT_STATE](../../ai/CURRENT_STATE.md), [OWNER_DECISIONS](../../ai/OWNER_DECISIONS.md) (the deferred line of #140 answered), the [plans index](README.md).

# Owner decisions required

**Answered on 2027-01-01: D1–D11 = A** ([approval record](#approval-record)). The table below is kept as it was put to the owner.

Each line blocks implementation unless it says otherwise. « A » is the recommended answer everywhere.

| # | Question | A (recommended) | B | Blocks |
| --- | --- | --- | --- | --- |
| **D1** | What does the group « Catégorie » offer? | The centre's own age bands, then Business, Particulier and Préparation aux examens, in every centre. This is your approval of 2027-01-01 | The three other words also become a list each centre edits in Paramètres. A larger item, with its own table and card | 152 |
| **D2** | What does the database accept as a category? | Only a value from the list: the six historic words or one of the centre's age bands. A wrong value is refused | Any text. Simpler, but nothing stops a wrong value | 152 |
| **D3** | English Hills' existing groups | Untouched, as you approved. Old groups keep « Enfants », « Ados », « Adultes »; new groups show « Enfants (6-12 ans) » and so on; « Business » stays next to your band « Entreprise » | Later, a one-time step rewrites the old words into your bands (Enfants → Enfants (6-12 ans), and so on). It changes existing groups and needs its own approval and counts | Nothing; B would be a later item |
| **D4** | Deleting an age band that a group uses as its category | Refused; the band is retired instead, as when a learner uses it | Allowed; those groups then show the band's old code as plain text | 152 |
| **D5** | What does cancelling do to the sign-in account created by the invitation? | It is removed when it never received a role. The e-mailed link stops working and the address is free again | It stays. The invitation is gone, but the link still lets the person choose a password, with no access, and the address still reads « En attente d’activation » | 153 |
| **D6** | Who may cancel? | Whoever may send: the director, any invitation; an admin, parent / learner / teacher; accueil, parent / learner from the learner's file | Director and admin only. Accueil asks them, as she does today to resend | 153 |
| **D7** | Accounts « En attente d’activation » with no invitation left (for example an invitation that expired) | The director and the admin can remove them from Utilisateurs | Not in this release; they stay listed until invited again | 153 (scope) |
| **D8** | An old sign-in account with no profile at the invited address (pull request #140) | A new invitation clears it by itself when nothing refers to it; otherwise a clear sentence asks for the support | Clear sentence only; the operator removes such an account by hand, on your approval each time | 153 (scope) |
| **D9** | What does the journal keep about a cancellation? | Who cancelled, when, which role, who had invited, the learners or teacher record concerned, and whether an account was removed. Not the e-mail address, as elsewhere in the journal. No reason asked | The same, plus the e-mail address of the person invited by mistake, kept in the journal for good | 153 |
| **D10** | One release or two? | Two migrations (152 category, 153 invitations), two pull requests, the category first. A question on one never delays the other | One migration and one release for both: one window and one review, but the category waits for the invitations | Both |
| **D11** | A backup before each release | The small export used for 151: for 152, the rule that is dropped and each group's category; for 153, the definition of the one command that is replaced. Neither migration deletes a row | A full proved dump of each centre that holds real data before each of the two | Step G3 only |

# What could not be confirmed

1. Whether the hosted database's own role may delete a sign-in account (pre-check V3). The whole of option B1 rests on it.
2. Whether a row deletion in the Auth accounts table is, on the hosted Auth version, equal to the platform's own « delete user ».
3. How Auth answers a second invitation for an unconfirmed account.
4. Every Production count: groups per category, invitation lines, waiting accounts, orphans.
5. The Production lifetimes of an e-mailed link and of a session.
6. The screens, in a browser.
7. Whether the second point of pull request #140 still exists after plan ELW-r3.

# Approval record

**APPROVED, PLAN ONLY.** Written by the plan's author on the coordinator's instruction; the owner's words, the offer they answer and the reviewed head are as the coordinator recorded and relayed them.

- **Approver and date:** Maroine (owner), 2027-01-01.
- **Revision and exact head:** GCI-r1 at `198babbd93b1fe3b501d0243863c353f260c5427` (Verify run 53139935391 green, documents lane).
- **Independent review:** of that head, launched by the owner. The owner's approval answers an offer that was conditional on the verdict READY FOR FINAL REVIEW; the review's text was not given to the author and is not reproduced here.
- **Owner's words:** « Ready, approve plan », in answer to the offer « if the review says READY FOR FINAL REVIEW and you accept option A for all 11 decisions ».
- **Answers: D1–D11 = A**, each the recommended option: **D1** the group « Catégorie » offers the centre's own age bands, then Business, Particulier and Préparation aux examens; **D2** the database accepts only the six historic words or one of the centre's age bands; **D3** English Hills' existing groups are untouched; **D4** deleting an age band that a group uses is refused; **D5** a cancellation removes the sign-in account that never received a role; **D6** whoever may send an invitation may cancel it; **D7** the director and the admin can remove a waiting account with no invitation left; **D8** a new invitation clears an old sign-in account without a profile when nothing refers to it; **D9** the journal keeps who, when, which role and what was removed, not the e-mail address; **D10** two migrations and two pull requests, the category first; **D11** the small export before each release.
- **Scope of the approval:** this plan only. **Not approved:** the start of either implementation, which is asked for separately; every pre-check (G2), backup (G3), release (G4) and merge (G5, and the merge of this pull request), each of which keeps its own gate and needs the owner's own explicit yes.

## IMPLEMENTATION CONTRACT

*Written for D1–D11 = A, the answers of the [approval record](#approval-record). The plan is approved; each implementation still starts only on the owner's separate yes.*

### Scope

Two pull requests, in this order, each Tier 3 with its own independent review and its own release: **PR 1** migration 152 and the group category; **PR 2** migration 153 and the cancellation. With D10 = B, one pull request and one migration carrying both.

### Prerequisites

- Owner approval recorded in this plan with the exact answers to D1–D11 (done: revision GCI-r1, 2027-01-01, D1–D11 = A, reviewed head `198babbd93b1fe3b501d0243863c353f260c5427`; see the [approval record](#approval-record)). The owner's separate yes to start the implementation.
- `origin/main` re-read: the next free migration numbers, the latest definitions of `save_receptionist_group` and `portal_security.queue_role_invitation`, and the state of PR #286 (it edits `groups/page.jsx` and the journal screen).
- A private local stack; no Production access.

### Module manifest

| | PR 1 (152) | PR 2 (153) |
| --- | --- | --- |
| Migration | `supabase/migrations/152_group_category_age_bands.sql` | `supabase/migrations/153_cancel_invitation.sql` |
| Restore | `scripts/rollback/152_group_category_age_bands_restore.sql` | `scripts/rollback/153_cancel_invitation_restore.sql` |
| Application | `src/app/(admin)/groups/page.jsx`, `src/app/(admin)/groups/[id]/page.jsx`, `src/lib/lists/centreLists.mjs` | `src/lib/portal.js`, `src/lib/invitations.mjs`, `src/app/(admin)/settings/page.jsx`, `src/components/students/FamilyLinksPanel.jsx`, `src/app/api/admin/invite/route.js`, the journal screen's wording |
| Centres | `scripts/centres/releases/152_*.sql`, `scripts/centres/proof.mjs`, README | `scripts/centres/releases/153_*.sql`, README |
| Tests | The new files and the listed changed values | The new files, the listed changed values, the function-classification fixture |
| Documents | As listed above | As listed above, and the new ADR |

No other path. In particular: no online file, `roleAccess.mjs`, `middleware.js`, the activation page, the e-mail templates, `update.mjs`, `status.mjs`, `make-wrapper.mjs`.

### Invariants

The ten [invariants](#invariants), each with a test that names it.

### Acceptance

1. CI green on the exact head, upgrade rehearsals included.
2. The local evidence of the test strategy, recorded in this plan's implementation record, with the changed expected values listed one by one and the owner's yes for each.
3. For PR 2: the two-connection runs of every pair in the concurrency test, both orders.
4. The digests of every object the migration does not name are equal before and after.
5. Independent review of the exact head: READY FOR FINAL REVIEW.

### Stop conditions

The eight [stop conditions](#stop-conditions).

### Docs and status reporting

The implementation record in this plan (what was built, changed expected values, differences from the plan, local evidence); then the implementation handoff of [AGENTS](../../../AGENTS.md#implementation-handoff) with the exact head and the CI run. Release steps G2–G7 are asked for one by one and are not part of the implementation task.

# Implementation record — PR 1 (migration 152)

**IMPLEMENTED ON A PULL REQUEST, NOT APPLIED, NOT MERGED** (as of 2027-01-01). Pull request [#289](https://github.com/elforssa/english-hills-admin/pull/289), Tier 3, branch `claude/group-category-152-e41902`; the exact head and its Verify run are given in the pull request and the handoff, not here. Nothing of PR 2 (153). No Production or hosted database was read.

## Prerequisites

1. `origin/main` at `4a7d4e6…` (PR #286 merged, so `groups/page.jsx` was built on its version); latest migration 151; 152 free.
2. The latest definition of `save_receptionist_group` is migration 149's (150 and 151 do not re-create it); 152 re-creates no function.
3. Readers and writers of `groups.categorie`: the group form, card and table (`groups/page.jsx`), the group page (`groups/[id]/page.jsx`), `save_receptionist_group` (writes `p_changes->>'categorie'` as given), the direction's direct write (RLS), and the test fixtures that insert one of the six words. Two more readers, neither listed by the plan, were found and not changed (difference 8): the journal (`src/lib/ui/activityLog.mjs` labels the field « Catégorie » and shows every stored value as it is) and the help guide (`GuideContent.jsx` names the field only).
4. Private local stack `gci152` and the suites' own stacks; invented data only.

## What was built

As the [module manifest](#module-manifest) lists for PR 1:

- **Migration 152** (`supabase/migrations/152_group_category_age_bands.sql`): locks `groups` and `age_bands`; the four stops (55000); drops `groups_categorie_check`; adds `lists_security.group_category()` with the trigger `groups_category_guard` (before insert or update of `categorie`) and `lists_security.band_in_groups()` with the trigger `age_bands_groups_guard` (before delete); revokes both functions from every client role. **Restore** (`scripts/rollback/152_group_category_age_bands_restore.sql`): stops on a half-applied 152 and once a group carries a value outside the six words; otherwise removes the four objects and re-adds the 001 rule; keeps ledger row 152.
- **Application:** `centreLists.mjs` gains `groupCategoryOptions`, `defaultGroupCategory`, `groupCategoryLabel`, the two word lists, and `proposedGroupCategory` now proposes the first active adult band from 18 years; the group form starts on the picker's first line, offers the bands by name then the three words, and keeps an old value first; the list, cards and group page show the band's name.
- **Centres:** `releases/152_precheck.sql` (K1–K4 of the plan, read-only) and `releases/152_probes.sql` (after-checks of the wrapper); `proof.mjs` saves a group with the centre's first age band in a cancelled transaction of its own; README rows.
- **Tests:** `scripts/test-group-category-152.sql`, `scripts/test-group-category-152-upgrade.mjs`, `scripts/test-group-category-client.mjs`; wired into `package.json` (`test:lists`, `test:group-category-upgrade-local`) and Verify (the 151 → 152 step in the upgrade shard, the SQL suite in `sql-and-concurrency`).
- **Documents:** PRODUCT_RULES, SECURITY_RULES, ARCHITECTURE, FEATURE_INDEX, the D12 note in EDL-r2, this record.

## Changed expected values of existing tests

The list below was sent to the owner through the coordinator. **The owner answered « Accept all three »** (2027-01-01, as the coordinator relayed it): the value of `test-lists-client.mjs`, the two upgrade rehearsals below, and the ten differences. Each test keeps every check it had.

| File and line | Before | After | Why |
| --- | --- | --- | --- |
| `scripts/test-lists-client.mjs` lines 222–224 | an adult programme (`Adults`) proposes « Adultes » | the adult band's code, `Adults (18+)` (changed, with its message) | D1: the category offers the centre's bands; the proposal follows. |
| `scripts/record-lists-baseline.mjs` line 163 and `scripts/fixtures/lists-baseline.json` | a new group starts on `categorie: 'Enfants'` | — | Not needed: the script runs only at base commit `0430f79` and the baseline holds no category for a new group. |
| `scripts/fixtures/receptionist-function-classification.json` | — | — | Not needed: it lists `public` functions only; 152 adds two in `lists_security` (Verify `sql-and-concurrency` green). |

**Upgrade tests bounded at their own ceiling (separate group, accepted):** 152 stops unless the ledger's ceiling is 151. Two existing rehearsals applied every later migration file with `psql` without writing the ledger, so 152's first stop refused them: `scripts/test-online-room-reliability-upgrade.mjs` (the loop at line 151, files above 129) and `scripts/test-online-session-evidence-upgrade.mjs` (line 154, files above 130). Each loop now records the ledger row of every file it applies, as a real release does; no assertion or other line changed, and no online application code, migration or other online test. No other upgrade test applies 152 outside the CLI.

## Differences from the plan, accepted by the owner

Covered by the owner's « Accept all three » (2027-01-01). The journal showing a band's name instead of its code is a possible later piece, not approved.

1. « An empty value » is read as no value (NULL); an empty text stays refused, as under the 001 rule.
2. The group trigger reads the band under a key share lock (the precedent of 149's `guard_teacher_levels`), and a two-connection test proves a band deletion and a group save cannot both succeed, both orders.
3. The deletion refusal uses the lists' existing in-use sentence, « Cette tranche d’âge est utilisé ; retirez-le au lieu de le supprimer. », with detail `{"groups": n}`.
4. The proof's check is a second cancelled transaction in `proof.mjs`, because `scripts/centres/steps/sql.mjs` is outside the manifest.
5. Stop 4 cannot be reached behind stop 2 (a group outside the six words cannot exist while the 001 rule stands); the pre-check K3 covers it.
6. « The usual fixture » was read as synthetic business rows written by the rehearsal (the repository has no seed fixture).
7. The category select gained `id`/`htmlFor` for its label.
8. The journal and the help guide read the category and are not listed by the plan (stop condition 1 names « a reader … that this plan does not list »). Neither was changed (accepted): the journal shows the stored code, for example `Teens (13-17)`, as it shows other codes.
9. No multi-centre case in `test-centres-update-local.mjs` (outside the manifest); the release files are tested in the upgrade rehearsal instead.
10. The probes also check that no `groups` or `age_bands` row has a new `updated_at`.

## Local evidence (synthetic data, private stacks, 2027-01-01)

| Acceptance | Evidence |
| --- | --- |
| 1 (new suites) | `test-group-category-152.sql` PASS at 152; `test-group-category-152-upgrade.mjs` PASS on stack `gci152` (pre-check, the stops, probes, `supabase migration up`, catalogue difference = the rule removed and four objects added, nine digests, second apply refused, restore and its two stops, business rows, every value saved again both ways, the race both orders, clean reset equal); `test-group-category-client.mjs` PASS. |
| 1 (touched suites) | `test-lists-calls`, `test-lists-ratchet`, `test-list-cards`, `test-centre-own-levels` PASS; `test-lists-client` PASS with the accepted value; `test-online-room-reliability-upgrade` (from 128) and `test-online-session-evidence-upgrade` (from 129) PASS on stack `gci152` with the ledger rows, followed by the 151 → 152 rehearsal PASS again; `test-centres-new-local` PASS (135 checks, with the proof's new check); `test:middleware` PASS (18606); `test-rendering-rule` PASS; lint (warnings only, none in the changed files) and production build pass. |
| Browser | Built app on stack `gci152`, invented director: English Hills' picker (four bands then three words, starts on « Enfants (6-12 ans) »); proposals (Adults → « Adultes (18 ans et plus) », One-to-One → Particulier); a group saved with « Adolescents (13-17 ans) »; an old « Adultes » group opened on its word and saved unchanged; list and group page show the names. Invented second centre (bands « Petits (4-10) », « Grands (11-99) », English Hills' retired): picker shows its bands only; a group saved with « Grands (11-99) »; a group on a retired band opens on it and saves unchanged. |
| 4 | Digests of every object 152 does not name are equal before and after (the upgrade rehearsal). |
| Not run locally | The suites wired to the shared stack's container (`test-receptionist-function-classification`, `test-receptionist-online-pinned`, `test-capability-parity`): Verify `sql-and-concurrency` is the reference, green. |

## Review finding 1 — a new group opened before the lists load (owner « Fix it first », 2027-01-01)

- **Finding.** In `src/app/(admin)/groups/page.jsx` a new group form opened before the centre's lists were loaded started on « Business » (`groupCategoryOptions` offers the three words while no band is loaded), and the « lists read » effect kept it (`f.categorie || defaultGroupCategory(lists)`). The plan says a new group starts on the first line of the picker.
- **Fix.** Two helpers in `src/lib/lists/centreLists.mjs`. `newGroupCategory(lists, current)` keeps a value already chosen; otherwise it gives no value while the lists are not loaded and the first line of the loaded picker once they are. `newGroupOnListsRead(form, lists)` is the effect's former body, returning the form unchanged for an existing group (`id`), a form already on a programme, or lists not loaded. The form takes its first category from `newGroupCategory`, and its effect calls `newGroupOnListsRead`. While the lists are not loaded and no category is set, the picker draws a blank first line, so no value shows as chosen. Saving stays refused by `listsRefusal`, as before. No expected value of an existing test changed, and migration 152, its restore, the release files, `scripts/centres` and the online module are untouched (MD5 still `ead48efb2b9b6145cc45dc9e003755d0`).
- **Test.** `scripts/test-group-category-client.mjs` gains behaviour cases that run the helpers:
  - lists loading or unreadable, then loaded: no category, then « Young Learners (6-12) » (an invented centre: its own first band);
  - loaded from the start: the first line, and a second read changes nothing;
  - a category chosen before or after the lists arrive is kept;
  - an existing group (an old word, a retired band, none) is kept under loading, unreadable and loaded lists;
  - unreadable or loading lists refuse saving.

  The two source-text checks that matched the old expressions (`categorie: defaultGroupCategory(lists)` and `categorie: f.categorie || defaultGroupCategory(lists)`), which hid the defect, are replaced by these cases. Three source checks remain, proving that the form calls the two helpers and draws the blank line. Run against b9044a4's page logic, copied verbatim, the « loading, then loaded » case fails: the form opens on « Business » and keeps it. The other cases pass there too and guard the rest of the behaviour.

# Release record — migration 152 (2027-01-01)

**RELEASED on English Hills (centre `home`).** Step G7, folded into PR 2. Source: the coordinator's record in the [SaaS ledger](../../ai/SAAS_LEDGER.md) and the [CURRENT_STATE closeout](../../ai/CURRENT_STATE.md#group-category-gci-r1-pr-1-migration-152--released-2027-01-01); the private kit `2027-01-01-pre-152` holds the reports.

| Step | Record |
| --- | --- |
| G2 | Read-only pre-check passed at 23:42:38 UTC, result 0: `home` at 151, equal to the clean build and its state record (only the known storage TRUNCATE guards difference); no row 152; the historic rule as expected and the new names free; no group outside the six words; no age band coded as one of them. |
| G3 | Small backup `export-151` (D11): the rule 152 removes, from a clean build at 151, with the reviewed restore script; rehearsed on a private stack (dry run, apply, second apply refused, restore back to the 151 digests). |
| G4 | Approved with migration MD5 `ead48efb2b9b6145cc45dc9e003755d0`, centre `home` only, window 2027-01-01T23:50:13Z – 2027-01-02T02:50:13Z. Run by the owner: checks and dry run passed, applied, `verify` clean, both exit 0, finished by 23:52 UTC; nine digests equal the clean build at 152 except the known storage guards difference; state record at 152. |
| G5 | #289 squash-merged as `3922e65011f62c0b7673da7340c97bcc8dea8f7a` at 23:55:43 UTC from reviewed head `9bd8fb6ed646fc379dc10c9b34d71f89e72d2dd1`; GitHub `Production` deployment `9014496049` `success` at 23:58:38 UTC; anonymous checks as expected; the file of 152 has the same MD5 on `main` and on Production. |
| G6 | The owner's look at the group screens: « All looks right ». |
| Open | No restore run on Production; the deletion of the two temporary keys is not confirmed in the record. |

# Implementation record — PR 2 (migration 153)

**IMPLEMENTED ON A PULL REQUEST, NOT APPLIED, NOT MERGED** (as of 2027-01-02). Pull request [#290](https://github.com/elforssa/english-hills-admin/pull/290), Tier 3, branch `claude/cancel-invitation-153-a77338`; the exact head and its Verify run are given in the pull request and the handoff, not here. Started on the owner's « Yes, start it » (2027-01-02). No Production or hosted database was read by the implementation.

## Prerequisites

1. `origin/main` at `3922e65…` (PR 1 merged); latest migration 152 on `main` and on Production; 153 free.
2. **Pre-check V3, answered on Production before the start** (the coordinator, one read-only query through the linked CLI, 2027-01-02): the database's own role may delete from `auth.users` (yes, with row security bypassed); Auth tables that point to an account and would refuse its deletion: **0** (all cascade, one sets null); no delete trigger on that table. The plan's one assumption about the hosted database holds. V1, V2, V4–V9 are left for the full pre-check (G2).
3. The latest definition of `portal_security.queue_role_invitation` is migration 135's (verified: no later migration re-creates it); 153 re-creates it from that text with one added step. No other existing function is re-created (stop condition 2).
4. Private local stack `gci153` (its own project id and ports), invented data only.

## What was built

As the [module manifest](#module-manifest) lists for PR 2:

- **Migration 153** (`supabase/migrations/153_cancel_invitation.sql`, one transaction, `lock_timeout` 5 s): four stops (`55000`) before any change — the ledger's ceiling is 152 and no row 153; `queue_role_invitation` is 135's definition (MD5 of its body, `security definer`, pinned search path); none of the four new names exists; the database's own role has usage on `auth`, may delete from `auth.users` and is not held back by row security. Then the four functions of the [design](#migration-153--cancelling-an-invitation), revoked from PUBLIC, `anon`, `authenticated` and `service_role`, and execute granted to `authenticated` on the three commands only; `queue_role_invitation` re-created with the D8 step. **Restore** (`scripts/rollback/153_cancel_invitation_restore.sql`): stops on a half-applied 153 (parts 1–4 of 5); on an unapplied one it says so and changes nothing; otherwise drops the four functions and re-creates 135's invitation command; keeps ledger row 153.
- **Application:** `portal.js` (three calls); `invitations.mjs` (`canCancelInvitation`, `pendingAccountAction`, the labels, confirmations and result sentences, `isAddressKnownToAuth`); Paramètres (« Annuler » on each cancellable line of « Invitations en attente »; « Annuler l’invitation » or « Supprimer ce compte » on a waiting account in « Utilisateurs »; both reload after); « Comptes famille » (« Annuler l’invitation » on a waiting line, for `canInvite`); the invite route (409 with « Un compte existe déjà pour cette adresse. Contactez le support. » when Auth refuses an address it knows; no new use of the service key); the journal (`rowActionLabel`: « Invitation annulée » for a `pending_roles` deletion whose written keys include `cancelled`; French labels for the new keys).
- **Centres:** `releases/153_precheck.sql` (V1–V9, read-only, one JSON line; `ok` needs V1, V2 and V3; V4–V9 counts for information) and `releases/153_probes.sql`; README row. No step of `scripts/centres` changes; a new centre's build applies 153 with the other migrations.
- **Tests:** `scripts/test-cancel-invitation-153.sql`, `scripts/test-cancel-invitation-concurrency.py`, `scripts/test-cancel-invitation-153-upgrade.mjs`, `scripts/test-cancel-invitation-client.mjs`; wired into Verify (the 152 → 153 step in the upgrade shard, the SQL suite and the races in `sql-and-concurrency`) and `package.json` (`npm test`, `test:cancel-invitation-upgrade-local`). The function-classification fixture gains the three commands (plan-listed).
- **Documents:** PRODUCT_RULES, SECURITY_RULES, ARCHITECTURE, FEATURE_INDEX, WORKFLOWS, the `scripts/centres` README, [ADR-026](../decisions/ADR-026-role-less-sign-in-accounts-removed-in-the-database.md) (proposed) and its index, the plans index, this record, the release record of 152 with CURRENT_STATE and the SaaS ledger (copied unchanged from `docs/saas-ledger-catch-up`). The help guide does not describe invitations, so it is unchanged. OWNER_DECISIONS (the deferred line of #140) is left for the closeout of 153.

## Changed expected values of existing tests

| File and line | Before | After | Why |
| --- | --- | --- | --- |
| `scripts/test-client-first-days.mjs` line 56 and its PASS line | the settings page has no « Annuler l’invitation » | « Annuler » present, on the lines `canCancelInvitation` allows | Plan-listed (« The invitations list has no action » → « Annuler » present). |
| `scripts/fixtures/receptionist-function-classification.json` | — | three entries: `cancel_family_invitation` (capability `invite_family`, open to accueil), `cancel_invitation` and `remove_pending_account` (`portal_manager`, closed to accueil) | Plan-listed fixture; regenerated by the script's own `--write`. |
| `scripts/test-group-category-152.sql` line 57 | `max(version) = '152'` (« run on a database at 152 ») | `max(version) >= '152'` (« run on a database at 152 or later ») | Not listed by the plan (stop condition 8); it failed once 153 is in the migrations, as Verify `sql-and-concurrency` runs it on a full reset. Put to the coordinator; accepted by the owner (point 1 below). Nothing else in that file changed. |

**An addition to a file the plan lists as passing unchanged:** `scripts/test-email-links.mjs` gains one route case (Auth's `email_exists` → 409 and the new sentence). No existing check in it changed; the existing « invite fails » case still answers « Envoi non confirmé ». Accepted by the owner (point 2 below).

**Owner acceptance (2027-01-02).** The coordinator asked the owner « Accept all three points for #290? » and the owner answered, verbatim: « Accept all three ». The three points: (1) the 152 suite's ceiling above; (2) the added `test-email-links.mjs` case above; (3) the eleven differences below. The acceptance covers only these three points, not a merge, a Production read, a backup or a release.

## Differences from the plan, accepted by the owner

Covered by the owner's « Accept all three » (2027-01-02), point 3.

1. **Answers.** Director and admin receive `{ cancelled, role, accountRemoved, linksRemoved }` from both cancel commands; accueil `{ cancelled }` only; `remove_pending_account` answers `{ removed }`.
2. **Journal keys.** `cancelled`, `role`, `invited_by`, `sent_at` (the line's `updated_at`, the time of its latest sending), `expires_at`, `links_removed`, `student_ids`, `teacher_id`, `account` (`removed`, `kept`, `has_role` or `none`). No line is written when an invitation clears an orphan account (D8); the profile-less account has no profile line to write.
3. **Locks.** The cancel commands wait for the address lock (as `queue_role_invitation` does), rather than trying it and refusing.
4. **D8's place.** The orphan step runs after the role lock, which itself follows the address lock, so no other invitation or acceptance for the address can run between the check and the line.
5. **The two cancel commands repeat the same steps** in their own bodies rather than sharing a fifth function, so the migration adds exactly the four objects the plan names.
6. **`remove_pending_account`** reaches only an account whose profile is `pending`; an account without a profile is cleared by D8 alone. It refuses the caller's own account, an account with a role and an account with a line (matched by account or by address), with French sentences of its own.
7. **Stop 4** also checks that the role has usage on schema `auth` and is not held back by row security (otherwise the check itself could fail with a raw permission error).
8. **Pre-check V6** counts every account without a profile that any refusing row refers to; V7 the same for role-less profiles.
9. **Sentences the plan did not give:** the removal confirmation and its two result sentences, the two « impossible » fallbacks, and the refusals of `remove_pending_account` (`portal.account_gone`, `portal.account_active`, `portal.invitation_pending`) and of a family link on a staff invitation.
10. **Auth's « already registered » refusal** is recognised by its codes `email_exists` and `user_already_exists` or its message.
11. **The probes** also check that the release wrote no invitation, profile or journal row.

## Local evidence (synthetic data, private stack `gci153`, 2027-01-02)

| Acceptance | Evidence |
| --- | --- |
| 1 (new suites) | `test-cancel-invitation-153.sql` PASS at 153 (clean and seeded reset): privileges and the helper as the only function deleting from `auth.users`; 48 cases (six line roles × anonymous, signed-out and the six roles); the family path for accueil, admin and director; gone, replaced, expired and other-role lines; **stop condition 4**: a line at the address of an account of each role, cancelled by director and admin, leaves the account byte-identical and journals `has_role`; a role at another address through `target_user_id`; the helper refuses role accounts, the caller and unknown ids, and no caller can call it; a refusing row keeps the account; the teacher record and its address lock; D7; D8 (cleared, refused by a refusing row, rolled back with a refused accueil invitation). A mutation that drops the helper's role check makes the suite fail. `test-cancel-invitation-concurrency.py` PASS: cancel against accept, invite and role change, and two cancels, both orders, each waiter seen waiting on the lock, no deadlock. `test-cancel-invitation-153-upgrade.mjs` PASS (pre-check ok and not ok, the four stops, probes, `supabase migration up`, catalogue difference = four added, one changed, digests, second apply refused, restore and its stops, synthetic invitation rows unchanged by apply and restore, clean reset equal). `test-cancel-invitation-client.mjs` PASS. |
| 1 (touched suites) | `test-client-first-days` PASS with the listed value; `test-email-links`, `test-display-fixes`, `test-lists-ratchet`, `test-sqlstate-src-scan`, `test-portal-readiness-unit` PASS; at 153: `test-client-fixes-151.sql`, `test-portal-readiness.sql`, `test-invitation-activation-equivalence.sql`, `test-receptionist-family-invitations.sql`, `test-receptionist-security.sql`, `test-anon-privileges.sql`, `test-module-switches.sql`, `test-capability-parity`, `test-receptionist-function-classification` PASS; `test-group-category-152.sql` PASS at 153 after the accepted ceiling change (before it, it failed on its ceiling only). |
| Not run | A browser on the three screens; Auth's e-mail delivery and its answer to a second invitation (no Auth service on the stack); the hosted database's deletion beyond V3. |

# Release record — migration 153 (2027-01-02)

**RELEASED on English Hills (centre `home`).** Step G7, in the pull request of the last small fixes ([#291](https://github.com/elforssa/english-hills-admin/pull/291)). Source: the coordinator's record in the [SaaS ledger](../../ai/SAAS_LEDGER.md) (entries of 2027-01-02) and the [CURRENT_STATE closeout](../../ai/CURRENT_STATE.md#cancelling-an-invitation-gci-r1-pr-2-migration-153--released-2027-01-02); the private kit `2027-01-02-pre-153` holds the reports.

| Step | Record |
| --- | --- |
| Review | #290 reviewed READY FOR FINAL REVIEW at `038ebd9205af31a23cf016962c071aeac30e287d` (owner-launched, Tier 3; the owner's answer « Ready, prepare checks »; the review text was not pasted, so any notes are unknown to the record). |
| G2 | Read-only pre-check passed at 11:19:17 UTC, result 0, run by the owner: `home` at 152, equal to the clean build and its state record (only the known storage TRUNCATE guards difference); V1–V3 as expected (no row 153; `queue_role_invitation` as 135 wrote it; the four new names free; the database's own role may delete sign-in accounts and no Auth table refuses it). Information: 2 invitation lines (both student, both expired, each with a role-less account and a waiting family link); V6, V7 and V8 at 0. |
| G3 | Small backup `export-152` (« Yes, make it »): the definition of `queue_role_invitation` that 153 replaces, from a clean build at 152, with the reviewed restore script (`SHA256SUMS`, `BACKUP.json`, kind export, taken 11:24:14 UTC); no Production row in it. Rehearsed on a private stack at the reviewed head: dry run, apply, second apply refused, restore back to the 152 digests. |
| G4 | Approved (« Approve release 153 ») with migration MD5 `7e94b9273355c7769ed03babc45acfcf`, wrapper SHA-256 `fc04b3f8487a58de1704219b219193ab5884afc90f3e205b0a71fd22eb92bdab`, centre `home` only, window 11:27:50–14:27:50 UTC. **Two runs stopped at the dry run, nothing changed** (reports `release-20270102T113329Z.log` and `release-20270102T113808Z.log`, `apply` exit 5): the Supabase key given was a read-only one, which the platform runs as its read-only role, so the migration's own stop 4 refused; `home` stayed at 152 and the confirmation was never asked. Third run (`release-20270102T114255Z.log`) with the key that may write: checks and dry run passed, applied, `verify` clean, both exit 0; state record at 153 at 11:46:00 UTC; nine digests equal the clean build at 153 except the known storage guards difference. |
| G5 | « Merge #290 »: squash-merged as `5572c40b34c058bfbd79a7de94653575df78b8c7` at 11:46:55 UTC from reviewed head `038ebd9205af31a23cf016962c071aeac30e287d`, tree equal to the reviewed one; GitHub `Production` deployment `9023250168` `success`; anonymous checks as expected (public pages 200 without echo, protected pages redirect). The file of 153 on `main` has MD5 `7e94b9273355c7769ed03babc45acfcf`. Main's run `53292933141`: success. |
| G6 | The owner's look (invite an address of his own, cancel, open the link, invite again): « All looks right ». |
| Open | No restore was run on Production. [ADR-026](../decisions/ADR-026-role-less-sign-in-accounts-removed-in-the-database.md) stays **proposed** until the owner accepts it. Of open pull request #140, the first point (an old sign-in account without a profile blocks a new invitation) is settled by 153 (D8); its second point (the activation page and an existing browser session) was not re-examined by this plan. |
