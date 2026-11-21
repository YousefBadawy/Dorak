import { useEffect, useMemo, useState } from 'react';
import { defaultSettings, fmtClock, fmtRange, rangesFor } from '@dorak/core';
import { api, type Booking, type Me, type PublicClinic } from '../lib/api';
import { errorText } from '../lib/hooks';
import { Icon, Logo, type IconName } from '../lib/ui';

/**
 * The patient's first screen, styled as a queue ticket (دورك = "your turn"): one big search,
 * specialty chips, a yellow ticket for a visit in progress, and every doctor as a ticket whose stub
 * shows today's live wait, the way a ride app shows the pickup time next to each option.
 * Styles: the .pl-* block in styles.css.
 */

const ACTIVE = ['booked', 'coming', 'here_claimed', 'checked_in', 'with_doctor'];

const SPECIALTY_ICON: [RegExp, IconName][] = [
  [/cardi|heart|قلب/i, 'heart'],
  [/pedia|child|أطفال/i, 'family'],
  [/derm|skin|جلدية/i, 'sparkle'],
  [/ortho|bone|عظام/i, 'bone'],
  [/ophth|eye|عيون/i, 'eye'],
  [/lab|path|تحاليل/i, 'flask'],
  [/dent|أسنان/i, 'shield'],
];
const iconFor = (specialty: string): IconName => SPECIALTY_ICON.find(([re]) => re.test(specialty))?.[1] ?? 'stetho';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

const monogram = (name: string) =>
  name.replace(/^Dr\.?\s+/, '').split(/\s+/).map((w) => w[0] ?? '').slice(0, 2).join('').toUpperCase() || '·';

/** The next range a visit could still be booked in today, from the schedule alone. */
const nextRangeToday = (c: PublicClinic, now: number) => {
  const cfg = { sessions: c.sessions, rangeMinutes: c.rangeMinutes, settings: defaultSettings(c.timeZone) };
  return rangesFor(cfg, c.currentDay).find((r) => r.end > now);
};
const openToday = (c: PublicClinic, now: number) => (c.live ? !!c.live.next : !!nextRangeToday(c, now));

const dayLabel = (day: string, today: string) => {
  if (day === today) return 'Today';
  const d = new Date(`${day}T12:00:00Z`);
  const t = new Date(`${today}T12:00:00Z`);
  if ((d.getTime() - t.getTime()) / 86_400_000 === 1) return 'Tomorrow';
  return d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
};

