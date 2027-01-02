# 3. User roles and permissions

The authority is [SECURITY_RULES](../ai/SECURITY_RULES.md). This page is a test-design summary read from the code on main at `6e69cdb`.

## 3.1 Roles

| Role | Who | Home |
| --- | --- | --- |
| `director` | The centre's owner or head. Everything, including finance corrections, CRM configuration and module switches. | `/dashboard` |
| `admin` | Office management. Broad school operations; no finance corrections, no CRM technical configuration, cannot grant staff roles. | `/dashboard` |
| `receptionist` | Front desk. Prospects, learners, groups, attendance, receipts; no analytics, no finance page, no settings beyond own account. | CRM tasks, or `/dashboard` when the CRM module is off |
| `teacher` | Own groups only. | `/teacher-portal` |
| `parent` | Own children only. | `/parent-portal` |
| `student` | Own records only. | `/student-portal` |
| pending | Signed in, no role yet. Sees `/unauthorized` only. | — |
| anonymous | Not signed in. Public pages only. | — |

## 3.2 How a role is stored and checked

- The role is the column `profiles.role`. It is never read from the sign-in token's editable metadata.
- An invitation writes a waiting role; it is applied at the first sign-in.
- Role changes go through one database command. An admin cannot grant director, admin or receptionist.
- **Four layers must agree**, and a test should probe each:
  1. **Middleware** ([src/middleware.js](../../src/middleware.js)) decides which page a role may open.
  2. **Page code** hides buttons. This is presentation, not protection.
  3. **API handlers** check the caller themselves.
  4. **The database** (row-level security and guarded functions) is the authority. A call that skips the screen must still be refused.
- One capability list exists in the browser code ([roleAccess.mjs](../../src/lib/roleAccess.mjs)) and one in the database; `scripts/test-capability-parity.mjs` keeps them identical.

## 3.3 Permission matrix

W = write, R = read, — = none, « own » = own linked records only. Teacher and family cells rest on the documented rules and the route gates; their database policies deserve direct tests.

| Area | Director | Admin | Receptionist | Teacher | Parent / Student |
| --- | --- | --- | --- | --- | --- |
| Dashboard | W, with finance | W, with finance | R, no finance | R | — |
| Learners | W, archive, year close | W, import, export | W; no archive, import or export | — | own R |
| Enrollments | W | W | W, only with payment | — | own R |
| Groups | W, close and reopen a course | W | W, no online group | own R | own R |
| Placement into a group | W, may override capacity and the paid rule with a reason | same | only on a paid enrollment, within capacity | — | — |
| Attendance | W, exceptional session on a closed date | W | W | own groups W | own R |
| Grades | W, delete | W, delete | W, no delete | own groups W | own R |
| Payments and receipts | W, correct, void, delete | create, list, print | create, list, print | — | own R (parent) |
| Discounts | W | W | W with a reason | — | — |
| Finance page and « Contrôles » | R, review queue | R, no review queue | — | — | — |
| Reports | R all | R all | R, no finance | — | — |
| Prospects and tasks | W | W | W | — | — |
| Marketing analytics | R | — | — | — | — |
| Meta connection and CRM configuration | W | — | — | — | — |
| Prospect and learner merges | W | W | — | — | — |
| Teachers | W | W | operational fields, add a teacher | — | — |
| Users and invitations | W, any role | W, family and teacher roles | family invitations from the learner file | — | — |
| Centre identity, receipts, lists, hours | W | R | — | — | — |
| Module switches | W | — | — | — | — |
| Activity log | R | R | — | — | — |
| Online courses | set-up, lessons, room | set-up, lessons, room | lessons, room | host own lessons | join own lessons |
| Messages | W | W | W | own groups | own |

Points where the layers differ on purpose, and so are good tests:

- An **admin** can open `/receipts/[id]/edit` and `/finance/charges/[id]/edit` by address, but the page content and the database allow **director only**.
- A **teacher** passes the route gate for any `/groups/<id>`; the database must return only the teacher's own groups.
- A **receptionist** opening `/settings` with any query string is refused.
- The **activity log**, **import** and **finance** pages are absent from the receptionist's allowed paths; a direct address must redirect.

## 3.4 Module switches

The director turns modules on and off in « Paramètres › Modules ». A switch can only remove access; it never grants any. If the switch list cannot be read, access fails closed.

| Switch | Hides |
| --- | --- |
| `crm` | `/crm/*`, the Meta webhook and crons, the website inquiry route. Reception's home becomes the dashboard. |
| `dismissal` | `/dismissal`, pick-up adults in the learner file, the parent portal's pick-up tab. |
| `teacher_portal` | `/teacher-portal`; the teacher role is closed and teacher invitations are refused. |
| `family_portal` | `/parent-portal`, `/student-portal`; parent and student roles are closed. |
| `messages` | `/communications`, `/notifications`, portal message tabs. |
| `assessments` | `/assessments`, the grades section of the learner file, portal grade tabs. |
| `certificates` | `/certificates` and the certificate e-mail. |
| `portfolios` | `/portfolios`, portal tabs, portfolio uploads. |
| `online` | `/online`, the portal online pages, the lesson room. |

Behaviour when off: the menu entry disappears, the page's address redirects to the person's home with a fixed French notice, pieces inside core pages are hidden, and the data is kept.

Known limit: a switch closes screens and the listed server routes only. The module's database functions stay callable by a signed-in staff member, and the `/api/online/*` routes do not read the `online` switch.

## 3.5 What every permission test should cover

For each protected action, try it as: the allowed role, each role that is not allowed, a pending account, and signed out. For each, check the menu, the address typed directly, the server route or database command called directly, and what the other role sees afterwards.
