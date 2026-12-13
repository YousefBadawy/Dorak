import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  addDays, availability, dayKey, distanceKm, expectedFor, isActive, queueSpot, sizeByRules, sizedMin, slotAhead, straightLineMinutes, waitFor,
  type ClinicState, type Entry, type Paper, type Profile, type Reason, type VisitSize, type Wait,
} from '@dorak/core';
import { useClinic, useCommand, useConnection, useMe, useNow, errorText, type MeApi } from '../lib/hooks';
import { useT, type I18n } from '../lib/i18n';
import { Globe, LogOut, Repeat, Volume2 } from 'lucide-react';
import { VisitHistory } from '../ui/VisitHistory';
import { Avatar, Device, Icon, Logo, Render, Toast, type IconName, HeartLine } from '../lib/ui';
import { HealthScreen, SINCE, todaysDoses, useHx, useTimeFmt, videoUrl, vitalStatus, vitalText, VITALS } from './Health';
import { TodayBento } from './Insights';
import { LiveQueue } from './LiveQueue';
import { DoctorCardLive } from '../ui/DoctorCardLive';
import { Lanterns, Skyline, VideoArt } from '../ui/DorakArt';
import { QueueTicket } from '../ui/DorakMoments';
import { VisitCard, type VisitStage } from '../ui/HomeBooked';
import { ActionSheet } from '../ui/ActionSheet';
import { useMyLocation } from '../lib/location';
import { Toggle } from '../ui/Toggle';
import { feel, setFeel } from '../lib/feel';
import { dayTime, SceneCard, SceneEmpty, SceneFamily } from '../ui/DorakScenes';
import { SeeDoctorCard, VideoCard } from '../ui/HomeTop';
import { Sheet } from '../ui/primitives';
import { ALL_COMPLAINTS, liveLinkFor, bookingPreview, complaintsFor, SPECIALTIES, specialtyOf, type SpecialtyId, type VisitMode } from '@dorak/core';
import { Assistant, AskCard } from '../ui/Assistant';
import { dayLabel } from './PatientLanding';
import { roomText, specText } from '../lib/labels';

/**
 * The patient app, built around one question: "when is my turn, and when do I leave home?"
 * Every screen answers it on a departure-board card (two big cells: LEAVE HOME and YOUR TURN)
 * before anything else. Arabic first; layouts mirror with dir="rtl".
 */

type Tab = 'home' | 'book' | 'visit' | 'health' | 'updates' | 'profile';

const latestEntry = (s: ClinicState, patientId: string): Entry | undefined =>
  Object.values(s.entries).filter((e) => e.patientId === patientId && e.status !== 'cancelled').sort((a, b) => b.token - a.token)[0];

/** The evenings a patient can book at this clinic; picking one reopens the app on that day. */
export type DayPick = { list: string[]; today: string; day: string; pick: (day: string) => void };

/** `onChangeClinic` goes back to the doctor list, on doctors of one kind when the health assistant suggested it. */
export const PatientApp = ({ fullscreen = false, startTab = 'home', startRange, onChangeClinic, days }: { fullscreen?: boolean; startTab?: Tab; startRange?: string; onChangeClinic?: (kind?: SpecialtyId) => void; days?: DayPick }) => {
  const i = useT();
  const s = useClinic();
  const now = useNow(10_000);
  const { send, flash, setFlash } = useCommand(i.lang);
  const meApi = useMe();
  const net = useConnection();
  // the "Reconnecting…" bar waits 3 s, so a short blip doesn't flicker
  const [netBar, setNetBar] = useState(false);
  useEffect(() => {
    if (net === 'live') return setNetBar(false);
    const t = setTimeout(() => setNetBar(true), 3000);
    return () => clearTimeout(t);
  }, [net]);
  const [tab, setTab] = useState<Tab>(startTab);
  const [bookMode, setBookMode] = useState<VisitMode>('clinic');
  const [bookRange, setBookRange] = useState<string | undefined>(startRange);
  const book = (mode: VisitMode, rangeId?: string) => { setBookMode(mode); setBookRange(rangeId); setTab('book'); };
  const [ticket, setTicket] = useState<Booked | null>(null);
  const [asking, setAsking] = useState(false);

  // the tab bar's real height (labels, the iPhone home bar) so screens and the Book bar leave room for it
  const appRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = appRef.current;
    const bar = el?.querySelector<HTMLElement>(':scope > .dk-tabbar');
    if (!el || !bar) return;
    const ro = new ResizeObserver(() => el.style.setProperty('--tabbar-h', `${bar.offsetHeight}px`));
    ro.observe(bar);
    return () => ro.disconnect();
  });
  const shell = (body: ReactNode, bar = true, active = false, unread = 0, liveScreen = false) => (
    <div className={fullscreen ? 'fullscreen' : ''} style={fullscreen ? { height: '100vh' } : undefined}>
      <Device>
        <div ref={appRef} className="dk lt ap fx dk-screen pt-app" dir={i.dir} lang={i.lang}>
          {netBar && net !== 'live' && s && <div className={`netbar${net === 'connecting' ? ' soft' : ''}`} role="status"><Icon name="alert" size={16} />{i.t(net === 'offline' ? 'net.offline' : 'net.reconnecting')}</div>}
          <Toast flash={flash} />
          <div className="screen-scroll" key={tab}>
            {/* the logo always sits at the top; the live queue shows it over its map instead */}
            {(tab !== 'visit' || !liveScreen) && <header className="pt-brand"><Logo size={22} /></header>}
            {body}
          </div>
          {bar && <TabBar tab={tab} go={setTab} live={active} onBook={() => { setBookMode('clinic'); setTab('book'); }} bookLabel={i.t('home.book')} />}
        </div>
      </Device>
    </div>
  );

  if (!s) return shell(<HomeSkeleton />, false);
  const me = meApi.me;
  if (!me) return shell(<div className="state"><h2>{i.t('err.load')}</h2></div>, false);

  const entry = latestEntry(s, me.id);
  const active = entry && isActive(entry) ? entry : undefined;
  const unread = Math.min(9, s.messages.filter((m) => m.phone === me.phone && m.direction === 'out' && m.at > now - 6 * 3_600_000).length);
  /** Save a profile change and say how it went. */
  const saveProfile: Save = async (run, okText) => {
    const r = await run(meApi);
    if (!r.ok) setFlash({ text: errorText(r.error, i.lang), tone: 'warn' });
    else if (okText) setFlash({ text: okText, tone: 'ok' });
    return r;
  };

  const screen = {
    home: <Home s={s} me={me} entry={active} now={now} go={setTab} book={book} save={saveProfile} onChangeClinic={onChangeClinic} unread={unread} send={send} onAsk={() => setAsking(true)} />,
    book: <Book s={s} me={me} now={now} mode={bookMode} range={bookRange} back={() => setTab('home')} send={send} days={days} sizeAi={meApi.assistant.visitSize}
      onBooked={setTicket} />,
    visit: <Visit s={s} entry={entry} now={now} send={send} go={setTab} />,
    health: <HealthScreen me={me} save={saveProfile} />,
    updates: <Updates s={s} me={me} entry={active} send={send} />,
    profile: <ProfileScreen me={me} save={saveProfile} account={meApi.account} />,
  }[tab];
  const tz = s.settings.timeZone;
  const booked = ticket && (ticket.entryId ? s.entries[ticket.entryId] : undefined);
  const toTurn = () => { setTicket(null); setTab('visit'); };
  const ticketSheet = ticket && (
    <div className="mo-overlay" role="dialog" aria-modal="true" aria-label={i.t('mo.ticket')}>
      {/* the number arrives with the live evening, a moment after the booking */}
      <QueueTicket number={booked ? queueSpot(s, booked.id)?.token ?? booked.token : 0} doctor={s.doctor.name} spec={specText(s.doctor.specialty, i)} onTorn={toTurn}
        when={`${new Date(ticket.start).toLocaleDateString(i.lang === 'ar' ? 'ar-EG-u-nu-latn' : i.lang, { weekday: 'short', timeZone: tz })} · ${i.range(ticket, tz)}`}
        room={ticket.mode === 'video' ? i.t('art.video') : roomText(s.settings.room, i)} />
      <button className="mo-skip" onClick={toTurn}>{i.t('mo.seeTurn')}</button>
    </div>
  );
  const here = specialtyOf(s.doctor.specialty);
  const assistantSheet = (
    <Assistant open={asking} onClose={() => setAsking(false)} api={meApi.assistant} action={(id) => {
      // this clinic's doctor is the right kind (or there is no doctor list to go to): book here
      if (id === here.id || !onChangeClinic) return { label: i.t('as.bookWith', { doctor: s.doctor.name }), run: () => book('clinic') };
      const sp = SPECIALTIES.find((x) => x.id === id);
      return { label: i.t('as.seeDoctors', { spec: sp ? (i.lang === 'ar' ? sp.ar : sp.en) : id }), run: () => onChangeClinic(id) };
    }} />
  );
  return shell(<>{screen}{ticketSheet}{assistantSheet}</>, true, !!active, unread, !!entry && entry.mode !== 'video');
};

