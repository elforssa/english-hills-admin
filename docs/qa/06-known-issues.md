# 6. Known issues and previously fixed issues

State as read from the repository on 2027-01-01 (main at `6e69cdb`). Sources: [CURRENT_STATE](../ai/CURRENT_STATE.md) (CS), [OWNER_DECISIONS](../ai/OWNER_DECISIONS.md) (OD), [SAAS_LEDGER](../ai/SAAS_LEDGER.md) (LED), the [active plans index](../architecture/plans/README.md) (PLANS), [docs/audits](../audits), and the git log. PR numbers refer to this repository.

No real person, phone number or receipt is named here. Counts are quoted from the project's own records.

## 6.1 Release state in brief

- Latest migration in the repository and applied in Production: **151** (2026-12-30, PR #281).
- Latest on main: #282 (a new client's first days), #284 (dependencies), #285 (a centre's own levels). The project records do not yet show #285 as deployed; treat its Production state as unconfirmed.
- **Switched off or dormant:** the online-learning live switch (on only for supervised test lessons), the outbound Meta lifecycle feedback, the Meta webhook (lead intake runs by scheduled reconciliation).
- **Approved but not built or not run:** most of the lead-intake reliability plan, performance phases 2 and 3, centre tools steps G5–G7, the sign-in retry (S2).
- **Proposed, not approved:** group category from the centre's age bands together with cancelling an invitation (plan GCI-r1, PR #287).

## 6.2 Open issues and known limits

### Product

| Area | Issue | Source |
| --- | --- | --- |
| Groups | The group category is still a fixed list of six words; a centre's own age bands cannot be saved. | LED |
| Invitations | A waiting invitation cannot be cancelled; it is replaced by inviting the same address again. | PRODUCT_RULES, LED |
| Modules | A module that is off closes its screens only. Its database functions and table rules are unchanged, so a signed-in staff member calling them directly is not refused. No switch has been turned off in Production; reception, teacher and family views with a switch off were never checked. | CS, OD |
| Help guide | The guide still describes « Cours en ligne » when that switch is off. | CS |
| E-mail | Since the last two versions of the receipt e-mail function, no real receipt e-mail has been observed as « sent ». | CS, PLANS |
| E-mail links | Production proof of the corrected sign-in and reset links is postponed; the first real family invitation waits on it. | CS, PLANS |
| Portals | No real teacher, parent or student portal account exists yet; portals and academics are « implemented, needs verification ». | CS |
| Admissions, finance | Feature acceptance in Production is not recorded for placement, admissions and finance as a whole; CRM follow-up policy values are unverified. | CS |
| CRM attribution | Campaign attribution was never proven on a real lead; Meta Insights covers one ad account with no backfill. | CS |
| Data | Unreadable phone numbers remain for manual correction after the phone clean-up; some test records remain in Production, including one attendance row with a future date; one legacy charge is held for review. | CS, LED, PLANS |
| Multi-centre | The application assumes one centre per deployment: no centre id, one currency (MAD), one Meta, Zoom and e-mail sender. The centre tools were never run for a real new centre. | [saas-audit](../saas-audit.md), LED |
| Operations | No automatic Production backup; several releases shipped with a small backup or none; no restore was ever run on Production data. | CS, OD |
| New-client walk-through | Findings 7, 8 and 10–13 of the 2026-12-28 walk-through are not approved and not fixed. | OD |

### Online classroom (Zoom)

| Issue | Source |
| --- | --- |
| When the teacher reconnects, the whiteboard closes for everyone and its content is lost. Round 4 (#251) only adds a notice. | [online test 2026-11-30](../audits/online-test-2026-11-30.md) |
| A grey screen-share area: cause not established. The cloud-recording banner cannot be switched off. | same |
| « Failed to start whiteboard:0 » is Zoom's generic error and can appear for several causes. Real Safari is not verified. | CS |
| A dead connection is not removed automatically (it stays about 3 minutes). « Retirer » blocks that browser until the lesson ends. | CS |
| Real phones are not verified; several P1 and P2 items of the room audit remain open. | [room audit 2026-11-29](../audits/online-room-ui-ux-2026-11-29.md) |
| Zoom can change its toolkit markup without notice; only the real-Zoom scripts prove the room. | [toolkit checks](../architecture/evidence/online-toolkit-checks.md) |

### Flaky tests and harness traps

| Trap | What to do |
| --- | --- |
| Sign-in fails with « Connexion impossible » (`401 PGRST303`, « JWT issued at future ») in browser suites. CI pins PostgREST to avoid it. Real users could meet it rarely; the app-side retry is not built. | Re-run once; report only if it repeats. |
| Portal « Paiements » tab click times out in `test-receptionist-browser.mjs`. | Known; a re-run passes. |
| The receptionist browser suite sometimes stalls (« no completion within 10 minutes »); cause unknown. | Re-run in isolation. |
| `test-ui-foundation-browser.mjs` sidebar focus assertion and `test-crm-r4-advisory-concurrency.py` (« interleaving did not establish advisory wait ») fail under load. | Re-run alone, and on main, before blaming a change. |
| The receipt PDF byte test depends on the machine's UTC offset. | The harness pins the zone; do not override `TZ`. |
| The `npm audit` gate turns every PR red when a new advisory is published. | It is a dependency finding, not a product regression. |
| Playwright's own Chromium does not load Zoom's WebRTC chunk. | Real-Zoom two-party checks need installed Chrome (`scripts/test-online-zoom-two-party.mjs`). |
| Some concurrency suites end with a database reset; suites that read `supabase status` take whatever stack the current folder points at. | Read [page 9](09-isolation-and-external-services.md) before any database run. |
| A local production build with the Sentry address set hangs `networkidle` waits when the network is slow. | Build and start with the Sentry address empty. |

### Contradictions between documents (findings, not fixed here)

- The active plans index says #259, #263 and #227 are not merged; the git log shows all three merged.
- One CS register row says the online webhook PR is not started, while another section records #202 merged and migration 130 applied.
- CS is dated 2026-12-30 and does not record #282, #284 or #285.
- PRODUCT_RULES still marks catalogues (140) and desk academics (141) as « not applied »; CS records both released on 2026-11-26 and 2026-11-27.

## 6.3 Previously fixed — regression candidates

Each line is a bug or gap that was fixed and is worth re-testing after any change in its area.

### Sign-in and invitations
1. The invitation form preselected a role; now none is chosen (#280).
2. Waiting invitations were not visible; the users screen shows « En attente d'activation » and the invitation list (#282).
3. E-mail links for verification, sign-in and password reset failed; corrected (#190).
4. A one-time code could have been written into a per-request page; the design was corrected (#256, #259).

### Roles and permissions
5. The anonymous role held table privileges and could run a finance referral function (migration 143, #232).
6. Receptionist permissions unified into one capability list (131–135, #204).
7. Payroll, leave and teacher pay fields removed (144, 145).
8. Grants and table privileges follow-ups (142, #224).

### Learners, enrollment, groups
9. Group membership diverged from enrollments; it now derives from enrollments only (120, 121).
10. Pre-enrollment and trial retired; enrollment happens at payment (127, #182).
11. Finished courses could not be closed (128, #186).
12. A teacher or room booked twice gave no warning (#280).
13. A group refused for the enrollment's level gave no guidance on how to fix it (#258).
14. Level filters and the teacher form showed levels that are not the centre's own; the receipt form offered a level before a session was chosen (#285).
15. Phone formats, people search, duplicate gate and merges (139, #217).
16. Student import column names, the return to the list after adding a learner, and the parent's e-mail on the file (#282).

### Payments and receipts
17. The director's « Annuler ce paiement » did nothing in Production (#220); covered by `scripts/test-receipt-client-regressions.mjs`.
18. Receipt numbering had gaps and old receipts had no number (122; « every receipt has a number », 150).
19. A payment above what is due gave no warning (#282).
20. Two payment screens showed different balances; one payment panel now (138, #216).
21. The text of an undated Yearly charge was lost on receipts.
22. « Formule » and Premium removed without rewriting settled records (113, 144).
23. Receipt prefix and the two header lines became settings; the prefix locks at the first receipt (148, #262, #263).

### Attendance and academics
24. Level tests, attendance days, groups and mobile reception (141, #223); a stored level that means « no result » is handled.
25. An old assessment with a term outside the lists shows its stored term (#269).
26. List cards: usage counts, empty ages, out-of-date refusals (#272).

### CRM and Meta leads
27. Save loops on conflicts: the retryable error was replaced by a conflict that is never retried (119, #158).
28. A prospect could have several open actions or none; exactly one is enforced (136, 137).
29. A stale reconciliation lease stopped lead import (105); the look-back was widened.
30. The website inquiry rate limiter counted the proxy, not the visitor (#136).
31. Legacy placement times crashed « Opportunités »; board card height and page scrollbar.
32. Prospect ownership display and « Changer de responsable » (#227, #231).
33. Conversion fallback (142, #224).

### Online classroom
34. The room reconnected every six seconds because a script chunk was blocked (#192).
35. The whiteboard was refused when Zoom served it from another host (#238).
36. Whiteboard and share squeezed (#210); « Rejoindre le cours » off-screen (#211).
37. Phone room: landscape, safe areas, English leave windows, « Leave » inside a group left the whole lesson (#242, #244, #247).
38. Template chooser, pen hint, board-lost notice, « Voir en grand » (#251).
39. Two connections of the same person: the newest wins (129, #200).

### Settings, modules, centres
40. Pages of a module that is off, and timetable order (#282); module switches (146); the ninth switch and teachers without an e-mail (151, #281).
41. Centre tools: hosted read transport, storage guards, a storage policy missed by restore (#266, #275–#277).

### Performance and infrastructure
42. Business dates came from the browser's time zone; one centre clock now (125, #175).
43. Policies evaluate role helpers once per statement; keyset paging (124, #172).
44. CI stall guards; repeated dependency advisories (#249, #252, #260, #267, #283, #284).
