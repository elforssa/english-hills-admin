# 4. Business rules (CRM and learning platform)

A working summary for test design. The authority is [PRODUCT_RULES](../ai/PRODUCT_RULES.md); where this page and that file differ, that file wins, and where that file and the code differ, report it as a finding. Rule ids such as « Q3 = B » or « OD-17 » are the owner decisions recorded in [OWNER_DECISIONS](../ai/OWNER_DECISIONS.md).

The screens are in French. Labels are quoted as they appear (« … »); stored values are in `code`.

## 4.1 People: contact, prospect, learner

- A **contact** (an adult), a **prospect** (lead / opportunity) and a **learner** (student file) are three different records. A parent can have several learners and several opportunities.
- A shared phone alone never merges two people, attaches a student or reuses an enrollment. A child's name is never inferred from the contact's name.
- **Duplicate gate.** A new prospect or student with the same phone, or the same name and birth date, as an existing person is not created until each match is answered « Même famille, autre personne » or « Personne différente ». « Ajouter un enfant » and « C'est la même personne » are not duplicates.
- **Phones** are stored in E.164 (`+212…`) and shown in the French national form. A phone is validated only when created or changed (« Numéro invalide », « Numéro fictif : laissez vide »). Search finds a phone in any format from 6 digits.
- **Merges** (director, admin) link the two records; nothing moves and no finance or attendance row changes. A student merge is refused when both files have live enrollments, both have portal access, or the file merged away still owes money or holds a reserved deposit. A student merge can be undone (« Annuler la fusion »).
- **Learner file.** Birth date is never after today and at least one year ago. The age category must fit the programme and level (adults 18 and over; children and teenagers 17 and under). The stored status `Prospect` is shown as « Sans inscription ».
- **Learner status is derived**, never typed: Enrolled while a Confirmed or Validated enrollment exists; Alumni or Inactive only through « Ancien apprenant », the year close, a course close or archiving; otherwise « Sans inscription ».

## 4.2 CRM lifecycle

- Stages: `NEW → CONTACTING → ENGAGED → QUALIFIED → CONVERTED`, with `LOST` and `NOT_QUALIFIED` as closures that need a reason. `CONTACTING` shows as « Contact en cours », `CONVERTED` as « Inscription confirmée ».
- The receptionist records what happened (the outcome); guarded database commands derive the stage. A stage is never set freely.
- **One next action.** Every active prospect has exactly one open next action; a closed prospect has none. The database enforces it (a unique index and commit-time checks). Every screen shows the same action.
- **Call cadence.** Day 1 two failed calls, then Day 2, Day 4, Day 6 (offsets `[0,0,1,3,5]` from the first failed call). Failed outcomes are no answer, busy, declined and unreachable. Wrong number and WhatsApp are not failed calls.
- After **five failed calls** the next action becomes « En attente » with no date. A prospect is **never closed automatically**.
- A new call attempt less than **3 hours** after the previous one is refused unless marked « Tentative réelle (hors délai) ».
- **Hours.** An agreed time (callback « rendez-vous convenu », appointment at the centre) outside the published hours or on a closed date is **refused, never moved**. Reminders and system times move to the next open window.
- « En attente du prospect » is a next action, not a stage. Its follow-up date defaults to today + 5 days; « Sans date de relance » is allowed.
- Replacing an appointment at the centre needs the « Remplace le rendez-vous » confirmation and cancels its planned test.
- **Closing.** One form, one reason list. « Mauvais numéro », « Âge ou programme non adapté », « Invalide / indésirable », « Hors périmètre » close as « Non qualifié »; the others, « Doublon » included, as « Perdu ». « Injoignable » needs five failed calls.
- **Ownership.** A prospect with nobody reads « À prendre » and offers « Je m'en occupe ». A take never replaces an existing owner. A stale take is refused and the list refreshes.
- **Attribution.** The first acquisition touch never changes; later submissions only update the latest touch. A manual or website prospect is never shown as a Meta acquisition.
- **Conflicts.** A stale version or a concurrent change is refused with a conflict (`PT409`) and is never retried automatically; the screen re-reads.

## 4.3 Lead intake (Meta and website)

- Meta Instant Form leads arrive by a signed webhook and by a scheduled reconciliation; both write the same queue, and a lead is created once.
- Each form has immutable mapping versions. A new form's first mapping is back-dated (30 days by default, 90 at most) so earlier leads import.
- Website inquiries go through `/api/public/crm-inquiry` with origin checks, input bounds and rate limits.
- Intake prospects go to the director-chosen default owner, or to nobody (« À prendre ») when none is set.
- **Outbound Meta lifecycle feedback** (conversion events back to Meta) is implemented but closed behind its own switch. When an outcome is uncertain after a request may have left the server, it is held for review and never resent automatically.

## 4.4 Enrollment and payment

