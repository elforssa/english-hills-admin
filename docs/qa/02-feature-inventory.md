# 2. Feature inventory

Read from `src/app`, [src/middleware.js](../../src/middleware.js), [src/lib/roleAccess.mjs](../../src/lib/roleAccess.mjs), [src/lib/modules.mjs](../../src/lib/modules.mjs) and the sidebar on main at `6e69cdb`. The project's own map is [FEATURE_INDEX](../architecture/FEATURE_INDEX.md); some of its status notes are out of date (see [page 6](06-known-issues.md)).

Roles: **D** director, **A** admin, **R** receptionist, **T** teacher, **P** parent, **S** student. « Staff » means D, A and R. The « Module » column names the switch that can hide the screen ([page 3](03-roles-and-permissions.md#34-module-switches)); « core » has no switch.

## 2.1 Pages before sign-in

| Path | What it does |
| --- | --- |
| `/login`, `/login/callback` | Sign-in. The callback applies a waiting invitation role, then sends the person to their home. |
| `/auth/confirm` | Landing page for every e-mail link (invitation, sign-in link, password reset). It verifies only when the button is clicked. |
| `/inscription-compte` | An invited person activates the account. |
| `/inscription` | A static contact page. Public self sign-up is retired. |
| `/privacy` | Privacy page. |
| `/unauthorized` | Shown to a pending account, or when a role's space is not activated. |

There is no public booking page, no public placement-test page and no public receipt link. Those are signed-in screens.

## 2.2 Staff application

| Area | Paths | What it does | Roles | Module |
| --- | --- | --- | --- | --- |
| Dashboard | `/dashboard` | Daily overview. Finance tiles for D and A only. « Cours terminés à clôturer » for D. | Staff, T | core |
| Opportunities | `/crm/leads` | Prospect board and list, detail panel, « Noter un échange », next action, close, « Inscrire et encaisser », « Réserver sans paiement ». | Staff | crm |
| Tasks | `/crm/today` | « Tâches »: one row per contact, tabs « Mes prospects », « À prendre », « Toute l'équipe ». | Staff | crm |
| Marketing analytics | `/crm/analytics` | Funnel, ad spend (Meta Insights), cost per lead. | D | crm |
| Meta feedback | `/crm/integrations/lifecycle` | « Retour Meta » operations (dormant in Production). | D | crm |
| Placement tests | `/placement-tests`, `?view=calendar` | « Planifier un test », results, admissions calendar. | Staff | core |
| Learners | `/students`, `/students-directory`, `/students/new`, `/students/[id]`, `/students/[id]/edit` | List (table and cards), learner file, family, enrollments, balances, « Encaisser », « Ancien apprenant », merges. | Staff | core |
| Learner import | `/students/import` | CSV import. | D, A | core |
| Pick-up | `/dismissal` | Youth pick-up and authorized adults. | Staff | dismissal |
| Groups | `/groups`, `/groups/[id]` | Groups, course dates, class days, placement, capacity, « À clôturer », « Clôturer le cours » (D). | Staff, T | core |
| Attendance | `/attendance` | Attendance by group and day. | Staff, T | core |
| Timetable | `/timetable` | Weekly timetable by room and teacher. | Staff, T | core |
| Grades | `/assessments` | Grades and report cards. Delete for D and A only. | Staff, T | assessments |
| Portfolios | `/portfolios` | Learner work, with file uploads. | Staff, T | portfolios |
| Certificates | `/certificates` | Certificates and their e-mail. Issuing for D and A only. | Staff | certificates |
| Online courses | `/online`, `/online/[id]` | Online courses and lessons; course set-up for D and A; cancel and reschedule a lesson. | Staff | online |
| Lesson room | `/online/room/[id]` | Zoom lesson room: pre-join, camera, microphone, share, whiteboard, groups, raise hand. | Staff, T, P, S | online |
| Receipts | `/receipts`, `/receipts/new`, `/receipts/[id]/print` | Receipt list, new receipt, print and PDF. | Staff | core |
| Receipt corrections | `/receipts/[id]/edit`, `/receipts/[id]/delete`, `/receipts/deletions` | Correct, void, deletion history. The route admits D and A; the content and the database admit **D only**. | D | core |
| Finance | `/finance`, `/finance/charges/[id]/edit` | Finance dashboard, « Contrôles », charge correction. The review queue is D only. | D, A | core |
| Reports | `/reports` | School reports. Finance sections for D and A only. | Staff | core |
| Teachers | `/teachers`, `/teachers/new`, `/teachers/[id]`, `/teachers/[id]/edit` | Teacher records, allowed levels. | Staff | core |
| Messages | `/communications`, `/notifications` | Messages, announcements, notifications. | Staff | messages |
| Activity log | `/activity-log` | Who did what, paged. | D, A | core |
| Help guide | `/helpdesk` | French staff guide; follows the centre's switches and programmes. | Staff | core |
| Settings | `/settings` | D and A: users, invitations, centre identity, receipts, catalogue, age bands, terms, opening hours, modules, CRM settings. R, T, P, S: own account only. | all | core |

## 2.3 Portals

| Path | What it does | Roles | Module |
| --- | --- | --- | --- |
| `/teacher-portal` | Own groups, attendance, grades, messages. | T (D and A can preview) | teacher_portal |
| `/teacher-portal/online`, `/teacher-portal/online/[id]` | The teacher's online courses and lessons. | T | teacher_portal and online |
| `/parent-portal`, `/parent-portal/online` | Children's groups, attendance, grades, payments, pick-up, messages, online lessons. | P (D and A can preview) | family_portal (and online) |
| `/student-portal`, `/student-portal/online` | Own groups, attendance, grades, messages, online lessons. | S (D and A can preview) | family_portal (and online) |

## 2.4 Server routes

The middleware does not cover `/api/*`; each handler checks the caller itself. Every one is a test target for « wrong role », « signed out » and « module off ».

| Route | Purpose | Who may call |
| --- | --- | --- |
| `POST /api/admin/invite` | Send an invitation. | D, A; R for parent and student only. Refused for a role whose module is off. |
| `POST /api/admin/update-role` | Change a user's role. | D, A; rate-limited. |
| `GET/POST /api/admin/centre-identity`, logo | Centre identity and logo. | Write: D. |
| `GET /api/branding/identity`, `/api/branding/logo/[digest]` | Public identity fields and logo. | Anyone. |
| `POST /api/email/send` | Staff or portal e-mail through the e-mail provider. | Staff who may e-mail families; T, P, S with recipient checks. |
| `POST /api/storage/sign`, `/finalize` | Signed file access. | Signed in, same origin, per-asset authorization. |
| `POST /api/online/join` | Issue a lesson pass. | Signed in; eligibility decided in the database. |
| `POST /api/online/courses/activate`, `/close` | Online course set-up. | D, A. |
| `POST /api/online/lessons/cancel`, `/reschedule` | Lesson changes; may e-mail participants. | Staff. |
| `GET /api/online/status` | Provider credential status in words. | D, A. |
| `POST /api/public/crm-inquiry` | Website inquiry intake. | Anyone, with origin check, rate limit, optional CAPTCHA. |
| `POST /api/public/inscription` | Retired; always answers 410. | — |
| `GET/POST /api/webhooks/meta/leads` | Meta lead webhook. | Meta, by verify token and signature. |
| `POST /api/webhooks/online/zoom-video` | Zoom session events. | Zoom, by signature within 300 seconds. |
| `POST /api/webhooks/online/fake` | Fake provider events for local and CI. | Refused in Production. |
| `GET /api/cron/crm-intake`, `crm-lifecycle`, `crm-insights` | Scheduled workers. | Scheduler bearer token. |
| `POST /api/internal/crm/*/process` | Manual run of intake, insights or lifecycle. | Worker bearer, or D from the same origin. |

The online routes are governed by the server's online-learning switch, not by the centre's « Cours en ligne » module switch. That difference is worth a test.

## 2.5 Background and database features

- **Edge function `sendReceiptEmail`:** sends the receipt e-mail after a receipt is created.
- **Schedulers:** database cron jobs call the three cron routes; a GitHub workflow backs up the intake schedule.
- **Database commands:** CRM and finance writes go through guarded functions, not direct table writes. Most business rules on [page 4](04-business-rules.md) are enforced there.
- **Operator tools, not screens:** centre tools under `scripts/centres/`, release kits, data steps. QA does not run these.

## 2.6 Removed features

These no longer exist and should not be reported as missing: Premium and « Formule », workshops and homework, payroll, teacher leave requests, learning-style assessments, pre-enrollment and trial, public self sign-up, the parent portal's re-enrollment request.
