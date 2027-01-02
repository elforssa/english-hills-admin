# ADR-026: The app removes role-less sign-in accounts in the database

## Status

**Proposed** (2027-01-02) with PR 2 of the [group category and invitation cancel plan](../plans/group-category-invitation-cancel.md), revision GCI-r1, approved by the owner on 2027-01-01 with D1–D11 = A. Implemented on a pull request (migration 153); not applied, not merged. It becomes accepted with the release of migration 153.

## Date

2027-01-02.

## Context

- An invitation writes a line in `public.pending_roles` and asks Auth to create a sign-in account and send a link. The account gets a profile with the role `pending` until the person signs in and the line gives them their role.
- Until now nothing in the app could take a wrong invitation back: the line stayed until it expired or was replaced, the account stayed, and the e-mailed link kept working. The operator removed such accounts by hand.
- A sign-in account left without a profile (pull request #140) makes Auth refuse a new invitation for its address; the screen said « Envoi non confirmé ».
- The app holds the Auth service key only on the server, for sending invitations. Removing accounts through the Auth admin interface would add a new use of that key and split the decision (database) from the action (server route).
- On the database, deleting a row of `auth.users` cascades to the profile, the sessions, the one-time links, the account's invitation lines and their family links. A read-only pre-check on Production (V3, 2027-01-02) found that the database's own role may delete there and that no Auth table would refuse it.

## Decision (proposed)

1. **Role-less sign-in accounts are removed inside the database,** by one private function, `portal_security.remove_roleless_account`, the only code of the app that deletes from `auth.users`. No client role may call it.
2. **It removes only an account that, read under lock at that moment, has no role** (no profile, or the profile `pending`) **and is not the caller.** An account with any role is never reached; neither is the last director.
3. **A row that refuses the deletion keeps the account;** the calling command still succeeds and says so in its answer and in the journal.
4. **Three commands use it:** cancelling an invitation (and its family-link form for accueil), removing a waiting account that has no invitation left (director and admin), and the invitation command itself, which clears an address's account without a profile before writing its line (refusing the invitation when it cannot).
5. **No server route, no new use of the service key.** The commands run with the caller's own session; the database checks who they are.
6. **The journal keeps who removed what and when, never the address.**

## Consequences

- Staff cancel their own mistakes, and the link already sent stops working, with no operator step.
- A command of the application can now delete a sign-in account: a new standing capability, bounded by point 2, tested against every role and on two connections against acceptance, invitation and role change.
- A removed account cannot be brought back, only invited again; the confirmation names the address.
- The migration stops before any change on a database where its own role may not delete from `auth.users`, so a hosting provider that changed this would stop the release rather than fail later.
- An old account without a profile that data refers to still needs the operator; the invitation says so.

## Alternatives considered

Removing the account through the Auth admin interface from a server route (a new use of the service key, and the decision and the action in two places); cancelling the line only and keeping the account (the e-mailed link would keep working, D5 = B); letting the operator remove accounts by hand (today's state). The plan's [options](../plans/group-category-invitation-cancel.md#b--what-removes-the-sign-in-account) give the reasons.
