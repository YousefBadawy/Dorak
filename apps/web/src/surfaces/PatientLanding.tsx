import { useEffect, useMemo, useState } from 'react';
import { defaultSettings, rangesFor, SPECIALTIES, specialtyOf, type SpecialtyId } from '@dorak/core';
import { api, type Booking, type PublicClinic } from '../lib/api';
import { errorText, type AssistantApi } from '../lib/hooks';
import { useT, type I18n } from '../lib/i18n';
import { Avatar, Icon, Logo, type IconName } from '../lib/ui';
import { roomText, specText } from '../lib/labels';
import { Assistant, AskCard } from '../ui/Assistant';
import { DoctorCardLive } from '../ui/DoctorCardLive';
import { Skyline, SpecialtyRow } from '../ui/DorakArt';

/**
 * The patient's first screen: find a doctor. Laid out like a departures board: one row per
 * doctor, and on the trailing edge the thing that matters right now (today's live wait, or the
 * next time they see patients). A visit in progress sits on top as its own board.
 */

const ACTIVE = ['booked', 'coming', 'here_claimed', 'checked_in', 'with_doctor'];

const iconFor = (specialty: string): IconName => specialtyOf(specialty).icon as IconName;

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
  let s: string = TEXT[i.lang === 'ar' ? 'ar' : 'en'][k];
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, String(b));
  return s;
};

/** The next range a visit could still be booked in today, from the schedule alone. */
const nextRangeToday = (c: PublicClinic, now: number) => {
  const cfg = { sessions: c.sessions, rangeMinutes: c.rangeMinutes, settings: defaultSettings(c.timeZone) };
  return rangesFor(cfg, c.currentDay).find((r) => r.end > now);
};
const openToday = (c: PublicClinic, now: number) => (c.live ? !!c.live.next : !!nextRangeToday(c, now));

