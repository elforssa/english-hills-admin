# Online classroom — investigation of the Production test of 2026-11-30

**Status: investigation only.** No source file, setting, Zoom, Vercel or Supabase object was changed, and Production was not queried. Every fix below is a proposal that needs its own task, tier and review.

- Test investigated: lesson `1634c4ac-be79-4d2e-a541-950568996744`, course TEST R4, 2026-11-30, about 22:00 to 22:46 on the owner's clock, Production key.
- Source deployed during the test: `9f953ef` (PR #244, audit step 2), GitHub `Production` deployment `8176901362`, 2026-11-30 20:04 UTC. PR #247 (step 3) was deployed later, on 2026-12-01 19:53 UTC (`c0baddc`).
- Source reproduced here: `main` at `d89f162`. Its room files (`src/components/online`, `src/lib/online`, the room harness) are identical to `c0baddc`.
- Earlier audit: [UI/UX audit of 2026-11-29](online-room-ui-ux-2026-11-29.md).
- Risk tier of this pull request: Tier 1 (a new Markdown report and pictures).

## 1. Summary

| # | Symptom | Cause | Reproduced | Fixed by #247 |
| --- | --- | --- | --- | --- |
| S1 | iPhone, portrait: the whiteboard is a thin strip in a black box; the self-view covers it | A wide picture (about 2:1) fitted to a narrow screen by the toolkit; the self-view was large and floating | Yes | Self-view: yes. Strip: no |
| S2 | Learners on a computer could not write on the whiteboard | The board opens for a learner under Zoom's template chooser, with the selection tool and the pen out of sight. Nothing of ours blocks drawing | Yes (the state); drawing itself works | No |
| S3 | Teacher at 22:24: « Aucun autre participant », nobody on screen | The teacher's computer lost its connection to Zoom and Zoom was reconnecting it | Yes, same screen | The line « Connexion perdue » now shows. The consequence below is not fixed |
| S3b | New finding: when that reconnection succeeds, **the teacher's whiteboard is closed for everybody and its content is lost** | Zoom gives the teacher a new identity on reconnection; the board belonged to the old one | Yes, twice | No |
| S4 | Teacher at 22:40: grey share area, then « Le partage d'écran a été annulé ou bloqué » | Grey: not reproduced, cause not established. Banner: the browser refused or the picker was cancelled | Banner cause read in the toolkit; grey not reproduced | No |
| S5 | Teacher's board opens under a template chooser and a cloud-recording banner | Zoom's whiteboard program; no option switches them off | Yes | No |

**P0 before paid students** (details in section 8):

1. Close Zoom's template chooser automatically when the whiteboard opens, for the teacher and for every learner (S2, S5).
2. Tell a learner on a computer how to write (one line when the board opens), and add it to the guide (S2).
3. Tell the teacher when a reconnection closed the whiteboard, and add the rule « export before a long board, reopen after a cut » to the guide (S3b).
4. Phone, portrait: a « Voir en grand » view that turns the shared picture so it fills the screen, checked on a real iPhone (S1).
5. One Production check by the owner before the first paid lesson: a learner on a Windows laptop draws on the teacher's board with the Production key (S2).

## 2. Method and limits

**What was run.** Five live sessions on Zoom with the development key and the real UI Toolkit 2.5.0-1, through the room harness of `main` (the app's own room component, frame and stylesheet), on 2026-12-02. Participants were Playwright pages in installed Chrome with a fake camera:

| Participant | Emulation |
| --- | --- |
| Teacher « Test P. » (host) | laptop 1440×900 |
| Learner « Test G. » | laptop 1366×768, Windows Chrome user agent |
| Learner « Test H. » | iPhone Safari user agent, touch, 430×932, then resized to 430×739, 390×844, 390×664, 375×667, 375×553, 932×430, 844×390, 667×375 |
| Learner « Test D. » | iPhone Safari user agent, 375×667 from the start |

Pictures are in [audit/screenshots/online-test-2026-11-30/](../../audit/screenshots/online-test-2026-11-30/). Test names only; the session name Zoom prints on the whiteboard is masked (magenta box). The owner's eight screenshots show real faces and are not in the repository; they are quoted by their time.

**Limits.**

1. **Not a real iPhone and not Safari.** Chrome with an iPhone user agent has no sliding bars, no safe areas and not Safari's video rules. Phone sizes are measured; behaviour on a real iPhone is not verified.
2. **Development key, not the Production key.** Zoom account settings can differ. What could differ is said in each section.
3. **The harness, not the built application.** The room component, frame and styles are the app's; the pass and the page around it are stand-ins. The room's security header was not applied in these probes.
4. **Network loss was simulated** by switching the test browser offline. A weak Wi-Fi behaves differently: the browser does not announce it (see S3).
5. Headless Chrome cannot answer the screen picker, so the teacher's own share was not exercised.
6. The Zoom dashboard was not read (no access from this task). Section 5 says where the owner can look.

## 3. S1 — iPhone, portrait: the whiteboard is a thin strip

**What the owner saw (22:21, 22:44, 22:46).** A black box with the board as a strip across its middle, grey above and below the box, and the « You » picture over it, once at the top right.

**Reproduced at `main`:**

<img src="../../audit/screenshots/online-test-2026-11-30/s1-board-phone-430x932.webp" width="215"> <img src="../../audit/screenshots/online-test-2026-11-30/s1-board-phone-390x664.webp" width="195"> <img src="../../audit/screenshots/online-test-2026-11-30/s1-board-phone-375x667.webp" width="188"> <img src="../../audit/screenshots/online-test-2026-11-30/s1-share-phone-430x932.webp" width="215">

*The teacher's whiteboard at 430×932, 390×664 (after a resize) and 375×667; a learner's shared page at 430×932.*

<img src="../../audit/screenshots/online-test-2026-11-30/s1-board-phone-932x430.webp" width="466"> <img src="../../audit/screenshots/online-test-2026-11-30/s1-share-phone-844x390.webp" width="422">

*The same whiteboard at 932×430 and the shared page at 844×390.*

| Screen | Room | Toolkit's black box | Picture of the board | Picture as part of the screen's height |
| --- | --- | --- | --- | --- |
| 430×932 | 414×818 | 396×653 | 396×189 | 20 % |
| 390×844 | 374×730 | 356×582 | 356×177 | 21 % |
| 375×667 | 359×553 | 315×441 | 315×157 | 24 % |
| 375×553 | 359×439 | 246×350 | 315×150 (wider than its box) | 27 % |
| 932×430 | 908×350 | 603×348 | 603×287 | 67 % |
| 844×390 | 820×310 | 532×308 | 532×265 (shared page) | 68 % |
| 667×375 | 643×295 | 505×293 | 505×251 (shared page) | 67 % |

**Does the share use the available height?**

- **Portrait: no, and it cannot.** A phone gets the whiteboard as a video of the teacher's board (Zoom gives no canvas to iOS or Android). The teacher's board was 1174×561 px, about 2:1. Fitted to a 396 px wide box it is 189 px tall. The black box around it is nearly as tall as the room, so the height is there; the picture is limited by the width.
- **The grey above and below the box** is the toolkit keeping 82 px free at the top and at the bottom for its own header and footer, also while they are hidden (finding P2-1 of the first audit). The box's size is set by the toolkit's program as inline pixels, not by a style rule.
- **After a resize the picture can be wider than its black box** (375×553 and 390×664 above). On a real iPhone, Safari's bars sliding in and out resize the page in the same way. This is the likely cause of the « jump » at 22:46; not verified on a real iPhone.
- **Landscape: yes.** The picture takes 82–86 % of the room's height. The black box is narrower than the room (about 150 px of grey on each side at 932×430), which is correct for a picture of that shape.

**Already fixed by #247.** The self-view is 72×128 px, fixed in the bottom corner, and hidden while a share or the whiteboard is on screen (measured: `visibility: hidden` at all nine sizes). « You » and « …'s content » are French. The strip itself is unchanged.

**Proposals** (laptops untouched: every rule is scoped to the toolkit's mobile layout, as #247 does with `:has(.uikit-footer-mobile)`).

| # | Proposal | Effect | Effort |
| --- | --- | --- | --- |
| a | **« Voir en grand »** on a phone in portrait: a button that turns the room a quarter turn (a style transform on the room's box, its width and height swapped) while a share or the whiteboard is on screen; « Réduire » turns it back. The toolkit then lays the share out as on a phone held sideways | 430×932: the board about 818×391 instead of 396×189, four times the area, without asking the learner to unlock the phone's rotation | M–L. Touches toolkit layout; needs a prototype and a real-iPhone check (taps, the annotation button, Safari's bars) |
| b | Portrait: remove the 82 px bands and the black around the picture (the box takes the room's full height, grey instead of black) | No grey gaps; the strip looks intended. The picture is not larger | S, scoped CSS on toolkit markup |
| c | Landscape during a share: lay our 44 px bar over the room's corners | About 50 px more height: the picture about 15 % larger | S–M |
| d | Keep the notice « Tournez votre téléphone pour voir en grand. » (exists, 8 s) and repeat it as a small permanent icon on the share | Helps learners whose rotation is not locked | S |
| e | Teacher side: a guide line « sur le tableau blanc, écrivez gros et au centre » | The strip is the teacher's whole wide board; large writing stays readable | S, text only |

Recommended: (b) now, (a) as the real fix after a prototype. (a) is the only proposal that fills a phone held upright.

## 4. S2 — learners on a computer could not write

**What the owner saw.** Learners on a computer did not manage to write. Test G's Windows screen showed « Après une pause — Participer » and an orange « Drawing Mode » label.

**What drawing needs: nothing of ours blocks it.**

- At `main` with the development key, a laptop learner's stroke reaches the teacher: 1 109 pixels of the teacher's canvas changed after the learner's stroke, and 1 626 after the learner had been idle for 200 seconds. The connection stayed `Connected`.
- Options we pass (`ZoomRoom.jsx`): the teacher gets `whiteboard: { enable, enableExport: true, enableViewerUserExport: false }`, a learner `{ enable, enableExport: false, enableViewerUserExport: false }`. The toolkit bundle reads these three keys only; all concern export. The SDK's start option is `isDisableExport` only. Its permission calls (`setWhiteboardPermission`, `lockWhiteboardPermission`) decide who may start or take over a whiteboard, not who may draw, and are commented out of its typings. No option makes a viewer read-only.
- Our styles touch one thing inside the whiteboard: its height. Our text watcher (#247) replaces fixed English strings of the toolkit and was not deployed on 2026-11-30. The read-only notice is shown only on a device without the canvas.

**Why a learner still fails to write — reproduced.**

<img src="../../audit/screenshots/online-test-2026-11-30/s2-learner-first-open-1366x768.webp" width="620">

*The learner's laptop (1366×768) when the teacher opens the board, before any click.*

1. **Zoom's template chooser covers the learner's board too** (« De quoi avez-vous besoin pour cette réunion ? », six templates). It stays until the learner closes it. Every learner gets it, not only the teacher.
2. **The default tool is the selection arrow.** A plain drag on the board by the learner changed 0 pixels on the teacher's canvas.
3. **The pen is not on screen.** At this board height (447 px) Zoom folds its tool column into « + » and « … ». The pen is behind « + » or « Tous les outils », in a list of about 40 entries (Kanban, Mermaid, Prototype…). The keyboard shortcut « P » selects it.
4. A red banner « Suivre l'affichage de Test P. — Pas maintenant » asks the learner to follow the teacher's view.

<img src="../../audit/screenshots/online-test-2026-11-30/s2-learner-follow-paused-1366x768.webp" width="500"> <img src="../../audit/screenshots/online-test-2026-11-30/s2-learner-insert-menu-1366x768.webp" width="500">

*Left: « Après une pause — Participer », reproduced, with the tools list open. Right: the « + » menu, with « Dessin » among the first entries.*

**The two texts on Test G's screen.**

- **« Après une pause — Participer »** is Zoom's follow-the-presenter feature, in Zoom's own French file (`whiteboard_fr_FR`, keys `pausedDes` and `rejoin`; a poor translation of « following paused » and « rejoin »). It appears as soon as the learner zooms or moves the board by themselves; it reads « Vous suivez Test P. » before. **It does not block drawing**: the stroke after 200 s idle was made in that state. « Participer » only makes the learner's view follow the teacher's again (verified: « Vous suivez Test P. » returns).
- **« Drawing Mode »** is the same file's key `focusMode.drawing`, left in English by Zoom. It names the mode Zoom enters inside a « Dessin » object (« Croquis et illustrations libres », in the « + » menu). Test G's photo shows a « Dessin » frame on the board, so somebody had inserted one, probably while looking for a way to draw. Not triggered in these runs: the mode's behaviour is not verified.

**Other candidates, not excluded.**

- A computer with two processor cores or fewer gets no canvas (Zoom's rule): the board is a picture and our read-only notice shows. A learner who saw that notice on a computer is in this case.
- **Production key.** The whiteboard is an account feature; it was on (the board opened and Test G was listed as a collaborator). No account setting is known that removes a viewer's right to draw, but the Production account was not read. Hence P0 item 5.

**Proposals.**

| # | Proposal | Effort |
| --- | --- | --- |
| a | Close the template chooser once when the whiteboard opens, for everybody (see S5 for how) | S |
| b | On a device with the canvas, a learner gets one line for 8 s when the board opens: « Pour écrire : appuyez sur la touche P, ou cliquez sur + puis Stylo. » (the notice mechanism exists) | S |
| c | Give the learner's board more height on a laptop so Zoom shows its tool column: hide the thumbnail strip above the whiteboard on windows under about 800 px high. The height at which Zoom unfolds the column must be measured first (561 px was still not enough for the pen) | S–M, toolkit markup |
| d | Guide: « Participer » only follows the teacher's view; do not use « Dessin », « Zoom Canvas » or the templates | S, text |
| e | Add to the real-Zoom classroom script: a learner's plain first stroke after the chooser is closed, and the chooser's absence | S |

## 5. S3 — teacher at 22:24: « Aucun autre participant »

**What the owner saw.** The room frame with only « Aucun autre participant »: no pictures, no toolbar, no « Mains levées » row, and no camera mark in Chrome's address bar, while the learners were connected.

**Cause: the teacher's computer lost its connection to Zoom, and Zoom was reconnecting it.** Reproduced by cutting the teacher's network for 31 s:

<img src="../../audit/screenshots/online-test-2026-11-30/s3-teacher-reconnecting-1440x900.webp" width="620">

*The teacher's page during Zoom's reconnection, at `main`.*

- During the reconnection (`connection state=Reconnecting reason=failover`) the toolkit removes its footer, the hands row goes, and the gallery prints its empty-room text. On 2026-11-30 our French file gave that text as « Aucun autre participant »; since #247 it is « En attente des autres participants… ». Same screen.
- The learners keep seeing each other and still list the teacher.
- It lasted 2–3 seconds here because the network was already back. On a weak connection it lasts as long as Zoom needs.
- Measured timings: a cut of 12 s is not noticed by Zoom at all (nothing changes except our line). After about 30 s Zoom declares the failover. If the network is still away then, the room ends on our card « Connexion instable. Vérifiez votre réseau, puis réessayez. » with « Réessayer ».

Other causes considered: a gallery drawing fault (would leave the footer and the hands row; they were gone) and a group state (the teacher was not in a group, and groups keep the footer). Both are unlikely.

**Would #247's line have shown?** Yes at the moment of the reconnection: « Connexion perdue — reconnexion en cours… » is in the picture above. **Limit:** the line appears early only when the browser itself reports « offline ». A weak or congested Wi-Fi does not do that, so the teacher would get the line only when Zoom declares the failover, about 30 s after the trouble starts.

**S3b — new finding: the reconnection closes the whiteboard for everybody.** In both runs where the teacher presented the whiteboard and Zoom reconnected them, the teacher came back with a new participant number, the whiteboard was closed for the teacher, the laptop learner and the phone, and « Ouvrir le tableau blanc » was offered again. A closed whiteboard cannot be reopened (Zoom's own text: « Le tableau blanc ne peut pas être rouvert après sa fermeture »): what was written is lost unless it was exported. Nothing tells the teacher why. A learner's screen share survives the teacher's reconnection (verified). The owner's test fits: the board at 22:12, the cut at 22:24, and a board with different content at 22:44.

<img src="../../audit/screenshots/online-test-2026-11-30/s3-teacher-after-reconnection-1440x900.webp" width="620">

*Five seconds after the reconnection: the gallery, no whiteboard.*

**How to confirm in Zoom's session report** (Video SDK account; the menu names are from Zoom's documentation and may differ slightly on screen):

1. Sign in at zoom.us with the account that owns the Production SDK key, open the Video SDK developer account, then **Dashboard** (« Tableau de bord ») → **Sessions** → **Past sessions**.
2. Set the date to 2026-11-30 and find the session whose name starts with `eh-` (the technical name printed at the top left of the whiteboard in the owner's 22:12 screenshot). Open it.
3. In the **participants** list, look at « Test P. ». A reconnection shows as **two or more rows for the same name**, the first with a leave time near 22:24 and a leave reason such as a network or connection reason, the next with a join time seconds or minutes later. One single row for the whole test would contradict this report.
4. Click the participant's row for the **quality (QoS)** view: around 22:24, look for packet loss, high latency or bitrate falling to zero on audio and video, and compare with a learner at the same minute. Note the **network type** and the device.
5. For S4, read the same view for the share stream between 22:38 and 22:43: whether « Test G. » or another participant sent a share at all, and whether the teacher received any share bitrate.

Our own records can add to this with a read-only query (not run here): the passes issued for this lesson (a new pass at about 22:24 would mean the teacher reloaded or rejoined rather than being reconnected in place) and, if Zoom's events are being delivered, `online_session_events` for the lesson.

**Proposals.**

| # | Proposal | Effort |
| --- | --- | --- |
| a | When the teacher was presenting the whiteboard and a reconnection closed it, show one line: « La reconnexion a fermé le tableau blanc. Rouvrez-le ; son contenu précédent est perdu. » The room already knows both facts | S |
| b | Guide: a cable or a strong Wi-Fi for the teacher; export the board (PDF) before the end and during a long board | S, text |
| c | While « Connexion perdue » shows, hide the gallery's « En attente des autres participants… », which reads as « nobody is here » | S |
| d | An earlier warning on a weak connection: the SDK reports network quality per participant; show « Connexion faible » for the participant's own link before Zoom declares the failover | M, to be read in the SDK first |

## 6. S4 — teacher at 22:40–22:42: grey share, then the banner

**The banner « Le partage d'écran a été annulé ou bloqué par le navigateur ».** Read in the toolkit bundle: this text is shown in one case only, when the SDK's `startShareScreen` fails with code 6200 or the reason « user deny screen share ». That is the browser refusing the capture: the picker was closed or cancelled, or the system refused. It is **not** the message for « somebody else is sharing » (that one is « Vous ne pouvez pas partager votre écran pendant qu'un autre participant partage. ») nor for « the host disabled sharing ».

On macOS, Chrome can share a **tab** without any system permission, but a **window** or the **whole screen** needs System Settings → Privacy & Security → Screen & System Audio Recording → Google Chrome switched on, then Chrome restarted. Without it Chrome refuses and the toolkit shows this banner. So either the teacher cancelled the picker, or picked a window or screen without that permission. Which one is not known. The banner's advice « actualisez la page » is wrong in both cases.

**« Un seul participant peut partager à la fois ».** This setting (the SDK's `Unlocked`) lets the host start a share while somebody else shares; it does not produce the banner. The development session reported « Plusieurs participants peuvent partager en même temps » as its value; the Production screenshot shows « Un seul » ticked. Either the teacher changed it or the accounts differ; not verified.

**The grey area: not reproduced.** At `main` the teacher sees a learner's shared tab normally, with the tab in front or behind, and after the teacher's own reconnection:

<img src="../../audit/screenshots/online-test-2026-11-30/s4-teacher-sees-learner-share-1440x900.webp" width="620">

What the owner's screenshot does establish:

- The bar reads « Vous voyez  (écran partagé) » with **no name** between the two parts. In the toolkit the name is empty only when Zoom announces an active share from a participant who is not in the toolkit's list of sharers at that moment. With a real, listed sharer the name is printed (« Vous voyez Test G. (écran partagé) » above).
- Grey is the share area's own background: no picture was being drawn.
- So the teacher's page believed a share was active, from a sharer it could not name, and received no picture. « Test G. » having a green border only means Test G. was the last to speak.
- While the toolkit believes a share is being received, « Ouvrir le tableau blanc » is disabled (measured). That matches the greyed whiteboard button in the same screenshot: the teacher could neither see the share nor open the board.

Candidates, in order of likelihood, none confirmed: (1) a share left over from a connection that no longer existed after the trouble of 22:24 (the teacher's own old connection or a learner's); (2) a learner on Windows sharing a window that produced no picture (minimised or covered); (3) a decoding fault on the teacher's Chrome. Tested and excluded as causes on their own: the teacher's reconnection while a learner shares, the teacher's reconnection while presenting the whiteboard, and the teacher reloading the page while presenting (each ends in a clean state).

**Proposals.**

| # | Proposal | Effort |
| --- | --- | --- |
| a | Trace share events in the room's console lines (`share active=yes known=no`), so the next occurrence can be diagnosed from the teacher's console | S |
| b | When a share has been « active » for 10 s with a sharer who is not in the list, show « Le partage ne s'affiche pas. Actualisez la page. » with a button | S–M |
| c | Reword the banner: « Partage annulé. Pour partager une fenêtre ou tout l'écran sur Mac, autorisez Chrome dans Réglages Système → Confidentialité → Enregistrement de l'écran. » | S, our French file |
| d | Guide: on a Mac, grant Chrome the screen-recording permission once before the first lesson; share a Chrome tab when possible | S, text |
| e | Next test: when the area is grey, open Chrome's console on the teacher's page and copy the `[online room]` lines; ask a learner what they see | none |

## 7. S5 — the template chooser and the cloud-recording banner

<img src="../../audit/screenshots/online-test-2026-11-30/s5-teacher-first-open-1440x900.webp" width="620">

*The teacher's board at first open, at `main`: the same two things as on 2026-11-30.*

- **No option removes them.** The toolkit's `featuresOptions.whiteboard` has three keys, all about export. The SDK's `startWhiteboardScreen` takes `isDisableExport` only.
- **They can be reached from the page.** Zoom's whiteboard is drawn in the page itself: no frame and no shadow root were found inside `#uikit-whiteboard-container`. The chooser is a box whose class contains `_cardInMeeting_`, inside one whose class contains `_popupOutlet_`. The banner is a `role="alert"` box inside one whose class contains `_alertOutlet_`. The class names carry a build suffix (`_cardInMeeting_zip6e_29`), so a rule must match the stable part only.
- **The chooser:** closing it is safe; the real-Zoom script already clicks its « Fermer » on every run. Proposal: the room clicks that button once when the whiteboard opens (preferred: the board's state stays consistent), or hides the box with one scoped rule. This also removes the main obstacle of S2. Effort S.
- **The banner:** it holds the teacher's « Exporter au format PNG » link and has its own close button. Hiding the whole alert area would also hide Zoom's real error messages, so hide nothing: either click its close button once at opening, or leave it and explain it in the guide. Effort S. Neither was tried in these probes (no style or script was injected).
- **Risk:** Zoom replaced its whiteboard build three times in two weeks. Any rule on its markup needs a check in the real-Zoom classroom script, as the existing rules have.

## 8. Prioritised fix list

**P0 — before paid students**

| # | Fix | From | Effort | Tier (proposed) |
| --- | --- | --- | --- | --- |
| 1 | Close Zoom's template chooser automatically at whiteboard opening, teacher and learners | S2, S5 | S | 2, room files |
| 2 | Learner on a computer: one line on how to write (« P », or « + » then « Stylo »); guide lines on « Participer » and « Dessin » | S2 | S | 2 |
| 3 | Teacher: a line when a reconnection closed the whiteboard; guide rule on exporting and on the connection | S3b | S | 2 |
| 4 | Phone, portrait: « Voir en grand » (turn the shared picture); with it, remove the bands and the black around the picture | S1 | M–L, prototype first | 2, real-iPhone check by the owner |
| 5 | Owner check with the Production key: a Windows laptop learner closes nothing, presses « P » and draws; the teacher sees it | S2 | 10 minutes | none (a test) |

**P1 — should fix**

| # | Fix | From | Effort |
| --- | --- | --- | --- |
| 6 | Share trace lines and a « le partage ne s'affiche pas » notice for a share with no known sharer | S4 | S–M |
| 7 | Reword the « annulé ou bloqué » banner; guide line on the Mac screen-recording permission | S4 | S |
| 8 | More height for the learner's whiteboard on a laptop so the pen is visible | S2 | S–M |
| 9 | Hide the empty-room text while « Connexion perdue » shows | S3 | S |
| 10 | Classroom script: a learner's plain first stroke; the chooser's absence; the whiteboard after a teacher reconnection | S2, S3b | S–M |

**P2 — nice to have**

| # | Fix | From | Effort |
| --- | --- | --- | --- |
| 11 | Close or explain the cloud-recording banner | S5 | S |
| 12 | Landscape: our bar over the room's corners during a share | S1 | S–M |
| 13 | « Connexion faible » before Zoom declares a failover | S3 | M |

## 9. Not established

- Why the share area was grey at 22:40 (S4).
- Whether the teacher's connection at 22:24 was reconnected in place or the page was reloaded; the Zoom session report and the lesson's passes answer it (section 5).
- Whether any learner was on a computer without the canvas (two cores or fewer).
- « Drawing Mode »: what a learner can and cannot do inside a « Dessin » object.
- Everything on a real iPhone in Safari.
- The Production account's whiteboard and share settings.
