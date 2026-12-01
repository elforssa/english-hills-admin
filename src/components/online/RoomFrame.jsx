'use client';

// The frame of the lesson room page (src/app/(admin)/online/room/[id]/page.jsx), shared
// with the room harness (scripts/lib/online-room-harness.mjs), so the real-Zoom scripts
// measure the room in the boxes the app gives it.
// In the room the frame is exactly as tall as the screen (the dynamic viewport where the
// browser has it, so a phone's address bar does not push the toolkit's footer off the
// screen, and never taller than the screen: no scroll in landscape either), and wider
// than the other states: the room (ZoomRoom.jsx) takes whatever height is left under the
// bar. The toolkit sizes its video area, the whiteboard and a shared screen from that
// height; with only a minimum height it fell back to its own 300 px and squeezed the
// whiteboard into a strip (owner, Production, 2026-11-22).
// Immersive phone room (UI/UX audit of 2026-11-29, step 1, P0-1 and P0-2): while the room
// is on the page the frame marks <body> with `data-room="immersive"`; below `lg`
// globals.css then hides the app's own top bar and its 56 px space (Sidebar.jsx and the
// admin layout carry `data-shell` hooks; neither file knows about the room). The title
// row and the hands row become one 44 px bar: « Lever la main » (or the teacher's
// « Mains levées ») on the left, « Quitter » on the right. The room path alone sets
// `viewport-fit=cover` (its layout.jsx), so the frame keeps its edges inside the phone's
// safe area. On a computer (`lg` and wider) the page looks as before: the title with
// « Quitter le cours », the hands under it.
// Leaving on a phone (UI/UX audit step 2, P0-4): the toolkit's red leave button of its
// phone header is hidden below `lg` (ZoomRoom.jsx), so this bar is the phone's way out:
// « Quitter » always, and inside a group « Revenir à la salle principale » (the room's
// `groups.back()`, Zoom's own return) when Zoom would take it. Learners have no hand in a
// group, so the return takes the hand's place on the left. Not on a computer: there the
// toolkit's leave menu offers the return, as before.
// Cards (P1-11): while a card is shown (`card`), the card has the page's one way out and
// this bar has no « Quitter le cours ».
import { useLayoutEffect } from 'react';
import { CornerUpLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import RoomLeaveLink from '@/components/online/RoomLeaveLink';
import RoomHands from '@/components/online/RoomHands';
import { GROUP_TEXT } from '@/lib/online/zoom-groups.mjs';

export const IMMERSIVE = 'immersive';
export const CARD = 'card';
// The frame's padding never lets the bars or the room under a notch, the Dynamic Island
// or the home indicator; with no safe area (every computer) it is the 0.5rem / 0.75rem it was.
const SAFE = 'pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] sm:pt-[max(0.75rem,env(safe-area-inset-top))] sm:pr-[max(0.75rem,env(safe-area-inset-right))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pl-[max(0.75rem,env(safe-area-inset-left))]';
const IN_ROOM = `max-w-standard gap-2 sm:gap-3 [&>*]:shrink-0 h-screen supports-[height:100dvh]:h-dvh ${SAFE}`;
// The other states (opening, refused, window closed, cancelled, left, removed, ended,
// superseded, another tab) are cards under the app's top bar; on this route the screen
// reaches under a notch too, so their sides and bottom stay in the safe area, and the
// top bar grows by the top inset (globals.css, body[data-room='card']). With no safe area
// they are the p-3 / sm:p-6 they were.
const CARD_SAFE = 'pt-3 pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] sm:pt-6 sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pl-[max(1.5rem,env(safe-area-inset-left))]';
const ELSEWHERE = `max-w-4xl gap-4 ${CARD_SAFE} min-h-[calc(100vh-3.5rem-env(safe-area-inset-top))]`;

// Before the first paint, so the top bar never shows above a frame as tall as the screen.
// Outside the room the mark is `card`: the top bar stays, inside the safe area.
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? () => {} : useLayoutEffect;
export function useImmersiveRoom(inRoom) {
  useIsomorphicLayoutEffect(() => {
    const mark = inRoom ? IMMERSIVE : CARD;
    document.body.dataset.room = mark;
    return () => { if (document.body.dataset.room === mark) delete document.body.dataset.room; };
  }, [inRoom]);
}

export function RoomFrame({ inRoom, children }) {
  useImmersiveRoom(inRoom);
  return (
    <div className={`mx-auto flex w-full flex-col ${inRoom ? IN_ROOM : ELSEWHERE}`} data-testid="room-frame">
      {children}
    </div>
  );
}

// `hands` is the room's raise-hand state (ZoomRoom.jsx `onHands`), `group` its group state
// (`onGroup`: { inGroup, canReturn, pending }), `link` the room's handle
// (`link.current.hands.raise()`, `link.current.groups.back()` …).
export function RoomHeader({ back, inRoom, hands = null, group = null, card = false, link = null }) {
  const act = name => (...args) => link?.current?.hands?.[name]?.(...args);
  const canGoBack = inRoom && group?.inGroup === true && group.canReturn === true;
  return (
    <div className={inRoom ? 'flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:gap-y-3 max-lg:min-h-11 max-lg:flex-nowrap' : 'flex items-center justify-between gap-3'} data-testid="room-bar">
      <h1 className={inRoom ? 'text-lg font-bold sm:text-xl max-lg:hidden' : 'text-lg font-bold sm:text-xl'}>Cours en ligne</h1>
      {inRoom && hands?.available && (
        <div className="min-w-0 max-lg:flex-1 lg:order-last lg:basis-full" data-testid="room-bar-hands">
          <RoomHands state={hands} onRaise={act('raise')} onLower={act('lower')} onLowerOf={act('lowerOf')} onLowerAll={act('lowerAll')} />
        </div>
      )}
      {canGoBack && (
        <Button type="button" variant="outline" className="h-auto min-h-11 min-w-0 whitespace-normal px-3 py-1 text-left leading-tight max-lg:flex-1 lg:hidden"
          disabled={group.pending === true} onClick={() => link?.current?.groups?.back?.()} data-testid="room-group-back">
          <CornerUpLeft aria-hidden /> <span>{GROUP_TEXT.back}</span>
        </Button>
      )}
      {!card && <RoomLeaveLink href={back} inRoom={inRoom} link={link} />}
    </div>
  );
}
