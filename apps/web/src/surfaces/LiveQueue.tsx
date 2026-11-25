import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { Clock, MapPin, Navigation, SkipForward } from 'lucide-react';
import { waitFor, type ClinicState, type Entry, type EntryStatus } from '@dorak/core';
import { useT } from '../lib/i18n';
import type { useCommand } from '../lib/hooks';
import { useMyLocation } from '../lib/location';
import { routing, type Route } from '../lib/routing';
import { ActionSheet } from '../ui/ActionSheet';
import { AheadAvatars } from '../ui/AheadAvatars';
import { Banner } from '../ui/Banner';
import { BottomSheet } from '../ui/BottomSheet';
import { DoctorRow } from '../ui/DoctorRow';
import { DynamicIsland } from '../ui/DynamicIsland';
import { GroupedList, GroupedRow } from '../ui/GroupedList';
import { MapHeader } from '../ui/MapHeader';
import { SPRING, TONE, type Tone } from '../ui/motion';
import { Num } from '../ui/Num';
import { SlideToArrive } from '../ui/SlideToArrive';
import { StageScene, type Stage } from '../ui/StageScene';
import { Toggle } from '../ui/Toggle';
import { TripProgress } from '../ui/TripProgress';
import { WalletPass } from '../ui/WalletPass';
import { YourTurnScreen } from '../ui/YourTurnScreen';

type Send = ReturnType<typeof useCommand>['send'];

/** The engine's own default trip time when we don't know where the patient is. */
const DEFAULT_TRIP_MIN = 15;
const STAGE: Record<EntryStatus, Stage> = { booked: 'home', coming: 'drive', here_claimed: 'wait', checked_in: 'wait', with_doctor: 'room', done: 'room', no_show: 'home', cancelled: 'home' };
const STEP: Record<EntryStatus, number> = { booked: 0, coming: 1, here_claimed: 1, checked_in: 2, with_doctor: 3, done: 3, no_show: 0, cancelled: 0 };

/**
 * The live turn for a clinic visit, Uber + Apple style: a map, a white sheet with the countdown and
 * the line, then the pass and the actions. Everything comes from the evening state and the engine;
 * every button is a real command (the secretary still confirms check-in).
 */