- **An enrollment exists only once it is paid.** Live statuses: **Confirmed** (paid, no group: « Inscrit — groupe à affecter »), **Validated** (paid, in a group), **Ended**. Submitted, Under Review, Trial and Rejected are retired: old rows keep them, nothing creates them.
- **« Inscrire et encaisser »** is the one way to enroll, for walk-ins and for prospects. For a prospect the enrollment, the link, the conversion and the receipt are saved together or not at all.
- Any live payment above zero confirms the enrollment it pays. A plain zero payment creates a charge only.
- **Free enrollment:** a new tuition charge discounted at 100 % with a reason confirms the enrollment with no receipt and no e-mail.
- « Autre » cannot be an enrollment programme.
- One live enrollment per learner, programme and school year.
- **Conversion** of a prospect comes only from a linked enrollment reaching Confirmed or Validated. Payment, revenue and conversion are separate facts.
- **« Réserver sans paiement »:** a charge with a due date, linked to the prospect, with no receipt, no enrollment and no conversion. The prospect's next action becomes « Encaisser l'acompte ». A reserved charge is collected only from its prospect.
- **No second charge:** a second tuition charge next to an unlinked live commitment for the same programme and year is refused unless staff chose « Nouvelle session ».

## 4.5 Receipts, discounts and corrections

- A non-zero payment issues a receipt. Receipt numbers are **gap-free and immutable**; a stored receipt is never rewritten, and a reprint uses the stored number and amounts.
- The receipt prefix is fixed at the centre's first receipt.
- A **discount** needs a reason from a fixed list. Reception may give any discount with a reason; every new discount appears in the director's « Contrôles » list. The reason is staff-only and never printed.
- A **payment date** is never in the future and at most 7 days back for reception, 31 days for admin and director.
- A payment above what is due is announced on the form and refused on save.
- **Duplicate warning** before saving: the same learner, amount, day and charge; or any receipt for the learner by the same staff member within 2 minutes.
- **Voiding** is director-only. Voiding the last live payment of a Confirmed or Validated enrollment changes neither the enrollment nor the prospect; it lists the enrollment under « Contrôles » and flags the converted prospect for review once.
- Repeating a committed payment request returns the first result (idempotency); it never creates a second receipt.

## 4.6 Groups, courses and placement

- Enrollment and group must agree on programme, level and school year. A learner may be in one group per programme.
- **Membership** is one rule: a Validated enrollment with that group on a non-archived learner. Rosters, attendance, teacher access and messaging all read it.
- **Placement follows payment.** Reception places a learner only on a Confirmed or Validated enrollment of the group's programme and year, otherwise « Inscrivez et encaissez d'abord … ». Director and admin may override with a reason, which is logged and listed in « Contrôles ».
- **Capacity** counts every seat; only director and admin may exceed it, with a logged reason.
- A group's programme and level cannot change while enrollments reference it.
- **Course dates** are required for Mise à niveau, Adults, Summer Camp and One-to-One, optional for Yearly, refused on an online group. Both lie between 1 June of the school year's first year and 31 August of the next.
- **Nothing ends automatically.** « Clôturer le cours » (director only) ends the course's live enrollments; balances stay owed. A closed course refuses every placement. « Rouvrir le cours » restores exactly the rows the close ended.
- « Clôturer l'année » (director only) never ends an enrollment in a course that ends after the close date.
- **Booked twice is a warning, never a refusal:** the group form names other open groups sharing the teacher or the room on a shared day with overlapping hours; the user may « Enregistrer quand même ». Only the screen checks this.

## 4.7 Attendance, tests and academics

- **Attendance** is never recorded for a future date, a day outside the group's class days, or a closed date (unless the director records an exceptional session). Untouched learners are « Non saisi » and are not saved until marked or « Tous présents ».
- **Level tests.** One « Planifié » test per person. A planned test has no level; it is moved or cancelled with a reason before its start, and gets a result, a score, a group or « Absent » only after it. The level offered is one of the programme's levels for the person's age.
- Conversion keeps the planned test: it becomes the student's.
- Parents and students read only the groups, attendance and results of their own learners.

## 4.8 Programmes, lists, identity and modules

- Programmes, levels, age bands and terms come from the centre's own lists. Stored codes never change; every screen and receipt shows the French label. A retired item takes no new use; rows that carry it stay editable and payable.
- Catalogue prices are optional: without one, staff type the amount; with one, it pre-fills and stays editable.
- **Centre identity** (name, phones, address, hours, logo…) is changed by the director in « Paramètres » and reaches other people within ten minutes. No receipt, certificate, report card or e-mail is produced while the identity cannot be read.
- **Modules.** The core (learners, groups, attendance, placement tests, receipts and payments, hours, catalogue, settings, activity log) has no switch. Nine modules can be turned off by the director: CRM, dismissal, teacher accounts, family accounts, messages, assessments, certificates, portfolios and online courses. A module that is off leaves the menu, its pages redirect home with a fixed French notice, and its data is kept.
- **Teachers' e-mail.** A teacher may have no address (no invitation, no e-mail). A real address belongs to one teacher record, archived ones included.
- **Invitations** have no preselected role; one must be chosen before sending.

## 4.9 Time

- Business dates and times of day follow one centre clock at a fixed offset (UTC+0). No computation reads a time-zone name. A date boundary test should use times around 00:00 UTC.
- The school year runs 1 September to 31 August and is written `2026/2027`.

## 4.10 Online classroom

- An online lesson room exists at `/online/room/<lesson>` and uses the Zoom Video SDK. It is reachable only when the server switch for online learning is on and the centre's « Cours en ligne » module is on.
- Local development and CI use a **fake** video provider; Production refuses the fake one.
- Closing an online course ends its enrollments.
- Details of the room's behaviour (pre-join, whiteboard, groups, raise hand, reconnect) are in the online plans listed in the [active plans index](../architecture/plans/README.md).
