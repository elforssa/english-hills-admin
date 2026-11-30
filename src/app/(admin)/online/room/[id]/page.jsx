'use client';

// The one lesson room for every role (D6), phone-first. It asks the gated join route
// for a short-lived pass, mounts the provider's embedded room and watches its own pass
// (room-pass.mjs), leaving as soon as the participant no longer qualifies. This path
// carries its own security headers (camera, microphone and the Zoom hosts; OL-r6 A6),
// so every way in and out is a full document navigation: plain anchors in, and
// window.location.assign out (the toolkit's leave button, an ended lesson). « Quitter le
// cours » at the top is a plain anchor that asks first while the participant is in the
// room (RoomLeaveLink.jsx).
// One tab per lesson and person: a second tab in the same browser is told so and may
// take the room over, which makes the first tab leave before the second one joins.
// A retry first waits until the previous room has left Zoom and been destroyed, so a
// new pass never joins beside the old connection.
// Newest connection wins (plan online-room-reliability.md, reliability PR): once the room
// reports the participant inside, the page confirms its pass, which supersedes the same
// person's older passes for the lesson; the older page leaves at its next check (every
// 10 s, or at once on the newer device's marker) and shows « Utiliser cet appareil »,
// with no automatic retry. A parent who takes a child's place is told once (a parent
// only: #200 review N2). A removal by the teacher and the end of the lesson for all have
// their own texts, with « Quitter » (also when Zoom refuses a removed browser, 3009: N3).
// The pass watcher writes the room's trace (`[online room]` lines, states only: N6).
// Phone room (UI/UX audit of 2026-11-29, step 1): in the room the page is immersive below
// `lg` (RoomFrame.jsx), and its one bar carries the room's raise-hand state (`onHands`)
// beside « Quitter »; the audio hint and the share / whiteboard notice are ZoomRoom's.
// Step 2 of that audit: on a phone the bar also carries « Revenir à la salle principale »
// inside a group (`onGroup`, P0-4). The cards (P1-11, room-cards.mjs) have the page's one
// way out (the top « Quitter le cours » is hidden while one shows); a cancelled lesson
// says so with « Revenir à mes cours »; « Réessayer » waits for the opening time; the
// not-enrolled card points to the front desk; opening and loading show a spinner.
// Step 3: « Réessayer » waits by the server's clock (the join response's `Date` header).
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useParams, useSearchParams } from 'next/navigation';
import { Video, RefreshCw, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RoomFrame, RoomHeader } from '@/components/online/RoomFrame';
import { useAuth } from '@/context/AuthContext';
import { onlinePost, onlineRpc, casablancaTime } from '@/lib/online/queries';
import { ONLINE_REASON_TEXT, onlineErrorText } from '@/lib/online/reasons.mjs';
import { roomErrorFor, passExpired } from '@/lib/online/zoom-room-errors.mjs';
import { roomSettled, roomLog } from '@/lib/online/zoom-room-session.mjs';
import { createPassWatcher, closedOutcome, tookOverNotice, ROOM_PASS_TEXT } from '@/lib/online/room-pass.mjs';
import { createTabGuard, roomGuardKey } from '@/lib/online/room-tab-guard.mjs';
import { ROOM_CARD_TEXT, showsCard, cardMessage, retryWaitMs, serverOffset } from '@/lib/online/room-cards.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BACK = { student: '/student-portal/online', parent: '/parent-portal/online', teacher: '/teacher-portal/online' };
function Pending({ text }) {
  return <p className="flex items-center gap-2 rounded-lg border bg-card p-6 text-sm text-muted-foreground" role="status" data-testid="room-pending"><Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />{text}</p>;
}
const ZoomRoom = dynamic(() => import('@/components/online/ZoomRoom'), { ssr: false,
  loading: () => <Pending text={ROOM_CARD_TEXT.loading} /> });

function leaveRoom(href) {
  window.location.assign(href);
}

