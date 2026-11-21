import { useEffect, useMemo, useState } from 'react';
import { defaultSettings, fmtClock, fmtRange, rangesFor } from '@dorak/core';
import { api, type Booking, type Me, type PublicClinic } from '../lib/api';
import { errorText } from '../lib/hooks';
import { Avatar, Icon, Logo, type IconName } from '../lib/ui';

/**
 * The patient's first screen: one big "which doctor?" search, shortcuts by specialty, a banner for
 * a visit in progress, and every doctor with tonight's live wait on the right (the way a ride app
 * shows the pickup time next to each option).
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

/** The next range a visit could still be booked in today, from the schedule alone. */
const nextRangeToday = (c: PublicClinic, now: number) => {
  const cfg = { sessions: c.sessions, rangeMinutes: c.rangeMinutes, settings: defaultSettings(c.timeZone) };
  return rangesFor(cfg, c.currentDay).find((r) => r.end > now);
};
const openTonight = (c: PublicClinic, now: number) => (c.live ? !!c.live.next : !!nextRangeToday(c, now));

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
  const [tonight, setTonight] = useState(true);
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
  const again = [...new Set(bookings.filter((b) => b.status === 'done').map((b) => b.clinicId))]
    .map((id) => byId.get(id)).filter((c): c is PublicClinic => !!c).slice(0, 6);
  const specialties = [...new Set((clinics ?? []).map((c) => c.doctor.specialty))].slice(0, 4);

  const needle = q.trim().toLowerCase();
  const matches = (clinics ?? []).filter((c) =>
    !needle || [c.name, c.area, c.doctor.name, c.doctor.specialty].some((s) => s.toLowerCase().includes(needle)));
  const shown = matches
    .filter((c) => !tonight || openTonight(c, now))
    .sort((a, b) => (a.live?.waitMin ?? 999) - (b.live?.waitMin ?? 999));
  const hiddenByTonight = matches.length - shown.length;
  const first = me.user.name.split(' ')[0] || 'there';

  return (
    <div style={{ minHeight: '100vh', background: '#fff', paddingTop: 'var(--sat)', paddingBottom: 'var(--sab)' }}>
      <main className="col" style={{ maxWidth: 560, margin: '0 auto', padding: '22px 16px 32px', gap: 22 }}>
        <header className="row" style={{ justifyContent: 'space-between' }}>
          <Logo />
          <div className="row" style={{ gap: 8 }}>
            {onSwitch && <button className="btn btn-ghost btn-sm" onClick={onSwitch}>Switch</button>}
            <Avatar name={me.user.name || 'You'} size={38} tone="ink" />
          </div>
        </header>

        <section className="col" style={{ gap: 14 }}>
          <h1 className="display" style={{ margin: 0, fontSize: 28, fontWeight: 800, lineHeight: 1.1 }}>
            {greeting()}, {first}.<br /><span className="muted" style={{ fontWeight: 700 }}>Who do you need to see?</span>
          </h1>
          <div className="row" style={{ gap: 0, background: '#eef1f5', borderRadius: 999, padding: 6, paddingLeft: 18, minHeight: 60 }}>
            <Icon name="search" size={22} />
            <input
              value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search doctors"
              placeholder="Doctor or specialty"
              style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', outline: 'none', fontSize: 17, fontWeight: 600, padding: '0 12px' }}
            />
            {q && <button aria-label="Clear search" onClick={() => setQ('')} style={{ border: 'none', background: 'none', padding: 8, display: 'flex' }}><Icon name="x" size={18} /></button>}
            <button onClick={() => setTonight((t) => !t)} aria-pressed={tonight}
              className="row" style={{ gap: 6, border: 'none', borderRadius: 999, background: '#fff', padding: '10px 14px', fontWeight: 700, fontSize: 13.5, boxShadow: 'var(--shadow-1)' }}>
              <Icon name="clock" size={16} />{tonight ? 'Today' : 'Any day'}<Icon name="down" size={14} />
            </button>
          </div>
        </section>

        {active && (
          <button onClick={() => onPick(active.clinicId)} className="rise"
            style={{ textAlign: 'left', border: 'none', borderRadius: 22, padding: 16, background: 'var(--ink)', color: '#fff', display: 'flex', alignItems: 'center', gap: 14, boxShadow: 'var(--shadow-2)' }}>
            <span style={{ width: 48, height: 48, borderRadius: 16, background: 'var(--mint)', color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <span className="display num" style={{ fontWeight: 800, fontSize: 17 }}>#{active.token}</span>
            </span>
            <span className="grow">
              <span className="row" style={{ gap: 7, fontSize: 11.5, fontWeight: 800, letterSpacing: '0.08em', color: 'var(--mint)' }}><span className="live-dot" />VISIT IN PROGRESS</span>
              <strong className="display" style={{ display: 'block', fontSize: 16, marginTop: 3 }}>{byId.get(active.clinicId)?.doctor.name}</strong>
              <span style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.75)' }}>
                {active.name.split(' ')[0]} · {dayLabel(active.day, byId.get(active.clinicId)?.currentDay ?? active.day)}
                {active.rangeStart ? ` · from ${fmtClock(active.rangeStart, byId.get(active.clinicId)?.timeZone)}` : ''}
              </span>
            </span>
            <span className="pill" style={{ background: 'var(--mint)', color: 'var(--ink)' }}>Track<Icon name="right" size={14} /></span>
          </button>
        )}

        {specialties.length > 0 && (
          <section className="col" style={{ gap: 10 }}>
            <h2 className="display" style={{ margin: 0, fontSize: 18 }}>Suggestions</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 8 }}>
              {specialties.map((sp) => {
                const on = q.trim().toLowerCase() === sp.toLowerCase();
                return (
                  <button key={sp} onClick={() => setQ(on ? '' : sp)} aria-pressed={on}
                    style={{ border: on ? '2px solid var(--ink)' : '2px solid transparent', borderRadius: 18, background: on ? 'var(--mint-soft)' : '#eef1f5', padding: '14px 6px 10px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                    <Icon name={iconFor(sp)} size={26} color={on ? 'var(--mint-ink)' : 'var(--ink)'} />
                    <span className="ellipsis" style={{ fontSize: 12, fontWeight: 700, maxWidth: '100%' }}>{sp}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {again.length > 0 && (
          <section className="col" style={{ gap: 10 }}>
            <h2 className="display" style={{ margin: 0, fontSize: 18 }}>Book again</h2>
            <div className="row" style={{ gap: 10, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none' }}>
              {again.map((c) => (
                <button key={c.id} onClick={() => onPick(c.id)} className="row"
                  style={{ gap: 10, flexShrink: 0, border: '1px solid var(--line)', background: '#fff', borderRadius: 999, padding: '6px 16px 6px 6px' }}>
                  <Avatar name={c.doctor.name} size={36} tone="soft" />
                  <span style={{ textAlign: 'left' }}>
                    <strong style={{ display: 'block', fontSize: 13.5 }}>{c.doctor.name}</strong>
                    <span className="muted" style={{ fontSize: 11.5 }}>{c.doctor.specialty}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="col" style={{ gap: 4 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 className="display" style={{ margin: 0, fontSize: 18 }}>{tonight ? 'Seeing patients today' : 'All doctors'}</h2>
            {clinics && <span className="muted num" style={{ fontSize: 12.5, fontWeight: 700 }}>{shown.length}</span>}
          </div>
          {error && <p style={{ color: 'var(--coral-ink)' }}>{error}</p>}
          {clinics === null && !error && [0, 1, 2].map((i) => <div key={i} style={{ height: 76, borderRadius: 18, background: '#f2f4f7', marginTop: 8 }} />)}
          {shown.map((c) => <DoctorRow key={c.id} c={c} now={now} onPick={() => onPick(c.id)} />)}
          {clinics && !shown.length && (
            <div className="col" style={{ alignItems: 'center', textAlign: 'center', padding: '26px 10px', gap: 8 }}>
              <span style={{ width: 56, height: 56, borderRadius: 18, background: '#eef1f5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="search" size={24} /></span>
              <strong>{needle ? 'No doctor matches that' : 'No doctor is seeing patients today'}</strong>
              {hiddenByTonight > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setTonight(false)}>Show other days ({hiddenByTonight})</button>}
            </div>
          )}
        </section>

        <section style={{ borderRadius: 24, padding: '20px 18px', background: 'var(--mint-soft)', display: 'flex', gap: 14, alignItems: 'center' }}>
          <div className="grow">
            <strong className="display" style={{ fontSize: 18, display: 'block' }}>Wait at home, not in the clinic</strong>
            <span style={{ fontSize: 13, color: 'var(--mint-ink)', fontWeight: 600 }}>Book a time range and watch the line live. We message you 30 minutes before your turn.</span>
          </div>
          <span style={{ width: 54, height: 54, borderRadius: 18, background: 'var(--mint)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Icon name="bell" size={26} color="var(--ink)" />
          </span>
        </section>
      </main>
    </div>
  );
};

/** One doctor, with what matters right now on the right: the live wait, or the next time. */
const DoctorRow = ({ c, now, onPick }: { c: PublicClinic; now: number; onPick: () => void }) => {
  const live = c.live;
  const next = live?.next ?? null;
  const schedule = live ? undefined : nextRangeToday(c, now);
  const laterDay = c.openDays.find((d) => d !== c.currentDay);

  let big: string;
  let small: string;
  if (live && next) {
    big = live.inLine === 0 && live.doctorStatus === 'in' ? 'Now' : `${Math.max(5, live.waitMin)} min`;
    small = live.inLine === 0 && live.doctorStatus === 'in' ? 'no line' : 'wait now';
  } else if (schedule) {
    big = fmtClock(Math.max(schedule.start, now), c.timeZone);
    small = 'next opening';
  } else {
    big = laterDay ? dayLabel(laterDay, c.currentDay) : '—';
    small = laterDay ? 'next day open' : 'no hours set';
  }
  const status = live?.doctorStatus === 'in' ? { dot: '', text: 'In clinic' }
    : live?.doctorStatus === 'late' ? { dot: ' amber', text: `Running ${live.lateMin} min late` }
      : next || schedule ? { dot: ' amber', text: `Next visits ${fmtRange({ id: '', label: '', ...(next ?? schedule!) }, c.timeZone)}` } : null;

  return (
    <button onClick={onPick} className="row"
      style={{ width: '100%', textAlign: 'left', gap: 12, border: 'none', borderBottom: '1px solid var(--line)', background: 'none', padding: '14px 2px' }}>
      <span style={{ position: 'relative' }}>
        <Avatar name={c.doctor.name} size={52} tone="ink" />
        <span style={{ position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 999, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--shadow-1)' }}>
          <Icon name={iconFor(c.doctor.specialty)} size={14} />
        </span>
      </span>
      <span className="grow">
        <strong className="display ellipsis" style={{ display: 'block', fontSize: 16 }}>{c.doctor.name}</strong>
        <span className="muted ellipsis" style={{ display: 'block', fontSize: 12.5 }}>{c.doctor.specialty} · {c.area}</span>
        <span className="row" style={{ gap: 6, marginTop: 4, fontSize: 12, fontWeight: 600 }}>
          {c.doctor.rating > 0 && <span className="num">★ {c.doctor.rating}</span>}
          {status && <><span className={`live-dot${status.dot}`} style={{ width: 7, height: 7 }} /><span className="muted ellipsis">{status.text}</span></>}
        </span>
      </span>
      <span style={{ textAlign: 'right', flexShrink: 0 }}>
        <span className="display num" style={{ display: 'block', fontSize: 18, fontWeight: 800 }}>{big}</span>
        <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>{small}</span>
        <span className="num" style={{ display: 'block', fontSize: 12, fontWeight: 700, marginTop: 2 }}>{c.doctor.fee} EGP</span>
      </span>
    </button>
  );
};
