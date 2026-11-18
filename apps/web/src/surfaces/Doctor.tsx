import { useState } from 'react';
import { fmtClock, REASONS, startDelayMin, type ClinicState, type Entry, type Profile } from '@dorak/core';
import { useClinic, useCommand, useNow } from '../lib/hooks';
import { Avatar, Device, Ecg, Icon, ReasonChip, StatusChip, Toast } from '../lib/ui';

/** Health facts about the person being seen (patient or a family member). */
const healthOf = (s: ClinicState, e: Entry) => {
  const p: Profile | undefined = s.patients[e.patientId];
  if (!p) return { age: undefined, allergies: [] as string[], conditions: [] as string[], visits: 0 };
  const fam = p.family.find((f) => f.name === e.name);
  const self = p.name === e.name;
  const birth = fam ? fam.birthYear : self ? p.birthYear : undefined;
  return {
    age: birth ? new Date().getFullYear() - birth : undefined,
    // only facts recorded for this exact person: a parent's allergy is not the child's
    allergies: fam ? fam.allergies ?? [] : self ? p.allergies : [],
    conditions: fam ? fam.conditions ?? [] : self ? p.conditions : [],
    visits: p.visits.filter((v) => v.forName === e.name).length,
  };
};

export const DoctorApp = ({ fullscreen = false }: { fullscreen?: boolean }) => {
  const s = useClinic();
  const now = useNow(5_000);
  const { send, flash } = useCommand();
  const [lateOpen, setLateOpen] = useState(false);
  if (!s) return null;
  const tz = s.settings.timeZone;
  const cur = s.nowId ? s.entries[s.nowId] : undefined;
  const elapsed = cur?.times.called ? Math.max(0, (now - cur.times.called) / 60_000) : 0;
  const pct = cur ? Math.min(1, elapsed / cur.expectedMin) : 0;
  const totalLeft = Math.round(s.order.reduce((m, id) => m + (s.entries[id]?.expectedMin ?? 0), 0) + (cur ? Math.max(0, cur.expectedMin - elapsed) : 0) + startDelayMin(s, now));
  const deskAsked = s.alerts.find((a) => a.open && a.kind === 'doctor_call');
  const h = cur ? healthOf(s, cur) : null;
  const inClinic = s.doctorStatus.status === 'in';

  return (
    <div className={fullscreen ? 'fullscreen' : ''} style={fullscreen ? { height: '100vh' } : undefined}>
      <Device dark>
        <Toast flash={flash} />
        <div className="screen-scroll" style={{ color: '#fff' }}>
          <div className="col" style={{ padding: '54px 18px 28px', gap: 16 }}>
            <header className="row">
              <Avatar name={s.doctor.name} size={44} tone="mint" />
              <div className="grow">
                <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.6)' }}>{s.clinic.area} · {s.settings.room}</div>
                <div className="display" style={{ fontSize: 19, fontWeight: 800 }}>{s.doctor.name}</div>
              </div>
              <span className="num" style={{ fontWeight: 700, color: 'rgba(255,255,255,0.7)' }}>{fmtClock(now, tz)}</span>
            </header>

            {!inClinic ? (
              <section style={{ background: 'var(--ink-2)', borderRadius: 26, padding: 20, display: 'flex', flexDirection: 'column', gap: 14, border: '1px solid rgba(255,255,255,0.08)' }}>
                <span className="label" style={{ color: 'var(--amber)' }}>{s.doctorStatus.status === 'late' ? `Patients told you’re ${s.doctorStatus.lateMin} min late` : 'Clinic tonight'}</span>
                <div className="display" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.08 }}>
                  <span className="num" style={{ color: 'var(--mint)' }}>{s.order.length}</span> patients booked.<br />They’re waiting at home,<br />not in your hall.
                </div>
                <p style={{ margin: 0, color: 'rgba(255,255,255,0.7)', fontSize: 13.5 }}>Tap when you arrive. Everyone’s estimate updates and the line starts moving.</p>
                <button className="btn btn-mint btn-lg" onClick={() => send({ type: 'doctorArrived' }, 'Clinic and patients notified')}><Icon name="pin" size={19} />I’m at the clinic</button>
                {lateOpen ? (
                  <div className="row" style={{ gap: 6 }}>
                    {[10, 15, 30].map((m) => (
                      <button key={m} className="btn btn-ghost-dark grow" onClick={() => { void send({ type: 'doctorLate', minutes: m }, `Patients told: ${m} min late`); setLateOpen(false); }}>+{m} min</button>
                    ))}
                  </div>
                ) : (
                  <button className="btn btn-ghost-dark" onClick={() => setLateOpen(true)}><Icon name="clock" size={18} />I’m running late</button>
                )}
                <Ecg opacity={0.6} />
              </section>
            ) : (
              <section style={{ background: cur ? 'var(--blue)' : 'var(--ink-2)', borderRadius: 26, padding: 18, display: 'flex', flexDirection: 'column', gap: 12, border: '1px solid rgba(255,255,255,0.08)' }}>
                <span className="label" style={{ color: 'rgba(255,255,255,0.85)' }}>{cur ? 'Now with you' : 'Room is free'}</span>
                {cur && h ? (
                  <>
                    <div className="row" style={{ alignItems: 'flex-end', gap: 12 }}>
                      <span className="display num" style={{ fontSize: 48, fontWeight: 800, lineHeight: 0.9 }}>#{cur.token}</span>
                      <div>
                        <div className="display" style={{ fontSize: 21, fontWeight: 800 }}>{cur.name}</div>
                        <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.85)' }}>{h.age !== undefined ? `${h.age} yrs · ` : ''}{h.visits ? `${h.visits} past visits` : 'First visit'}</div>
                      </div>
                    </div>
                    <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                      <span className="pill" style={{ background: '#fff', color: 'var(--ink)' }}>{REASONS[cur.reason].label} · ~{cur.expectedMin}m</span>
                      {h.allergies.map((a) => <span key={a} className="pill" style={{ background: 'var(--coral)', color: '#fff' }}><Icon name="alert" size={12} />Allergy: {a}</span>)}
                      {h.conditions.map((c) => <span key={c} className="pill" style={{ background: 'rgba(255,255,255,0.18)', color: '#fff' }}>{c}</span>)}
                    </div>
                    {cur.note && <div dir="auto" style={{ background: 'rgba(255,255,255,0.12)', borderRadius: 14, padding: '10px 12px', fontSize: 13.5 }}>“{cur.note}”</div>}
                    <div>
                      <div className="row" style={{ justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                        <span className="num">{Math.floor(elapsed)} min in room</span>
                        <span className="num" style={{ opacity: 0.8 }}>planned {cur.expectedMin} min</span>
                      </div>
                      <div style={{ height: 8, borderRadius: 999, background: 'rgba(255,255,255,0.2)', marginTop: 5, overflow: 'hidden' }}>
                        <div style={{ width: `${pct * 100}%`, height: '100%', background: pct >= 1 ? 'var(--amber)' : 'var(--mint)', transition: 'width 600ms' }} />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="display" style={{ fontSize: 22, fontWeight: 800 }}>{s.order.length ? 'Call your first patient' : 'Nobody waiting'}</div>
                )}
                <button className="btn btn-lg" style={{ background: 'var(--mint)', color: 'var(--ink)' }} onClick={() => send({ type: 'callNext', by: 'doctor' })}>
                  {cur ? 'Finish visit · call next' : 'Call next patient'}<Icon name="right" size={18} />
                </button>
              </section>
            )}

            <button className="btn btn-lg" onClick={() => send({ type: 'callDesk' }, 'The secretary has been called')} disabled={!!deskAsked}
              style={{ background: deskAsked ? 'rgba(255,77,79,0.18)' : 'rgba(255,255,255,0.06)', color: deskAsked ? '#ff9c9d' : '#fff', border: '1px solid rgba(255,255,255,0.14)' }}>
              <Icon name="bell" size={19} />{deskAsked ? 'Secretary is on the way…' : 'Call the secretary'}
            </button>
            <a className="btn btn-ghost-dark" href={`tel:${s.clinic.deskPhone}`}><Icon name="phone" size={17} />Phone the desk</a>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8 }}>
              {[['Seen', String(s.seen)], ['Waiting', String(s.order.length)], ['Done by', fmtClock(now + totalLeft * 60_000, tz)]].map(([k, v]) => (
                <div key={k} style={{ background: 'var(--ink-2)', borderRadius: 16, padding: '10px 12px', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div className="display num" style={{ fontSize: k === 'Done by' ? 15 : 22, fontWeight: 800 }}>{v}</div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>{k}</div>
                </div>
              ))}
            </div>

            <div className="label" style={{ color: 'rgba(255,255,255,0.55)' }}>Up next</div>
            <div style={{ background: 'var(--ink-2)', borderRadius: 20, padding: '2px 14px', border: '1px solid rgba(255,255,255,0.06)' }}>
              {s.order.length === 0 && <p style={{ color: 'rgba(255,255,255,0.6)', margin: '12px 0' }}>Nobody waiting.</p>}
              {s.order.slice(0, 6).map((id, i) => {
                const e = s.entries[id];
                if (!e) return null;
                const hh = healthOf(s, e);
                return (
                  <div key={id} className="row" style={{ padding: '11px 0', borderTop: i ? '1px solid rgba(255,255,255,0.07)' : 'none', alignItems: 'flex-start' }}>
                    <span className="display num" style={{ fontWeight: 800, width: 40, color: e.urgent ? 'var(--coral)' : 'var(--mint)' }}>#{e.token}</span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <strong>{e.name}</strong>
                        {hh.allergies.length > 0 && <span className="pill" style={{ background: 'var(--coral)', color: '#fff', padding: '2px 7px', fontSize: 10.5 }}>allergy</span>}
                      </div>
                      <div dir="auto" style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>{e.note || REASONS[e.reason].hint}</div>
                    </div>
                    <div className="col" style={{ gap: 4, alignItems: 'flex-end' }}>
                      <ReasonChip reason={e.reason} min={e.expectedMin} />
                      <StatusChip e={e} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Device>
    </div>
  );
};
