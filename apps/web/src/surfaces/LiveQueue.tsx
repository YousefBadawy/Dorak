import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { CalendarPlus, Clock, Lock, LogOut, MapPin, Navigation, Pill, SkipForward, Star } from 'lucide-react';
import { dayKey, journeyPhase, queueSpot, slotAhead, waitFor, type ClinicState, type Entry, type EntryStatus, liveLinkFor, type Phase } from '@dorak/core';
import { api } from '../lib/api';
import { haptic } from '../lib/haptics';
import { clinicText, roomText, specText } from '../lib/labels';
import { NowServingBoard } from '../ui/DorakMoments';
import { useBackend, useMe, type useCommand } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { Logo } from '../lib/ui';
import { lockScreenOn, lockScreenSupported, setLockScreen, useLiveActivity } from '../lib/live';
import { useMyLocation } from '../lib/location';
import { routing, type Route } from '../lib/routing';
import { ActionSheet } from '../ui/ActionSheet';
import { AheadAvatars } from '../ui/AheadAvatars';
import { Banner } from '../ui/Banner';
import { BottomSheet } from '../ui/BottomSheet';
import { DoctorRow } from '../ui/DoctorRow';
import { DynamicIsland } from '../ui/DynamicIsland';
import { FloorCard } from '../ui/FloorCard';
import { GroupedList, GroupedRow } from '../ui/GroupedList';
import { MapHeader } from '../ui/MapHeader';
import { FADE, SHEET, SPRING, TONE, type Tone } from '../ui/motion';
import { Num } from '../ui/Num';
import { SlideToArrive } from '../ui/SlideToArrive';
import { TurnArt, type TurnStage } from '../ui/TurnArt';
import { Toggle } from '../ui/Toggle';
import { DepositCard } from '../ui/DepositCard';
import { TimeOffer } from '../ui/TimeOffer';
import { TripProgress } from '../ui/TripProgress';
import { WalletPass } from '../ui/WalletPass';
import { YourTurnScreen } from '../ui/YourTurnScreen';

type Send = ReturnType<typeof useCommand>['send'];

/** The engine's own default trip time when we don't know where the patient is. */
const DEFAULT_TRIP_MIN = 15;
const STEP: Record<EntryStatus, number> = { booked: 0, coming: 1, here_claimed: 1, checked_in: 2, with_doctor: 3, done: 3, no_show: 0, cancelled: 0 };
/** The illustrated scene follows the visit status: booked → home, on the way → bridge, at the clinic → waiting room, called → the doctor. */
const sceneOf = (status: EntryStatus): TurnStage | null =>
  status === 'with_doctor' ? 'doctor' : status === 'checked_in' || status === 'here_claimed' ? 'checkedin' : status === 'coming' ? 'onway' : status === 'booked' ? 'booked' : null;
const TONE_OF: Partial<Record<Phase, Tone>> = { leave: 'soon', next: 'soon', inside: 'ready' };
const MIN = 60_000;

/** Keeps the screen on while the patient waits indoors (Screen Wake Lock; silently skipped where missing). */
const useWakeLock = (on: boolean) => {
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    if (!on || !nav.wakeLock) return;
    let lock: { release: () => Promise<void> } | null = null;
    let gone = false;
    const take = () => void nav.wakeLock!.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {});
    take();
    const again = () => { if (document.visibilityState === 'visible') take(); }; // the lock drops when the app is hidden
    document.addEventListener('visibilitychange', again);
    return () => { gone = true; document.removeEventListener('visibilitychange', again); void lock?.release().catch(() => {}); };
  }, [on]);
};

/**
 * The live turn for a clinic visit, Uber + Apple style, one screen per phase of the visit
 * (see DORAK_PATIENT_UI_SPEC §6): booked → waiting at home → time to leave → on the way → arrived →
 * waiting room → next → it's your turn → with the doctor → after. Everything comes from the evening state
 * and the engine; every button is a real command (only the secretary checks patients in).
 */
