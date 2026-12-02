'use client';

// « Quitter le cours »: the room page's own way out, at the top of the page (plan
// online-classroom-tools.md, section 3, path (b)). While the participant is in the room
// it always asks first, in the main room or in a group: it reads nothing from Zoom, so
// it cannot be wrong about where the participant is. Both ways out are plain anchors, so
// leaving stays a full document navigation (A6). The question is forgotten when the
// participant is no longer in the room (a failure, then « Réessayer »), so it cannot come
// back by itself (review N3 of #195). In the phone room's bar (below `lg`) it reads
// « Quitter » and is 44 px high (UI/UX audit of 2026-11-29); its name stays « Quitter le cours ».
// The label is one inline run (the button is a flex box: a bare text and a span would be
// two items, and its text would read « Quitter⏎le cours »).
// The question says the learner may come back while the lesson is open (UI/UX audit P2-9).
// Step 3 (P1-6): where the toolkit's own « Terminer le cours » is hidden (a phone, the
// toolkit's mobile layout on a tablet), the Zoom host also gets « Terminer le cours pour
// tous » here, which leads to the room's own question (`link.current.end`). Whether to offer
// it is read from Zoom when the question opens, never from the page's role.
import { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ROOM_CARD_TEXT } from '@/lib/online/room-cards.mjs';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

export const END_ALL_TEXT = 'Terminer le cours pour tous';

export default function RoomLeaveLink({ href, inRoom, link = null }) {
  const [asking, setAsking] = useState(false);
  const [canEnd, setCanEnd] = useState(false);
  useEffect(() => { if (!inRoom) setAsking(false); }, [inRoom]);
  const ask = () => { setCanEnd(link?.current?.end?.available?.() === true); setAsking(true); };
  return (
    <>
      <Button asChild variant="outline" size="sm" className={inRoom ? 'ml-auto max-lg:h-11 max-lg:px-4 max-lg:text-sm' : undefined}>
        <a href={href} data-testid="room-leave" aria-label="Quitter le cours" onClick={event => { if (inRoom) { event.preventDefault(); ask(); } }}><LogOut /> <span>Quitter{inRoom ? <span className="max-lg:hidden"> le cours</span> : ' le cours'}</span></a>
      </Button>
      <AlertDialog open={asking && inRoom} onOpenChange={setAsking}>
        <AlertDialogContent data-testid="room-leave-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Quitter le cours ?</AlertDialogTitle>
            <AlertDialogDescription>{ROOM_CARD_TEXT.leaveQuestion}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="room-leave-stay">Rester dans le cours</AlertDialogCancel>
            {canEnd && <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="room-leave-end"
              onClick={() => link?.current?.end?.ask?.()}>{END_ALL_TEXT}</AlertDialogAction>}
            <AlertDialogAction asChild><a href={href} data-testid="room-leave-yes">Quitter le cours</a></AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
