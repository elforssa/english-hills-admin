# 8. End-to-end testing scenarios, by priority

An inventory to work through on a private local stack ([page 7](07-local-environment.md)) with invented data. Each scenario names the role, the path, what to do and what must be true. « Existing cover » names an automated suite that already touches the area; a blank means none was found by name.

Priorities:

- **P0** — money, receipt numbering, access control, data loss. A failure stops a release.
- **P1** — the daily work of the desk and the teachers. A failure blocks a person's day.
- **P2** — secondary flows, settings, edge cases.
- **P3** — cosmetic, rarely used, or not yet in use in Production.

Rules behind each expectation are on [page 4](04-business-rules.md). Roles: D director, A admin, R receptionist, T teacher, P parent, S student.

## P0 — must never break

### Access control

| Id | Scenario | Expected | Existing cover |
| --- | --- | --- | --- |
| P0-A1 | Signed out, open each staff path by address. | Redirect to `/login`; no data in the response. | `test:middleware` |
| P0-A2 | A pending account signs in. | `/unauthorized` only. | `test:middleware` |
| P0-A3 | R opens `/finance`, `/activity-log`, `/students/import`, `/crm/analytics`, `/settings?tab=…` by address. | Redirect home; nothing shown. | `test-receptionist-browser.mjs` |
| P0-A4 | A opens `/receipts/<id>/edit` and `/finance/charges/<id>/edit`. | Page refuses the correction; the database command refuses too. | — |
| P0-A5 | T opens `/groups/<id>` of another teacher's group; T calls the roster read directly. | No learner of another group is returned. | `test-batch*-security.mjs` |
| P0-A6 | P opens another family's learner through the portal and by direct read. | Own children only. | `test-portal-*` suites |
| P0-A7 | R calls a director-only command directly (void a receipt, close a course, set a module switch). | Refused by the database, not only hidden on screen. | `test-capability-parity.mjs`, SQL suites |
| P0-A8 | Anonymous caller reads any table or function through the API. | Refused. | `test-anon-privileges.sql` |
| P0-A9 | A tries to grant director, admin or receptionist. | Refused. | `test-batch1-security.mjs` |
| P0-A10 | Each `/api/*` route called signed out and as a wrong role. | 401 or 403 or 404; no side effect. | security suites |

### Payments and receipts

| Id | Scenario | Expected | Existing cover |
| --- | --- | --- | --- |
| P0-F1 | R enrolls a walk-in with « Inscrire et encaisser » and a partial payment. | One enrollment Confirmed, one charge, one receipt with the next number, balance = price − discount − paid. | `test-payment-screens-browser.mjs`, `test-enrollment-at-payment*.sql` |
| P0-F2 | Submit the same payment twice (double click, retry after a slow answer). | One receipt only; the second returns the first. | `test-receipt-idempotency-local.mjs` |
| P0-F3 | Two desks record payments at the same moment. | Numbers consecutive, no gap, no duplicate. | `test-receipt-concurrency.sh` |
| P0-F4 | D voids a receipt. | The number stays used; the balance returns; the enrollment and the prospect do not change; the row appears in « Contrôles ». | `test-receipt-client-regressions.mjs` |
| P0-F5 | R or A tries to void or edit a receipt. | Refused on screen and in the database. | — |
| P0-F6 | Payment above the balance. | Warned while typing; refused on save. | — |
| P0-F7 | Payment dated tomorrow; dated 8 days back as R; 32 days back as D. | Each refused, and the refusal names today's date. | SQL suites |
| P0-F8 | Discount without a reason; discount of 100 % with a reason and zero paid. | First refused. Second confirms the enrollment with no receipt and lists it in « Contrôles ». | `test-enrollment-at-payment*.sql` |
| P0-F9 | Reprint an old receipt after the centre's name or header lines changed. | Stored number and amounts unchanged; identity of the moment. | `test-receipt-template*` |
| P0-F10 | Zero payment on a new charge. | Charge only: no receipt, no enrollment. | SQL suites |
| P0-F11 | A second tuition charge for the same learner, programme and year next to an unpaid commitment. | Refused unless « Nouvelle session » was chosen. | `test-desk-payments*` |

### Enrollment integrity

| Id | Scenario | Expected | Existing cover |
| --- | --- | --- | --- |
| P0-E1 | Enroll a prospect and pay; then look at the prospect, the learner, the receipt. | All four facts exist together: enrollment, link, « Inscription confirmée », receipt. | `test-crm-*` and payment suites |
| P0-E2 | Make the payment step fail midway (for example a stale version). | Nothing is saved: no enrollment, no receipt, no conversion. | — |
| P0-E3 | Second live enrollment for the same programme and year. | Refused. | SQL suites |
| P0-E4 | R places a learner without a paid enrollment. | Refused with « Inscrivez et encaissez d'abord … ». | `test-placement-rules.sql` |
| P0-E5 | Place into a full group as R; as D with a reason. | R refused; D succeeds and the reason is logged and listed. | `test-placement-rules.sql` |