export const LiveQueue = ({ s, entry, now, send, onMessages, onBook, onHealth }: {
  s: ClinicState; entry: Entry; now: number; send: Send; onMessages: () => void; onBook: () => void; onHealth: () => void;
}) => {
  const i = useT();
  const rtl = i.dir === 'rtl';
  const tz = s.settings.timeZone;
  const loc = useMyLocation();
  const clinicAt = s.clinic.lat !== undefined && s.clinic.lng !== undefined ? { lat: s.clinic.lat, lng: s.clinic.lng } : undefined;

  const [route, setRoute] = useState<Route | null>(null);
  useEffect(() => {
    if (!loc.at || !clinicAt) return setRoute(null);
    let gone = false;
    void routing.route(loc.at, clinicAt).then((r) => { if (!gone) setRoute(r); });
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.at?.lat, loc.at?.lng, clinicAt?.lat, clinicAt?.lng]);
  const scene = useMemo(() => ({ clinic: clinicAt, me: loc.at ?? undefined, route: route?.path }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clinicAt?.lat, clinicAt?.lng, loc.at, route]);

  const [banner, setBanner] = useState<string | null>(null);
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 2600);
    return () => clearTimeout(t);
  }, [banner]);
  const act = async (cmd: Parameters<Send>[0], ok: string) => {
    const r = await send(cmd);
    if (r.ok) setBanner(ok);
    return r.ok;
  };

  const [asking, setAsking] = useState<'leave' | 'push' | null>(null);
  const closeAsk = useCallback(() => setAsking(null), []);
  const [seenTurn, setSeenTurn] = useState<string | null>(null);
  const [lock, setLock] = useState(lockScreenOn);

  const trip = route?.minutes ?? DEFAULT_TRIP_MIN;
  const phase: Phase = journeyPhase(s, entry.id, now, trip);

  useLiveActivity(s, entry, now, lock);
  useWakeLock(phase === 'room' || phase === 'next');

  const w = waitFor(s, entry.id, now, trip);
  const spot = queueSpot(s, entry.id);
  const ahead = spot?.ahead ?? 0;
  const tone: Tone = TONE_OF[phase] ?? 'calm';
  const color = TONE[tone];
  const minutes = w?.minutes ?? 0;
  const room = roomText(s.settings.room, i);
  const floor = s.settings.floor ?? '';
  const place = floor ? `${room} · ${floor}` : room;
  const doc = s.doctorStatus;

  // haptics and the island on phase changes
  const was = useRef(phase);
  const [pop, setPop] = useState<string | null>(null);
  useEffect(() => {
    const before = was.current;
    was.current = phase;
    if (before === phase) return;
    if (phase === 'leave') haptic('warning');
    if (phase === 'next') { haptic('medium'); setPop(`next-${now}`); }
    if (phase === 'room' && before === 'arrived') { haptic('success'); setBanner(i.t('q.toast.in')); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  // the doctor running late: say it once per new delay, with the new time
  useEffect(() => {
    if (doc.status !== 'late' || !w) return;
    haptic('warning');
    setBanner(i.t('q.docLate', { doctor: s.doctor.name, n: doc.lateMin, time: i.clock(w.etaLow, tz) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.status, doc.lateMin]);

  if (phase === 'after') return <AfterVisit s={s} entry={entry} now={now} onBook={onBook} onHealth={onHealth} />;
  if (phase === 'cancelled' || phase === 'no_show') return <Ended noShow={phase === 'no_show'} onBook={onBook} />;

  const h = Math.floor(minutes / 60), m = minutes % 60;
  const inside = phase === 'inside';
  const elapsed = entry.times.called ? Math.max(0, Math.floor((now - entry.times.called) / MIN)) : 0;
  const slotRange = slotAhead(s, entry.id, now) ? s.ranges.find((r) => r.id === entry.rangeId) : undefined;
  const islandText = inside ? i.t('q.now') : phase === 'next' ? i.t('q.nextShort') : slotRange ? i.clock(slotRange.start, tz)
    : h ? `${h} ${i.t('q.hShort')} ${m} ${i.t('q.min')}` : `${m} ${i.t('q.min')}`;
  const tokens = spot?.aheadTokens ?? [];
  const serving = s.nowId ? s.entries[s.nowId]?.token ?? null : null;
  const steps = [i.t('q.step.booked'), i.t('q.step.coming'), i.t('q.step.in'), i.t('q.step.doctor')];
  const step = STEP[inside ? 'with_doctor' : entry.status];
  const range = s.ranges.find((r) => r.id === entry.rangeId);
  const needsAnswer = entry.status === 'booked' && entry.asked.check;
  const canPush = !inside && entry.pushes < s.settings.maxPushBacks;
  const pushesLeft = s.settings.maxPushBacks - entry.pushes;
  const leave = w?.leaveInMin ?? 0;
  const etaText = w && !inside ? (w.etaHigh > w.etaLow ? `${i.clock(w.etaLow, tz)} – ${i.clock(w.etaHigh, tz)}` : i.clock(w.etaLow, tz)) : null;
  const docNote = doc.status === 'not_arrived' ? i.t('doc.notArrived') : null;
  const behind = entry.lateMoves > 0 ? s.entries[s.order[s.order.indexOf(entry.id) - 1] ?? '']?.token : undefined;
  const indoors = phase === 'room' || phase === 'next' || inside;
  const art = sceneOf(entry.status);

  // the headline: one per phase, crossfaded
  const minutesBig = (
    <>
      {h > 0 && <><Num value={h} /><span className="q-unit">{i.t('q.hShort')}</span></>}
      <Num value={m} /><span className="q-unit">{i.t('q.min')}</span>
    </>
  );
  const head: { sub: string; big: React.ReactNode; note?: React.ReactNode } = (() => {
    // before the booked range opens, whatever the phase: the slot, never minutes counted toward it
    if (slotRange && !inside) return {
      sub: i.t('vc.slot'),
      big: <span className="q-tnum" dir="ltr">{i.range(slotRange, tz)}</span>,
      note: phase === 'arrived' ? i.t('q.waitDesk') : phase === 'room' || phase === 'next' ? i.t('q.stayClose', { room }) : i.t('q.tellLeave'),
    };
    switch (phase) {
      case 'booked': return {
        // a visit booked ahead names its day (it used to say "Today" whatever the day)
        sub: range && dayKey(range.start, tz) !== dayKey(now, tz)
          ? new Date(range.start).toLocaleDateString(i.lang === 'ar' ? 'ar-EG-u-nu-latn' : i.lang, { weekday: 'long', day: 'numeric', month: 'short', timeZone: tz })
          : i.t('q.today'),
        big: range ? <span className="q-tnum" dir="ltr">{i.range(range, tz)}</span> : minutesBig,
        note: i.t('q.tellLeave'),
      };
      case 'leave': return { sub: i.t('q.timeToLeave'), big: minutesBig, note: <>{i.t('q.turnInN', { n: minutes })}{route && <> · {i.t('q.drive', { n: route.minutes })}</>}</> };
      case 'way': return route
        ? { sub: i.t('q.arrivingIn'), big: <><Num value={route.minutes} /><span className="q-unit">{i.t('q.min')}</span></>, note: i.t('q.turnInN', { n: minutes }) }
        : { sub: i.t('q.turnIn'), big: minutesBig, note: i.t('q.sceneDrive') };
      case 'arrived': return { sub: i.t('q.turnIn'), big: minutesBig, note: i.t('q.waitDesk') };
      case 'room': return { sub: i.t('q.inWaiting'), big: <><Num value={ahead} /><span className="q-unit">{i.t(ahead === 1 ? 'q.personBefore' : 'q.peopleBefore')}</span></>, note: i.t('q.aboutMin', { n: minutes }) };
      case 'next': return { sub: i.t('q.inWaiting'), big: <span className="q-big-title">{i.t('q.next')}</span>, note: i.t('q.stayClose', { room }) };
      case 'inside': return { sub: i.t('q.consult'), big: <><Num value={elapsed} /><span className="q-unit">{i.t('q.min')}</span></>, note: i.t('q.withDoc', { doctor: s.doctor.name, room }) };
      default: return {
        sub: i.t('q.turnIn'), big: minutesBig,
        note: <><b>{leave > 0 ? i.t('q.leave', { n: leave }) : i.t('q.leaveNow')}</b>{route && <> · {i.t('q.drive', { n: route.minutes })}</>}</>,
      };
    }
  })();

  return (
    <MotionConfig reducedMotion="user">
      <div className="q" dir={i.dir} lang={i.lang}>
        <DynamicIsland tone={tone} value={islandText} position={spot?.place ?? 0} place={place} inLine={i.t('q.inLine')} doctor={s.doctor.name} filled={step + 1} pop={pop} />

        <AnimatePresence mode="popLayout" initial={false}>
          {indoors ? (
            <motion.div key="floor" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={SHEET}>
              <div className="q-floorwrap">
                <span className="q-brand"><Logo size={18} /></span>
                <FloorCard room={room} called={serving} mode={phase === 'next' ? 'next' : inside ? 'inside' : 'room'} label={i.t('q.floorLabel', { room })} />
              </div>
            </motion.div>
          ) : (
            <motion.div key="map" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={SHEET}>
              <MapHeader scene={scene} label={i.t('q.mapLabel')} size={phase === 'booked' ? 'sm' : phase === 'way' ? 'lg' : 'md'}>
                <span className="q-brand"><Logo size={18} /></span>
                {clinicAt && loc.pref === 'ask' && (
                  <div className="q-locask">
                    <MapPin size={18} aria-hidden="true" />
                    <p>{i.t('q.locWhy')}</p>
                    <span className="q-locask-btns">
                      <button className="q-btn-black q-btn-sm" onClick={loc.allow}>{i.t('q.locAllow')}</button>
                      <button className="q-btn-plain q-btn-sm" onClick={loc.skip}>{i.t('q.locSkip')}</button>
                    </span>
                  </div>
                )}
                {clinicAt && loc.pref === 'off' && (
                  <button className="q-locoff" onClick={loc.allow} aria-label={`${i.t('q.locOff', { n: DEFAULT_TRIP_MIN })} ${i.t('q.locAllow')}`}
                    title={i.t('q.locOff', { n: DEFAULT_TRIP_MIN })}><Navigation size={18} aria-hidden="true" /></button>
                )}
              </MapHeader>
            </motion.div>
          )}
        </AnimatePresence>

        <BottomSheet>
          <div className="q-top">
            <div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={head.sub} className="q-sub q-15" style={tone === 'soon' && phase === 'leave' ? { color: '#B25E00', fontWeight: 600 } : undefined}
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={FADE}>{head.sub}</motion.div>
              </AnimatePresence>
              <div className="q-big" style={{ color: inside ? '#000' : color }} aria-live="polite">{head.big}</div>
            </div>
            {!inside && <div className="q-badge"><b className="q-tnum"><span dir="ltr">#<Num value={ahead + 1} /></span></b><small>{i.t('q.inLine')}</small></div>}
          </div>

          {head.note && <p className="q-note">{head.note}</p>}
          {etaText && !slotRange && phase !== 'booked' && phase !== 'room' && phase !== 'next' && <p className="q-eta">{i.t('q.eta')} <span className="q-tnum">{etaText}</span></p>}
          {docNote && !inside && <p className="q-eta">{docNote}</p>}
          {behind !== undefined && !inside && <p className="q-eta" style={{ color: '#B25E00' }}>{i.t('q.lateMoved', { n: behind })}</p>}

          <TimeOffer s={s} entry={entry} now={now} send={send} />
          <AnimatePresence initial={false}>
            {phase === 'leave' && (
              <motion.button key="go" className="q-btn-black q-wide" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}
                whileTap={{ scale: 0.97 }} onClick={() => void act({ type: 'coming', entryId: entry.id }, i.t('q.toast.notify'))}>
                {i.t('q.leavingNow')}
              </motion.button>
            )}
            {needsAnswer && phase !== 'leave' && (
              <motion.div key="ask" className="q-ask" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}>
                <b>{i.t('visit.checkQ')}</b>
                <span className="q-sub">{i.t('visit.checkHint')}</span>
                <span className="q-ask-btns">
                  <button className="q-btn-black" onClick={() => void act({ type: 'coming', entryId: entry.id }, i.t('q.toast.notify'))}>{i.t('visit.onMyWay')}</button>
                  <button className="q-btn-grey" disabled={!canPush} onClick={() => setAsking('push')}>{i.t('visit.pushMe')}</button>
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          <TripProgress steps={steps} step={step} color={color} />
          {entry.status === 'checked_in' || inside ? (
            // at the clinic: the hall's board, live; it chimes on every call and turns blue on yours
            <NowServingBoard serving={serving} you={entry.token} room={room} ahead={inside ? 0 : ahead} />
          ) : art && (
            <TurnArt stage={art} line={[...tokens, entry.token]} serving={serving} you={entry.token} room={room}
              title={i.t(`ta.${art}`)} sub={art === 'doctor' ? i.t('ta.doctorSub', { room }) : i.t(`ta.${art}Sub`)}
              servingLabel={i.t('ta.serving')} youLabel={i.t('ta.you')} />
          )}
          {!inside && <AheadAvatars label={i.t('q.ahead')} tokens={tokens} you={i.t('q.you')} />}

          {!inside && (
            <div className="q-slot">
              <SlideToArrive rtl={rtl} label={i.t('q.slide')} claimedLabel={i.t('q.claimed')} inLabel={i.t('q.here')}
                state={entry.status === 'checked_in' ? 'in' : entry.status === 'here_claimed' ? 'claimed' : 'idle'}
                onDone={() => void act({ type: 'claimHere', entryId: entry.id, via: 'app' }, i.t('q.toast.here'))} />
              {s.settings.checkInBy === 'secretary' && (entry.status === 'booked' || entry.status === 'coming') && <p className="q-hint">{i.t('visit.hereHint')}</p>}
            </div>
          )}

          <DoctorRow name={s.doctor.name} specialty={specText(s.doctor.specialty, i)} room={place} photo={s.doctor.photo} phone={s.clinic.deskPhone}
            callLabel={i.t('q.call')} messageLabel={i.t('q.message')} onMessage={onMessages} />
          {inside && <NewPapers entry={entry} tz={tz} now={now} />}
        </BottomSheet>

        <div className="q-below">
          <WalletPass title={i.t('q.pass')} sub={`${clinicText(s.clinic.name, i)} · ${s.clinic.area}`} ticketLabel={i.t('q.fTicket')} ticket={spot?.token ?? entry.token}
            roomLabel={i.t('q.fRoom')} room={room} lineLabel={i.t('q.inLine')} position={spot?.place ?? 0} servingLabel={i.t('q.fServing')} serving={serving}
            link={liveLinkFor(entry.liveCode)} />

          {!inside && (
            <>
              <GroupedList>
                <GroupedRow icon={<Clock size={16} />} color="#FF9500" label={i.t('q.delay')} disabled={!canPush}
                  detail={pushesLeft > 0 ? i.t('q.delayLeft', { n: pushesLeft }) : i.t('q.delayNone')} onClick={() => setAsking('push')} />
                {(entry.status === 'booked' || entry.status === 'coming') && !entry.offer && s.ranges.some((r) => range && r.start < range.start && r.start > now + 30 * MIN) && (
                  <GroupedRow icon={<Clock size={16} />} color="#34C759" label={i.t('offer.want')}
                    trailing={<Toggle on={!!entry.wantsEarlier} label={i.t('offer.want')} onChange={(on) => void act({ type: 'wantEarlier', entryId: entry.id, on }, i.t(on ? 'offer.wantOn' : 'offer.wantOff'))} />} />
                )}
                {lockScreenSupported() && (
                  <GroupedRow icon={<Lock size={16} />} color="#000000" label={i.t('q.lockScreen')}
                    trailing={<Toggle on={lock} label={i.t('q.lockScreen')} onChange={(v) => { haptic('light'); setLock(v); setLockScreen(v); }} />} />
                )}
                <GroupedRow icon={<LogOut size={16} />} color="#FF3B30" label={i.t('q.leaveQ')} onClick={() => setAsking('leave')} />
              </GroupedList>
            </>
          )}

          {import.meta.env.DEV && (
            <>
              <div className="q-dev">{i.t('q.dev')}</div>
              <GroupedList>
                <GroupedRow icon={<SkipForward size={16} className="q-flip" />} color="#0A84FF" label={i.t('q.advance')}
                  onClick={() => void send({ type: 'callNext', by: 'desk' })} />
              </GroupedList>
            </>
          )}
        </div>

        <Banner text={banner} />
        <ActionSheet open={asking === 'leave'} title={i.t('q.leaveTitle')} body={i.t('q.leaveBody')} confirm={i.t('q.leaveYes')} cancel={i.t('q.cancel')}
          onClose={closeAsk} onConfirm={() => { setAsking(null); void send({ type: 'cancel', entryId: entry.id }); }} />
        <ActionSheet open={asking === 'push'} danger={false} title={i.t('q.pushTitle')} body={i.t('q.pushBody', { n: pushesLeft })} confirm={i.t('q.pushYes')} cancel={i.t('q.cancel')}
          onClose={closeAsk} onConfirm={() => {
            setAsking(null);
            void act({ type: 'pushBack', entryId: entry.id }, pushesLeft - 1 > 0 ? i.t('q.toast.pushed', { n: pushesLeft - 1 }) : i.t('q.toast.pushedLast'));
          }} />
        <AnimatePresence>
          {inside && seenTurn !== entry.id && (
            <YourTurnScreen title={i.t('q.turnTitle')} body={i.t('q.turnBody', { doctor: s.doctor.name })} room={room}
              place={floor ? `${floor} · ${s.clinic.name}` : s.clinic.name} button={i.t('q.gotIt')} onClose={() => setSeenTurn(entry.id)} />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};

/** A paper the doctor adds during the visit slides in at the bottom with a "New" badge. */
const NewPapers = ({ entry, tz, now }: { entry: Entry; tz: string; now: number }) => {
  const i = useT();
  const me = useMe().me;
  const day = dayKey(entry.times.called ?? now, tz);
  const papers = (me?.papers ?? []).filter((p) => p.date === day && p.forName === entry.name);
  return (
    <AnimatePresence initial={false}>
      {papers.map((p) => (
        <motion.div key={p.id} className="q-paper" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={SHEET}>
          <Pill size={18} aria-hidden="true" />
          <span className="grow"><b>{p.title}</b><small>{i.t(`q.paper.${p.kind}`)}</small></span>
          <span className="q-new">{i.t('q.new')}</span>
        </motion.div>
      ))}
    </AnimatePresence>
  );
};

/** J. After the visit: a summary, stars, the next steps, and the pass turns over to "Completed". */
const AfterVisit = ({ s, entry, now, onBook, onHealth }: { s: ClinicState; entry: Entry; now: number; onBook: () => void; onHealth: () => void }) => {
  const i = useT();
  const backend = useBackend();
  const me = useMe().me;
  const tz = s.settings.timeZone;
  const [stars, setStars] = useState(0);
  const length = entry.times.finished && entry.times.called ? Math.max(1, Math.round((entry.times.finished - entry.times.called) / MIN)) : null;
  const day = dayKey(entry.times.called ?? now, tz);
  const papers = (me?.papers ?? []).filter((p) => p.date === day && p.forName === entry.name);
  const rate = (n: number) => {
    setStars(n);
    haptic('light');
    const where = backend.where?.();
    if (where) void api.request('POST', '/api/me/visit-rating', { ...where, entryId: entry.id, stars: n }).catch(() => {});
  };
  const card = (n: number) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { ...SHEET, delay: n * 0.06 } });
  return (
    <MotionConfig reducedMotion="user">
      <div className="q q-after" dir={i.dir} lang={i.lang}>
        <Logo size={22} />
        <motion.h1 className="q-title" {...card(0)}>{i.t('q.complete')}</motion.h1>
        <motion.p className="q-note" {...card(1)}>{i.t('q.completeBody', { doctor: s.doctor.name })}</motion.p>

        <motion.div className="q-group q-summary" {...card(2)}>
          <div className="q-row"><span className="q-row-label">{i.t('q.reason')}</span><span className="q-row-detail">{i.reason(entry.reason)}</span></div>
          {length !== null && <div className="q-row"><span className="q-row-label">{i.t('q.length')}</span><span className="q-row-detail q-tnum">{i.t('q.minN', { n: length })}</span></div>}
          {papers.map((p) => <div key={p.id} className="q-row"><span className="q-row-label">{p.title}</span><span className="q-row-detail">{i.t(`q.paper.${p.kind}`)}</span></div>)}
        </motion.div>

        <motion.div className="q-rate" {...card(3)} role="radiogroup" aria-label={i.t('q.rate')}>
          <span className="q-sub q-15">{i.t('q.rate')}</span>
          <span className="q-stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <motion.button key={n} role="radio" aria-checked={stars === n} aria-label={i.t('q.starsN', { n })} whileTap={{ scale: 0.85 }}
                animate={{ scale: stars >= n ? [1, 1.2, 1] : 1 }} transition={SPRING} onClick={() => rate(n)}>
                <Star size={30} fill={stars >= n ? '#000' : 'none'} strokeWidth={1.75} />
              </motion.button>
            ))}
          </span>
        </motion.div>

        <motion.div {...card(4)}>
          <GroupedList>
            <GroupedRow icon={<Pill size={16} />} color="#000000" label={i.t('q.setReminders')} onClick={onHealth} />
            <GroupedRow icon={<CalendarPlus size={16} />} color="#0A84FF" label={i.t('q.followUp')} onClick={onBook} />
            {s.doctor.reviewUrl && <GroupedRow icon={<Star size={16} />} color="#FF9500" label={i.t('q.google')} onClick={() => window.open(s.doctor.reviewUrl, '_blank', 'noopener')} />}
          </GroupedList>
        </motion.div>

        <motion.div className="q-flipcard" {...card(5)}>
          <motion.div className="q-flipcard-in" initial={{ rotateY: 0 }} animate={{ rotateY: 180 }} transition={{ ...SHEET, delay: 0.5 }}>
            <div className="q-face">
              <WalletPass title={i.t('q.pass')} sub={`${clinicText(s.clinic.name, i)} · ${s.clinic.area}`} ticketLabel={i.t('q.fTicket')} ticket={entry.token}
                roomLabel={i.t('q.fRoom')} room={roomText(s.settings.room, i)} lineLabel={i.t('q.inLine')} position={0} servingLabel={i.t('q.fServing')} serving={entry.token}
                link={liveLinkFor(entry.liveCode)} />
            </div>
            <div className="q-face q-face-back" aria-label={i.t('q.used')}>
              <div className="q-pass q-pass-used">
                <span className="q-pass-brand"><span className="q-d q-d-lg">D</span><b>{i.t('q.pass')}</b></span>
                <span className="q-stamp">{i.t('q.used')}</span>
                <span className="q-pass-sub">{s.clinic.name} · <span className="q-tnum">#{entry.token}</span></span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </MotionConfig>
  );
};

/** Cancelled or missed: a calm grey screen with one way forward. */
const Ended = ({ noShow, onBook }: { noShow: boolean; onBook: () => void }) => {
  const i = useT();
  return (
    <motion.div className="q q-ended" dir={i.dir} lang={i.lang} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={FADE}>
      <span className="q-ended-logo"><Logo size={22} /></span>
      <h1 className="q-title">{i.t(noShow ? 'q.missed' : 'q.cancelled')}</h1>
      <p className="q-note">{i.t(noShow ? 'q.missedBody' : 'q.cancelledBody')}</p>
      <motion.button className="q-btn-black q-wide" whileTap={{ scale: 0.97 }} transition={SPRING} onClick={onBook}>{i.t('q.bookAgain')}</motion.button>
    </motion.div>
  );
};
