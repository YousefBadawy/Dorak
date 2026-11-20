import { useMemo, useState } from 'react';
import {
  availability, expectedFor, fmtClock, fmtRange, fmtWait, isActive, REASONS, startDelayMin, waitFor,
  type ClinicState, type Entry, type Profile, type Reason,
} from '@dorak/core';
import { useClinic, useCommand, useMe, useNow, errorText, type MeApi } from '../lib/hooks';
import { Avatar, Device, Ecg, Icon, Logo, ReasonChip, Toast, type IconName } from '../lib/ui';

type Tab = 'home' | 'book' | 'visit' | 'updates' | 'profile';

const latestEntry = (s: ClinicState, patientId: string): Entry | undefined =>
  Object.values(s.entries).filter((e) => e.patientId === patientId && e.status !== 'cancelled').sort((a, b) => b.token - a.token)[0];

export const PatientApp = ({ fullscreen = false, onChangeClinic }: { fullscreen?: boolean; onChangeClinic?: () => void }) => {
  const s = useClinic();
  const now = useNow(10_000);
  const { send, flash, setFlash } = useCommand();
  const meApi = useMe();
  const [tab, setTab] = useState<Tab>('home');
  if (!s) return <Device><div className="screen-scroll" /></Device>;
  const me = meApi.me;
  if (!me) return <Device><p style={{ padding: 40 }}>Profile not found.</p></Device>;
  const entry = latestEntry(s, me.id);
  /** Save a profile change and say how it went. */
  const saveProfile: Save = async (run, okText) => {
    const r = await run(meApi);
    if (!r.ok) setFlash({ text: errorText(r.error), tone: 'warn' });
    else if (okText) setFlash({ text: okText, tone: 'ok' });
    return r;
  };
  const active = entry && isActive(entry) ? entry : undefined;
  const unread = s.messages.filter((m) => m.phone === me.phone && m.direction === 'out' && m.at > now - 6 * 3_600_000).length;

  const screen = {
    home: <Home s={s} me={me} entry={active} now={now} go={setTab} onChangeClinic={onChangeClinic} />,
    book: <Book s={s} me={me} now={now} back={() => setTab('home')} onBooked={() => { setTab('visit'); setFlash({ text: 'Booked. We’ll message you before your turn.', tone: 'ok' }); }} send={send} />,
    visit: <Visit s={s} entry={entry} now={now} send={send} go={setTab} />,
    updates: <Updates s={s} me={me} entry={active} now={now} send={send} />,
    profile: <ProfileScreen me={me} save={saveProfile} account={meApi.account} />,
  }[tab];

  return (
    <div className={fullscreen ? 'fullscreen' : ''} style={fullscreen ? { height: '100vh' } : undefined}>
      <Device>
        <Toast flash={flash} />
        <div className="screen-scroll" key={tab}>{screen}</div>
        {tab !== 'book' && <TabBar tab={tab} go={setTab} live={!!active} unread={Math.min(unread, 9)} />}
      </Device>
    </div>
  );
};

// ---------------------------------------------------------------- tab bar

