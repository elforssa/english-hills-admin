# Online classroom — UI/UX audit, phone and laptop (2026-11-29)

**Status: audit only.** No source file, configuration or database object was changed. Nothing here is implemented; every fix below is a proposal that needs its own task, tier and review.

- Audited source: `main` at `5cc9138`.
- Requested by the owner after the Production test of 2026-11-29 (« phone screen not optimised »), before the first paying adult learners.
- Risk tier of this pull request: Tier 1 (a new Markdown report and pictures; no policy, security or release instruction changes).

## 1. Summary

The room works on a laptop. On a phone it is not ready for paying adults: five findings are rated P0.

| # | P0 finding | Device | Ours or toolkit | Effort |
| --- | --- | --- | --- | --- |
| P0-1 | Our own page chrome takes 27 % of an iPhone screen above the room (43 % with Safari's bars); the audio hint never goes away | Phones, portrait | Ours | M |
| P0-2 | Landscape is unusable: the toolkit's controls and « Rejoindre le cours » are below the screen, the page scrolls inside itself, no safe-area handling | Phones, landscape | Ours | M |
| P0-3 | Pre-join device choices are three 100 px boxes showing « Same… », « iPhon… », « Front … » | Phones | Toolkit markup, our CSS | S–M |
| P0-4 | The phone's leave windows are in English, and inside a group the highlighted button « Leave » leaves the whole lesson | Phones | Toolkit text | M |
| P0-5 | A shared screen or the whiteboard is shown 277 × 156 px on a 390 px phone: 12–18 px text cannot be read, and the self-view covers part of it | Phones, portrait | Both | M |

Then 12 P1 findings (should fix) and 11 P2 findings (nice to have). The full list is in sections 4 to 6.

## 2. Method and limits

**What was run.** The built application (`next build` / `next start` of `5cc9138`) with the Zoom development key and the real UI Toolkit 2.5.0-1, against a private local Supabase stack (own ports, migrations 001–143, synthetic data only, stopped afterwards). One real Zoom session with a teacher and four learners, plus a parent in a second lesson. Every participant was a Playwright page in installed Chrome with fake camera and microphone:

| Participant | Emulation | Sizes captured |
| --- | --- | --- |
| Teacher « Test P. » | laptop | 1280×720, 1366×768, 1440×900, 1512×982 |
| Learner « Test D. » | laptop | same four |
| Learner « Test T. » | iPhone Safari user agent, touch, ×2 pixels | 390×844, 375×667, 844×390, 667×375, and 390×664 / 375×553 (Safari with its address and tool bars) |
| Learner « Test U. » | Android Chrome user agent, touch | 360×800, 412×915, 800×360, 915×412 |
| Learner « Test I. » | iPad user agent, touch | 768×1024, 1024×768 |
| Parent | Android | 360×800 |

214 screenshots were taken; 91 are in [audit/screenshots/online-room-ux/](../../audit/screenshots/online-room-ux/) (WebP). Test names only. The technical session name is masked where Zoom prints it (the magenta box on the whiteboard).

**Limits. Read these before relying on a finding.**

1. **Not a real iPhone.** Chrome with an iPhone user agent has no Dynamic Island, no safe areas, no Safari bars that slide, no on-screen keyboard and no Safari input zoom. Findings that depend on those are marked **owner-confirmed** (seen on the owner's iPhone, Production, 2026-11-29 16:40–16:43) or **not verified**.
2. **Device names.** The iPhone's camera list was imitated by giving the page the labels the owner saw (« Front Camera », « Back Triple Camera »…). The layout of the menus is real; the labels are a stand-in.
3. **Content-Security-Policy bypassed.** The application's policy only allows the default local database port, and this audit was told not to touch `next.config.mjs`. The test browsers therefore ignored the policy. This is a layout audit, not a proof of the room's policy.
4. **Shared-screen frames.** A few captures of a tab share came out blank because the shared tab was in the background of the test browser. They were retaken; only frames with content are kept.
5. **One run.** Each state was reached once. Timing observations (group timer, network loss) are single observations and say so.
6. Contrast was computed from the page's own colours for our screens. Toolkit colours were read from its stylesheet values visible in the captures.

**Ours or toolkit.** « Ours » means our files: the room page, `RoomFrame.jsx`, `RoomHands.jsx`, `RoomLeaveLink.jsx`, `FamilyLessons.jsx`, the admin layout and our French resource file `zoom-fr-FR.json`. « Toolkit » means Zoom's markup and program. We already change toolkit markup from outside with CSS scoped to the room (`ROOM_STYLE` in `ZoomRoom.jsx`: « Groupe n », the pre-join card). That technique is cheap but breaks silently when Zoom changes its markup; « touches toolkit internals » below says when a fix depends on it.

## 3. Flow friction (taps)

| Goal | Phone | Laptop |
| --- | --- | --- |
| From the lesson list to hearing the teacher | 3 taps: « Rejoindre le cours » (list) → « Rejoindre le cours » (pre-join) → « Rejoindre » (audio question) | same 3 clicks |
| To be seen | + 1 (camera) | + 1 |
| Unmute when the controls are hidden | 2: tap the picture (controls come back), then the microphone | 1 |
| Come back from a group | 3: tap the picture, red button, « To Main » (English window) | 2: red button, « Revenir à la salle principale » |
| Leave | 2 with our button (asks first); 2 with the toolkit's red button (English window) | 2 |

The word « Rejoindre » is the answer three times in a row, for three different things (the lesson, the room, the sound). See P1-1.

## 4. P0 — must fix before paid students

### P0-1. Phone, portrait: our page takes the top of the screen; the audio hint never leaves

*Owner-confirmed (item 1) and reproduced.* Devices: every phone in portrait.

<img src="../../audit/screenshots/online-room-ux/21-inroom-gallery-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/21-inroom-gallery-safari-bars-iphone-390x664.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/21-inroom-gallery-safari-bars-iphone-375x553.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/21-inroom-gallery-android-360x800.webp" width="230">

*iPhone 390×844; the same with Safari's bars (390×664); iPhone SE with bars (375×553); Android 360×800.*

Measured on 390×844: the app's top bar (56 px), « Cours en ligne » with « Quitter le cours » (about 48 px), the audio hint (66 px), « Lever la main » (44 px) and the gaps put the room at y = 230. That is 27 % of the screen, and 35 % of what Safari shows with its bars (664 px). The toolkit then adds its own header (56 px) and footer (58 px): with Safari's bars the pictures get about 310 px of 664, and 43 % of the screen is above them. On 375×553 the frame's minimum height (32rem) is taller than the screen, so the page also scrolls.

The hint « Touchez l'icône casque pour activer le son, puis le micro et la caméra. » is shown for the whole lesson (`sm:hidden` is its only condition in `page.jsx`); the room confirmed audio joined while it was still on screen. It is also shown on the pre-join screen, where it pushes the card down.

**Why it matters.** The picture of the teacher is the product. An adult paying for a course sees a menu button, a title and a hint they have already followed.

**Proposal — an immersive phone room** (ours, effort M, no toolkit internals):

1. While the phase is `in_room` and the screen is narrower than `lg`, hide the app's top bar and remove its 56 px padding. The bar is drawn by `Sidebar.jsx` and the padding by the admin layout: both are shared files, so do it with one class on `<body>` (or a `data-room` attribute) set by the room page, not with a route check inside the sidebar.
2. Replace the title row and the hands row with one compact bar of 44 px: « Lever la main » on the left, « Quitter » on the right (icon and word). Drop the title « Cours en ligne » in the room; it says nothing the learner does not know.
3. Show the audio hint only until audio is joined. The room session already knows (`getCurrentUserInfo().audio`); give `ZoomRoom` an `audioJoined` state and hide the hint from it. Never show it on the pre-join screen.
4. Give the frame the full dynamic height (`100dvh`) in this mode, and lower the 32rem minimum for short screens (see P0-2).

Expected gain on 390×664: the room starts at about y = 52 instead of 230, and the pictures get about 490 px instead of 310.

A second step could hide the toolkit's own phone header (36 px buttons: minimise, information, red leave) and rely on our bar. That depends on P0-4.

### P0-2. Phone, landscape: controls and « Rejoindre le cours » are off the screen

*Owner-confirmed (item 4) for the notch and the scroll; the layout part is reproduced.* Devices: every phone in landscape.

<img src="../../audit/screenshots/online-room-ux/10-prejoin-iphone-844x390.webp" width="420"> <img src="../../audit/screenshots/online-room-ux/21-inroom-gallery-iphone-844x390.webp" width="420">

*Pre-join and in the room at 844×390: what the learner sees without scrolling.*

Measured at 844×390: the room frame is never shorter than 32rem (512 px), so with the top bar the content is 568 px tall in a 390 px screen. On the pre-join screen « Rejoindre le cours » is at y = 477, below the screen. In the room the toolkit's footer (microphone, camera, chat) is at y = 497 and the visible part of the room is 222 px. The page does not scroll as a document: `<main>` has `overflow-auto`, so the learner must discover a scroll inside the page. Same result at 667×375, 800×360 and 915×412.

The viewport tag is `width=device-width, initial-scale=1`. There is no `viewport-fit=cover` and no `env(safe-area-inset-*)` anywhere in `src`. The owner saw the Dynamic Island cover the title (« …rs en ligne »). This audit could not reproduce a notch; with the current viewport tag Safari normally keeps a page inside the safe area, so the page was probably wider than the screen or zoomed at that moment (see P1-4, input zoom). **The cause of the covered title is not verified.**

**Why it matters.** Landscape is the natural way to hold a phone for a shared screen or a whiteboard (P0-5), and it is the orientation where nothing can be reached.

**Proposal — a landscape layout** (ours, effort M, no toolkit internals; test on a real iPhone):

1. Use the immersive mode of P0-1 in landscape too, with no title row at all: a 40 px strip, or the two buttons laid over the room's top corners.
2. Replace the fixed minimum `32rem` by one that follows the screen: `min(32rem, 100dvh)` so the frame is never taller than the screen. The toolkit's phone layout was seen to lay itself out correctly in a 388 px high room once it is on the screen.
3. Add `viewport-fit=cover` (Next.js `export const viewport` in the root layout) **and** pad the room's bars with `env(safe-area-inset-left/right/bottom)`. The two must ship together: `cover` alone would put content under the notch on every page. Because the root layout is shared, check the sign-in page and the portals on a notched phone in the same change.
4. Pre-join in landscape: lay the card out in two columns (preview on the left; name, device choices and « Rejoindre le cours » on the right) with the same scoped CSS that already sizes the card.

### P0-3. Pre-join: device choices are truncated and in English

*Owner-confirmed (item 5) and reproduced.* Devices: phones (and the tablet).

<img src="../../audit/screenshots/online-room-ux/10-prejoin-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/10-prejoin-iphone-375x667.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/10-prejoin-android-360x800.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/10-prejoin-tablet-768x1024.webp" width="300">

Measured at 390×844: three native `<select>` boxes of 100 × 38 px in one row, showing « Same… », « iPhon… », « Front … ». Nothing says which box is the speaker, the microphone or the camera. The names come from the phone's system; « Same as System » is the toolkit's text, translated by our French file in the footer menu but not in this box. The two red buttons in the preview are 48 × 32 px, and the left one is a **headset** icon: red reads as « error », not « sound is off ». « Tester le haut-parleur » and « Tester le micro » wrap on two lines. « Rejoindre le cours » is visible (good: the fix of #211 holds on every portrait size tested).

**Why it matters.** This is the first screen of the first lesson. A non-technical adult cannot tell what the three boxes are, and most never need them.

**Proposal** (scoped CSS on toolkit markup, effort S–M; touches toolkit markup, not its program):

- Option A (recommended): on phones, one choice per row, full width, 44 px high, each with a French label in front (« Haut-parleur », « Micro », « Caméra »), added with `::before` on the three known ids (`#uikit-preview-speaker-select`, `-mic-select`, `-camera-select`). The full device name then fits.
- Option B: hide the three boxes and the two test buttons on phones behind one line « Réglages du son et de la caméra ». A phone has one microphone and one useful camera; the choice stays available in the room's menus.
- In both: give the two preview buttons 44 px and a short French caption under them (« Son », « Caméra »), and remove the audio hint above the card (P0-1).

### P0-4. Phone: the leave windows are in English, and « Leave » inside a group leaves the lesson

*Reproduced.* Devices: phones. Toolkit text.

<img src="../../audit/screenshots/online-room-ux/41-toolkit-leave-phone-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/85-group-leave-dialog-phone-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/40-leave-confirm-iphone-390x844.webp" width="230">

*The toolkit's window in the main room; the toolkit's window inside a group; our own confirmation.*

- Main room, red button of the toolkit's phone header: « Leave Session — Are you sure you want to leave the session? — Annuler / Leave ».
- Inside a group: « Leave Subsession — Are you sure you want to leave the subsession? — **To Main** / Fermer / **Leave** ». « To Main » returns to the main room. « Leave », drawn as the main blue button at the bottom right, leaves the whole lesson.
- The same phone screen also has our « Quitter le cours » at the top, with a French confirmation. Two exits, two languages.

The teacher guide already tells teachers to warn learners (« touchez To Main, jamais Leave »). That is a workaround for a trap.

**Why it matters.** A learner who wants to come back from a group taps the highlighted button and is out of the lesson they paid for; the teacher must then send them back to their group by hand.

**Proposal** (effort M):

1. Preferred: on phones, hide the toolkit's red header button with scoped CSS and put the two actions in our own bar (P0-1): « Quitter le cours » (our French confirmation) and, only inside a group, « Revenir à la salle principale ». The return calls the SDK's public `getSubsessionClient().leaveSubsession()`; `zoom-groups.mjs` already reads that client. Touches toolkit markup (one hidden button); no toolkit internals.
2. Cheaper alternative: keep the toolkit's window and replace its English texts from outside (a small observer on the toolkit's dialog layer). Fragile, and the dangerous button order stays.
3. Either way, remove the sentence about « To Main » and « Leave » from the teacher guide once fixed.

Check first whether a newer toolkit release translates these windows; the strings are literals in the 2.5.0-1 bundle and no key of our French file reaches them.

### P0-5. Phone, portrait: a shared screen and the whiteboard are too small to read

*Reproduced.* Devices: phones in portrait. Both ours and toolkit.

<img src="../../audit/screenshots/online-room-ux/60-share-viewer-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/60-share-viewer-iphone-390x664.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/70-whiteboard-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/70-whiteboard-iphone-390x664.webp" width="230">

*A shared page at 390×844 and 390×664; the whiteboard at the same sizes.*

- Shared screen: the teacher's page is drawn 277 × 156 px inside a tall black box. The test page's 18 px line and 12 px line are not readable; only the 34 px title is. The toolkit's self-view (« You ») floats over the right third of the picture.
- Whiteboard: with the whiteboard open the phone shows **three** boxes above the room: the audio hint, the read-only line and « Lever la main ». The board is about 240 px wide at 390×844 and about 155 × 165 px with Safari's bars.
- Turning the phone would give a picture three times larger, but landscape is broken (P0-2).
- For comparison, a laptop learner gets the share at 55–60 % of the window's height.

**Why it matters.** Adult lessons run on a shared book page or the whiteboard. A phone learner cannot follow them today.

**Proposal** (effort M, after P0-1 and P0-2):

1. The immersive mode and a working landscape are the fix: at 844×390 the shared page fills the width.
2. When a share or the whiteboard starts and the phone is in portrait, show one line for a few seconds: « Tournez votre téléphone pour voir en grand. » (ours; the room already knows both events).
3. Merge the read-only line into that same line instead of a permanent box, or show it for 8 seconds like the lowered-hand notice.
4. Move or shrink the self-view during a share (P1-2).
5. Tell learners honestly on the lesson list: the current tip says a computer is better « pour les activités au tableau blanc »; say it for shared documents too.

## 5. P1 — should fix

### P1-1. Audio start: three « Rejoindre », a question, and a red headset

Devices: all. Ours (texts in `zoom-fr-FR.json`) and toolkit.

<img src="../../audit/screenshots/online-room-ux/20-inroom-audio-prompt-iphone-390x844.webp" width="230">

After « Rejoindre le cours » twice, the room asks « Rejoindre l'audio — Voulez-vous rejoindre l'audio de ce cours ? — Pas maintenant / Rejoindre ». A learner who taps « Pas maintenant » hears nothing and must find the headset icon. Proposal (S, our French file only): title « Activer le son », text « Pour entendre l'enseignant, activez le son. », buttons « Plus tard » / « Activer le son ». Then reword the hint of P0-1 to match (« Pas de son ? Touchez le casque en bas à gauche. ») and show it only while audio is not joined.

### P1-2. The self-view covers other pictures; « You » is in English

*Owner-confirmed (item 2) and reproduced.* Devices: phones. Toolkit layout.

On a phone the toolkit draws the learner's own camera as a floating card (143 × 254 px on 390×844) over the gallery: it covers the second tile and its name. In landscape it covers the right of the grid. Its label is « You ». The gallery tiles themselves are placed by the toolkit (two columns, a pager dot); the « tile partly hidden at the left edge » the owner saw was not reproduced in emulation.

Proposal (scoped CSS on toolkit markup, effort M, fragile): make the card smaller on phones (about 96 px wide) and anchor it above the footer on the right; print « Vous » over the label with the same technique as « Groupe n ». Look first for a toolkit option that starts the self-view minimised; none is documented in 2.5.0-1 (not verified against newer releases).

### P1-3. The camera menu lists every iPhone lens

*Owner-confirmed (item 3); reproduced with imitated labels.* Devices: iPhones. Names come from iOS.

<img src="../../audit/screenshots/online-room-ux/23-camera-menu-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/23-audio-menu-iphone-390x844.webp" width="230">

« Choisir une caméra »: Identique au système, Front Camera, Back Triple Camera, Back Dual Wide Camera, Back Camera, Back Ultra Wide Camera, Back Telephoto Camera, Back Dual Camera. The names are the phone's own, in the phone's language; the toolkit prints what the browser gives.

Options:
- **Leave it** (no cost). It is behind a small arrow most learners never open.
- **Reduce to two** (effort S–M, our code, no toolkit internals, must be tested on real iPhones): on the room page only, wrap `navigator.mediaDevices.enumerateDevices` so it returns the front camera and one back camera, labelled « Caméra avant » and « Caméra arrière ». This audit used the same wrapper to imitate the iPhone list, so the toolkit accepts it. Risk: the choice of « the » back camera differs by iPhone model.

Recommendation: leave it for the first paying group; do the reduction with the pre-join work (P0-3) if a real-iPhone test is available.

### P1-4. Chat on a phone: input zoom, and new messages are easy to miss

Devices: phones. Toolkit markup.

<img src="../../audit/screenshots/online-room-ux/30-chat-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/30-chat-notification-iphone-390x844.webp" width="230">

- The message field's text is 14 px. iPhone Safari zooms the page when a field under 16 px takes the focus, and does not zoom back. **Not verified** in emulation (Chrome does not do it); it is a known Safari rule and a candidate cause of the « page wider than the screen » the owner saw. Fix (S, scoped CSS): `font-size: 16px` on the room's `textarea` and inputs.
- A new message shows only a « 1 » on the chat icon. On a phone the toolkit hides its controls a few seconds after the last touch, and the badge with them: a learner who is listening does not see that the teacher wrote « ouvrez votre livre page 12 ». Fix (M, ours): a short notice from the room page when a message from the teacher arrives (the SDK's chat event), like the lowered-hand notice.
- The chat opens as a full-screen sheet over the lesson (expected on a phone). Its close button is 24 × 24 px (P1-5). The keyboard was not tested.

### P1-5. Tap targets under 44 px

Devices: phones and tablet. Measured.

| Control | Size (px) | Whose |
| --- | --- | --- |
| « Quitter le cours » (top of the room) | 140 × 32 | ours |
| « Rester dans le cours », « Quitter le cours » (our confirmation) | 340 × 36 | ours |
| « Retour à mon espace », « Espace enseignant » (lesson lists) | 136 × 20 | ours |
| Toolkit footer: microphone, camera, chat, participants, more, and their arrows | 40 × 40 | toolkit |
| Toolkit phone header: minimise 36, information 40, leave 36 | 36–40 | toolkit |
| Close « × » of the chat and participants sheets | 24 × 24 | toolkit |
| Pre-join: sound and camera buttons | 48 × 32 | toolkit |
| Pre-join: device choices | 100 × 38 | toolkit |
| Toolkit windows: « Fermer », « Rejoindre », « Leave », « To Main » | 70–94 × 40–42 | toolkit |

Fixes: ours are one class each (S). For the toolkit, one scoped rule giving `min-width` / `min-height: 44px` to buttons of the footer, the phone header and the sheets (S, toolkit markup; check the footer still fits five controls at 360 px: it has 342 px for 7 buttons today).

### P1-6. « Terminer le cours » ends the lesson for everyone with no question

Device: teacher's laptop. Toolkit.

<img src="../../audit/screenshots/online-room-ux/41-toolkit-leave-menu-laptop-teacher-1366x768.webp" width="520">

The red button opens a menu with « Terminer le cours » directly above « Quitter le cours ». In this audit one click on « Terminer le cours » closed the room for all learners at once (they get « L'enseignant a terminé le cours pour tous. »), with no confirmation. One observation. Proposal (M): hide the toolkit's item for the teacher with scoped CSS and offer « Terminer le cours pour tous » from our own top bar with a confirmation that calls the SDK's `leave(true)`; or, cheaper, add a sentence to the teacher guide. The first touches toolkit markup.

### P1-7. A lost connection shows nothing for about 40 seconds

Device: tablet (network cut in the test browser). Toolkit, with our error card after.

After the network was cut, the room showed the gallery, then the English « No other participants », and only after more than 42 seconds our card « Connexion instable. Vérifiez votre réseau, puis réessayez. » with « Réessayer ». One observation. Proposal (S–M, ours): the room session already traces the connection state; show a line « Connexion perdue. Reconnexion en cours… » as soon as the state is `Reconnecting`.

### P1-8. Groups: technical and English names, and no warning seen before the return

Devices: all learners. Toolkit, partly our French file.

<img src="../../audit/screenshots/online-room-ux/81-group-invitation-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/82-in-group-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/80-groups-settings-default-laptop-teacher-1440x900.webp" width="420">

- The invitation says « Rejoindre le groupe — Rejoindre **Subsession 1** ? » unless the teacher renamed the group. The header inside the group says « Groupe 1 » (our rule), so the two do not match. Fix (S): the same replacement on the invitation's text, or rename groups by default.
- The window's icon is a red exclamation mark, for a normal invitation.
- « Lever la main » disappears inside a group (by design) and the audio hint is still there.
- With a 6-minute timer and « Compte à rebours avant la fermeture » ticked at 60 seconds, the Android phone and the laptop learner were watched every 2 seconds: no countdown or message was seen before they were moved back. One observation; a notice shorter than 2 seconds could have been missed. To verify, since our timer correction (`zoom-groups.mjs`) changes what is sent to Zoom. If confirmed, send « Retour en salle principale dans une minute » automatically (M).
- The settings still show « 1800 minutes » by default (known; the guide explains it).

### P1-9. Lesson list: unreadable disabled button, ambiguous opening time

Devices: all. Ours (`FamilyLessons.jsx`, teacher list).

<img src="../../audit/screenshots/online-room-ux/01-portal-learner-list-iphone-390x844.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/03-portal-parent-list-android-parent-360x800.webp" width="230"> <img src="../../audit/screenshots/online-room-ux/04-portal-empty-iphone-390x844.webp" width="230">

- The disabled button (« Ouvre à 19:52 ») has a contrast of 2.54:1 (white on a half-transparent navy); WCAG AA asks 4.5:1. Fix (S): a grey outline style with dark text, not a faded primary button.
- Tomorrow's lesson (lundi 30/11) also says « Ouvre à 19:52 », with no day. Fix (S): « Ouvre demain à 19:52 » / « Ouvre lundi à 19:52 ».
- Three cards with the same title and nothing that says « today » or « now ». Fix (S): a « Aujourd'hui » / « En cours » label, and the open lesson first with a filled card.
- The empty state « Aucun cours en ligne prévu. » gives no next step. Fix (S): add « Contactez l'accueil si vous attendiez un cours. »
- Other measured contrasts pass: meta line 6.05:1, help text 5.64:1 (12 px), link 5.31:1, join button 8.84:1. No horizontal scroll at any size.

### P1-10. Remaining English and technical words in the room

Devices: all. Toolkit text (literals in the 2.5.0-1 bundle; our French file has no key that reaches them).

| Seen | Where | Suggested |
| --- | --- | --- |
| « You » | self-view label | « Vous » |
| « Test P.'s content », « Test P.'s (myself) content » | label of a share and of the whiteboard picture | « Écran de Test P. » |
| « Cancel » | phone « Plus » sheet | « Annuler » |
| « No other participants » | during a reconnection | « Aucun autre participant » |
| « Leave Session », « Leave Subsession », « To Main », « Leave » | phone leave windows | see P0-4 |
| « Subsession 1 » | group invitation | « Groupe 1 » |
| « Same as System » | pre-join speaker choice | « Identique au système » (our file has it for the footer menu) |
| `audio`, `audio-option`, `share-screen`, `vidéo-option` | accessible names of the footer buttons (screen readers) | French names |

Fix: one small text-replacement helper for the room (M in total, toolkit markup), or per-string CSS as for « Groupe n ». Ask Zoom whether a newer toolkit translates them before building it.

### P1-11. Error and end cards: small wording and layout points

Devices: all. Ours.

<img src="../../audit/screenshots/online-room-ux/93-card-superseded-iphone-390x844.webp" width="200"> <img src="../../audit/screenshots/online-room-ux/94-card-removed-android-360x800.webp" width="200"> <img src="../../audit/screenshots/online-room-ux/97-card-ended-android-360x800.webp" width="200"> <img src="../../audit/screenshots/online-room-ux/91-card-window-closed-iphone-390x844.webp" width="200"> <img src="../../audit/screenshots/online-room-ux/96-card-left-cancelled-android-parent-360x800.webp" width="200">

The cards are clear, French, and their main buttons are 44 px. Points:
- Every card has two exits: « Quitter le cours » at the top right and « Quitter » in the card. Hide the top one when a card is shown (S).
- A cancelled lesson says « Vous avez quitté la salle. Ce cours est annulé. » The learner did not leave. It has no button and the page changes by itself after 6 seconds. Fix (S): « Ce cours est annulé. Vous allez revenir à vos cours. » with a « Revenir à mes cours » button.
- « La salle n'est pas ouverte à cette heure. La salle ouvre à 19:52 (heure de Casablanca). » is correct; « Réessayer » before 19:52 only repeats the message. Disable it until the time, or say « Revenez à 19:52 » (S).
- « Ce cours est ouvert sur un autre appareil ou dans un autre onglet. » with « Utiliser cet appareil » is good.
- « Vous n'êtes pas inscrit à ce cours. » has no next step (add « Contactez l'accueil. », S).
- A wrong lesson link sent the learner to the portal home with no message (one observation, not investigated).
- « Ouverture de la salle… » and « Chargement de la salle… » are plain text with no spinner; on a slow phone the screen looks frozen for several seconds (S: a spinner).

### P1-12. Branding: the room does not look like English Hills

Devices: all. Toolkit colours.

Our pages use the navy `hsl(216 64% 33%)`. The toolkit's main buttons (« Rejoindre le cours », « Rejoindre », « To Main ») are a light blue; white on that blue is about 3.7:1, under AA for 14–16 px text. No logo or course name is in the room on a phone. Proposal (S–M, scoped CSS on toolkit markup): set the toolkit's primary button colour to our navy inside the room, and put the course name in our compact bar (the join answer would have to carry it; today the page only knows « Cours en ligne »).

## 6. P2 — nice to have

| # | Finding | Device | Whose | Fix | Effort |
| --- | --- | --- | --- | --- | --- |
| P2-1 | On a phone the toolkit hides its header and footer after a few seconds but keeps their space empty ([picture](../../audit/screenshots/online-room-ux/22-inroom-controls-hidden-iphone-390x844.webp)) | phones | toolkit | none cheap; our bar (P0-1) stays visible | — |
| P2-2 | Tablet portrait: five small tiles (210 × 118) in a large empty room ([picture](../../audit/screenshots/online-room-ux/21-inroom-gallery-tablet-768x1024.webp)) | tablet | toolkit | none cheap | — |
| P2-3 | Laptop: the 240 px sidebar and a 44 px title row stay during the lesson; at 1280×720 the room is 1016 × 596 ([picture](../../audit/screenshots/online-room-ux/21-inroom-gallery-laptop-learner-1280x720.webp)) | laptops | ours | collapse the sidebar in the room; one compact bar | M |
| P2-4 | Laptop: the chat panel opens over the gallery and over its own footer button, so the button cannot close it ([picture](../../audit/screenshots/online-room-ux/30-chat-laptop-learner-1366x768.webp)) | laptops | toolkit | place the panel above the footer (scoped CSS) | S |
| P2-5 | Teacher: « Mains levées (0) » takes a row when no hand is up | laptop | ours | show the panel only when a hand is up, with the count in the bar | S |
| P2-6 | Teacher guide is one long block (about 1 770 px at 1366×768, more on a phone) ([picture](../../audit/screenshots/online-room-ux/02-portal-teacher-guide-laptop-teacher-1366x768.webp)) | all | ours | sub-sections that open one by one, with pictures; move it to the help pages | M |
| P2-7 | Whiteboard, teacher: Zoom opens a template chooser (« De quoi avez-vous besoin pour cette réunion ? ») and a cloud-recording warning on top of the board ([picture](../../audit/screenshots/online-room-ux/70-whiteboard-first-open-laptop-teacher-1440x900.webp)) | laptop | Zoom's whiteboard program | a line in the guide: « fermez la fenêtre des modèles » | S |
| P2-8 | « Ouvrir le tableau blanc » during a share asks « Arrêter le partage d'écran ? » with buttons « Fermer » / « Ouvrir le tableau blanc »; « Fermer » means « cancel » | laptop | our French file | « Annuler » | S |
| P2-9 | Our leave confirmation: « Vous sortirez de la salle pour tout le cours. » can be read as « you cannot come back » | all | ours | « Vous pourrez revenir tant que le cours est ouvert. » | S |
| P2-10 | Parent list title « Cours en ligne de mes enfants » is 24 px bold and wraps on 360 px; the learner's name is small grey capitals above the course | phones | ours | name first, larger | S |
| P2-11 | Help request and broadcast in groups work and are French; the help window reuses the title « Rejoindre le groupe » for the teacher ([picture](../../audit/screenshots/online-room-ux/84-group-help-request-laptop-teacher-1366x768.webp)) | laptop | our French file | « Demande d'aide » | S |

## 7. What works well

- Laptops, all four sizes: no scroll, the toolkit's footer inside the room, « Rejoindre le cours » on screen, share and whiteboard large ([1280×720](../../audit/screenshots/online-room-ux/70-whiteboard-laptop-learner-1280x720.webp), [share](../../audit/screenshots/online-room-ux/60-share-viewer-laptop-learner-1366x768.webp)).
- Portrait pre-join: the join button is on screen at 390×844, 375×667, 360×800 and 412×915.
- « Lever la main » is clear, 44 px, amber when up, and the « baissée par l'enseignant » notice reads well ([picture](../../audit/screenshots/online-room-ux/50-hand-raised-iphone-390x844.webp), [teacher](../../audit/screenshots/online-room-ux/50-hands-panel-laptop-teacher-1280x720.webp)).
- The lesson lists have no horizontal scroll, large join buttons and plain French.
- Audio came back by itself after moving into a group and back, on the phone and the laptop.
- « Groupe 1 » in the phone's group header, the superseded, removed and ended cards.

## 8. Suggested order of work

1. **One phone-room change** (P0-1, P0-2, the hint part of P1-1, the notice of P0-5): immersive mode, landscape layout, safe areas. Client only, our files; includes the shared root layout and admin layout, so Tier 2 with a real-iPhone check by the owner.
2. **Pre-join** (P0-3) and **leave on phones** (P0-4): scoped CSS and one SDK call; `src/components/online/**` is excluded from the coordinated flow, so the manual Tier 2 flow.
3. **Wording pass in `zoom-fr-FR.json` and our cards** (P1-1, P1-11, P2-8, P2-9, P2-11) and the lesson list (P1-9): small, Tier 1 candidates.
4. Then P1-2 to P1-8, P1-10 and P1-12 as one or two polish changes, after asking Zoom about a newer toolkit.

Every item that says « toolkit markup » should come with a check in the real-Zoom scripts, as the existing rules have, because Zoom can change its markup without notice.

## 9. Index of pictures

All files are in [audit/screenshots/online-room-ux/](../../audit/screenshots/online-room-ux/). The name gives the state, the device and the size: `NN-state-device-WIDTHxHEIGHT.webp`.

| Prefix | States |
| --- | --- |
| 01–04 | Portal lists: learner, teacher (with « Guide de la salle »), parent (open and cancelled), empty |
| 10 | Pre-join, every device and orientation |
| 20–24 | In the room: audio question, gallery at every size, hidden controls, camera / audio / « Plus » menus |
| 30–31 | Chat, participants |
| 40–41 | Our leave confirmation, the toolkit's leave window and menu |
| 50 | Raised hands (learner, teacher, lowered by the teacher) |
| 60 | Screen share: viewers and sharer |
| 70–71 | Whiteboard: phone read-only, tablet, laptop learner, teacher, opening and closing windows |
| 80–86 | Groups: settings, window, invitation, in a group, message to all, help request, leave window and menu, back in the main room |
| 90–97 | Cards: other tab, refused, not open yet, opening, superseded, removed, network lost, cancelled, ended |