export const PatientLanding = ({ me, onPick, onSwitch }: { me: Me; onPick: (id: string) => void; onSwitch?: () => void }) => {
  const [clinics, setClinics] = useState<PublicClinic[] | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [q, setQ] = useState('');
  const [today, setToday] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const load = () => {
      api.clinics().then((r) => { setClinics(r.clinics); setError(''); setNow(Date.now()); }, () => setError(errorText('network')));
    };
    load();
    api.bookings().then((r) => setBookings(r.bookings), () => {});
    // Live waits move; refresh them while the screen is open.
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);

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
  const first = me.user.name.split(' ')[0] || 'there';

  return (
    <div className="pl">
      <main className="pl-main">
        <header className="row" style={{ justifyContent: 'space-between' }}>
          <Logo />
          <div className="row" style={{ gap: 8 }}>
            {onSwitch && <button className="pl-chip" style={{ height: 40 }} onClick={onSwitch}>Switch</button>}
            <span className="pl-mono" style={{ width: 44, height: 44, fontSize: 15, borderRadius: 14 }} aria-label={me.user.name}>{monogram(me.user.name || 'You')}</span>
          </div>
        </header>

        <section className="col" style={{ gap: 16 }}>
          <h1 className="pl-h1">{greeting()}, {first}.<br />Who are we <em>seeing</em> today?</h1>
          <div className="pl-search">
            <Icon name="search" size={22} />
            <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search doctors" placeholder="Doctor or specialty" />
            {q && (
              <button aria-label="Clear search" onClick={() => setQ('')} style={{ border: 'none', background: 'none', color: '#fff', padding: 8, display: 'flex' }}>
                <Icon name="x" size={18} />
              </button>
            )}
            <button className="pl-when" onClick={() => setToday((t) => !t)} aria-pressed={today}>
              <Icon name="clock" size={17} />{today ? 'Today' : 'Any day'}<Icon name="down" size={14} stroke={3} />
            </button>
          </div>
          {specialties.length > 0 && (
            <div className="pl-chips" role="group" aria-label="Specialties">
              {specialties.map((sp) => {
                const on = needle === sp.toLowerCase();
                return (
                  <button key={sp} className="pl-chip" aria-pressed={on} onClick={() => setQ(on ? '' : sp)}>
                    <Icon name={iconFor(sp)} size={18} stroke={2.4} />{sp}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {active && activeClinic && (
          <button onClick={() => onPick(active.clinicId)} className="pl-ticket pl-live pl-press rise" aria-label="Track your visit">
            <span className="pl-ticket-body" style={{ display: 'block' }}>
              <span className="pl-kicker row" style={{ gap: 8 }}><span className="pl-dot" />Your visit is live</span>
              <strong className="pl-h2" style={{ display: 'block', marginTop: 6 }}>{activeClinic.doctor.name}</strong>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--pl-sun-ink)' }}>
                {active.name.split(' ')[0]} · {dayLabel(active.day, activeClinic.currentDay)}
                {active.rangeStart ? ` · from ${fmtClock(active.rangeStart, activeClinic.timeZone)}` : ''}
              </span>
              <span className="row" style={{ gap: 6, marginTop: 10, fontWeight: 800, fontSize: 14 }}>Track my turn <Icon name="right" size={16} stroke={2.6} /></span>
            </span>
            <span className="pl-ticket-stub">
              <span className="pl-kicker" style={{ fontSize: 10, opacity: 0.8 }}>Your no.</span>
              <span className="pl-big" style={{ fontSize: 44 }}>{active.token}</span>
            </span>
          </button>
        )}

        {again.length > 0 && (
          <section className="col" style={{ gap: 12 }}>
            <h2 className="pl-h2">Book again</h2>
            <div className="pl-chips">
              {again.map((c) => (
                <button key={c.id} className="pl-chip" style={{ height: 54, paddingLeft: 6 }} onClick={() => onPick(c.id)}>
                  <span className="pl-mono" style={{ width: 38, height: 38, fontSize: 13, borderRadius: 999 }}>{monogram(c.doctor.name)}</span>
                  {c.doctor.name}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="col" style={{ gap: 14 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2 className="pl-h2">{today ? 'Seeing patients today' : 'All doctors'}</h2>
            {clinics && <span className="pl-kicker pl-mute">{shown.length} {shown.length === 1 ? 'doctor' : 'doctors'}</span>}
          </div>
          {error && <p style={{ color: 'var(--coral-ink)', margin: 0, fontWeight: 700 }}>{error}</p>}
          {clinics === null && !error && [0, 1].map((i) => <div key={i} className="pl-skeleton" />)}
          {shown.map((c) => <DoctorTicket key={c.id} c={c} now={now} onPick={() => onPick(c.id)} />)}
          {clinics && !shown.length && (
            <div className="col" style={{ alignItems: 'flex-start', padding: '6px 2px', gap: 10 }}>
              <strong style={{ fontSize: 16 }}>{needle ? 'No doctor matches that.' : 'No doctor is seeing patients today.'}</strong>
              {hiddenByDay > 0 && <button className="pl-chip pl-press" onClick={() => setToday(false)}>Show other days ({hiddenByDay})</button>}
            </div>
          )}
        </section>

        <section className="pl-how" aria-label="How dorak works">
          <div className="pl-kicker" style={{ color: 'var(--pl-sun)' }}>How it works</div>
          <h2 className="pl-h2" style={{ fontSize: 26, margin: '6px 0 12px', lineHeight: 1.05 }}>Wait at home.<br />Come in on your turn.</h2>
          <div style={{ paddingBottom: 70 }}>
            {[
              ['01', 'Pick a time range, not an exact minute.'],
              ['02', 'Watch the line move from your phone.'],
              ['03', 'We message you 30 minutes before you’re up.'],
            ].map(([n, t]) => (
              <div key={n} className="pl-step"><b>{n}</b><span style={{ fontWeight: 600 }}>{t}</span></div>
            ))}
          </div>
          <span className="pl-how-ar" aria-hidden="true" dir="rtl">دورك</span>
        </section>
      </main>
    </div>
  );
};

/** One doctor as a ticket. The stub carries what matters right now: the live wait, or the next time. */
const DoctorTicket = ({ c, now, onPick }: { c: PublicClinic; now: number; onPick: () => void }) => {
  const live = c.live;
  const next = live?.next ?? null;
  const schedule = live ? undefined : nextRangeToday(c, now);
  const laterDay = c.openDays.find((d) => d !== c.currentDay);
  const noLine = !!live && !!next && live.inLine === 0 && live.doctorStatus === 'in';

  let big: string;
  let unit: string;
  let hot = false;
  if (live && next) {
    hot = true;
    big = noLine ? 'Now' : String(Math.max(5, live.waitMin));
    unit = noLine ? 'no line' : 'min wait';
  } else if (schedule) {
    const clock = fmtClock(Math.max(schedule.start, now), c.timeZone);
    big = clock.replace(/\s?(AM|PM)$/, '');
    unit = `${clock.endsWith('PM') ? 'pm' : 'am'} · opens`;
  } else {
    big = laterDay ? dayLabel(laterDay, c.currentDay) : '—';
    unit = laterDay ? 'next open' : 'no hours';
  }
  const range = next ?? schedule;
  const status = live?.doctorStatus === 'in' ? { wait: false, text: 'Doctor is in' }
    : live?.doctorStatus === 'late' ? { wait: true, text: `Running ${live.lateMin} min late` }
      : range ? { wait: true, text: `Visits ${fmtRange({ id: '', label: '', ...range }, c.timeZone)}` } : null;

  return (
    <button onClick={onPick} className="pl-ticket pl-press" aria-label={`${c.doctor.name}, ${c.doctor.specialty}`}>
      <span className="pl-ticket-body">
        <span className="pl-mono">{monogram(c.doctor.name)}</span>
        <span className="grow">
          <strong className="ellipsis" style={{ display: 'block', fontFamily: 'var(--display)', fontWeight: 800, fontSize: 17, letterSpacing: '-0.02em' }}>{c.doctor.name}</strong>
          <span className="pl-mute ellipsis" style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>{c.doctor.specialty} · {c.area}</span>
          {status && (
            <span className="row" style={{ gap: 7, marginTop: 6, fontSize: 12.5, fontWeight: 700 }}>
              <span className={`pl-dot${status.wait ? ' wait' : ''}`} /><span className="ellipsis">{status.text}</span>
            </span>
          )}
          <span className="row pl-mute" style={{ gap: 10, marginTop: 4, fontSize: 12.5, fontWeight: 700 }}>
            {c.doctor.rating > 0 && <span className="num">★ {c.doctor.rating}</span>}
            <span className="num">{c.doctor.fee} EGP</span>
          </span>
        </span>
      </span>
      <span className={`pl-ticket-stub${hot ? ' sun' : ''}`}>
        <span className="pl-big" style={big.length > 4 ? { fontSize: 26 } : undefined}>{big}</span>
        <span className="pl-kicker" style={{ fontSize: 10, marginTop: 6 }}>{unit}</span>
      </span>
    </button>
  );
};