// ---------------------------------------------------------------- shared pieces

const TabBar = ({ tab, go, live, onBook, bookLabel }: { tab: Tab; go: (t: Tab) => void; live: boolean; onBook: () => void; bookLabel: string }) => {
  const { t } = useT();
  const hx = useHx();
  const items: [Tab | 'plus', string, IconName][] = [['home', t('tab.home'), 'home'], ['health', hx('tab'), 'heartbeat'], ['plus', bookLabel, 'plus'], ['visit', t('tab.visit'), 'pulse'], ['profile', t('tab.profile'), 'user']];
  return (
    <nav className="dk-tabbar" aria-label="Main">
      {items.map(([id, label, icon]) => id === 'plus' ? (
        <button key={id} className="dk-tab dk-tab-plus" onClick={onBook} aria-label={label}>
          <span><Icon name="plus" size={28} weight="bold" /></span>
        </button>
      ) : (
        <button key={id} className="dk-tab" onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}>
          <span style={{ position: 'relative', display: 'flex' }}>
            <Icon name={icon} size={24} weight={tab === id ? 'fill' : 'regular'} />
            {id === 'visit' && live && <span className="live-dot" style={{ position: 'absolute', top: -2, insetInlineEnd: -6 }} />}
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
};

const doctorLine = (s: ClinicState, i: I18n) =>
  s.doctorStatus.status === 'in' ? { text: i.t('doc.in'), dot: '' }
    : s.doctorStatus.status === 'late' ? { text: i.t('doc.late', { n: s.doctorStatus.lateMin }), dot: ' coral' }
      : s.doctorStatus.status === 'done' ? { text: i.t('doc.done'), dot: ' amber' }
        : { text: i.t('doc.notArrived'), dot: ' amber' };

/** "in 25 min", or "in 3 h 10 min" once it is more than 90 minutes away. */
const inTime = (n: number, i: I18n) => (n > 90 ? i.t('board.inHours', { h: Math.floor(n / 60), m: n % 60 }) : i.t('board.inMin', { n }));

const aheadText = (n: number, i: I18n) => (n === 0 ? i.t('board.ahead0') : n === 1 ? i.t('board.ahead1') : i.t('board.ahead', { n }));

/**
 * LEAVE HOME | YOUR TURN. The two answers a waiting patient needs, in the biggest type on screen.
 * Leave-home time assumes the clinic's travel estimate; when we can't know it, that cell says so.
 */
const TurnCells = ({ s, e, w, now, video = false }: { s: ClinicState; e: Entry; w: Wait; now: number; video?: boolean }) => {
  const i = useT();
  const hx = useHx();
  const tz = s.settings.timeZone;
  const here = e.status === 'checked_in' || e.status === 'here_claimed';
  const leave = w.leaveInMin;
  return (
    <div className="board-grid">
      <div className="board-cell">
        <div className="board-k">{video ? hx('where') : i.t('board.leaveHome')}</div>
        {video ? (
          <div className="board-v mint" style={{ fontSize: 22, whiteSpace: 'normal' }}>{hx('fromHome')}</div>
        ) : here ? (
          <><div className="board-v mint" style={{ fontSize: 22, whiteSpace: 'normal' }}>{i.t('board.youreHere')}</div></>
        ) : leave !== null && leave <= 0 ? (
          <div className="board-v mint">{i.t('board.leaveNow')}</div>
        ) : leave !== null ? (
          <><div className="board-v"><time>{i.clock(now + leave * 60_000, tz)}</time></div><div className="board-s">{inTime(leave, i)}</div></>
        ) : (
          <div className="board-v" style={{ color: 'var(--muted)' }}>–</div>
        )}
      </div>
      <div className="board-cell">
        <div className="board-k">{i.t('board.yourTurn')}</div>
        <div className="board-v"><time>{w.ahead === 0 ? i.t('common.now') : i.clock(w.etaLow, tz)}</time></div>
        <div className="board-s">{aheadText(w.ahead, i)}</div>
      </div>
    </div>
  );
};

/** When to leave home, as one value plus a small line under it. */
const leaveInfo = (s: ClinicState, e: Entry, w: Wait, now: number, i: I18n) => {
  const here = e.status === 'checked_in' || e.status === 'here_claimed';
  const leave = w.leaveInMin;
  if (here) return { v: i.t('board.youreHere'), sub: '', good: true, small: true };
  if (leave !== null && leave <= 0) return { v: i.t('board.leaveNow'), sub: '', good: true, small: false };
  if (leave !== null) return { v: i.clock(now + leave * 60_000, s.settings.timeZone), sub: inTime(leave, i), good: false, small: false };
  return { v: '–', sub: '', good: false, small: false };
};

/**
 * Activity-style ring that fills as the line moves toward you: 1 / (ahead + 1), so it is half
 * full with one person ahead and closes when it's your turn. The arc springs to each new value.
 */
const TurnRing = ({ ahead, size = 150, label }: { ahead: number; size?: number; label: string }) => {
  const i = useT();
  const stroke = Math.round(size * 0.12);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const target = ahead <= 0 ? 1 : 1 / (ahead + 1);
  const [p, setP] = useState(0);
  useEffect(() => { const t = requestAnimationFrame(() => setP(target)); return () => cancelAnimationFrame(t); }, [target]);
  const gid = `ring${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const mid = size / 2;
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--ring-a)' }} />
            <stop offset="1" style={{ stopColor: 'var(--ring-b)' }} />
          </linearGradient>
        </defs>
        <circle cx={mid} cy={mid} r={r} fill="none" stroke="var(--ring-track)" strokeWidth={stroke} />
        <circle className="ring-arc" cx={mid} cy={mid} r={r} fill="none" stroke={`url(#${gid})`} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform={`rotate(-90 ${mid} ${mid})`} />
      </svg>
      <div className="ring-center">
        <span key={ahead} className="ring-num num flip-in" style={{ fontSize: Math.round(size * 0.34) }}>{ahead <= 0 ? '✓' : ahead}</span>
        <span className="ring-cap">{ahead <= 0 ? i.t('ring.next') : i.t('ring.ahead')}</span>
      </div>
    </div>
  );
};


/** Booking, big and on its own: the clinic doctor's photo when the clinic added one (no stock photos). */
/** Home while waiting: the number of people ahead, huge, with when to leave home. */
const BoldTurn = ({ s, e, w, now, go, send, leave, video }: { s: ClinicState; e: Entry; w: Wait; now: number; go: (t: Tab) => void; send: Send; leave: { v: string; sub: string }; video: boolean }) => {
  const i = useT();
  const hx = useHx();
  const tz = s.settings.timeZone;
  const left = Math.max(0, Math.min(1, (w.leaveInMin ?? 0) / 60));
  const mins = Math.max(0, Math.round((w.etaLow - now) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return (
    <section className="bk-turn" aria-live="polite">
      <div className="bk-stats">
        <button className="bk-stat tap" onClick={() => go('visit')} aria-label={aheadText(w.ahead, i)}>
          <span className="bk-label">{hx('aheadShort')}</span>
          <span className="bk-huge num"><span key={w.ahead} className="odo-in">{String(Math.max(0, w.ahead)).padStart(2, '0')}</span></span>
        </button>
        <div className="bk-stat">
          <span className="bk-label">{hx('turnIn')}</span>
          {mins === 0
            ? <span className="bk-count">{i.t('common.now')}</span>
            : (
              <span className="bk-count num">
                {h > 0 && <>{h}<small>{hx('hShort')}</small> </>}
                {m}<small>{hx('minShort')}</small>
              </span>
            )}
          <span className="bk-badge"><span className="num"><time>{i.clock(w.etaLow, tz)} – {i.clock(w.etaHigh, tz)}</time></span></span>
        </div>
      </div>
      <div className="bk-leave">
        <Render name="hourglass" className="leave-hourglass" />
        <div style={{ minWidth: 0 }}>
          <div className="bk-leave-k">{video ? hx('where') : i.t('board.leaveHome')}</div>
          <div className="bk-leave-v"><time>{leave.v}</time></div>
          {leave.sub && <div className="bk-leave-s">{leave.sub}</div>}
          {!video && <div className="leavebar" aria-hidden="true"><i style={{ transform: `scaleX(${left})` }} /></div>}
        </div>
        {e.status === 'booked' && !video
          ? <button className="btn bk-white" onClick={() => void send({ type: 'coming', entryId: e.id })}>{hx('imComing')}</button>
          : <button className="btn bk-white" onClick={() => go('visit')}>{hx('track')}</button>}
      </div>
    </section>
  );
};

/** Clinic visits on Home: one live card, driven by the visit status (and the phone's position, when the patient allowed it). */
const HomeVisit = ({ s, e, now, go, send }: { s: ClinicState; e: Entry; now: number; go: (t: Tab) => void; send: Send }) => {
  const i = useT();
  const tz = s.settings.timeZone;
  const { at } = useMyLocation(); // never asks: only a position the patient already shared on My turn
  const clinicAt = s.clinic.lat !== undefined && s.clinic.lng !== undefined ? { lat: s.clinic.lat, lng: s.clinic.lng } : null;
  const drive = at && clinicAt ? straightLineMinutes(at, clinicAt) : HOME_TRIP_MIN;
  const near = !!at && !!clinicAt && distanceKm(at, clinicAt) < 0.25;
  const w = waitFor(s, e.id, now, drive);
  const [goneIn, setGoneIn] = useState(false);
  const [asking, setAsking] = useState(false);
  if (!w) return null;
  const calledMin = e.times.called ? Math.max(0, Math.floor((now - e.times.called) / 60_000)) : 0;
  const stage: VisitStage = e.status === 'with_doctor' ? (goneIn || calledMin >= 3 ? 'inside' : 'now')
    : e.status === 'checked_in' || e.status === 'here_claimed' ? 'waiting'
      : near ? 'arrived' : 'away';
  const spot = queueSpot(s, e.id);
  const range = s.ranges.find((r) => r.id === e.rangeId);
  const slot = range && slotAhead(s, e.id, now) ? i.range(range, tz) : undefined;
  const pushesLeft = s.settings.maxPushBacks - e.pushes;
  return (
    <>
      <VisitCard stage={stage} you={spot?.token ?? e.token} ahead={spot?.ahead ?? 0} line={spot?.aheadTokens ?? []} mins={Math.max(0, w.minutes)} leaveIn={w.leaveInMin ?? 0} drive={drive}
        seenAt={i.clock(w.etaLow, tz)} inFor={calledMin} doctor={s.doctor.name} room={roomText(s.settings.room, i)} claimed={e.status === 'here_claimed'} slot={slot}
        when={range ? dayLabel(dayKey(range.start, tz), dayKey(now, tz), i) : ''} canPush={pushesLeft > 0}
        onCheckIn={() => void send({ type: 'claimHere', entryId: e.id, via: 'app' })}
        onLate={() => setAsking(true)} onGoIn={() => setGoneIn(true)}
        onDirections={() => (clinicAt ? window.open(`https://www.google.com/maps/dir/?api=1&destination=${clinicAt.lat},${clinicAt.lng}`, '_blank', 'noopener') : go('visit'))} />
      <ActionSheet open={asking} danger={false} title={i.t('q.pushTitle')} body={i.t('q.pushBody', { n: pushesLeft })} confirm={i.t('q.pushYes')} cancel={i.t('q.cancel')}
        onClose={() => setAsking(false)} onConfirm={() => { setAsking(false); void send({ type: 'pushBack', entryId: e.id }, pushesLeft - 1 > 0 ? i.t('q.toast.pushed', { n: pushesLeft - 1 }) : i.t('q.toast.pushedLast')); }} />
    </>
  );
};
/** The trip time Home assumes when it doesn't know where the patient is (the same default My turn uses). */
const HOME_TRIP_MIN = 15;

const HomeSkeleton = () => (
  <div className="col" style={{ padding: '56px 16px 24px', gap: 16 }} aria-busy="true">
    <div className="skel" style={{ height: 44, width: '60%' }} />
    <div className="skel" style={{ height: 196, borderRadius: 22 }} />
    <div className="skel" style={{ height: 150, borderRadius: 22 }} />
  </div>
);

// ---------------------------------------------------------------- home

const greetingKey = () => {
  const h = new Date().getHours();
  return h < 12 ? 'hello.morning' : h < 17 ? 'hello.afternoon' : 'hello.evening';
};

const Home = ({ s, me, entry, now, go, book, save, onChangeClinic, unread = 0, send, onAsk }: {
  s: ClinicState; me: Profile; entry?: Entry; now: number; go: (t: Tab) => void; book: (m: VisitMode, rangeId?: string) => void; save: Save; onChangeClinic?: (kind?: SpecialtyId) => void; unread?: number; send: Send; onAsk: () => void;
}) => {
  const i = useT();
  const hx = useHx();
  const fmt = useTimeFmt();
  const tz = s.settings.timeZone;
  const w = entry ? waitFor(s, entry.id, now) : null;
  // the doctor card's strip from the live evening: the queue's own estimate, lengths only
  const preview = useMemo(() => bookingPreview(s, now), [s, now]);
  const next = availability(s, 'followup', now).find((a) => a.canFit);
  const video = entry?.mode === 'video';
  const leave = entry && w ? (video ? { v: hx('fromHome'), sub: '', good: true, small: true } : leaveInfo(s, entry, w, now, i)) : null;
  const reminders = me.reminders ?? [];
  const doses = todaysDoses(reminders);
  const latest = VITALS.map((v) => ({ v, r: [...(me.vitals ?? [])].reverse().find((r) => r.kind === v.kind && !r.forName) })).filter((x) => x.r).slice(0, 3);

  const quick: [string, IconName, string, () => void, string][] = [
    [hx('quickCheck'), 'heartbeat', 't-coral', () => go('health'), hx('subCheck')],
    [hx('meds'), 'pill', 't-violet', () => go('health'), hx('subMeds')],
    [hx('quickResults'), 'file', 't-mint', () => go('profile'), hx('subRecords')],
    [hx('doctors'), 'stetho', 't-blue', () => (onChangeClinic ? onChangeClinic() : book('clinic')), hx('subDoctors')],
  ];

  return (
    <div className="col ap-page" style={{ gap: 20 }}>
      <div className="ap-aurora" aria-hidden="true"><span /><span /><span /></div>
      <header className="ap-top">
        <Avatar name={me.name} size={48} tone="mint" />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="ap-k">{i.t(greetingKey())}</div>
          <strong className="ellipsis" style={{ display: 'block', fontSize: 18 }}>{me.name}</strong>
        </div>
        <button className="icon-btn" style={{ position: 'relative' }} aria-label={i.t('tab.updates')} onClick={() => go('updates')}>
          <Icon name="bell" size={22} />
          {unread > 0 && <span className="bell-badge num">{unread}</span>}
        </button>
      </header>

      {entry && w && !video ? (
        <HomeVisit s={s} e={entry} now={now} go={go} send={send} />
      ) : entry && w && entry.status === 'with_doctor' ? (
        video ? (
          <a className="ap-hero ap-go tap" href={videoUrl(entry)} target="_blank" rel="noreferrer" aria-live="polite">
            <span className="ap-go-pulse" aria-hidden="true" />
            <div className="ap-hero-k"><Icon name="video" size={16} weight="fill" /> {hx('videoVisit')} · {i.t('board.token')} <span className="num">{entry.token}</span></div>
            <div className="ap-go-title">{hx('joinCall')}</div>
            <div className="ap-hero-s" style={{ fontWeight: 700 }}>{hx('callNow')}</div>
          </a>
        ) : (
          <button className="ap-hero ap-go tap" onClick={() => go('visit')} aria-live="polite">
            <span className="ap-go-pulse" aria-hidden="true" />
            <div className="ap-hero-k">{i.t('board.yourTurn')} · {i.t('board.token')} <span className="num">{entry.token}</span></div>
            <div className="ap-go-title">{i.t('board.goTo', { room: s.settings.room })}</div>
            <div className="ap-hero-s" style={{ fontWeight: 700 }}>{i.t('board.ready', { doctor: s.doctor.name, name: entry.name.split(' ')[0] ?? '' })}</div>
          </button>
        )
      ) : entry && w && leave ? (
        <BoldTurn s={s} e={entry} w={w} now={now} go={go} send={send} leave={leave} video={video} />
      ) : (
        <SeeDoctorCard open={!!next} nextFree={next ? i.range(next.range, tz) : null} room={s.settings.room} doctor={s.doctor.name} onBook={() => book('clinic')} time={dayTime(now, tz)}
          t={{ open: hx('openToday'), closed: i.t('home.full'), title: hx('bookTitle'), nextFree: i.t('home.nextFree'), book: i.t('home.book'), signOpen: i.t('sc.signOpen'), signClosed: i.t('sc.signClosed') }} />
      )}

      {(!entry || entry.status === 'done') && <VideoCard onStart={() => book('video')} t={{ chip: hx('videoTitle'), title: i.t('sc.vTitle'), sub: i.t('sc.vSub'), go: hx('videoGo') }} />}
      <AskCard onOpen={onAsk} />


      <nav className="tiles2" aria-label={hx('tab')}>
        {quick.map(([label, icon, tone, run, sub]) => (
          <button key={label} className={`tile2 ${tone} tap`} onClick={run}>
            <span className="tile2-top" aria-hidden="true">
              <span className="tile2-ico"><Icon name={icon} size={24} weight="fill" /></span>
              <span className="tile2-chev"><Icon name="right" size={15} weight="bold" /></span>
            </span>
            <span className="tile2-text"><b>{label}</b><small>{sub}</small></span>
          </button>
        ))}
      </nav>



      {(
        <section className="col" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 className="kicker" style={{ margin: 0 }}>{hx('glanceT')}</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => go('health')}>{hx('seeAll')}<Icon name="right" size={15} /></button>
          </div>
          <TodayBento me={me} onOpen={() => go('health')} />
        </section>
      )}


      <section className="col" style={{ gap: 10 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="kicker" style={{ margin: 0 }}>{i.t('home.yourClinic')}</h2>
          {onChangeClinic && <button className="btn btn-ghost btn-sm" onClick={() => onChangeClinic()}>{i.t('home.change')}</button>}
        </div>
        <DoctorCardLive initials={initialsOf(s.doctor.name)} photo={s.doctor.photo} name={s.doctor.name} specialty={specText(s.doctor.specialty, i)} area={s.clinic.area}
          rating={s.doctor.rating} reviews={s.doctor.reviews} fee={s.doctor.fee} status={s.doctorStatus.status} preview={preview} at={now} tz={s.settings.timeZone}
          dayText={null} onOpen={() => book('clinic')} />
      </section>
    </div>
  );
};

const initialsOf = (name: string) => name.replace(/^Dr\.?\s+/, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

// ---------------------------------------------------------------- booking

type Send = ReturnType<typeof useCommand>['send'];
const REASON_ICON: Record<Reason, IconName> = { new: 'stetho', followup: 'refresh', results: 'flask', procedure: 'pill', urgent: 'zap' };
const REASON_TONE: Record<Reason, string> = { new: 'c-teal', followup: 'c-blue', results: 'c-pink', procedure: 'c-orange', urgent: 'c-red' };

/** What the ticket shows after a booking: the real range, and the entry (its number) once the engine made it. */
type Booked = { entryId?: string; start: number; end: number; mode: VisitMode };

const Book = ({ s, me, now, mode: initialMode, range, back, onBooked, send, days, sizeAi }: { s: ClinicState; me: Profile; now: number; mode: VisitMode; range?: string; back: () => void; onBooked: (b: Booked) => void; send: Send; days?: DayPick; sizeAi?: MeApi['assistant']['visitSize'] }) => {
  const i = useT();
  const hx = useHx();
  const [mode, setMode] = useState<VisitMode>(initialMode);
  const [picked, setPicked] = useState<string[]>([]);
  const [since, setSince] = useState('');
  const tz = s.settings.timeZone;
  const people = [me.name, ...me.family.map((f) => f.name)];
  const [who, setWho] = useState(me.name);
  const [reason, setReason] = useState<Reason>('new');
  const [note, setNote] = useState('');
  const avail = useMemo(() => availability(s, reason, now).filter((a) => a.range.end > now), [s, reason, now]);
  const [rangeId, setRangeId] = useState<string | undefined>(range); // the range picked on the doctor card, if any
  const chosen = avail.find((a) => a.range.id === rangeId && a.canFit) ?? avail.find((a) => a.canFit);
  const [busy, setBusy] = useState(false);
  const words = picked.map((id) => ALL_COMPLAINTS.find((c) => c.id === id)).filter(Boolean).map((c) => (i.lang === 'ar' ? c!.ar : c!.en));
  const when = SINCE.find((x) => x.id === since);
  const fullNote = [words.join(', '), when ? (i.lang === 'ar' ? when.ar : when.en) : '', note.trim()].filter(Boolean).join(' · ').slice(0, 280);

  // how long the visit will take: the AI reads what they picked and wrote (when they agreed to it), else the rules
  const sizeKey = `${reason}|${fullNote}`;
  const [aiSize, setAiSize] = useState<{ key: string; size: VisitSize } | null>(null);
  useEffect(() => {
    if (!sizeAi || !fullNote || reason === 'urgent') return;
    const t = setTimeout(() => void sizeAi(fullNote, reason, s.doctor.specialty).then((size) => size && setAiSize({ key: sizeKey, size })), 700);
    return () => clearTimeout(t);
  }, [sizeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const byAi = aiSize?.key === sizeKey;
  const visitMin = sizedMin(s, reason, byAi ? aiSize.size : sizeByRules(fullNote));

  const submit = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    const r = await send({ type: 'book', patientId: me.id, forName: who, rangeId: chosen.range.id, reason, note: fullNote, source: 'app', mode });
    setBusy(false);
    if (r.ok) onBooked({ entryId: r.entryId, start: chosen.range.start, end: chosen.range.end, mode });
  };

  return (
    <div style={{ paddingBottom: 120 }}>
      <div className="art-hero art-book" key={mode}>
        {mode === 'video' ? <VideoArt height={240} />
          : <Skyline docs={[{ id: 'doc', name: s.doctor.name, full: !chosen, label: chosen ? i.range(chosen.range, tz) : i.t('art.full') }]} pick="doc" height={240} />}
      </div>
      <header style={{ padding: '16px 16px 4px' }}>
        <button className="ap-back" onClick={back}><Icon name="back" size={20} />{i.t('tab.home')}</button>
        <h1 className="ap-title" style={{ marginTop: 10 }}>{i.t('book.title')}</h1>
        <div className="row" style={{ gap: 10, marginTop: 10 }}>
          <Avatar name={s.doctor.name} size={36} tone="mint" photo={s.doctor.photo} />
          <div className="ellipsis" style={{ fontSize: 14, color: 'var(--muted)', fontWeight: 600 }}>{s.doctor.name} · {s.clinic.area}</div>
        </div>
      </header>

      <div className="col" style={{ padding: 16, gap: 24 }}>
        <section className="col" style={{ gap: 10 }}>
          <h2 className="kicker" style={{ margin: 0 }}>{hx('where')}</h2>
          <div className="ap-modes" role="radiogroup" aria-label={hx('where')}>
            {([['clinic', hx('atClinic'), 'stetho', 'c-teal'], ['video', hx('videoCall'), 'video', 'c-blue']] as [VisitMode, string, IconName, string][]).map(([m, label, icon, tone]) => (
              <button key={m} className="choice ap-mode" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}>
                <span className={`ap-ico ${tone}`}><Icon name={icon} size={20} color="#fff" weight="fill" /></span>
                <strong>{label}</strong>
                <span className="num" style={{ fontSize: 12.5, color: 'var(--muted)' }}>{s.doctor.fee} {i.t('common.egp')}</span>
              </button>
            ))}
          </div>
          {mode === 'video' && <p className="row" style={{ margin: 0, gap: 6, fontSize: 13, color: 'var(--muted)', alignItems: 'flex-start' }}><Icon name="video" size={16} />{hx('videoHint')}</p>}
        </section>

        <section className="col" style={{ gap: 10 }}>
          <h2 className="kicker" style={{ margin: 0 }}>{hx('complaint')}</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>{hx('complaintHint')}</p>
          <div className="ap-chips">
            {complaintsFor(s.doctor.specialty).map((c) => {
              const on = picked.includes(c.id);
              return (
                <button key={c.id} className="ap-chipbtn" aria-pressed={on} onClick={() => {
                  const next = on ? picked.filter((x) => x !== c.id) : [...picked, c.id];
                  setPicked(next);
                  const reasons = next.map((id) => ALL_COMPLAINTS.find((x) => x.id === id)!.reason);
                  if (reasons.length) setReason(reasons.reduce((a, b) => (expectedFor(s, b) > expectedFor(s, a) ? b : a)));
                }}>
                  <Icon name={c.icon as IconName} size={17} weight={on ? 'fill' : 'regular'} />{i.lang === 'ar' ? c.ar : c.en}
                </button>
              );
            })}
          </div>
          {picked.length > 0 && (
            <div className="ap-chips rise">
              {SINCE.map((x) => <button key={x.id} className="ap-chipbtn soft" aria-pressed={since === x.id} onClick={() => setSince(since === x.id ? '' : x.id)}>{i.lang === 'ar' ? x.ar : x.en}</button>)}
            </div>
          )}
          <div className="ap-est" aria-live="polite">
            <span className="ap-ico c-pink"><Icon name="timer" size={20} color="#fff" weight="fill" /></span>
            <span className="grow">
              <span className="ap-k" style={{ display: 'block' }}>{hx('estTitle')} · {i.reason(reason)}</span>
              <strong key={visitMin} className="flip-in" style={{ fontSize: 20 }}>{hx('estVal', { n: visitMin })}</strong>
              {byAi ? <span className="ap-k" style={{ display: 'block', fontSize: 12 }}>{hx('estAi')}</span>
                : <span className="ap-k" style={{ display: 'block', fontSize: 12 }}>{hx('docAvg', { n: Math.round((s.settings.avgByReason.new + s.settings.avgByReason.followup + s.settings.avgByReason.results + s.settings.avgByReason.procedure) / 4) })}</span>}
            </span>
          </div>
        </section>

        {people.length > 1 && (
          <section className="col" style={{ gap: 10 }}>
            <h2 className="kicker" style={{ margin: 0 }}>{i.t('book.who')}</h2>
            <div className="seg">
              {people.map((p) => (
                <button key={p} onClick={() => setWho(p)} aria-pressed={who === p}>
                  {p.split(' ')[0]}{p === me.name ? ` (${i.t('book.me')})` : ''}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="col" style={{ gap: 10 }}>
          <h2 className="kicker" style={{ margin: 0 }}>{hx('visitType')}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
            {(['new', 'followup', 'results', 'procedure'] as Reason[]).map((r) => (
              <button key={r} className="choice col" style={{ gap: 8, alignItems: 'flex-start' }} onClick={() => setReason(r)} aria-pressed={reason === r}>
                <span className={`ap-ico ${REASON_TONE[r]}`}><Icon name={REASON_ICON[r]} size={19} color="#fff" /></span>
                <strong style={{ fontSize: 15 }}>{i.reason(r)}</strong>
                <span className="num" style={{ fontSize: 12, color: 'var(--muted)' }}>{i.t('book.about', { n: expectedFor(s, r) })}</span>
              </button>
            ))}
          </div>
        </section>

        <label className="field">
          <span>{i.t('book.problem')} <span style={{ color: 'var(--muted)', fontWeight: 500 }}>({i.t('book.problemHint')})</span></span>
          <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder={i.t('book.problemPh')} dir="auto" />
        </label>

        {days && days.list.length > 1 && (
          <section className="col" style={{ gap: 10 }}>
            <h2 className="kicker" style={{ margin: 0 }}>{i.t('book.day')}</h2>
            <div className="ap-chips">
              {days.list.map((d) => (
                <button key={d} className="ap-chipbtn" aria-pressed={d === days.day} onClick={() => d !== days.day && days.pick(d)}>
                  {dayLabel(d, days.today, i)}{d > addDays(days.today, 1) && <span className="num">{Number(d.slice(8))}</span>}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="col" style={{ gap: 10 }} role="radiogroup" aria-label={i.t('book.when')}>
          <h2 className="kicker" style={{ margin: 0 }}>{i.t('book.when')}</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>{i.t('book.whenHint')}</p>
          {avail.length === 0 && (
            <div className="state" style={{ padding: '24px 12px' }}>
              <span className="state-icon"><Icon name="clock" size={30} /></span>
              <h2>{i.t('book.noTimes')}</h2>
              <p>{i.t('book.noTimesHint')}</p>
            </div>
          )}
          {avail.map((a) => {
            const on = chosen?.range.id === a.range.id;
            return (
              <button key={a.range.id} className="choice row" style={{ gap: 12, minHeight: 64 }} disabled={!a.canFit}
                onClick={() => setRangeId(a.range.id)} role="radio" aria-checked={on}>
                <span className="radio" />
                <span className="grow">
                  <strong className="display" style={{ fontSize: 19, display: 'block' }}><time>{i.range(a.range, tz)}</time></strong>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)' }}>
                    {a.canFit ? i.t('book.estTurn', { time: i.clock(Math.max(a.estTurn, now), tz) }) : i.t('book.full')}
                  </span>
                </span>
                <span className={`pill ${!a.canFit ? 'pill-grey' : a.spotsLeft <= 1 ? 'pill-amber' : 'pill-mint'}`}>
                  {a.canFit ? <span className="num">{i.t('book.left', { n: a.spotsLeft })}</span> : i.t('book.full')}
                </span>
              </button>
            );
          })}
          <p className="row" style={{ fontSize: 12.5, margin: 0, alignItems: 'flex-start', color: 'var(--muted)' }}>
            <Icon name="shield" size={16} /> {i.t('book.buffer', { n: s.settings.bufferMinPerHour })}
          </p>
        </section>
      </div>

      <footer className="dk-sticky">
        <div style={{ minWidth: 0 }}>
          <div className="ellipsis row" style={{ fontSize: 12.5, color: 'var(--muted)', gap: 4 }}>{mode === 'video' && <Icon name="video" size={14} weight="fill" />}{who.split(' ')[0]} · {i.reason(reason)}</div>
          <div className="display num" style={{ fontSize: 20, fontWeight: 800 }}>{s.doctor.fee} <span style={{ fontSize: 12 }}>{i.t('common.egp')}</span></div>
        </div>
        <button className="btn btn-primary btn-lg grow" disabled={!chosen || busy} onClick={submit} aria-busy={busy}>
          {busy ? i.t('book.busy') : chosen ? i.t('book.cta', { range: i.range(chosen.range, tz) }) : i.t('book.ctaFull')}
        </button>
      </footer>
    </div>
  );
};

// ---------------------------------------------------------------- live visit

const Visit = ({ s, entry, now, send, go }: { s: ClinicState; entry?: Entry; now: number; send: Send; go: (t: Tab) => void }) => {
  const i = useT();
  const hx = useHx();
  const [confirmCancel, setConfirmCancel] = useState(false);
  // clinic visits: every phase, including after the visit and cancelled, is the live queue screen
  if (entry && entry.mode !== 'video') return <LiveQueue s={s} entry={entry} now={now} send={send} onMessages={() => go('updates')} onBook={() => go('book')} onHealth={() => go('health')} />;
  if (!entry || entry.status === 'no_show') {
    return (
      <div className="state rise" style={{ paddingTop: 120 }}>
        <div className="sc-empty"><SceneCard ratio="390 / 220"><SceneEmpty /></SceneCard></div>
        <h2>{i.t('visit.none')}</h2>
        <p>{i.t('visit.noneHint')}</p>
        <button className="btn btn-primary btn-lg" onClick={() => go('book')}>{i.t('home.book')}</button>
      </div>
    );
  }
  if (entry.status === 'done') {
    return (
      <div className="state rise" style={{ paddingTop: 110 }}>
        <span className="state-icon" style={{ background: 'var(--mint)', borderRadius: 999 }}><Icon name="check" size={36} color="var(--on-fill)" stroke={3} /></span>
        <h2>{i.t('visit.done')}</h2>
        <p>{i.t('visit.doneHint', { name: entry.name.split(' ')[0] ?? '' })}</p>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-ghost" onClick={() => go('profile')}>{i.t('visit.history')}</button>
          <button className="btn btn-primary" onClick={() => go('book')}>{i.t('visit.again')}</button>
        </div>
      </div>
    );
  }


  // video visits: they wait in the same line, and the call opens when it's their turn
  const w = waitFor(s, entry.id, now);
  const tz = s.settings.timeZone;
  const withDoc = entry.status === 'with_doctor';
  const before = (s.nowId ? [s.nowId] : []).concat(s.order.slice(0, Math.max(0, s.order.indexOf(entry.id))));
  const needsAnswer = entry.status === 'booked' && entry.asked.check;
  const doc = doctorLine(s, i);
  const first = entry.name.split(' ')[0] ?? '';
  const range = s.ranges.find((r) => r.id === entry.rangeId);

  return (
    <div>
      {withDoc ? (
        <section className="ap-video-now" aria-live="polite">
          <span className="ap-go-pulse" aria-hidden="true" />
          <div className="ap-hero-k"><Icon name="video" size={16} weight="fill" /> {hx('videoVisit')} · {i.t('board.token')} {entry.token}</div>
          <div className="display" style={{ fontSize: 40, fontWeight: 800, lineHeight: 1.05, margin: '10px 0 6px' }}>{hx('callNow')}</div>
          <a className="btn btn-lg btn-block ap-join" href={videoUrl(entry)} target="_blank" rel="noreferrer"><Icon name="video" size={22} weight="fill" />{hx('joinCall')}</a>
        </section>
      ) : (
        <section style={{ padding: '52px 16px 0' }} aria-live="polite">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className={`strip${s.doctorStatus.status === 'late' ? ' late' : ''}`}><span className={`live-dot${doc.dot}`} />{doc.text}</span>
            <span className="pill pill-grey num">{i.t('board.token')} {entry.token}</span>
          </div>
          <div className="col" style={{ alignItems: 'center', gap: 10, marginTop: 14 }}>
            {w && <TurnRing ahead={w.ahead} size={208} label={aheadText(w.ahead, i)} />}
            <span style={{ fontSize: 17, fontWeight: 700, textAlign: 'center' }}>
              {w && w.ahead === 0 ? i.t('board.ahead0') : i.t(w?.ahead === 1 ? 'board.aheadOf1' : 'board.aheadOf', { name: first })}
            </span>
          </div>
          {entry.lateMoves > 0 && <div className="strip late" style={{ marginTop: 12 }}><Icon name="alert" size={16} />{i.t('visit.late')}</div>}
          {w && <div className="board" style={{ marginTop: 18 }}><TurnCells s={s} e={entry} w={w} now={now} video />
            <div className="board-s" style={{ padding: '0 16px 12px' }}><time>{i.clock(w.etaLow, tz)} – {i.clock(w.etaHigh, tz)}</time></div>
          </div>}
          <div className="flaps" style={{ marginTop: 12 }} aria-hidden="true">
            {before.slice(0, 4).map((id, n) => (
              <span key={id} className={`flap${n === 0 && s.nowId ? ' now' : ''}`}>
                <b>{s.entries[id]?.token}</b><span>{n === 0 && s.nowId ? i.t('board.inRoom') : i.t('board.waiting')}</span>
              </span>
            ))}
            {before.length > 4 && <span className="flap" style={{ flex: 0.6 }}><b>+{before.length - 4}</b><span>…</span></span>}
            <span className="flap you"><b>{entry.token}</b><span>{i.t('board.you')}</span></span>
          </div>
        </section>
      )}

      <div className="col" style={{ padding: 16, gap: 12 }}>
        {needsAnswer && (
          <section className="board rise" style={{ borderColor: 'var(--coral)', borderWidth: 1.5 }}>
            <div style={{ padding: 16 }}>
              <div className="kicker" style={{ color: 'var(--coral-text)' }}>{i.t('visit.check')}</div>
              <strong className="display" style={{ fontSize: 20, display: 'block', marginTop: 4 }}>{i.t('visit.checkQ')}</strong>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>{i.t('visit.checkHint')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 14 }}>
                <button className="btn btn-mint" onClick={() => send({ type: 'coming', entryId: entry.id })}><Icon name="check" size={18} />{i.t('visit.onMyWay')}</button>
                <button className="btn btn-ghost" disabled={entry.pushes >= s.settings.maxPushBacks} onClick={() => send({ type: 'pushBack', entryId: entry.id })}><Icon name="push" size={18} />{i.t('visit.pushMe')}</button>
              </div>
            </div>
          </section>
        )}

        {!withDoc && (
          <>
            <a className={`btn btn-lg btn-block ap-join${w && w.ahead <= 1 ? '' : ' wait'}`} href={w && w.ahead <= 1 ? videoUrl(entry) : undefined} target="_blank" rel="noreferrer" aria-disabled={!(w && w.ahead <= 1)}>
              <Icon name="video" size={20} weight="fill" />{w && w.ahead <= 1 ? hx('joinCall') : hx('joinSoon')}
            </a>
            {(entry.status === 'booked' || entry.status === 'coming') && (
              <button className="btn btn-ghost btn-lg btn-block" onClick={() => send({ type: 'claimHere', entryId: entry.id, via: 'app' })}><Icon name="check" size={18} />{hx('ready')}</button>
            )}
          </>
        )}
        {entry.status === 'here_claimed' && (
          <div className="board rise" style={{ padding: 14, borderColor: 'rgba(255,176,32,0.4)' }}>
            <strong style={{ color: 'var(--amber-text)' }}>{i.t('visit.claimed')}</strong>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>{i.t('visit.claimedHint')}</div>
          </div>
        )}
        {entry.status === 'checked_in' && (
          <div className="board rise" style={{ padding: 14, borderColor: 'rgba(25,227,166,0.4)' }}>
            <strong style={{ color: 'var(--mint-ink)' }}>{i.t('board.atDesk')}</strong>
          </div>
        )}

        <section className="board">
          <div className="board-head"><span className="grow">{i.t('visit.details')}</span><span className="pill pill-grey">{i.reason(entry.reason)} · <span className="num">~{Math.round(entry.expectedMin)}{i.t('common.min')}</span></span></div>
          <div style={{ padding: 16 }}>
            <strong>{entry.name}</strong>
            {entry.note && <p dir="auto" style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--muted)' }}>“{entry.note}”</p>}
            <div className="row" style={{ marginTop: 10, fontSize: 13, color: 'var(--muted)', flexWrap: 'wrap' }}>
              {range && <span className="row" style={{ gap: 6 }}><Icon name="clock" size={16} /><time>{i.range(range, tz)}</time></span>}
              <span className="row" style={{ gap: 6, marginInlineStart: 'auto' }} dir="ltr"><Icon name="link" size={16} />{liveLinkFor(entry.liveCode)}</span>
            </div>
          </div>
        </section>

        {!withDoc && !confirmCancel && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button className="btn btn-ghost" disabled={entry.pushes >= s.settings.maxPushBacks} onClick={() => send({ type: 'pushBack', entryId: entry.id })}>
              <Icon name="push" size={18} /><span className="num">{i.t('visit.pushBack', { n: s.settings.maxPushBacks - entry.pushes })}</span>
            </button>
            <button className="btn btn-danger" onClick={() => setConfirmCancel(true)}>{i.t('visit.cancel')}</button>
          </div>
        )}
        {!withDoc && confirmCancel && (
          <section className="board rise" style={{ padding: 16, borderColor: 'rgba(255,77,79,0.5)' }} role="alertdialog" aria-label={i.t('visit.cancelQ')}>
            <strong className="display" style={{ fontSize: 18 }}>{i.t('visit.cancelQ')}</strong>
            <p style={{ margin: '4px 0 12px', fontSize: 13, color: 'var(--muted)' }}>{i.t('visit.cancelHint')}</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button className="btn btn-ghost" onClick={() => setConfirmCancel(false)}>{i.t('visit.keep')}</button>
              <button className="btn btn-coral" onClick={() => { setConfirmCancel(false); void send({ type: 'cancel', entryId: entry.id }); }}>{i.t('visit.cancelYes')}</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- updates (app notifications)

const BUTTON_CMD = (id: string, entryId: string) =>
  id === 'coming' ? ({ type: 'coming', entryId } as const)
    : id === 'push' ? ({ type: 'pushBack', entryId } as const)
      : id === 'cancel' ? ({ type: 'cancel', entryId } as const)
        : id === 'here' ? ({ type: 'claimHere', entryId, via: 'app' } as const)
          : null;

const Updates = ({ s, me, entry, send }: { s: ClinicState; me: Profile; entry?: Entry; send: Send }) => {
  const i = useT();
  const items = s.messages.filter((m) => m.phone === me.phone && m.direction === 'out').slice(-25).reverse();
  return (
    <div className="col rise" style={{ padding: '52px 16px 24px', gap: 10 }}>
      <h1 className="display" style={{ margin: '0 2px 6px', fontSize: 28 }}>{i.t('upd.title')}</h1>
      {items.length === 0 && (
        <div className="state" style={{ paddingTop: 60 }}>
          <span className="state-art"><Render name="cell" /></span>
          <p>{i.t('upd.empty')}</p>
        </div>
      )}
      {items.map((m, n) => (
        <article key={m.id} className="board" style={{ padding: 14 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <span className="row" style={{ gap: 6, fontSize: 12, fontWeight: 700 }}>
              <Logo size={13} />
              {m.by === 'desk' && <span className="pill pill-blue" style={{ padding: '2px 8px' }}>{i.t('upd.desk')}</span>}
            </span>
            <time className="num" style={{ fontSize: 12, color: 'var(--muted)' }}>{i.clock(m.at, s.settings.timeZone)}</time>
          </div>
          <div dir="auto" style={{ fontSize: 14 }}>{m.text}</div>
          {n === 0 && entry && m.buttons && m.entryId === entry.id && (
            <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {m.buttons.map((b) => {
                const cmd = BUTTON_CMD(b.id, entry.id);
                return cmd ? <button key={b.id} className="btn btn-ghost btn-sm" onClick={() => send(cmd)}>{b.title}</button> : null;
              })}
            </div>
          )}
        </article>
      ))}
    </div>
  );
};

// ---------------------------------------------------------------- profile

const PAPER_ICON: Record<string, IconName> = { prescription: 'pill', lab: 'flask', imaging: 'image', report: 'file', other: 'file' };
const RELATIONS: [string, string][] = [['Son', 'ابن'], ['Daughter', 'بنت'], ['Mother', 'أم'], ['Father', 'أب'], ['Husband', 'زوج'], ['Wife', 'زوجة'], ['Other', 'قريب']];

const ChipEditor = ({ label, items, tone, onChange }: { label: string; items: string[]; tone: string; onChange: (next: string[]) => void }) => {
  const i = useT();
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (v && !items.includes(v)) onChange([...items, v]);
    setDraft('');
  };
  return (
    <div className="col" style={{ gap: 8 }}>
      <span style={{ fontSize: 13, fontWeight: 700 }}>{label}</span>
      <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
        {items.length === 0 && <span style={{ fontSize: 13, color: 'var(--muted)' }}>{i.t('prof.none')}</span>}
        {items.map((it) => (
          <span key={it} className={`pill ${tone}`} dir="auto">
            {it}
            <button aria-label={`× ${it}`} onClick={() => onChange(items.filter((x) => x !== it))} style={{ border: 'none', background: 'none', padding: 4, margin: -4, display: 'flex', color: 'inherit' }}><Icon name="x" size={14} /></button>
          </span>
        ))}
      </div>
      <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={label} dir="auto" />
        <button className="btn btn-ghost" type="submit" disabled={!draft.trim()}>{i.t('common.add')}</button>
      </form>
    </div>
  );
};

type Save = (run: (m: MeApi) => Promise<{ ok: boolean; error?: string }>, okText?: string) => Promise<{ ok: boolean; error?: string }>;

const PAPER_KINDS: Paper['kind'][] = ['prescription', 'lab', 'imaging', 'report', 'other'];

/** Make a phone photo small enough to upload (and JPEG, so an iPhone's HEIC works too); PDFs go as they are. */
const shrinkImage = async (file: File, max = 2000): Promise<Blob> => {
  if (!file.type.startsWith('image/')) return file;
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return file;
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((done) => c.toBlob((b) => done(b ?? file), 'image/jpeg', 0.85));
};

/** Papers: the doctor's and the patient's own, each with an optional photo or PDF only the patient can open. */
const PapersSection = ({ me, save }: { me: Profile; save: Save }) => {
  const i = useT();
  const papers = useMe().papers;
  const today = new Date().toLocaleDateString('en-CA'); // the phone's own date, as YYYY-MM-DD
  const blank = { kind: 'prescription' as Paper['kind'], title: '', forName: me.name, date: today };
  const [form, setForm] = useState(blank);
  const [file, setFile] = useState<File | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<{ paper: Paper; url: string | null } | null>(null);

  const show = async (p: Paper) => {
    setOpen({ paper: p, url: null });
    if (!p.file || !papers) return;
    const url = await papers.link(p.id);
    if (url && p.file === 'pdf') window.open(url, '_blank', 'noopener');
    setOpen((o) => (o?.paper.id === p.id ? { paper: p, url } : o));
  };

  return (
    <section className="card" style={{ padding: 16 }}>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <h2 className="kicker" style={{ margin: 0 }}>{i.t('prof.papers')}</h2>
        {papers && <button className="btn btn-ghost btn-sm" onClick={() => setAdding(true)} aria-haspopup="dialog"><Icon name="plus" size={15} />{i.t('common.add')}</button>}
      </div>
      {me.papers.map((p) => (
        <button key={p.id} className="row" onClick={() => void show(p)} aria-haspopup="dialog"
          style={{ width: '100%', padding: '12px 0', border: 0, borderTop: '1px solid var(--border)', background: 'none', textAlign: 'start', font: 'inherit', color: 'inherit', cursor: 'pointer' }}>
          <span style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name={p.file === 'image' ? 'image' : PAPER_ICON[p.kind] ?? 'file'} size={18} color="var(--mint-ink)" /></span>
          <div className="grow">
            <strong style={{ fontSize: 14 }} dir="auto">{p.title}</strong>
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{i.t(`q.paper.${p.kind}`)} · {p.forName.split(' ')[0]} · <span className="num">{p.date}</span>{p.file === 'pdf' ? ' · PDF' : ''}</div>
          </div>
        </button>
      ))}
      <p style={{ fontSize: 12.5, margin: '8px 0 0', color: 'var(--muted)' }}>{i.t(papers ? 'pap.hint' : 'prof.papersHint')}</p>

      {papers && (
        <Sheet open={adding} onClose={() => setAdding(false)} title={i.t('pap.add')} closeLabel={i.t('md.close')}>
          <form className="col" style={{ paddingTop: 12 }} onSubmit={async (e) => {
            e.preventDefault();
            if (!file || !form.title.trim() || busy) return;
            setBusy(true);
            const r = await save(async (m) => m.papers!.add({ ...form, title: form.title.trim() }, await shrinkImage(file)), i.t('pap.saved'));
            setBusy(false);
            if (!r.ok) return;
            setForm(blank);
            setFile(null);
            setAdding(false);
          }}>
            <label className="field"><span>{i.t('pap.file')}</span>
              <input className="input" type="file" accept="image/*,application/pdf" onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                if (f && !form.title) setForm({ ...form, title: f.name.replace(/\.[^.]+$/, '').slice(0, 80) });
              }} />
            </label>
            <div className="row">
              <label className="field grow"><span>{i.t('pap.kind')}</span>
                <select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Paper['kind'] })}>
                  {PAPER_KINDS.map((k) => <option key={k} value={k}>{i.t(`q.paper.${k}`)}</option>)}
                </select>
              </label>
              <label className="field" style={{ width: 150 }}><span>{i.t('pap.date')}</span>
                <input className="input num" type="date" value={form.date} max={today} onChange={(e) => setForm({ ...form, date: e.target.value || today })} />
              </label>
            </div>
            <label className="field"><span>{i.t('pap.title')}</span><input className="input" value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} dir="auto" /></label>
            {me.family.length > 0 && (
              <label className="field"><span>{i.t('pap.for')}</span>
                <select className="select" value={form.forName} onChange={(e) => setForm({ ...form, forName: e.target.value })}>
                  {[me.name, ...me.family.map((f) => f.name)].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            )}
            <button className="md-save" type="submit" disabled={!file || !form.title.trim() || busy}>{i.t('pap.save')}</button>
          </form>
        </Sheet>
      )}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.paper.title ?? ''} closeLabel={i.t('md.close')}>
        {open && (
          <div className="col" style={{ paddingTop: 12, gap: 12 }}>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>{i.t(`q.paper.${open.paper.kind}`)} · {open.paper.forName} · <span className="num">{open.paper.date}</span></div>
            {!open.paper.file ? <p style={{ margin: 0 }}>{i.t('pap.noFile')}</p>
              : !open.url ? <p style={{ margin: 0 }} aria-live="polite">{i.t('pap.loading')}</p>
                : open.paper.file === 'image' ? <img src={open.url} alt={open.paper.title} style={{ width: '100%', maxHeight: '60vh', objectFit: 'contain', borderRadius: 12, background: 'var(--surface-2)' }} />
                  : <a className="btn btn-ink" href={open.url} target="_blank" rel="noopener noreferrer">{i.t('pap.open')}</a>}
            {papers && (
              <button className="btn btn-ghost" style={{ color: 'var(--coral, #c0392b)' }} onClick={async () => {
                const r = await save((m) => m.papers!.remove(open.paper.id), i.t('pap.removed'));
                if (r.ok) setOpen(null);
              }}>{i.t('pap.remove')}</button>
            )}
          </div>
        )}
      </Sheet>
    </section>
  );
};

const ProfileScreen = ({ me, save: saveWith, account }: { me: Profile; save: Save; account?: MeApi['account'] }) => {
  const i = useT();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ birthYear: String(me.birthYear ?? ''), bloodType: me.bloodType ?? '', emergencyContact: me.emergencyContact ?? '' });
  const [adding, setAdding] = useState(false);
  const [member, setMember] = useState({ name: '', relation: 'Son', birthYear: '' });
  const age = me.birthYear ? new Date().getFullYear() - me.birthYear : undefined;
  const relation = (r: string) => (i.lang === 'ar' ? RELATIONS.find(([e]) => e === r)?.[1] ?? r : r);

  const save = async () => {
    const r = await saveWith((m) => m.update({ birthYear: form.birthYear ? Number(form.birthYear) : undefined, bloodType: form.bloodType || undefined, emergencyContact: form.emergencyContact.trim() || undefined }), i.t('prof.saved'));
    if (r.ok) setEditing(false);
  };

  return (
    <div className="rise">
      <div className="sc-family">
        <SceneCard ratio="390 / 250">
          <SceneFamily members={[{ id: 'me', initials: initialsOf(me.name) }, ...me.family.map((f) => ({ id: f.id, initials: initialsOf(f.name) }))]} onAdd={() => setAdding(true)}
            label={me.family.length ? i.t('art.fleetN', { n: me.family.length }) : i.t('art.fleet0')} addLabel={i.t('art.addFamily')} />
        </SceneCard>
      </div>
      <div style={{ padding: '12px 16px 20px', borderBottom: '1px solid var(--border)' }}>
        <div className="row" style={{ gap: 14 }}>
          <Avatar name={me.name} size={60} tone="mint" />
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="display ellipsis" style={{ fontSize: 23, fontWeight: 800 }}>{me.name}</div>
            <div className="num" dir="ltr" style={{ fontSize: 13, color: 'var(--muted)', textAlign: 'start' }}>{me.phone}</div>
          </div>
        </div>
        <div className="board" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', marginTop: 16 }}>
          {[[i.t('prof.age'), age ? String(age) : '–'], [i.t('prof.blood.short'), me.bloodType ?? '–'], [i.t('prof.visits'), String(me.visits.length)]].map(([k, v], n) => (
            <div key={k} className="board-cell" style={{ borderInlineStart: n ? '1px solid var(--border)' : undefined, padding: '10px 14px' }}>
              <div className="board-k" style={{ fontSize: 11 }}>{k}</div>
              <div className="board-v" style={{ fontSize: 22, color: 'var(--mint-ink)' }} dir="ltr">{v}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="col" style={{ padding: 16, gap: 14 }}>
        <section className="card" style={{ padding: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <h2 className="kicker" style={{ margin: 0 }}>{i.t('prof.personal')}</h2>
            {editing ? <button className="btn btn-primary btn-sm" onClick={save}>{i.t('common.save')}</button> : <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>{i.t('common.edit')}</button>}
          </div>
          {editing ? (
            <div className="col">
              <label className="field"><span>{i.t('prof.birthYear')}</span><input className="input num" inputMode="numeric" value={form.birthYear} onChange={(e) => setForm({ ...form, birthYear: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></label>
              <label className="field"><span>{i.t('prof.blood')}</span>
                <select className="select" value={form.bloodType} onChange={(e) => setForm({ ...form, bloodType: e.target.value })}>
                  <option value="">{i.t('prof.notSure')}</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b}>{b}</option>)}
                </select>
              </label>
              <label className="field"><span>{i.t('prof.emergency')}</span><input className="input" value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} dir="auto" /></label>
            </div>
          ) : (
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '10px 14px', fontSize: 14 }}>
              <dt style={{ color: 'var(--muted)' }}>{i.t('prof.birthYear')}</dt><dd style={{ margin: 0 }} className="num">{me.birthYear ?? '–'}</dd>
              <dt style={{ color: 'var(--muted)' }}>{i.t('prof.blood')}</dt><dd style={{ margin: 0 }} dir="ltr">{me.bloodType ?? '–'}</dd>
              <dt style={{ color: 'var(--muted)' }}>{i.t('prof.emergency')}</dt><dd style={{ margin: 0 }} dir="auto">{me.emergencyContact ?? '–'}</dd>
            </dl>
          )}
        </section>

        <section className="card col" style={{ padding: 16, gap: 16 }}>
          <h2 className="kicker" style={{ margin: 0 }}>{i.t('prof.health')}</h2>
          <ChipEditor label={i.t('prof.allergies')} items={me.allergies} tone="pill-coral" onChange={(allergies) => void saveWith((m) => m.update({ allergies }))} />
          <ChipEditor label={i.t('prof.conditions')} items={me.conditions} tone="pill-amber" onChange={(conditions) => void saveWith((m) => m.update({ conditions }))} />
          <ChipEditor label={i.t('prof.medications')} items={me.medications} tone="pill-blue" onChange={(medications) => void saveWith((m) => m.update({ medications }))} />
        </section>

        <section className="card" style={{ padding: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <h2 className="kicker" style={{ margin: 0 }}>{i.t('prof.family')}</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => setAdding(true)} aria-haspopup="dialog"><Icon name="plus" size={15} />{i.t('common.add')}</button>
          </div>
          {me.family.map((f) => (
            <div key={f.id} className="row" style={{ padding: '12px 0', borderTop: '1px solid var(--border)', alignItems: 'flex-start' }}>
              <Avatar name={f.name} size={40} tone="soft" />
              <div className="grow">
                <strong dir="auto">{f.name}</strong> <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>· {relation(f.relation)}{f.birthYear ? <>, <span className="num">{new Date().getFullYear() - f.birthYear}</span></> : ''}</span>
                <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {(f.allergies ?? []).map((a) => <span key={a} className="pill pill-coral" dir="auto">{i.t('prof.allergies')}: {a}</span>)}
                  {(f.conditions ?? []).map((c) => <span key={c} className="pill pill-amber" dir="auto">{c}</span>)}
                </div>
              </div>
            </div>
          ))}
          <Sheet open={adding} onClose={() => setAdding(false)} title={i.t('art.addFamily')} closeLabel={i.t('md.close')}>
            <form className="col" style={{ paddingTop: 12 }} onSubmit={async (e) => {
              e.preventDefault();
              if (!member.name.trim()) return;
              const r = await saveWith((m) => m.addFamily({ name: member.name.trim(), relation: member.relation, birthYear: member.birthYear ? Number(member.birthYear) : undefined }), i.t('prof.memberAdded'));
              if (!r.ok) return;
              setMember({ name: '', relation: 'Son', birthYear: '' });
              setAdding(false);
            }}>
              <label className="field"><span>{i.t('prof.fullName')}</span><input className="input" value={member.name} onChange={(e) => setMember({ ...member, name: e.target.value })} dir="auto" /></label>
              <div className="row">
                <label className="field grow"><span>{i.t('prof.relation')}</span>
                  <select className="select" value={member.relation} onChange={(e) => setMember({ ...member, relation: e.target.value })}>
                    {RELATIONS.map(([v]) => <option key={v} value={v}>{relation(v)}</option>)}
                  </select>
                </label>
                <label className="field" style={{ width: 120 }}><span>{i.t('prof.birthYear')}</span><input className="input num" inputMode="numeric" value={member.birthYear} onChange={(e) => setMember({ ...member, birthYear: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></label>
              </div>
              <button className="md-save" type="submit" disabled={!member.name.trim()}>{i.t('prof.saveMember')}</button>
            </form>
          </Sheet>
        </section>

        <VisitHistory visits={me.visits} papers={me.papers} reason={i.reason} />

        <PapersSection me={me} save={saveWith} />
        <SettingsSection account={account} />
        {account && <AccountSection account={account} />}
        <span style={{ height: 6 }} />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- settings

/** Settings: the only place to change the app's language (Arabic flips everything to right-to-left). */
const SettingsSection = ({ account }: { account?: MeApi['account'] }) => {
  const i = useT();
  const [sounds, setSounds] = useState(feel.on);
  return (
    <section className="st" aria-labelledby="st-title">
      <h2 id="st-title" className="vh-title">{i.t('st.title')}</h2>
      <div className="st-list">
        <div className="st-row">
          <span className="st-ico"><Globe size={16} /></span>
          <span className="st-label">{i.t('st.language')}</span>
          <div className="st-langs" role="group" aria-label={i.t('st.language')}>
            {(['en', 'ar', 'fr'] as const).map((l) => (
              <button key={l} lang={l} aria-pressed={i.lang === l} className={i.lang === l ? 'on' : ''} onClick={() => i.setLang(l)}>{l === 'ar' ? 'ع' : l.toUpperCase()}</button>
            ))}
          </div>
        </div>
        <div className="st-row">
          <span className="st-ico"><Volume2 size={16} /></span>
          <span className="st-label">{i.t('st.sounds')}</span>
          <Toggle on={sounds} label={i.t('st.sounds')} onChange={(on) => { setFeel(on); setSounds(on); }} />
        </div>
        {account?.switchRole && (
          <button className="st-row st-btn" onClick={account.switchRole}>
            <span className="st-ico"><Repeat size={16} /></span>
            <span className="st-label">{i.t('st.switch')}</span>
          </button>
        )}
        {account && (
          <button className="st-row st-btn" onClick={() => void account.logout()}>
            <span className="st-ico"><LogOut size={16} /></span>
            <span className="st-label">{i.t('common.signOut')}</span>
          </button>
        )}
      </div>
    </section>
  );
};

// ---------------------------------------------------------------- account

const AccountSection = ({ account }: { account: NonNullable<MeApi['account']> }) => {
  const i = useT();
  const ar = i.lang === 'ar';
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section className="card col" style={{ padding: 16, gap: 12 }}>
      <h2 className="kicker" style={{ margin: 0 }}>{i.t('prof.account')}</h2>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <a className="btn btn-ghost btn-sm" href="#privacy">{i.t('prof.privacy')}</a>
        <a className="btn btn-ghost btn-sm" href="#terms">{i.t('prof.terms')}</a>
      </div>
      {!confirming ? (
        <button className="btn btn-danger btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setConfirming(true)}>{i.t('prof.delete')}</button>
      ) : (
        <form className="col" style={{ gap: 10, borderTop: '1px solid var(--border)', paddingTop: 12 }} onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const r = await account.deleteAccount();
          setBusy(false);
          if (!r.ok) setError(errorText(r.error, i.lang));
        }}>
          <p style={{ margin: 0, fontSize: 14 }}>
            {ar
              ? 'ده هيمسح ملفك وأفراد عيلتك وأوراقك وكشوفاتك السابقة، ويلغي كشوفاتك الجاية. مينفعش ترجع فيه. اكتب '
              : 'This deletes your profile, family members, papers and visit history, and cancels your upcoming visits. It can’t be undone. Type '}
            <strong dir="ltr">DELETE</strong>{ar ? ' للتأكيد.' : ' to confirm.'}
          </p>
          <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="DELETE" autoCapitalize="characters" dir="ltr" />
          {error && <p role="alert" style={{ margin: 0, color: 'var(--coral-text)', fontSize: 13.5 }}>{error}</p>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-ghost" type="button" onClick={() => { setConfirming(false); setTyped(''); }}>{ar ? 'خلّي حسابي' : 'Keep my account'}</button>
            <button className="btn btn-coral" type="submit" disabled={typed.trim() !== 'DELETE' || busy}>{busy ? '…' : ar ? 'امسح نهائياً' : 'Delete forever'}</button>
          </div>
        </form>
      )}
    </section>
  );
};

// re-export for the studio
export { latestEntry };