## P1 — daily work

### Reception: prospects

| Id | Scenario | Expected |
| --- | --- | --- |
| P1-C1 | Create a manual prospect with a new phone. | Prospect in NEW with exactly one next action. |
| P1-C2 | Create a prospect with an existing phone. | The duplicate gate asks for each match; nothing is created before an answer. |
| P1-C3 | « Pas de réponse » five times, respecting the 3-hour gap. | Cadence follows Day 1, 1, 2, 4, 6. After the fifth: « En attente », no date, prospect still open. |
| P1-C4 | A call attempt 10 minutes after the last. | Refused unless « Tentative réelle (hors délai) ». |
| P1-C5 | Agree a callback outside opening hours or on a closed date. | Refused, not moved. |
| P1-C6 | Book « Rendez-vous au centre » with a level test; then replace it. | Needs « Remplace le rendez-vous »; the planned test is cancelled. |
| P1-C7 | Record the appointment's outcome « Venu · pas intéressé ». | The prospect closes. |
| P1-C8 | Close with each reason. | « Non qualifié » or « Perdu » follows the reason; « Injoignable » needs five failed calls. |
| P1-C9 | Two people act on the same prospect at once. | The second is refused with a conflict, the screen re-reads, nothing is retried silently. |
| P1-C10 | « À prendre » → « Je m'en occupe ». | Owner set; a second person's stale take is refused. |
| P1-C11 | « Réserver sans paiement », then pay from the prospect. | Next action « Encaisser l'acompte »; the payment converts the prospect; « Encaisser » on the learner file points to the prospect. |
| P1-C12 | « Tâches » for a contact with two children. | One row for the contact, each learner with its own action. |
| P1-C13 | Search a person by phone written `06…`, `+212…`, `00212…`, with spaces. | Found each way, from 6 digits. |

Existing cover for this block: `test:reception-browser`, `test:crm-opportunities-browser`, `test:crm-work-calendar-browser`, `test:crm-next-action-local`.

### Reception: learners, groups, attendance

| Id | Scenario | Expected |
| --- | --- | --- |
| P1-L1 | Create a learner with a birth date of today; of next week; an adult in a children's level. | Each refused with its French sentence. |
| P1-L2 | Place a paid learner in a group of the right programme, level and year. | Enrollment becomes Validated; the learner appears on the roster and in the teacher's view. |
| P1-L3 | Move a placed learner to a group of another level in the same programme. | Allowed; the enrollment takes the new level. |
| P1-L4 | Place into a group of another programme or school year. | Refused, and the message says how to fix it. |
| P1-L5 | Remove a learner from a group. | Enrollment back to Confirmed; past attendance kept. |
| P1-L6 | « Ancien apprenant ». | Enrollments ended with a reason; status follows; balances stay owed. |
| P1-L7 | Attendance for today on a class day; for tomorrow; for a non-class day; for a closed date. | First saved. Others refused (a closed date only for D as an exceptional session). |
| P1-L8 | Open attendance, mark two learners, leave the rest. | Only the two are saved; the rest stay « Non saisi ». |
| P1-L9 | Create a group whose teacher or room overlaps another group. | A warning names the other group; « Enregistrer quand même » saves. |
| P1-L10 | Plan a level test, then record its result before the start time. | Result refused before the start; allowed after; one planned test per person. |

Existing cover: `test-desk-academics-browser.mjs`, `test-attendance-rules.sql`, `test-placement-rules.sql`, `test-membership-actions.mjs`.

### Director

| Id | Scenario | Expected |
| --- | --- | --- |
| P1-D1 | « Clôturer le cours » on a finished course with open balances and a waiting paid enrollment. | Each waiting row needs a choice; enrollments end; balances stay; the course refuses new placements. |
| P1-D2 | « Rouvrir le cours ». | Exactly the rows the close ended come back; rows changed since stay ended and are reported. |
| P1-D3 | « Contrôles » after P0-F4, P0-F8 and P0-E5. | Each event is listed once. |
| P1-D4 | Invite one person per role; activate each from the local mail catcher. | No role preselected; each lands on its home; « En attente d'activation » until then. |
| P1-D5 | Change the centre's name and logo. | Own screen at once; other sessions within ten minutes; receipts and e-mails use the new identity. |

Existing cover: `test-course-close-browser.mjs`, `test-course-dates-close.sql`, `test:email-links-local`, identity suites.

### Teacher and family portals