const TabBar = ({ tab, go, live, unread }: { tab: Tab; go: (t: Tab) => void; live: boolean; unread: number }) => {
  const items: [Tab, string, IconName][] = [['home', 'Home', 'home'], ['visit', 'My visit', 'pulse'], ['updates', 'Updates', 'bell'], ['profile', 'Profile', 'user']];
  return (
    <nav aria-label="Main" style={{ display: 'flex', justifyContent: 'space-around', padding: '10px 10px 24px', background: '#fff', borderTop: '1px solid var(--line)' }}>
      {items.map(([id, label, icon]) => {
        const on = tab === id;
        return (
          <button key={id} onClick={() => go(id)} aria-current={on ? 'page' : undefined}
            style={{ border: 'none', background: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, color: on ? 'var(--ink)' : 'var(--faint)', fontSize: 11, fontWeight: 700, position: 'relative', minWidth: 64, padding: '4px 0' }}>
            <span style={{ width: 46, height: 30, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: on ? 'var(--mint)' : 'transparent', transition: 'background 160ms' }}>
              <Icon name={icon} size={20} />
            </span>
            {label}
            {id === 'visit' && live && <span className="live-dot" style={{ position: 'absolute', top: 2, right: 14 }} />}
            {id === 'updates' && unread > 0 && (
              <span className="num" style={{ position: 'absolute', top: 0, right: 12, background: 'var(--coral)', color: '#fff', borderRadius: 999, fontSize: 10, minWidth: 17, height: 17, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{unread}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
};

// ---------------------------------------------------------------- home

const lineMinutes = (s: ClinicState, now: number) =>
  Math.round((startDelayMin(s, now) + s.order.reduce((m, id) => m + (s.entries[id]?.expectedMin ?? 0), 0)) * (1 + s.settings.bufferPct));

const Home = ({ s, me, entry, now, go, onChangeClinic }: { s: ClinicState; me: Profile; entry?: Entry; now: number; go: (t: Tab) => void; onChangeClinic?: () => void }) => {
  const w = entry ? waitFor(s, entry.id, now) : null;
  const wait = lineMinutes(s, now);
  return (
    <div className="col rise" style={{ padding: '54px 20px 24px', gap: 18 }}>
      <header className="row">
        <Avatar name={me.name} size={44} />
        <div className="grow">
          <div className="muted" style={{ fontSize: 13 }}>Good evening,</div>
          <div className="display" style={{ fontSize: 21, fontWeight: 800 }}>{me.name.split(' ')[0]}</div>
        </div>
        <button className="icon-btn" aria-label="Updates" onClick={() => go('updates')}><Icon name="bell" /></button>
      </header>

      {entry && w ? (
        <button onClick={() => go('visit')} className="rise" style={{ textAlign: 'left', border: 'none', borderRadius: 26, padding: '18px 18px 10px', background: 'var(--ink)', color: '#fff', boxShadow: 'var(--shadow-2)' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="row" style={{ gap: 8, fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', color: 'var(--mint)' }}><span className="live-dot" /> LIVE · {(entry.name.split(' ')[0] ?? '').toUpperCase()}’S VISIT</span>
            <span className="pill" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}>#{entry.token}</span>
          </div>
          <div className="row" style={{ alignItems: 'flex-end', gap: 12, marginTop: 10 }}>
            <span className="display num" style={{ fontSize: 72, fontWeight: 800, lineHeight: 0.85, color: 'var(--mint)' }}>{entry.status === 'with_doctor' ? '0' : w.ahead}</span>
            <span style={{ paddingBottom: 6 }}>
              <span className="display" style={{ display: 'block', fontSize: 19, fontWeight: 700 }}>{entry.status === 'with_doctor' ? 'Go to ' + s.settings.room : w.ahead === 1 ? 'patient ahead' : 'patients ahead'}</span>
              <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.75)' }}>Estimated {fmtWait(w, s.settings.timeZone)}</span>
            </span>
          </div>
          <Ecg />
        </button>
      ) : (
        <div style={{ borderRadius: 26, padding: '22px 20px 12px', background: 'var(--ink)', color: '#fff', boxShadow: 'var(--shadow-2)' }}>
          <div className="display" style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.05 }}>Skip the<br /><span style={{ color: 'var(--mint)' }}>waiting room.</span></div>
          <p style={{ margin: '10px 0 12px', color: 'rgba(255,255,255,0.78)', fontSize: 13.5 }}>Book a time range, wait at home, and come in when it’s your turn.</p>
          <button className="btn btn-mint" onClick={() => go('book')}>Book a visit <Icon name="right" size={18} /></button>
          <Ecg opacity={0.7} />
        </div>
      )}

      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="display" style={{ margin: 0, fontSize: 18 }}>Your clinic</h2>
        <span className="row muted" style={{ gap: 4, fontSize: 12, fontWeight: 700 }}>
          <Icon name="pin" size={14} />{s.clinic.area}
          {onChangeClinic && <button className="btn btn-ghost btn-sm" style={{ marginLeft: 6 }} onClick={onChangeClinic}>Change</button>}
        </span>
      </div>
      <article className="card" style={{ padding: 16 }}>
        <div className="row" style={{ gap: 12 }}>
          <Avatar name={s.doctor.name} size={52} tone="ink" />
          <div className="grow">
            <div className="row" style={{ gap: 6 }}>
              <strong className="display" style={{ fontSize: 17 }}>{s.doctor.name}</strong>
              <Icon name="shield" size={16} color="var(--blue)" />
            </div>
            <div className="muted" style={{ fontSize: 12.5 }}>{s.doctor.specialty} · {s.doctor.years} yrs · ★ {s.doctor.rating} ({s.doctor.reviews})</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8, margin: '14px 0' }}>
          <Stat label="Live wait" value={`${wait}m`} tone={wait <= 30 ? 'mint' : wait <= 60 ? 'blue' : 'amber'} />
          <Stat label="In line" value={String(s.order.length)} />
          <Stat label="Fee" value={`${s.doctor.fee}`} suffix="EGP" />
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className={`live-dot${s.doctorStatus.status === 'in' ? '' : ' amber'}`} />
          <span className="grow" style={{ fontSize: 12.5, fontWeight: 600 }}>
            {s.doctorStatus.status === 'in' ? 'Doctor in clinic · line moving' : s.doctorStatus.status === 'late' ? `Doctor running ${s.doctorStatus.lateMin} min late` : 'Doctor not arrived yet'}
          </span>
          {!entry && <button className="btn btn-primary btn-sm" onClick={() => go('book')}>Book</button>}
        </div>
      </article>

      <div className="card" style={{ padding: 16 }}>
        <div className="label" style={{ marginBottom: 10 }}>How dorak works</div>
        {([['clock', 'Book a time range, not a fixed slot'], ['bell', 'Get a message 30 min before your turn'], ['walk', 'Running late? Push yourself back in one tap']] as [IconName, string][]).map(([i, t]) => (
          <div key={t} className="row" style={{ padding: '7px 0' }}>
            <span style={{ width: 34, height: 34, borderRadius: 11, background: 'var(--mint-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name={i} size={18} color="var(--mint-ink)" /></span>
            <span style={{ fontWeight: 600 }}>{t}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const Stat = ({ label, value, suffix, tone }: { label: string; value: string; suffix?: string; tone?: 'mint' | 'blue' | 'amber' }) => (
  <div style={{ background: tone ? `var(--${tone}-soft)` : 'var(--paper)', borderRadius: 14, padding: '10px 12px' }}>
    <div className="display num" style={{ fontSize: 20, fontWeight: 800, color: tone ? `var(--${tone === 'mint' ? 'mint-ink' : tone === 'blue' ? 'blue-ink' : 'amber-ink'})` : 'var(--ink)' }}>
      {value}{suffix && <span style={{ fontSize: 11, fontWeight: 700, marginLeft: 3 }}>{suffix}</span>}
    </div>
    <div className="muted" style={{ fontSize: 11, fontWeight: 600 }}>{label}</div>
  </div>
);

// ---------------------------------------------------------------- booking

type Send = ReturnType<typeof useCommand>['send'];
const REASON_ICON: Record<Reason, IconName> = { new: 'stetho', followup: 'refresh', results: 'flask', procedure: 'pill', urgent: 'zap' };

const Book = ({ s, me, now, back, onBooked, send }: { s: ClinicState; me: Profile; now: number; back: () => void; onBooked: () => void; send: Send }) => {
  const people = [me.name, ...me.family.map((f) => f.name)];
  const [who, setWho] = useState(me.family[0]?.name ?? me.name);
  const [reason, setReason] = useState<Reason>('new');
  const [note, setNote] = useState('');
  const avail = useMemo(() => availability(s, reason, now).filter((a) => a.range.end > now), [s, reason, now]);
  const firstFit = avail.find((a) => a.canFit)?.range.id;
  const [rangeId, setRangeId] = useState<string | undefined>(firstFit);
  const chosen = avail.find((a) => a.range.id === rangeId && a.canFit) ?? avail.find((a) => a.canFit);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!chosen) return;
    setBusy(true);
    const r = await send({ type: 'book', patientId: me.id, forName: who, rangeId: chosen.range.id, reason, note: note.trim(), source: 'app' });
    setBusy(false);
    if (r.ok) onBooked();
  };

  return (
    <div style={{ paddingBottom: 110 }}>
      <div style={{ background: 'var(--ink)', color: '#fff', padding: '54px 20px 22px', borderRadius: '0 0 28px 28px' }}>
        <div className="row">
          <button className="icon-btn" aria-label="Back" onClick={back} style={{ background: 'rgba(255,255,255,0.08)', borderColor: 'rgba(255,255,255,0.15)', color: '#fff' }}><Icon name="back" /></button>
          <span className="display" style={{ fontSize: 18, fontWeight: 700 }}>Book a visit</span>
        </div>
        <div className="row" style={{ marginTop: 16 }}>
          <Avatar name={s.doctor.name} size={46} tone="mint" />
          <div>
            <div className="display" style={{ fontWeight: 800, fontSize: 17 }}>{s.doctor.name}</div>
            <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.75)' }}>{s.doctor.specialty} · {s.clinic.area} · EGP {s.doctor.fee}</div>
          </div>
        </div>
      </div>

      <div className="col" style={{ padding: 20, gap: 20 }}>
        <section className="col" style={{ gap: 8 }}>
          <div className="label">Who is the visit for?</div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {people.map((p) => (
              <button key={p} onClick={() => setWho(p)} aria-pressed={who === p} className="btn btn-sm"
                style={{ background: who === p ? 'var(--ink)' : '#fff', color: who === p ? '#fff' : 'var(--ink)', borderColor: who === p ? 'var(--ink)' : 'var(--line-2)', borderRadius: 999 }}>
                {p.split(' ')[0]}{p === me.name ? ' (me)' : ''}
              </button>
            ))}
          </div>
        </section>

        <section className="col" style={{ gap: 8 }}>
          <div className="label">What is the visit for?</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
            {(['new', 'followup', 'results', 'procedure'] as Reason[]).map((r) => {
              const on = reason === r;
              return (
                <button key={r} onClick={() => setReason(r)} aria-pressed={on}
                  style={{ textAlign: 'left', padding: 12, borderRadius: 16, border: on ? '2px solid var(--blue)' : '1px solid var(--line-2)', background: on ? 'var(--blue-soft)' : '#fff', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <Icon name={REASON_ICON[r]} size={20} color={on ? 'var(--blue)' : 'var(--ink)'} />
                  <strong style={{ fontSize: 13.5 }}>{REASONS[r].label}</strong>
                  <span className="muted num" style={{ fontSize: 11.5 }}>about {expectedFor(s, r)} min with the doctor</span>
                </button>
              );
            })}
          </div>
        </section>

        <label className="field">
          <span>What’s the problem? <span className="faint" style={{ fontWeight: 500 }}>(helps the doctor plan)</span></span>
          <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder="e.g. fever for 3 days, not eating" />
        </label>

        <section className="col" style={{ gap: 8 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="label">Today · choose a time range</div>
          </div>
          {avail.map((a) => {
            const on = chosen?.range.id === a.range.id;
            return (
              <button key={a.range.id} disabled={!a.canFit} onClick={() => setRangeId(a.range.id)} role="radio" aria-checked={on}
                style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '13px 14px', borderRadius: 18, border: on ? '2px solid var(--blue)' : a.canFit ? '1px solid var(--line-2)' : '1px dashed var(--line-2)', background: on ? 'var(--blue-soft)' : a.canFit ? '#fff' : 'var(--paper)', opacity: a.canFit ? 1 : 0.6 }}>
                <span style={{ width: 22, height: 22, borderRadius: 999, border: on ? '7px solid var(--blue)' : '2px solid var(--line-2)', background: '#fff', flexShrink: 0 }} />
                <span className="grow">
                  <strong className="display num" style={{ fontSize: 16 }}>{fmtRange(a.range, s.settings.timeZone)}</strong>
                  <span className="muted num" style={{ display: 'block', fontSize: 12 }}>{a.canFit ? `Estimated turn around ${fmtClock(Math.max(a.estTurn, now), s.settings.timeZone)}` : 'Full · try another range'}</span>
                </span>
                <span className={`pill ${!a.canFit ? 'pill-grey' : a.spotsLeft <= 1 ? 'pill-amber' : 'pill-mint'}`}>{a.canFit ? `${a.spotsLeft} left` : 'Full'}</span>
              </button>
            );
          })}
          <p className="row muted" style={{ fontSize: 12, margin: '2px 2px 0', alignItems: 'flex-start' }}>
            <Icon name="shield" size={16} /> Every hour keeps {s.settings.bufferMinPerHour} minutes free for late arrivals and emergencies, so your time holds.
          </p>
        </section>
      </div>

      <footer style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '14px 20px 26px', background: '#fff', borderTop: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 12 }}>
        <div>
          <div className="muted" style={{ fontSize: 12 }}>{who.split(' ')[0]} · {REASONS[reason].label}</div>
          <div className="display num" style={{ fontSize: 22, fontWeight: 800 }}>EGP {s.doctor.fee}</div>
        </div>
        <button className="btn btn-primary btn-lg grow" disabled={!chosen || busy} onClick={submit}>
          {chosen ? `Book ${fmtRange(chosen.range, s.settings.timeZone)}` : 'Tonight is full'}
        </button>
      </footer>
    </div>
  );
};

// ---------------------------------------------------------------- live visit

const Visit = ({ s, entry, now, send, go }: { s: ClinicState; entry?: Entry; now: number; send: Send; go: (t: Tab) => void }) => {
  if (!entry || entry.status === 'no_show') {
    return (
      <div className="col rise" style={{ padding: '120px 32px', alignItems: 'center', textAlign: 'center', gap: 12 }}>
        <span style={{ width: 84, height: 84, borderRadius: 28, background: 'var(--mint-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="pulse" size={36} color="var(--mint-ink)" /></span>
        <h2 className="display" style={{ margin: 0, fontSize: 24 }}>No visit tonight</h2>
        <p className="muted" style={{ margin: 0 }}>Book a time range and your live place in line shows up here.</p>
        <button className="btn btn-primary" onClick={() => go('book')}>Book a visit</button>
      </div>
    );
  }
  if (entry.status === 'done') {
    return (
      <div className="col rise" style={{ padding: '110px 28px', alignItems: 'center', textAlign: 'center', gap: 12 }}>
        <span style={{ width: 92, height: 92, borderRadius: 999, background: 'var(--mint)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={44} color="var(--ink)" stroke={3} /></span>
        <h2 className="display" style={{ margin: 0, fontSize: 26 }}>Visit complete</h2>
        <p className="muted" style={{ margin: 0 }}>Feel better, {entry.name.split(' ')[0]}. The visit is saved in your profile.</p>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-ghost" onClick={() => go('profile')}>See history</button>
          <button className="btn btn-primary" onClick={() => go('book')}>Book again</button>
        </div>
      </div>
    );
  }
  const w = waitFor(s, entry.id, now);
  const tz = s.settings.timeZone;
  const withDoc = entry.status === 'with_doctor';
  const before = (s.nowId ? [s.nowId] : []).concat(s.order.slice(0, Math.max(0, s.order.indexOf(entry.id))));
  const needsAnswer = entry.status === 'booked' && entry.asked.check;
  const secretaryOnly = s.settings.checkInBy === 'secretary';

  return (
    <div>
      <div style={{ background: withDoc ? 'var(--mint)' : 'var(--ink)', color: withDoc ? 'var(--ink)' : '#fff', padding: '54px 20px 26px', borderRadius: '0 0 30px 30px' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="row" style={{ gap: 8, fontSize: 12, fontWeight: 800, letterSpacing: '0.08em' }}>
            <span className={`live-dot${s.doctorStatus.status === 'in' ? '' : ' amber'}`} />
            {withDoc ? 'YOUR TURN' : s.doctorStatus.status === 'in' ? 'LIVE · LINE MOVING' : s.doctorStatus.status === 'late' ? `DOCTOR ${s.doctorStatus.lateMin} MIN LATE` : 'DOCTOR NOT ARRIVED'}
          </span>
          <span className="pill num" style={{ background: withDoc ? 'rgba(6,26,46,0.1)' : 'rgba(255,255,255,0.1)', color: 'inherit' }}>Token #{entry.token}</span>
        </div>
        {withDoc ? (
          <div className="rise" style={{ marginTop: 18 }}>
            <div className="display" style={{ fontSize: 40, fontWeight: 800, lineHeight: 1 }}>Go to {s.settings.room}</div>
            <div style={{ marginTop: 6, fontWeight: 600 }}>{s.doctor.name} is ready for {entry.name.split(' ')[0]}.</div>
          </div>
        ) : (
          <>
            <div className="row" style={{ alignItems: 'flex-end', gap: 14, marginTop: 14 }}>
              <span className="display num" style={{ fontSize: 104, fontWeight: 800, lineHeight: 0.8, color: 'var(--mint)' }}>{w?.ahead ?? '–'}</span>
              <span style={{ paddingBottom: 8 }}>
                <span className="display" style={{ display: 'block', fontSize: 21, fontWeight: 700, lineHeight: 1.1 }}>{w?.ahead === 1 ? 'patient ahead' : 'patients ahead'}<br />of {entry.name.split(' ')[0]}</span>
              </span>
            </div>
            <div className="row" style={{ gap: 6, marginTop: 16 }}>
              {before.slice(0, 4).map((id, i) => (
                <span key={id} className="num" style={{ flex: 1, padding: '8px 10px', borderRadius: 12, background: i === 0 && s.nowId ? '#fff' : 'rgba(255,255,255,0.1)', color: i === 0 && s.nowId ? 'var(--ink)' : '#fff', fontWeight: 800, fontSize: 14 }}>
                  #{s.entries[id]?.token}<span style={{ display: 'block', fontSize: 10, fontWeight: 600, opacity: 0.7 }}>{i === 0 && s.nowId ? 'In room' : 'Waiting'}</span>
                </span>
              ))}
              {before.length > 4 && <span style={{ fontWeight: 800, fontSize: 13, opacity: 0.8 }}>+{before.length - 4}</span>}
              <span className="num" style={{ flex: 1, padding: '8px 10px', borderRadius: 12, background: 'var(--mint)', color: 'var(--ink)', fontWeight: 800, fontSize: 14 }}>
                #{entry.token}<span style={{ display: 'block', fontSize: 10, fontWeight: 700, opacity: 0.7 }}>You</span>
              </span>
            </div>
            {w && (
              <div className="row" style={{ marginTop: 14, padding: '12px 14px', borderRadius: 16, background: 'rgba(255,255,255,0.08)' }}>
                <div className="grow">
                  <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>Estimated turn</div>
                  <div className="display num" style={{ fontSize: 20, fontWeight: 800 }}>{fmtWait(w, tz)}</div>
                </div>
                <span className="pill" style={{ background: 'var(--mint)', color: 'var(--ink)' }}>
                  <Icon name="nav" size={14} />{entry.status === 'checked_in' || entry.status === 'here_claimed' ? 'You’re here' : w.leaveInMin && w.leaveInMin > 0 ? `Leave in ${w.leaveInMin} min` : 'Head in now'}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      <div className="col" style={{ padding: 18, gap: 12 }}>
        {needsAnswer && (
          <section className="card rise" style={{ padding: 16, borderColor: 'var(--coral)', borderWidth: 1.5 }}>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <span style={{ width: 40, height: 40, borderRadius: 13, background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="bell" color="var(--coral-ink)" /></span>
              <div className="grow">
                <div className="label" style={{ color: 'var(--coral-ink)' }}>30-minute check</div>
                <strong className="display" style={{ fontSize: 16 }}>Will you make it on time?</strong>
                <div className="muted" style={{ fontSize: 12.5 }}>If not, push yourself back and keep your visit.</div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
              <button className="btn btn-primary" onClick={() => send({ type: 'coming', entryId: entry.id })}><Icon name="check" size={18} />On my way</button>
              <button className="btn btn-ghost" onClick={() => send({ type: 'pushBack', entryId: entry.id })}><Icon name="push" size={18} />Push me back</button>
            </div>
          </section>
        )}

        {(entry.status === 'booked' || entry.status === 'coming') && (
          <button className="btn btn-ink btn-lg btn-block" onClick={() => send({ type: 'claimHere', entryId: entry.id, via: 'app' })}>
            <Icon name="pin" size={18} /> I’m at the clinic
          </button>
        )}
        {(entry.status === 'booked' || entry.status === 'coming') && secretaryOnly && (
          <p className="muted" style={{ margin: '-4px 4px 0', fontSize: 12, textAlign: 'center' }}>The secretary confirms your check-in at the desk.</p>
        )}
        {entry.status === 'here_claimed' && (
          <div className="card rise" style={{ padding: 14, background: 'var(--amber-soft)', borderColor: '#ffe0a3' }}>
            <strong>Say hello at the desk</strong>
            <div style={{ fontSize: 12.5, color: 'var(--amber-ink)' }}>The secretary has been told you’re here and will check you in.</div>
          </div>
        )}
        {entry.status === 'checked_in' && (
          <div className="card rise" style={{ padding: 14, background: 'var(--mint-soft)', borderColor: '#b6f2dc' }}>
            <strong style={{ color: 'var(--mint-ink)' }}>Checked in. Relax, we’ll call you.</strong>
          </div>
        )}

        <section className="card" style={{ padding: 16 }}>
          <div className="label" style={{ marginBottom: 8 }}>Visit</div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>{entry.name}</strong>
            <ReasonChip reason={entry.reason} min={entry.expectedMin} />
          </div>
          {entry.note && <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>“{entry.note}”</p>}
          <div className="row muted" style={{ marginTop: 10, fontSize: 12.5 }}>
            <Icon name="clock" size={16} />{fmtRange(s.ranges.find((r) => r.id === entry.rangeId) ?? s.ranges[0]!, tz)}
            <span style={{ marginLeft: 'auto' }} className="row"><Icon name="link" size={16} />dorak.app/l/{entry.liveCode}</span>
          </div>
        </section>

        {!withDoc && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button className="btn btn-ghost" disabled={entry.pushes >= s.settings.maxPushBacks} onClick={() => send({ type: 'pushBack', entryId: entry.id })}>
              <Icon name="push" size={18} />Push back ({s.settings.maxPushBacks - entry.pushes})
            </button>
            <button className="btn btn-ghost" style={{ color: 'var(--coral-ink)' }} onClick={() => send({ type: 'cancel', entryId: entry.id })}>Cancel visit</button>
          </div>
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

const Updates = ({ s, me, entry, now, send }: { s: ClinicState; me: Profile; entry?: Entry; now: number; send: Send }) => {
  const items = s.messages.filter((m) => m.phone === me.phone && m.direction === 'out').slice(-25).reverse();
  return (
    <div className="col rise" style={{ padding: '56px 18px 24px', gap: 10 }}>
      <h1 className="display" style={{ margin: '0 2px 6px', fontSize: 26 }}>Updates</h1>
      {items.length === 0 && <p className="muted">Messages about your visits will show up here.</p>}
      {items.map((m, i) => (
        <article key={m.id} className="card" style={{ padding: 14 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <span className="row" style={{ gap: 6, fontSize: 12, fontWeight: 700 }}>
              <Logo size={13} />
              {m.by === 'desk' && <span className="pill pill-blue" style={{ padding: '2px 8px' }}>Clinic desk</span>}
            </span>
            <span className="faint num" style={{ fontSize: 11.5 }}>{fmtClock(m.at, s.settings.timeZone)}</span>
          </div>
          <div style={{ fontSize: 13.5 }}>{m.text}</div>
          {i === 0 && entry && m.buttons && m.entryId === entry.id && (
            <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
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

const ChipEditor = ({ label, items, tone, onChange }: { label: string; items: string[]; tone: string; onChange: (next: string[]) => void }) => {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (v && !items.includes(v)) onChange([...items, v]);
    setDraft('');
  };
  return (
    <div className="col" style={{ gap: 6 }}>
      <span style={{ fontSize: 12.5, fontWeight: 700 }}>{label}</span>
      <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
        {items.length === 0 && <span className="faint" style={{ fontSize: 12.5 }}>None added</span>}
        {items.map((it) => (
          <span key={it} className={`pill ${tone}`}>
            {it}
            <button aria-label={`Remove ${it}`} onClick={() => onChange(items.filter((x) => x !== it))} style={{ border: 'none', background: 'none', padding: 0, display: 'flex', color: 'inherit' }}><Icon name="x" size={13} /></button>
          </span>
        ))}
      </div>
      <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="input" style={{ minHeight: 38, padding: '7px 12px' }} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Add ${label.toLowerCase()}`} aria-label={`Add ${label.toLowerCase()}`} />
        <button className="btn btn-ghost btn-sm" type="submit" disabled={!draft.trim()}>Add</button>
      </form>
    </div>
  );
};

type Save = (run: (m: MeApi) => Promise<{ ok: boolean; error?: string }>, okText?: string) => Promise<{ ok: boolean; error?: string }>;

const ProfileScreen = ({ me, save: saveWith, account }: { me: Profile; save: Save; account?: MeApi['account'] }) => {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ birthYear: String(me.birthYear ?? ''), bloodType: me.bloodType ?? '', emergencyContact: me.emergencyContact ?? '' });
  const [adding, setAdding] = useState(false);
  const [member, setMember] = useState({ name: '', relation: 'Son', birthYear: '' });
  const age = me.birthYear ? new Date().getFullYear() - me.birthYear : undefined;

  const save = async () => {
    const r = await saveWith((m) => m.update({ birthYear: form.birthYear ? Number(form.birthYear) : undefined, bloodType: form.bloodType || undefined, emergencyContact: form.emergencyContact.trim() || undefined }), 'Profile saved');
    if (r.ok) setEditing(false);
  };

  return (
    <div className="rise">
      <div style={{ background: 'var(--ink)', color: '#fff', padding: '56px 20px 22px', borderRadius: '0 0 30px 30px' }}>
        <div className="row" style={{ gap: 14 }}>
          <Avatar name={me.name} size={64} tone="mint" />
          <div className="grow">
            <div className="display" style={{ fontSize: 23, fontWeight: 800 }}>{me.name}</div>
            <div className="num" style={{ fontSize: 13, color: 'rgba(255,255,255,0.75)' }}>{me.phone}</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8, marginTop: 16 }}>
          {[['Age', age ? String(age) : '–'], ['Blood', me.bloodType ?? '–'], ['Visits', String(me.visits.length)]].map(([k, v]) => (
            <div key={k} style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 14, padding: '10px 12px' }}>
              <div className="display num" style={{ fontSize: 20, fontWeight: 800, color: 'var(--mint)' }}>{v}</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)' }}>{k}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="col" style={{ padding: 18, gap: 14 }}>
        <section className="card" style={{ padding: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <div className="label">Personal</div>
            {editing ? <button className="btn btn-primary btn-sm" onClick={save}>Save</button> : <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Edit</button>}
          </div>
          {editing ? (
            <div className="col">
              <label className="field"><span>Birth year</span><input className="input num" inputMode="numeric" value={form.birthYear} onChange={(e) => setForm({ ...form, birthYear: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></label>
              <label className="field"><span>Blood type</span>
                <select className="select" value={form.bloodType} onChange={(e) => setForm({ ...form, bloodType: e.target.value })}>
                  <option value="">Not sure</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b}>{b}</option>)}
                </select>
              </label>
              <label className="field"><span>Emergency contact</span><input className="input" value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} /></label>
            </div>
          ) : (
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 14px', fontSize: 13.5 }}>
              <dt className="muted">Birth year</dt><dd style={{ margin: 0 }} className="num">{me.birthYear ?? '–'}</dd>
              <dt className="muted">Blood type</dt><dd style={{ margin: 0 }}>{me.bloodType ?? '–'}</dd>
              <dt className="muted">Emergency</dt><dd style={{ margin: 0 }}>{me.emergencyContact ?? '–'}</dd>
            </dl>
          )}
        </section>

        <section className="card col" style={{ padding: 16, gap: 14 }}>
          <div className="label">Health · seen by your doctor</div>
          <ChipEditor label="Allergies" items={me.allergies} tone="pill-coral" onChange={(allergies) => void saveWith((m) => m.update({ allergies }))} />
          <ChipEditor label="Conditions" items={me.conditions} tone="pill-amber" onChange={(conditions) => void saveWith((m) => m.update({ conditions }))} />
          <ChipEditor label="Medications" items={me.medications} tone="pill-blue" onChange={(medications) => void saveWith((m) => m.update({ medications }))} />
        </section>

        <section className="card" style={{ padding: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <div className="label">Family</div>
            <button className="btn btn-ghost btn-sm" onClick={() => setAdding((a) => !a)}><Icon name="plus" size={15} />Add</button>
          </div>
          {me.family.map((f) => (
            <div key={f.id} className="row" style={{ padding: '10px 0', borderTop: '1px solid var(--line)', alignItems: 'flex-start' }}>
              <Avatar name={f.name} size={38} tone="soft" />
              <div className="grow">
                <strong>{f.name}</strong> <span className="muted" style={{ fontSize: 12 }}>· {f.relation}{f.birthYear ? `, ${new Date().getFullYear() - f.birthYear}y` : ''}</span>
                <div className="row" style={{ flexWrap: 'wrap', gap: 5, marginTop: 5 }}>
                  {(f.allergies ?? []).map((a) => <span key={a} className="pill pill-coral">Allergy: {a}</span>)}
                  {(f.conditions ?? []).map((c) => <span key={c} className="pill pill-amber">{c}</span>)}
                </div>
              </div>
            </div>
          ))}
          {adding && (
            <form className="col" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }} onSubmit={async (e) => {
              e.preventDefault();
              if (!member.name.trim()) return;
              const r = await saveWith((m) => m.addFamily({ name: member.name.trim(), relation: member.relation, birthYear: member.birthYear ? Number(member.birthYear) : undefined }), 'Family member added');
              if (!r.ok) return;
              setMember({ name: '', relation: 'Son', birthYear: '' });
              setAdding(false);
            }}>
              <label className="field"><span>Full name</span><input className="input" value={member.name} onChange={(e) => setMember({ ...member, name: e.target.value })} /></label>
              <div className="row">
                <label className="field grow"><span>Relation</span>
                  <select className="select" value={member.relation} onChange={(e) => setMember({ ...member, relation: e.target.value })}>
                    {['Son', 'Daughter', 'Mother', 'Father', 'Husband', 'Wife', 'Other'].map((r) => <option key={r}>{r}</option>)}
                  </select>
                </label>
                <label className="field" style={{ width: 110 }}><span>Birth year</span><input className="input num" inputMode="numeric" value={member.birthYear} onChange={(e) => setMember({ ...member, birthYear: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></label>
              </div>
              <button className="btn btn-primary" type="submit" disabled={!member.name.trim()}>Save family member</button>
            </form>
          )}
        </section>

        <section className="card" style={{ padding: 16 }}>
          <div className="label" style={{ marginBottom: 6 }}>Visit history</div>
          {me.visits.map((v) => (
            <div key={v.id} className="row" style={{ padding: '10px 0', borderTop: '1px solid var(--line)' }}>
              <span style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--blue-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="stetho" size={18} color="var(--blue)" /></span>
              <div className="grow">
                <strong style={{ fontSize: 13.5 }}>{v.forName.split(' ')[0]} · {v.doctor}</strong>
                <div className="muted" style={{ fontSize: 12 }}>{REASONS[v.reason].label} · {v.date}{v.note ? ` · ${v.note}` : ''}</div>
              </div>
              {v.waitedMin !== undefined && <span className="pill pill-mint num">waited {v.waitedMin}m</span>}
            </div>
          ))}
        </section>

        <section className="card" style={{ padding: 16 }}>
          <div className="label" style={{ marginBottom: 6 }}>Papers</div>
          {me.papers.map((p) => (
            <div key={p.id} className="row" style={{ padding: '10px 0', borderTop: '1px solid var(--line)' }}>
              <span style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--mint-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name={PAPER_ICON[p.kind] ?? 'file'} size={18} color="var(--mint-ink)" /></span>
              <div className="grow">
                <strong style={{ fontSize: 13.5 }}>{p.title}</strong>
                <div className="muted" style={{ fontSize: 12 }}>{p.forName.split(' ')[0]} · {p.date}</div>
              </div>
            </div>
          ))}
          <p className="faint" style={{ fontSize: 11.5, margin: '8px 0 0' }}>Digital prescriptions from your doctor will appear here automatically.</p>
        </section>
        {account && <AccountSection account={account} />}
        <span style={{ height: 6 }} />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- account

const AccountSection = ({ account }: { account: NonNullable<MeApi['account']> }) => {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section className="card col" style={{ padding: 16, gap: 10 }}>
      <div className="label">Account</div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <a className="btn btn-ghost btn-sm" href="#privacy">Privacy policy</a>
        <a className="btn btn-ghost btn-sm" href="#terms">Terms</a>
        <button className="btn btn-ghost btn-sm" onClick={() => void account.logout()}>Sign out</button>
      </div>
      {!confirming ? (
        <button className="btn btn-ghost btn-sm" style={{ color: 'var(--coral-ink)', alignSelf: 'flex-start' }} onClick={() => setConfirming(true)}>Delete my account</button>
      ) : (
        <form className="col" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 10 }} onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const r = await account.deleteAccount();
          setBusy(false);
          if (!r.ok) setError(errorText(r.error));
        }}>
          <p style={{ margin: 0, fontSize: 13.5 }}>
            This deletes your profile, family members, papers and visit history, and cancels your upcoming visits. It can’t be undone.
            Type <strong>DELETE</strong> to confirm.
          </p>
          <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type DELETE to confirm" autoCapitalize="characters" />
          {error && <p style={{ margin: 0, color: 'var(--coral-ink)', fontSize: 13 }}>{error}</p>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setConfirming(false); setTyped(''); }}>Keep my account</button>
            <button className="btn btn-sm" type="submit" disabled={typed.trim() !== 'DELETE' || busy} style={{ background: 'var(--coral)', color: '#fff' }}>{busy ? 'Deleting…' : 'Delete forever'}</button>
          </div>
        </form>
      )}
    </section>
  );
};

// re-export for the studio
export { latestEntry };