function FakeRoom({ embed }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-sky-300 bg-sky-50 p-6 text-center">
      <Video className="h-10 w-10 text-sky-700" aria-hidden />
      <p className="text-lg font-semibold text-sky-900">Salle de cours (fournisseur de test)</p>
      <p className="text-sm text-sky-900">Connecté en tant que <strong>{embed.displayName}</strong> · {embed.role === 'host' ? 'enseignant' : 'participant'}</p>
      <p className="text-xs text-sky-800">Accès valable jusqu’à {casablancaTime(embed.expiresAt)} (heure de Casablanca).</p>
    </div>
  );
}

function Room() {
  const { id } = useParams();
  const search = useSearchParams();
  const student = search.get('student');
  const { role, user } = useAuth();
  const [state, setState] = useState({ phase: 'checking' });
  const [tookOver, setTookOver] = useState(null);
  const [hands, setHands] = useState(null);
  const [group, setGroup] = useState(null);
  const [retryIn, setRetryIn] = useState(0);
  const guard = useRef(null);
  const watcher = useRef(null);
  const roomLink = useRef(null);
  const passRef = useRef(null);
  // Read when the notice is due, so a role that loads late never restarts the watcher.
  const roleRef = useRef(role);
  roleRef.current = role;
  // Set when another tab takes the room over; a join in flight must then stop.
  const displaced = useRef(false);
  const valid = UUID.test(id || '') && (!student || UUID.test(student));
  const back = BACK[role] || '/online';

  const join = useCallback(async () => {
    if (displaced.current) return;
    setState({ phase: 'joining' });
    setTookOver(null);
    // Never ask for a new pass while an earlier room is still leaving Zoom.
    await roomSettled();
    if (displaced.current) return;
    const sent = Date.now();
    const result = await onlinePost('/api/online/join', { lesson: id, ...(student ? { student } : {}) }), received = Date.now();
    // A takeover during the request: the late pass must not open the room in this tab.
    if (displaced.current) return;
    if (result.ok && result.body?.pass) { passRef.current = result.body.pass; setState({ phase: 'in_room', ...result.body }); }
    else if (result.body?.reason === 'superseded') setState({ phase: 'superseded' });
    else if (result.ok) setState({ phase: 'refused', reason: 'provider_error' });
    else {
      let opensAt = null;
      if (result.body?.reason === 'window_closed') {
        opensAt = await onlineRpc('online_check_join', { p_lesson: id, p_student: student || null })
          .then(check => check?.opens_at).catch(() => null);
        if (displaced.current) return;
      }
      setState({ phase: 'refused', reason: result.body?.reason, opensAt, offset: serverOffset({ date: result.date, sent, received }) });
    }
  }, [id, student]);

  // The tab guard comes first: a second tab does not even ask for a pass.
  const person = student || user?.id || null;
  useEffect(() => {
    if (!valid) return undefined;
    let live = true;
    displaced.current = false;
    const tab = createTabGuard({ key: roomGuardKey(id, person), onTakeover: () => { if (live) { displaced.current = true; setState({ phase: 'displaced' }); } } });
    guard.current = tab;
    tab.acquire().then(result => { if (live) { if (result === 'busy') setState({ phase: 'other_tab' }); else join(); } });
    return () => { live = false; guard.current = null; tab.close(); };
  }, [valid, id, person, join]);
  const takeThisTab = useCallback(async () => {
    setState({ phase: 'checking' });
    const result = await guard.current?.takeOver();
    if (result === 'busy') setState({ phase: 'other_tab', stuck: true }); else join();
  }, [join]);
  // Another tab took the room over: free the lock once this tab has left Zoom.
  useEffect(() => {
    if (state.phase !== 'displaced') return;
    Promise.resolve().then(roomSettled).then(() => guard.current?.release());
  }, [state.phase]);

  // The pass in the room: confirmed once the room reports the participant inside, then
  // checked every 10 s. Leave when a newer device took over, the lesson is cancelled,
  // the course closes, a guest is removed, consent is revoked or the window ends.
  const pass = state.phase === 'in_room' ? state.pass : null;
  const fakeRoom = state.phase === 'in_room' && state.provider === 'fake';
  const label = state.phase === 'in_room' ? state.display_label : null;
  useEffect(() => {
    if (!pass) return undefined;
    const watch = createPassWatcher({
      pass, rpc: onlineRpc, log: roomLog,
      onOutcome: outcome => setState(outcome.kind === 'superseded' ? { phase: 'superseded' } : { phase: 'left', reason: outcome.reason }),
      onTookOver: () => setTookOver(tookOverNotice(roleRef.current, label)),
      onSupersededOthers: () => roomLink.current?.announceNewer(),
    });
    watcher.current = watch;
    // The test provider has no room to enter: the page is in as soon as it shows.
    if (fakeRoom) watch.joined();
    return () => { if (watcher.current === watch) watcher.current = null; watch.stop(); };
  }, [pass, fakeRoom, label]);
  const onJoined = useCallback(() => watcher.current?.joined(), []);
  const onNewer = useCallback(() => watcher.current?.checkNow(), []);

  // The room has already left Zoom and been destroyed when this is called.
  const onLeft = useCallback(async detail => {
    const outcome = await closedOutcome(detail?.closed, () => onlineRpc('online_check_pass', { p_jti: passRef.current }));
    if (outcome.kind === 'portal') leaveRoom(back);
    else if (outcome.kind === 'left') setState({ phase: 'left', reason: outcome.reason });
    else setState({ phase: outcome.kind });
  }, [back]);
  // The room has already left Zoom and been destroyed when this is called.
  const onError = useCallback(detail => setState(previous => ({ phase: 'refused', reason: 'provider_error',
    room: roomErrorFor({ ...detail, passExpired: passExpired(previous.embed) }) })), []);
  // An automatic leave shows its reason for a moment, then returns to the portal by a
  // full document navigation, so the room-only headers never outlive the room (A6).
  useEffect(() => {
    if (state.phase !== 'left') return undefined;
    const timer = setTimeout(() => leaveRoom(back), 6000);
    return () => clearTimeout(timer);
  }, [state.phase, back]);
  // « Réessayer » on the « not open yet » card waits for the opening time.
  const opensAt = state.phase === 'refused' ? state.opensAt : null;
  const refusedReason = state.phase === 'refused' ? state.reason : null;
  const clockOffset = state.phase === 'refused' ? state.offset : 0;
  useEffect(() => {
    const wait = retryWaitMs({ reason: refusedReason, opensAt, offset: clockOffset });
    setRetryIn(wait);
    if (!wait) return undefined;
    const timer = setTimeout(() => setRetryIn(0), Math.min(wait + 500, 2147483647));
    return () => clearTimeout(timer);
  }, [refusedReason, opensAt, clockOffset]);
  const message = cardMessage({ phase: state.phase, reason: state.reason,
    message: state.room?.text || (state.reason ? (ONLINE_REASON_TEXT[state.reason] || onlineErrorText({ reason: state.reason })) : null) });
  const canRetry = state.room ? state.room.retry : ['window_closed', 'provider_error', 'pass_invalid'].includes(state.reason);
  const card = showsCard(state.phase, valid);
  const quit = <Button onClick={() => leaveRoom(back)} size="lg" variant="outline" className="min-h-11" data-testid="room-card-quit">{ROOM_PASS_TEXT.quit}</Button>;
  const room = state.phase === 'in_room' && (
    state.provider === 'fake' && state.embed?.kind === 'fake' ? <FakeRoom embed={state.embed} />
      : state.provider === 'zoom-video' && state.embed?.kind === 'zoom-video' ? <ZoomRoom embed={state.embed} onLeft={onLeft} onError={onError}
        onJoined={onJoined} onNewer={onNewer} onHands={setHands} onGroup={setGroup} link={roomLink} />
        : <p className="rounded-lg border bg-card p-6 text-sm">{ONLINE_REASON_TEXT.provider_invalid}</p>);
  return (
    <RoomFrame inRoom={state.phase === 'in_room'}>
      <RoomHeader back={back} inRoom={state.phase === 'in_room'} hands={state.phase === 'in_room' ? hands : null}
        group={state.phase === 'in_room' ? group : null} card={card} link={roomLink} />
      {!valid && (
        <div className="space-y-3 rounded-lg border bg-card p-6" data-testid="room-not-found">
          <p className="text-sm">{ONLINE_REASON_TEXT.not_found}</p>
          {quit}
        </div>
      )}
      {valid && (state.phase === 'joining' || state.phase === 'checking') && <Pending text={ROOM_CARD_TEXT.opening} />}
      {state.phase === 'other_tab' && (
        <div className="space-y-3 rounded-lg border bg-card p-6" data-testid="room-other-tab">
          <p className="text-sm">Vous êtes déjà connecté à ce cours dans un autre onglet.</p>
          {state.stuck && <p className="text-sm text-muted-foreground">L’autre onglet n’a pas répondu. Fermez-le, puis réessayez.</p>}
          <div className="flex flex-wrap gap-3">
            <Button onClick={takeThisTab} size="lg" className="min-h-11">Utiliser cet onglet</Button>
            {quit}
          </div>
        </div>
      )}
      {state.phase === 'displaced' && (
        <div className="space-y-3 rounded-lg border bg-card p-6" data-testid="room-displaced">
          <p className="text-sm">Ce cours est maintenant ouvert dans un autre onglet. Vous pouvez fermer celui-ci.</p>
          {quit}
        </div>
      )}
      {state.phase === 'superseded' && (
        <div className="space-y-3 rounded-lg border bg-card p-6" data-testid="room-superseded">
          <p className="text-sm">{ROOM_PASS_TEXT.superseded}</p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={join} size="lg" className="min-h-11">{ROOM_PASS_TEXT.useThisDevice}</Button>
            {quit}
          </div>
        </div>
      )}
      {state.phase === 'removed' && (
        <div className="space-y-3 rounded-lg border bg-card p-6" data-testid="room-removed">
          <p className="text-sm">{ROOM_PASS_TEXT.removed}</p>
          <Button onClick={() => leaveRoom(back)} size="lg" className="min-h-11">{ROOM_PASS_TEXT.quit}</Button>
        </div>
      )}
      {state.phase === 'ended' && (
        <div className="space-y-3 rounded-lg border bg-card p-6" data-testid="room-ended">
          <p className="text-sm">{ROOM_PASS_TEXT.ended}</p>
          <Button onClick={() => leaveRoom(back)} size="lg" className="min-h-11">{ROOM_PASS_TEXT.quit}</Button>
        </div>
      )}
      {state.phase === 'in_room' && tookOver && (
        <p className="rounded-lg border bg-card p-3 text-sm" role="status" data-testid="room-took-over">{tookOver}</p>
      )}
      {room}
      {(state.phase === 'refused' || state.phase === 'left') && (
        <div className="space-y-3 rounded-lg border bg-card p-6" data-testid={state.phase === 'left' ? 'room-left' : 'room-refused'}>
          <p className="text-sm">{message}</p>
          {state.reason === 'window_closed' && state.opensAt && <p className="text-sm text-muted-foreground">La salle ouvre à {casablancaTime(state.opensAt)} (heure de Casablanca).</p>}
          <div className="flex flex-wrap gap-3">
            {canRetry && <Button onClick={join} size="lg" className="min-h-11" disabled={retryIn > 0} data-testid="room-retry"><RefreshCw /> Réessayer</Button>}
            {state.phase === 'refused' && (state.room?.quit
              ? <Button onClick={() => leaveRoom(back)} size="lg" className="min-h-11" data-testid="room-refused-quit">{ROOM_PASS_TEXT.quit}</Button>
              : quit)}
            {state.phase === 'left' && <Button onClick={() => leaveRoom(back)} size="lg" className="min-h-11" data-testid="room-left-back">{ROOM_CARD_TEXT.backToLessons}</Button>}
          </div>
        </div>
      )}
    </RoomFrame>
  );
}

export default function OnlineRoomPage() {
  return <Suspense fallback={null}><Room /></Suspense>;
}
