import { useEffect, useMemo, useState } from 'react';
import { defaultSettings, rangesFor } from '@dorak/core';
import { api, type Booking, type Me, type PublicClinic } from '../lib/api';
import { errorText } from '../lib/hooks';
import { LangSwitch, useT, type I18n } from '../lib/i18n';
import { Avatar, Icon, Logo, type IconName } from '../lib/ui';

/**
 * The patient's first screen: find a doctor. Laid out like a departures board: one row per
 * doctor, and on the trailing edge the thing that matters right now (today's live wait, or the
 * next time they see patients). A visit in progress sits on top as its own board.
 */

const ACTIVE = ['booked', 'coming', 'here_claimed', 'checked_in', 'with_doctor'];

const SPECIALTY_ICON: [RegExp, IconName][] = [
  [/cardi|heart|قلب/i, 'heart'],
  [/pedia|child|أطفال/i, 'family'],
  [/derm|skin|جلدية/i, 'sparkle'],
  [/ortho|bone|عظام/i, 'bone'],
  [/ophth|eye|عيون/i, 'eye'],
  [/lab|path|تحاليل/i, 'flask'],
];
const iconFor = (specialty: string): IconName => SPECIALTY_ICON.find(([re]) => re.test(specialty))?.[1] ?? 'stetho';

const TEXT = {
  en: {
    title: 'Who do you need to see?', search: 'Doctor, specialty or area', today: 'Today', any: 'Any day',
    live: 'Your visit is live', track: 'Track my turn', listToday: 'Seeing patients today', listAll: 'All doctors',
    specialists: 'Our specialist doctors', perVisitFee: 'per visit', reviews: '{n} reviews', newDoc: 'New', findCare: 'Find care by specialty',
    again: 'Book again', perVisit: '~{n} min per visit', videoToo: 'Video visits', wait: 'min wait', noLine: 'no line', opens: 'next', nextDay: 'next open', noHours: 'no hours',
    in: 'Doctor is in', late: 'Running {n} min late', visits: 'Visits {r}', none: 'No doctor matches that.',
    noneToday: 'No doctor is seeing patients today.', otherDays: 'Show other days ({n})', clear: 'Clear search', count: '{n} doctors', count1: '1 doctor',
  },
  ar: {
    title: 'عايز تكشف عند مين؟', search: 'دكتور أو تخصص أو منطقة', today: 'النهارده', any: 'أي يوم',
    live: 'كشفك شغّال', track: 'تابع دورك', listToday: 'بيكشفوا النهارده', listAll: 'كل الدكاترة',
    specialists: 'دكاترتنا', perVisitFee: 'سعر الكشف', reviews: '{n} تقييم', newDoc: 'جديد', findCare: 'دوّر حسب التخصص',
    again: 'احجز تاني', perVisit: '~{n} دقيقة للكشف', videoToo: 'كشف أونلاين', wait: 'دقيقة انتظار', noLine: 'مفيش دور', opens: 'أقرب ميعاد', nextDay: 'أقرب يوم', noHours: 'مفيش مواعيد',
    in: 'الدكتور موجود', late: 'متأخر {n} دقيقة', visits: 'الكشف {r}', none: 'مفيش دكتور بالاسم ده.',
    noneToday: 'مفيش دكاترة بيكشفوا النهارده.', otherDays: 'اعرض باقي الأيام ({n})', clear: 'امسح البحث', count: '{n} دكتور', count1: 'دكتور واحد',
  },
} as const;
type Tx = (k: keyof typeof TEXT.en, vars?: Record<string, string | number>) => string;
const useTx = (i: I18n): Tx => (k, vars) => {
  let s: string = TEXT[i.lang][k];
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, String(b));
  return s;
};

/** The next range a visit could still be booked in today, from the schedule alone. */
const nextRangeToday = (c: PublicClinic, now: number) => {
  const cfg = { sessions: c.sessions, rangeMinutes: c.rangeMinutes, settings: defaultSettings(c.timeZone) };
  return rangesFor(cfg, c.currentDay).find((r) => r.end > now);
};
const openToday = (c: PublicClinic, now: number) => (c.live ? !!c.live.next : !!nextRangeToday(c, now));