export const dayLabel = (day: string, today: string, i: I18n) => {
  const d = new Date(`${day}T12:00:00Z`);
  const diff = Math.round((d.getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86_400_000);
  if (diff === 0) return i.lang === 'ar' ? 'النهارده' : 'Today';
  if (diff === 1) return i.lang === 'ar' ? 'بكره' : 'Tomorrow';
  return d.toLocaleDateString(i.lang === 'ar' ? 'ar-EG' : 'en-US', { weekday: 'short', timeZone: 'UTC' });
};

/** `source` is where the clinics and the patient's bookings come from: the API, or the demo clinics in the offline demo. */
export const PatientLanding = ({ name, onPick, onSwitch, source = api, assistant, startSpec }: {
  name: string; onPick: (id: string, tab?: 'visit' | 'book', rangeId?: string, day?: string) => void; onSwitch?: () => void; source?: Pick<typeof api, 'clinics' | 'bookings'>;
  assistant: AssistantApi;
  /** Open on doctors of this kind (the health assistant's suggestion). */
  startSpec?: SpecialtyId;
}) => {
  const i = useT();
  const tx = useTx(i);
  const [clinics, setClinics] = useState<PublicClinic[] | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [q, setQ] = useState('');
  const [spec, setSpec] = useState<string | null>(startSpec ?? null);
  const [today, setToday] = useState(!startSpec);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const load = () => {
      source.clinics().then((r) => { setClinics(r.clinics); setError(''); setNow(Date.now()); }, () => setError('network'));
    };
    load();
    source.bookings().then((r) => setBookings(r.bookings), () => {});
    // Live waits move; refresh them while the screen is open.
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [attempt, source]);

  const byId = useMemo(() => new Map((clinics ?? []).map((c) => [c.id, c])), [clinics]);
  const active = bookings.find((b) => { const c = byId.get(b.clinicId); return ACTIVE.includes(b.status) && !!c && b.day >= c.currentDay; }); // not one left open on a past day
  const activeClinic = active && byId.get(active.clinicId);
  const again = [...new Set(bookings.filter((b) => b.status === 'done').map((b) => b.clinicId))]
    .map((id) => byId.get(id)).filter((c): c is PublicClinic => !!c).slice(0, 6);
  const present = new Set((clinics ?? []).map((c) => specialtyOf(c.doctor.specialty).id));
  const specialties = SPECIALTIES.filter((sp) => present.has(sp.id));

  // the skyline: each lit building is a doctor seeing patients today, its pin the live wait from the queue
  const sky = (clinics ?? []).filter((c) => c.live).sort((a, b) => (a.live!.waitMin) - (b.live!.waitMin)).slice(0, 6).map((c) => ({
    id: c.id, name: c.doctor.name, full: !c.live!.next, dim: !!spec && specialtyOf(c.doctor.specialty).id !== spec,
    label: !c.live!.next ? i.t('art.full') : c.live!.opensAt ? i.clock(c.live!.opensAt, c.timeZone) : i.t('art.wait', { n: c.live!.waitMin }),
  }));
  const countOf = (n: number) => (n === 1 ? tx('count1') : tx('count', { n }));
  const specItems = [{ id: 'all', name: i.t('art.all'), sub: countOf((clinics ?? []).length) },
    ...specialties.map((sp) => ({ id: sp.id, name: i.lang === 'ar' ? sp.ar : sp.en, sub: countOf((clinics ?? []).filter((c) => specialtyOf(c.doctor.specialty).id === sp.id).length) }))];
  const needle = q.trim().toLowerCase();
  const matches = (clinics ?? []).filter((c) =>
    (!spec || specialtyOf(c.doctor.specialty).id === spec) &&
    (!needle || [c.name, c.area, c.doctor.name, c.doctor.specialty, specialtyOf(c.doctor.specialty).en, specialtyOf(c.doctor.specialty).ar].some((s) => s.toLowerCase().includes(needle))));
  const shown = matches
    .filter((c) => !today || openToday(c, now))
    .sort((a, b) => (a.live?.waitMin ?? 999) - (b.live?.waitMin ?? 999));
  const hiddenByDay = matches.length - shown.length;
  const h = new Date().getHours();
  const hello = i.t(h < 12 ? 'hello.morning' : h < 17 ? 'hello.afternoon' : 'hello.evening');

  return (
    <div className="dk lt ap fx" dir={i.dir} lang={i.lang} style={{ minHeight: '100vh', paddingBottom: 'var(--sab)' }}>
      <div className="lt-hero" style={{ paddingTop: 'var(--sat)' }}>
      <div className="col" style={{ maxWidth: 560, margin: '0 auto', padding: '16px 16px 6px', gap: 22 }}>
        <header className="row" style={{ justifyContent: 'space-between', minHeight: 48 }}>
          <Logo />
          <div className="row" style={{ gap: 8 }}>
            {onSwitch && <button className="dk-langbtn" onClick={onSwitch}>{i.t('common.switch')}</button>}
          </div>
        </header>

        {sky.length > 0 && <div className="art-hero"><Skyline docs={sky} onPick={(id) => onPick(id)} height={260} /></div>}

        <section className="col" style={{ gap: 14 }}>
          <div>
            <div className="kicker" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 14, fontFamily: 'inherit' }}>{hello}{i.lang === 'ar' ? '، ' : ', '}{name.split(' ')[0]}</div>
            <h1 className="ap-title" style={{ marginTop: 4 }}>{tx('title')}</h1>
          </div>
          <div className="row lt-ink" style={{ gap: 0, border: 'none', boxShadow: 'none', background: 'rgba(118,118,128,0.12)', borderRadius: 14, paddingInlineStart: 12, minHeight: 50 }}>
            <Icon name="search" size={20} color="var(--muted)" />
            <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('search')} placeholder={tx('search')} dir="auto"
              style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', outline: 'none', color: 'var(--text)', fontSize: 16, fontWeight: 600, padding: '0 10px', minHeight: 52 }} />
            {q && <button aria-label={tx('clear')} onClick={() => setQ('')} style={{ border: 'none', background: 'none', color: 'var(--text)', width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="x" size={18} /></button>}
          </div>
          <AskCard onOpen={() => setAsking(true)} />
        </section>
      </div>
      </div>
      <main className="col lt-sheet" style={{ maxWidth: 560, margin: '0 auto', padding: '20px 16px 40px', gap: 22 }}>
        <section className="col" style={{ gap: 14 }}>
          <div className="seg" role="group" style={{ flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none', padding: '2px 0 8px' }}>
            <button aria-pressed={today} onClick={() => setToday(true)}><Icon name="clock" size={16} /> {tx('today')}</button>
            <button aria-pressed={!today} onClick={() => setToday(false)}>{tx('any')}</button>
          </div>
          {specialties.length > 0 && <SpecialtyRow items={specItems} value={spec ?? 'all'} onChange={(id) => setSpec(id === 'all' ? null : id)} label={tx('findCare')} />}
        </section>

        {active && activeClinic && (
          <button className="board rise" onClick={() => onPick(active.clinicId, 'visit')} style={{ textAlign: 'start', padding: 0, color: 'var(--text)', borderColor: 'var(--mint)' }}>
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
              {shown.map((c) => (
                <DoctorCardLive key={c.id} initials={initialsOf(c.doctor.name)} photo={c.doctor.photo} name={c.doctor.name} specialty={specText(c.doctor.specialty, i)}
                  area={c.area} rating={c.doctor.rating} reviews={c.doctor.reviews} fee={c.doctor.fee} status={c.live?.doctorStatus ?? null}
                  preview={c.preview ? { ...c.preview, room: roomText(c.preview.room, i) } : null} at={now} tz={c.timeZone}
                  dayText={c.preview && c.preview.day !== c.currentDay ? dayLabel(c.preview.day, c.currentDay, i) : null}
                  onOpen={() => onPick(c.id)} onBook={(rangeId) => onPick(c.id, 'book', rangeId ?? undefined, c.preview?.day)} />
              ))}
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
      <Assistant open={asking} onClose={() => setAsking(false)} api={assistant} action={(id) => {
        const sp = specialties.find((x) => x.id === id);
        // a kind of doctor nobody here has yet: show everyone
        return { label: sp ? i.t('as.seeDoctors', { spec: i.lang === 'ar' ? sp.ar : sp.en }) : i.t('as.seeAll'), run: () => { setSpec(sp ? id : null); setToday(false); setQ(''); } };
      }} />
    </div>
  );
};

/** A specialist card: who and what, then frosted tiles for the fee, the rating and the wait right now. */
const initialsOf = (name: string) => name.replace(/^Dr\.?\s+/, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