export const LiveQueue = ({ s, entry, now, send, onMessages }: { s: ClinicState; entry: Entry; now: number; send: Send; onMessages: () => void }) => {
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
  };

  const [asking, setAsking] = useState(false);
  const closeAsk = useCallback(() => setAsking(false), []);
  const [seenTurn, setSeenTurn] = useState<string | null>(null);

  const w = waitFor(s, entry.id, now, route?.minutes ?? DEFAULT_TRIP_MIN);
  const withDoc = entry.status === 'with_doctor';
  const ahead = w?.ahead ?? 0;
  const tone: Tone = withDoc ? 'ready' : ahead <= 1 ? 'soon' : 'calm';
  const color = TONE[tone];
  const minutes = w?.minutes ?? 0;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  const timeText = withDoc ? i.t('q.now') : h ? `${h} ${i.t('q.hShort')} ${m} ${i.t('q.min')}` : `${m} ${i.t('q.min')}`;
  const before = (s.nowId && s.nowId !== entry.id ? [s.nowId] : []).concat(s.order.slice(0, Math.max(0, s.order.indexOf(entry.id))));
  const tokens = before.map((id) => s.entries[id]?.token).filter((t): t is number => t !== undefined);
  const serving = s.nowId ? s.entries[s.nowId]?.token ?? null : null;
  const steps = [i.t('q.step.booked'), i.t('q.step.coming'), i.t('q.step.in'), i.t('q.step.doctor')];
  const step = STEP[entry.status];
  const stage = STAGE[entry.status];
  const sceneText = stage === 'home' ? i.t('q.sceneHome') : stage === 'drive' ? i.t('q.sceneDrive') : stage === 'room' ? i.t('q.sceneRoom', { doctor: s.doctor.name, room: s.settings.room })
    : ahead > 0 ? i.t('q.sceneWait', { n: ahead }) : i.t('q.sceneNext');
  const needsAnswer = entry.status === 'booked' && entry.asked.check;
  const canPush = !withDoc && entry.pushes < s.settings.maxPushBacks;
  const pushesLeft = s.settings.maxPushBacks - entry.pushes;
  const room = s.settings.room;
  const doc = s.doctorStatus;
  const docNote = doc.status === 'late' ? i.t('doc.late', { n: doc.lateMin }) : doc.status === 'not_arrived' ? i.t('doc.notArrived') : null;
  const leave = w?.leaveInMin ?? null;
  const etaText = w && !withDoc ? (w.etaHigh > w.etaLow ? `${i.clock(w.etaLow, tz)} – ${i.clock(w.etaHigh, tz)}` : i.clock(w.etaLow, tz)) : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="q" dir={i.dir} lang={i.lang}>
        <DynamicIsland tone={tone} value={timeText} position={ahead + 1} place={room} inLine={i.t('q.inLine')} doctor={s.doctor.name} filled={step + 1} />

        <MapHeader scene={scene} label={i.t('q.mapLabel')}>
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

        <BottomSheet>
          <div className="q-top">
            <div>
              <div className="q-sub q-15">{withDoc ? i.t('q.ready') : i.t('q.turnIn')}</div>
              <div className="q-big" style={{ color }} aria-live="polite">
                {withDoc ? i.t('q.now') : (
                  <>
                    {h > 0 && <><Num value={h} /><span className="q-unit">{i.t('q.hShort')}</span></>}
                    <Num value={m} /><span className="q-unit">{i.t('q.min')}</span>
                  </>
                )}
              </div>
            </div>
            <div className="q-badge"><b className="q-tnum"><span dir="ltr">#<Num value={ahead + 1} /></span></b><small>{i.t('q.inLine')}</small></div>
          </div>

          {(tone !== 'calm' || entry.status === 'booked') && <p className="q-note">
            {tone === 'ready' ? i.t('q.readyNote', { doctor: s.doctor.name, room })
              : tone === 'soon' ? i.t('q.soonNote')
                : (
                  <>
                    <b>{leave !== null && leave > 0 ? i.t('q.leave', { n: leave }) : i.t('q.leaveNow')}</b>
                    {route && <> · {i.t('q.drive', { n: route.minutes })}</>}
                  </>
                )}
          </p>}
          {etaText && <p className="q-eta">{i.t('q.eta')} <span className="q-tnum">{etaText}</span></p>}
          {docNote && <p className="q-eta">{docNote}</p>}
          {entry.lateMoves > 0 && <p className="q-eta" style={{ color: TONE.soon }}>{i.t('visit.late')}</p>}

          <AnimatePresence initial={false}>
            {needsAnswer && (
              <motion.div className="q-ask" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}>
                <b>{i.t('visit.checkQ')}</b>
                <span className="q-sub">{i.t('visit.checkHint')}</span>
                <span className="q-ask-btns">
                  <button className="q-btn-black" onClick={() => void act({ type: 'coming', entryId: entry.id }, i.t('q.toast.notify'))}>{i.t('visit.onMyWay')}</button>
                  <button className="q-btn-grey" disabled={!canPush} onClick={() => void act({ type: 'pushBack', entryId: entry.id }, i.t('q.toast.delay'))}>{i.t('visit.pushMe')}</button>
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          <TripProgress steps={steps} step={step} color={color} />
          <StageScene stage={stage} color={color} ahead={ahead} caption={sceneText} />
          <AheadAvatars label={i.t('q.ahead')} tokens={tokens} you={i.t('q.you')} />

          {!withDoc && (
            <div className="q-slot">
              <SlideToArrive rtl={rtl} label={i.t('q.slide')} claimedLabel={i.t('q.claimed')} inLabel={i.t('q.here')}
                state={entry.status === 'checked_in' ? 'in' : entry.status === 'here_claimed' ? 'claimed' : 'idle'}
                onDone={() => void act({ type: 'claimHere', entryId: entry.id, via: 'app' }, i.t('q.toast.here'))} />
              {s.settings.checkInBy === 'secretary' && entry.status !== 'checked_in' && <p className="q-hint">{i.t('visit.hereHint')}</p>}
            </div>
          )}

          <DoctorRow name={s.doctor.name} specialty={s.doctor.specialty} room={room} photo={s.doctor.photo} phone={s.clinic.deskPhone}
            callLabel={i.t('q.call')} messageLabel={i.t('q.message')} onMessage={onMessages} />
        </BottomSheet>

        <div className="q-below">
          <WalletPass title={i.t('q.pass')} sub={`${s.clinic.name} · ${s.clinic.area}`} ticketLabel={i.t('q.fTicket')} ticket={entry.token}
            roomLabel={i.t('q.fRoom')} room={room} lineLabel={i.t('q.inLine')} position={ahead + 1} servingLabel={i.t('q.fServing')} serving={serving}
            linkLabel={i.t('q.liveLink')} link={`dorak.app/l/${entry.liveCode}`} />

          {!withDoc && (
            <>
              <GroupedList>
                {(entry.status === 'booked' || entry.status === 'coming') && (
                  <GroupedRow icon={<Navigation size={16} />} color="#0A84FF" label={i.t('q.notify')}
                    trailing={<Toggle on={entry.status === 'coming'} disabled={entry.status === 'coming'} label={i.t('q.notify')}
                      onChange={(v) => { if (v) void act({ type: 'coming', entryId: entry.id }, i.t('q.toast.notify')); }} />} />
                )}
                <GroupedRow icon={<Clock size={16} />} color="#FF9500" label={i.t('q.delay')} disabled={!canPush}
                  detail={pushesLeft > 0 ? i.t('q.delayLeft', { n: pushesLeft }) : i.t('q.delayNone')}
                  onClick={() => void act({ type: 'pushBack', entryId: entry.id }, i.t('q.toast.delay'))} />
              </GroupedList>
              <GroupedList>
                <GroupedRow danger label={i.t('q.leaveQ')} onClick={() => setAsking(true)} />
              </GroupedList>
            </>
          )}

          {import.meta.env.DEV && (
            <>
              <div className="q-dev">{i.t('q.dev')}</div>
              <GroupedList>
                <GroupedRow icon={<SkipForward size={16} className="q-flip" />} color="#8E8E93" label={i.t('q.advance')}
                  onClick={() => void send({ type: 'callNext', by: 'desk' })} />
              </GroupedList>
            </>
          )}
        </div>

        <Banner text={banner} />
        <ActionSheet open={asking} title={i.t('q.leaveTitle')} body={i.t('q.leaveBody')} confirm={i.t('q.leaveYes')} cancel={i.t('q.cancel')}
          onClose={closeAsk} onConfirm={() => { setAsking(false); void send({ type: 'cancel', entryId: entry.id }); }} />
        <AnimatePresence>
          {withDoc && seenTurn !== entry.id && (
            <YourTurnScreen title={i.t('q.turnTitle')} body={i.t('q.turnBody', { doctor: s.doctor.name })} room={room}
              place={s.clinic.name} button={i.t('q.gotIt')} onClose={() => setSeenTurn(entry.id)} />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};