| Id | Scenario | Expected |
| --- | --- | --- |
| P1-T1 | T records attendance and a grade for an own group. | Saved; visible to staff. |
| P1-T2 | P sees each child's group, attendance, grades and payments. | Own children only; discount reasons never shown. |
| P1-T3 | S signs in. | Own records only. |

These portals have no real account in Production yet ([page 6](06-known-issues.md)); local results are the only evidence so far.

## P2 — secondary flows and settings

| Id | Scenario | Expected |
| --- | --- | --- |
| P2-M1 | Turn each of the nine modules off in turn. Check the menu, the address typed directly, the pieces inside core pages, and each role's home. | Menu entry gone; address redirects home with the fixed French notice; data kept; back on when switched on. |
| P2-M2 | With CRM off, enroll and pay a walk-in from the learner file. | Works through the core screens; R's home is the dashboard. |
| P2-M3 | With a module off, call its database command directly as staff. | Known limit: not refused. Record the result; it is a documented gap, not a new bug. |
| P2-M4 | With « Cours en ligne » off, call `/api/online/*` directly. | Known gap: governed by the server switch only. Record the result. |
| P2-S1 | Receipt prefix: change it before the first receipt; after. | Allowed before; locked after, for every role. |
| P2-S2 | Unprintable characters in the receipt's two lines. | Refused. |
| P2-S3 | Catalogue: set a price, then enroll. | Price pre-fills and stays editable; issued receipts unchanged. |
| P2-S4 | Retire a programme that has learners. | No new use; existing rows still editable and payable. |
| P2-S5 | Opening hours and closed dates changed after an appointment was booked. | The booked time is kept; new agreed times follow the new hours. |
| P2-P1 | Merge two learner files; try when both have live enrollments, or the one merged away owes money. | Refused in those cases; otherwise linked, history kept, undo works. |
| P2-P2 | « Mauvais numéro » with « Numéro corrigé ». | Number replaced; a new call sequence starts; the action is kept. |
| P2-I1 | Student import with French headers and with the older headers; statuses written in French. | Both accepted; « Inscrit » imports as « Sans inscription ». |
| P2-I2 | Website inquiry posted twice quickly; posted with a wrong origin; oversized input. | One prospect; wrong origin refused; bounds enforced; rate limit answers. |
| P2-I3 | Meta lead delivered by webhook and found again by reconciliation (fixtures only). | One prospect; first touch never rewritten. |
| P2-Y1 | « Clôturer l'année » preview and run with a course ending after the close date. | That course's enrollments stay; counts match the preview. |
| P2-T1 | Actions at 23:59 and 00:01 UTC, and with the browser set to another time zone. | Business dates follow the centre clock, not the browser. |
| P2-R1 | Reports and dashboard totals after P0 and P1 payments and a void. | Totals match the receipts; a voided receipt is excluded. |
| P2-O1 | Online course with the fake provider: create, schedule, cancel and reschedule a lesson, join as T and S. | Pages work; e-mail is mocked; closing the course ends its enrollments. |
| P2-E1 | Messages, certificate e-mail and pick-up e-mail with e-mail disabled. | The app logs « delivery mocked »; nothing leaves the machine. |

Existing cover: module, lists, receipt-template, people-merge, public-input-bounds, intake, centre-clock and online suites by the matching names in `scripts/`.

## P3 — low frequency or not yet in use

| Id | Scenario | Notes |
| --- | --- | --- |
| P3-1 | Portfolios: upload, view as P, with the module off. | Signed file access. |
| P3-2 | Certificates and report cards as PDF. | Nothing produced while the identity cannot be read. |
| P3-3 | Pick-up (« dismissal ») with authorized adults. | Hidden on an adults-only file with none recorded. |
| P3-4 | Activity log paging and filters. | 50 per page. |
| P3-5 | Help guide follows switches, programmes and the receipt prefix. | Known follow-up for « Cours en ligne ». |
| P3-6 | Mobile layouts for reception and the lesson room. | `test-mobile-reception-browser.mjs` covers reception. |
| P3-7 | French labels: no stored code on any screen, receipt or export. | `test-french-labels-browser.mjs`. |
| P3-8 | Real Zoom room: two parties, whiteboard, groups, raise hand, reconnect. | Owner's say-so only; see the open room issues on page 6. |
| P3-9 | Outbound Meta lifecycle feedback. | Dormant; unit and SQL cover only. Never against the real provider. |
| P3-10 | Accessibility and keyboard use of the main reception forms. | No cover found. |

## How to record a run

For each scenario: id, date, branch and commit, stack name, role used, result (pass, fail, blocked), and for a failure the exact French message shown, the step, and a screenshot with invented data only. A failure that matches a line of [page 6](06-known-issues.md) is reported as « known », with its line.