const dayLabel = (day: string, today: string, i: I18n) => {
  const d = new Date(`${day}T12:00:00Z`);
  const diff = Math.round((d.getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86_400_000);
  if (diff === 0) return i.lang === 'ar' ? 'النهارده' : 'Today';
  if (diff === 1) return i.lang === 'ar' ? 'بكره' : 'Tomorrow';
  return d.toLocaleDateString(i.lang === 'ar' ? 'ar-EG' : 'en-US', { weekday: 'short', timeZone: 'UTC' });
};

export const PatientLanding = ({ me, onPick, onSwitch }: { me: Me; onPick: (id: string) => void; onSwitch?: () => void }) => {
  const i = useT();
  const tx = useTx(i);
  const [clinics, setClinics] = useState<PublicClinic[] | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [q, setQ] = useState('');
  const [today, setToday] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const load = () => {
      api.clinics().then((r) => { setClinics(r.clinics); setError(''); setNow(Date.now()); }, () => setError('network'));
    };
    load();
    api.bookings().then((r) => setBookings(r.bookings), () => {});
    // Live waits move; refresh them while the screen is open.
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [attempt]);

  const byId = useMemo(() => new Map((clinics ?? []).map((c) => [c.id, c])), [clinics]);
  const active = bookings.find((b) => ACTIVE.includes(b.status) && byId.has(b.clinicId));
  const activeClinic = active && byId.get(active.clinicId);
  const again = [...new Set(bookings.filter((b) => b.status === 'done').map((b) => b.clinicId))]
    .map((id) => byId.get(id)).filter((c): c is PublicClinic => !!c).slice(0, 6);
  const specialties = [...new Set((clinics ?? []).map((c) => c.doctor.specialty).filter(Boolean))].slice(0, 8);

  const needle = q.trim().toLowerCase();
  const matches = (clinics ?? []).filter((c) =>
    !needle || [c.name, c.area, c.doctor.name, c.doctor.specialty].some((s) => s.toLowerCase().includes(needle)));
  const shown = matches
    .filter((c) => !today || openToday(c, now))
    .sort((a, b) => (a.live?.waitMin ?? 999) - (b.live?.waitMin ?? 999));
  const hiddenByDay = matches.length - shown.length;
  const h = new Date().getHours();
  const hello = i.t(h < 12 ? 'hello.morning' : h < 17 ? 'hello.afternoon' : 'hello.evening');

  return (
    <div className="dk lt ap" dir={i.dir} lang={i.lang} style={{ minHeight: '100vh', paddingBottom: 'var(--sab)' }}>
      <div className="lt-hero" style={{ paddingTop: 'var(--sat)' }}>
      <div className="col" style={{ maxWidth: 560, margin: '0 auto', padding: '16px 16px 6px', gap: 22 }}>
        <header className="row" style={{ justifyContent: 'space-between', minHeight: 48 }}>
          <Logo />
          <div className="row" style={{ gap: 8 }}>
            {onSwitch && <button className="dk-langbtn" onClick={onSwitch}>{i.t('common.switch')}</button>}
            <LangSwitch />
          </div>
        </header>

        <section className="col" style={{ gap: 14 }}>
          <div>
            <div className="kicker" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 14, fontFamily: 'inherit' }}>{hello}{i.lang === 'ar' ? '، ' : ', '}{me.user.name.split(' ')[0]}</div>
            <h1 className="ap-title" style={{ marginTop: 4 }}>{tx('title')}</h1>
          </div>
          <div className="row lt-ink" style={{ gap: 0, border: 'none', boxShadow: 'none', background: 'rgba(118,118,128,0.12)', borderRadius: 14, paddingInlineStart: 12, minHeight: 50 }}>
            <Icon name="search" size={20} color="var(--muted)" />
            <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('search')} placeholder={tx('search')} dir="auto"
              style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', outline: 'none', color: 'var(--text)', fontSize: 16, fontWeight: 600, padding: '0 10px', minHeight: 52 }} />
            {q && <button aria-label={tx('clear')} onClick={() => setQ('')} style={{ border: 'none', background: 'none', color: 'var(--text)', width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="x" size={18} /></button>}
          </div>
        </section>
      </div>
      </div>
      <main className="col lt-sheet" style={{ maxWidth: 560, margin: '0 auto', padding: '20px 16px 40px', gap: 22 }}>
        <section className="col" style={{ gap: 14 }}>
          <div className="seg" role="group" style={{ flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none', padding: '2px 0 8px' }}>
            <button aria-pressed={today} onClick={() => setToday(true)}><Icon name="clock" size={16} /> {tx('today')}</button>
            <button aria-pressed={!today} onClick={() => setToday(false)}>{tx('any')}</button>
            {specialties.map((sp) => {
              const on = needle === sp.toLowerCase();
              return (
                <button key={sp} aria-pressed={on} onClick={() => setQ(on ? '' : sp)}>
                  <span className="row" style={{ gap: 6 }}><Icon name={iconFor(sp)} size={16} />{sp}</span>
                </button>
              );
            })}
          </div>
        </section>

        {active && activeClinic && (
          <button className="board rise" onClick={() => onPick(active.clinicId)} style={{ textAlign: 'start', padding: 0, color: 'var(--text)', borderColor: 'var(--mint)' }}>
            <div className="board-head"><span className="live-dot" /><span className="grow">{tx('live')}</span><span className="num" style={{ color: 'var(--muted)' }}>{i.t('board.token')} {active.token}</span></div>
            <div style={{ padding: '14px 16px' }}>
              <strong className="display" style={{ fontSize: 20, display: 'block' }}>{activeClinic.doctor.name}</strong>
              <span style={{ fontSize: 13.5, color: 'var(--muted)' }}>
                {active.name.split(' ')[0]} · {dayLabel(active.day, activeClinic.currentDay, i)}
                {active.rangeStart ? <> · <time>{i.clock(active.rangeStart, activeClinic.timeZone)}</time></> : null}
              </span>
            </div>
            <div className="board-foot"><span className="grow">{tx('track')}</span><Icon name="right" size={18} /></div>
          </button>
        )}

        {again.length > 0 && (
          <section className="col" style={{ gap: 10 }}>
            <h2 className="kicker" style={{ margin: 0 }}>{tx('again')}</h2>
            <div className="row" style={{ gap: 8, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none' }}>
              {again.map((c) => (
                <button key={c.id} className="choice row" style={{ gap: 10, flexShrink: 0, borderRadius: 999, padding: '6px 16px 6px 6px', paddingInlineStart: 6 }} onClick={() => onPick(c.id)}>
                  <Avatar name={c.doctor.name} size={36} tone="mint" /><strong style={{ fontSize: 14 }}>{c.doctor.name}</strong>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="col" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 className="kicker" style={{ margin: 0 }}>{tx('specialists')}</h2>
            {clinics && <span className="kicker num">{shown.length === 1 ? tx('count1') : tx('count', { n: shown.length })}</span>}
          </div>
          {error && (
            <div className="state" style={{ padding: '28px 12px' }} role="alert">
              <span className="state-icon"><Icon name="alert" size={28} color="var(--amber)" /></span>
              <p>{errorText(error, i.lang)}</p>
              <button className="btn btn-primary" onClick={() => { setError(''); setClinics(null); setAttempt((a) => a + 1); }}>{i.t('err.retry')}</button>
            </div>
          )}
          {clinics === null && !error && [0, 1, 2].map((n) => <div key={n} className="skel" style={{ height: 88, borderRadius: 18 }} />)}
          {clinics && shown.length > 0 && (
            <div className="col" style={{ gap: 14 }}>
              {shown.map((c) => <DoctorCard key={c.id} c={c} now={now} tx={tx} onPick={() => onPick(c.id)} />)}
            </div>
          )}
          {clinics && !error && !shown.length && (
            <div className="state" style={{ padding: '28px 12px' }}>
              <span className="state-icon"><Icon name="search" size={28} /></span>
              <p>{needle ? tx('none') : tx('noneToday')}</p>
              {hiddenByDay > 0 && <button className="btn btn-ghost" onClick={() => setToday(false)}>{tx('otherDays', { n: hiddenByDay })}</button>}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

/** A specialist card: who and what, then frosted tiles for the fee, the rating and the wait right now. */
const DoctorCard = ({ c, now, tx, onPick }: { c: PublicClinic; now: number; tx: Tx; onPick: () => void }) => {
  const i = useT();
  const live = c.live;
  const next = live?.next ?? null;
  const schedule = live ? undefined : nextRangeToday(c, now);
  const laterDay = c.openDays.find((d) => d !== c.currentDay);
  const noLine = !!live && !!next && live.inLine === 0 && live.doctorStatus === 'in';

  let big: string;
  let small: string;
  let mint = false;
  if (live && next && live.waitMin <= 120) {
    mint = true;
    big = noLine ? i.t('common.now') : String(Math.max(5, live.waitMin));
    small = noLine ? tx('noLine') : tx('wait');
  } else if (live && next) {
    big = i.clock(Math.max(next.estTurn, now), c.timeZone);
    small = tx('opens');
  } else if (schedule) {
    big = i.clock(Math.max(schedule.start, now), c.timeZone);
    small = tx('opens');
  } else {
    big = laterDay ? dayLabel(laterDay, c.currentDay, i) : '–';
    small = laterDay ? tx('nextDay') : tx('noHours');
  }
  const range = next ?? schedule;
  const status = live?.doctorStatus === 'in' ? { dot: '', text: tx('in') }
    : live?.doctorStatus === 'late' ? { dot: ' coral', text: tx('late', { n: live.lateMin }) }
      : range ? { dot: ' amber', text: tx('visits', { r: i.range(range, c.timeZone) }) } : null;

  const initials = c.doctor.name.replace(/^Dr\.?\s+/, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <button onClick={onPick} className="doc-card tap" aria-label={`${c.doctor.name}, ${c.doctor.specialty}, ${big} ${small}`}>
      {c.doctor.photo
        ? <img className="doc-photo" src={c.doctor.photo} alt="" loading="lazy" />
        : <span className="doc-mono doc-illus" aria-hidden="true">
            <img src={`${import.meta.env.BASE_URL}doctors/doctor.svg`} alt="" loading="lazy" />
            <b className="doc-initials">{initials}</b>
          </span>}
      <span className="doc-pill"><span className="doc-dot" />{c.doctor.specialty}</span>
      <span className="doc-name" dir="auto">{c.doctor.name}</span>
      <span className="doc-cred" dir="auto">{[c.doctor.credentials, c.area].filter(Boolean).join(' · ')}</span>
      {status && <span className="doc-status"><span className={`live-dot${status.dot}`} style={{ width: 7, height: 7 }} />{status.text}</span>}
      <span className="doc-tiles">
        <span className="glass-tile">
          <span className="gt-ico"><Icon name="coins" size={16} /></span>
          <b className="num">{c.doctor.fee} <small>{i.t('common.egp')}</small></b>
          <span>{tx('perVisitFee')}</span>
        </span>
        <span className="glass-tile">
          <span className="gt-ico"><Icon name="star" size={16} /></span>
          <b className="num">{c.doctor.rating > 0 ? c.doctor.rating : tx('newDoc')}</b>
          <span>{c.doctor.reviews > 0 ? tx('reviews', { n: c.doctor.reviews }) : tx('videoToo')}</span>
        </span>
        <span className={`glass-tile${mint ? ' now' : ''}`}>
          <span className="gt-ico"><Icon name="timer" size={16} /></span>
          <b className="num" style={String(big).length > 6 ? { fontSize: 15.5 } : undefined}>{big}</b>
          <span>{small}</span>
        </span>
      </span>
    </button>
  );
};
