import { useEffect, useMemo, useRef, useState } from 'react';
import {
  capacityMin, fmtClock, fmtRange, fmtWait, REASONS, usedMin, waitFor,
  type ClinicState, type DeskAlert, type Entry, type Message, type Reason,
} from '@dorak/core';
import { useClinic, useCommand, useNow } from '../lib/hooks';
import { Avatar, Icon, Logo, minutesAgo, ReasonChip, SourceChip, StatusChip, Toast, type IconName } from '../lib/ui';

type Send = ReturnType<typeof useCommand>['send'];

export const DeskApp = ({ fullscreen = false }: { fullscreen?: boolean }) => {
  const s = useClinic();
  const now = useNow(5_000);
  const { send, flash } = useCommand();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [form, setForm] = useState<null | 'walkin' | 'urgent'>(null);
  if (!s) return null;
  const tz = s.settings.timeZone;
  const doctorCall = s.alerts.find((a) => a.open && a.kind === 'doctor_call');

  return (
    <div style={{ position: 'relative', height: fullscreen ? '100vh' : 820, display: 'flex', flexDirection: 'column', background: 'var(--paper)', borderRadius: fullscreen ? 0 : 24, overflow: 'hidden', boxShadow: fullscreen ? 'none' : 'var(--shadow-2)', border: fullscreen ? 'none' : '1px solid var(--line)' }}>
      <Toast flash={flash} />
      {/* top bar */}
      <header className="row" style={{ background: 'var(--ink)', color: '#fff', padding: '12px 18px', gap: 14, flexWrap: 'wrap' }}>
        <Logo light size={20} />
        <span style={{ width: 1, height: 22, background: 'rgba(255,255,255,0.2)' }} />
        <div className="grow" style={{ minWidth: 180 }}>
          <div style={{ fontWeight: 700 }}>{s.clinic.name}</div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)' }}>Secretary desk · {s.settings.room}</div>
        </div>
        <DoctorPill s={s} />
        <span className="num" style={{ fontWeight: 700, fontSize: 13, color: 'rgba(255,255,255,0.8)' }}>{fmtClock(now, tz)}</span>
        <button className="btn btn-ghost-dark btn-sm" onClick={() => setSettingsOpen(true)}><Icon name="settings" size={16} />Rules</button>
      </header>

      {doctorCall && (
        <div className="row rise" role="alert" style={{ background: 'var(--coral)', color: '#fff', padding: '10px 18px', fontWeight: 700 }}>
          <span className="live-dot coral" style={{ background: '#fff' }} />
          <span className="grow">{doctorCall.text} <span style={{ opacity: 0.8, fontWeight: 500 }}>· {minutesAgo(doctorCall.at, now)} ago</span></span>
          <button className="btn btn-sm" style={{ background: '#fff', color: 'var(--coral-ink)' }} onClick={() => send({ type: 'resolveAlert', alertId: doctorCall.id })}>On my way to the doctor</button>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '300px minmax(0,1fr) 280px' }}>
        <Inbox s={s} now={now} send={send} />
        <main style={{ overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Alerts s={s} now={now} send={send} />
          <NowCard s={s} now={now} send={send} onWalkIn={() => setForm('walkin')} onUrgent={() => setForm('urgent')} />
          <Line s={s} now={now} send={send} />
        </main>
        <Side s={s} now={now} />
      </div>

      {form && <PatientForm kind={form} close={() => setForm(null)} send={send} />}
      {settingsOpen && <SettingsDrawer s={s} close={() => setSettingsOpen(false)} send={send} />}
    </div>
  );
};

const DoctorPill = ({ s }: { s: ClinicState }) => {
  const d = s.doctorStatus;
  const [dot, text] = d.status === 'in' ? ['', 'Doctor in clinic'] : d.status === 'late' ? [' amber', `Doctor ${d.lateMin} min late`] : [' amber', 'Doctor not arrived'];
  return (
    <span className="row pill" style={{ background: 'rgba(255,255,255,0.08)', color: '#fff', gap: 8, padding: '7px 12px' }}>
      <span className={`live-dot${dot}`} />{text}
    </span>
  );
};

// ---------------------------------------------------------------- inbox (WhatsApp + app in one place)

const Inbox = ({ s, now, send }: { s: ClinicState; now: number; send: Send }) => {
  const threads = useMemo(() => {
    const byPhone = new Map<string, Message[]>();
    for (const m of s.messages) {
      const list = byPhone.get(m.phone) ?? [];
      list.push(m);
      byPhone.set(m.phone, list);
    }
    return [...byPhone.entries()]
      .map(([phone, msgs]) => ({ phone, msgs, last: msgs[msgs.length - 1]!, unread: msgs.filter((m) => m.direction === 'in' && !m.read).length }))
      .sort((a, b) => b.last.at - a.last.at);
  }, [s.messages]);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'whatsapp' | 'app'>('all');
  const shown = threads.filter((t) => filter === 'all' || t.msgs.some((m) => m.channel === filter));
  const thread = threads.find((t) => t.phone === open);

  return (
    <aside style={{ background: '#fff', borderRight: '1px solid var(--line)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {thread ? (
        <Thread s={s} phone={thread.phone} msgs={thread.msgs} now={now} back={() => setOpen(null)} send={send} />
      ) : (
        <>
          <div style={{ padding: '14px 14px 10px', borderBottom: '1px solid var(--line)' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong className="display" style={{ fontSize: 18 }}>Inbox</strong>
              <span className="pill pill-mint num">{threads.reduce((n, t) => n + t.unread, 0)} new</span>
            </div>
            <div className="row" style={{ gap: 6, marginTop: 10 }}>
              {(['all', 'whatsapp', 'app'] as const).map((f) => (
                <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f} className="btn btn-sm"
                  style={{ borderRadius: 999, minHeight: 30, background: filter === f ? 'var(--ink)' : '#fff', color: filter === f ? '#fff' : 'var(--ink)', borderColor: filter === f ? 'var(--ink)' : 'var(--line-2)' }}>
                  {f === 'all' ? 'All' : f === 'whatsapp' ? 'WhatsApp' : 'App'}
                </button>
              ))}
            </div>
          </div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {shown.map((t) => {
              const e = Object.values(s.entries).filter((x) => x.phone === t.phone).sort((a, b) => b.token - a.token)[0];
              const ai = t.msgs.some((m) => m.by === 'assistant');
              return (
                <button key={t.phone} onClick={() => { setOpen(t.phone); void send({ type: 'markRead', phone: t.phone }); }}
                  style={{ width: '100%', textAlign: 'left', border: 'none', borderBottom: '1px solid var(--line)', background: t.unread ? '#f6fffb' : '#fff', padding: '12px 14px', display: 'flex', gap: 10 }}>
                  <Avatar name={t.last.name} size={36} tone={t.last.channel === 'whatsapp' ? 'mint' : 'soft'} />
                  <span className="grow">
                    <span className="row" style={{ gap: 6 }}>
                      <strong className="grow ellipsis" style={{ fontSize: 13 }}>{t.last.name}</strong>
                      <span className="faint num" style={{ fontSize: 11 }}>{minutesAgo(t.last.at, now)}</span>
                    </span>
                    <span className="muted ellipsis" style={{ display: 'block', fontSize: 12, maxWidth: 200 }} dir="auto">
                      {t.last.direction === 'out' ? (t.last.by === 'assistant' ? 'AI: ' : 'You: ') : ''}{t.last.text}
                    </span>
                    <span className="row" style={{ gap: 5, marginTop: 5 }}>
                      <span className={`pill ${t.last.channel === 'whatsapp' ? 'pill-wa' : 'pill-blue'}`} style={{ fontSize: 10.5, padding: '2px 7px' }}>{t.last.channel === 'whatsapp' ? 'WhatsApp' : 'App'}</span>
                      {e && <span className="pill pill-grey num" style={{ fontSize: 10.5, padding: '2px 7px' }}>#{e.token}</span>}
                      {ai && <span className="pill" style={{ fontSize: 10.5, padding: '2px 7px', background: '#efe9ff', color: '#5a3cc4' }}><Icon name="sparkle" size={11} />AI handled</span>}
                      {t.unread > 0 && <span className="live-dot" style={{ marginLeft: 'auto' }} />}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </aside>
  );
};

const Thread = ({ s, phone, msgs, now, back, send }: { s: ClinicState; phone: string; msgs: Message[]; now: number; back: () => void; send: Send }) => {
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = end.current?.parentElement; if (box) box.scrollTop = box.scrollHeight; }, [msgs.length]);
  const name = msgs[msgs.length - 1]?.name ?? phone;
  return (
    <>
      <div className="row" style={{ padding: '10px 12px', borderBottom: '1px solid var(--line)' }}>
        <button className="icon-btn" style={{ width: 36, height: 36 }} aria-label="Back to inbox" onClick={back}><Icon name="back" size={18} /></button>
        <div className="grow">
          <strong style={{ fontSize: 13.5 }}>{name}</strong>
          <div className="faint num" style={{ fontSize: 11.5 }}>{phone}</div>
        </div>
        <a className="icon-btn" style={{ width: 36, height: 36 }} href={`tel:${phone}`} aria-label={`Call ${name}`}><Icon name="phone" size={17} /></a>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--paper)' }}>
        {msgs.map((m) => (
          <div key={m.id} style={{ alignSelf: m.direction === 'in' ? 'flex-start' : 'flex-end', maxWidth: '86%' }}>
            <div dir="auto" style={{ padding: '8px 11px', borderRadius: 14, fontSize: 12.5, background: m.direction === 'in' ? '#fff' : m.by === 'assistant' ? '#efe9ff' : 'var(--blue-soft)', border: '1px solid var(--line)' }}>
              {m.text}
              {m.buttons && <div className="faint" style={{ fontSize: 11, marginTop: 4 }}>Buttons: {m.buttons.map((b) => b.title).join(' · ')}</div>}
            </div>
            <div className="faint num" style={{ fontSize: 10.5, margin: '2px 4px', textAlign: m.direction === 'in' ? 'left' : 'right' }}>
              {m.direction === 'out' ? (m.by === 'assistant' ? 'AI assistant · ' : m.by === 'desk' ? 'You · ' : 'Auto · ') : ''}{fmtClock(m.at, s.settings.timeZone)}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="row" style={{ padding: 10, gap: 8, borderTop: '1px solid var(--line)' }} onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; void send({ type: 'deskReply', phone, text: text.trim() }); setText(''); }}>
        <input className="input" style={{ minHeight: 40 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply as the clinic…" aria-label="Reply" dir="auto" />
        <button className="btn btn-primary btn-sm" style={{ minHeight: 40 }} type="submit" aria-label="Send"><Icon name="send" size={16} /></button>
      </form>
      <span hidden>{now}</span>
    </>
  );
};

// ---------------------------------------------------------------- alerts

const ALERT_STYLE: Record<DeskAlert['kind'], [string, string, IconName]> = {
  doctor_call: ['var(--coral-soft)', 'var(--coral-ink)', 'stetho'],
  arrival: ['var(--mint-soft)', 'var(--mint-ink)', 'door'],
  late: ['var(--amber-soft)', 'var(--amber-ink)', 'clock'],
  next_absent: ['var(--amber-soft)', 'var(--amber-ink)', 'alert'],
  urgent: ['var(--coral-soft)', 'var(--coral-ink)', 'zap'],
  info: ['var(--blue-soft)', 'var(--blue-ink)', 'chat'],
};

const Alerts = ({ s, now, send }: { s: ClinicState; now: number; send: Send }) => {
  const open = s.alerts.filter((a) => a.open && a.kind !== 'doctor_call').slice(0, 4);
  if (!open.length) return null;
  return (
    <section className="col" style={{ gap: 8 }} aria-label="Needs attention">
      {open.map((a) => {
        const [bg, fg, icon] = ALERT_STYLE[a.kind];
        const e = a.entryId ? s.entries[a.entryId] : undefined;
        return (
          <div key={a.id} className="row rise" style={{ background: bg, borderRadius: 16, padding: '10px 12px', gap: 10, flexWrap: 'wrap' }}>
            <Icon name={icon} size={18} color={fg} />
            <span className="grow" style={{ fontWeight: 600, color: 'var(--ink)', minWidth: 200 }}>{a.text} <span className="faint" style={{ fontWeight: 500 }}>· {minutesAgo(a.at, now)}</span></span>
            {e && (a.kind === 'arrival' || a.kind === 'next_absent' || a.kind === 'late') && e.status !== 'checked_in' && (
              <button className="btn btn-sm btn-ink" onClick={() => send({ type: 'checkIn', entryId: e.id })}>Check in</button>
            )}
            {e?.phone && (a.kind === 'late' || a.kind === 'next_absent') && (
              <>
                <a className="btn btn-sm btn-ghost" href={`tel:${e.phone}`}><Icon name="phone" size={15} />Call</a>
                <button className="btn btn-sm btn-ghost" onClick={() => send({ type: 'nudge', entryId: e.id }, 'WhatsApp nudge sent')}><Icon name="chat" size={15} />Nudge</button>
              </>
            )}
            <button className="icon-btn" style={{ width: 32, height: 32, background: 'transparent', borderColor: 'transparent' }} aria-label="Dismiss" onClick={() => send({ type: 'resolveAlert', alertId: a.id })}><Icon name="x" size={16} /></button>
          </div>
        );
      })}
    </section>
  );
};

// ---------------------------------------------------------------- now with doctor

const NowCard = ({ s, now, send, onWalkIn, onUrgent }: { s: ClinicState; now: number; send: Send; onWalkIn: () => void; onUrgent: () => void }) => {
  const cur = s.nowId ? s.entries[s.nowId] : undefined;
  const elapsed = cur?.times.called ? Math.max(0, Math.round((now - cur.times.called) / 60_000)) : 0;
  const over = cur ? elapsed > cur.expectedMin : false;
  const docIn = s.doctorStatus.status === 'in';
  return (
    <section style={{ background: 'var(--ink)', color: '#fff', borderRadius: 24, padding: 18, display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr) auto', gap: 18, alignItems: 'center', boxShadow: 'var(--shadow-2)' }}>
      <div className="display num" style={{ fontSize: 64, fontWeight: 800, lineHeight: 0.9, color: 'var(--mint)', minWidth: 90 }}>{cur ? `#${cur.token}` : '—'}</div>
      <div style={{ minWidth: 0 }}>
        <div className="label" style={{ color: 'var(--mint)' }}>Now with the doctor</div>
        <div className="display" style={{ fontSize: 22, fontWeight: 800 }}>{cur ? cur.name : docIn ? 'Room is free' : 'Waiting for the doctor'}</div>
        {cur && (
          <div className="row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
            <ReasonChip reason={cur.reason} min={cur.expectedMin} />
            <span className={`pill num ${over ? 'pill-amber' : ''}`} style={over ? undefined : { background: 'rgba(255,255,255,0.1)', color: '#fff' }}>{elapsed} min in room</span>
          </div>
        )}
      </div>
      <div className="col" style={{ gap: 8 }}>
        <button className="btn btn-mint" disabled={!docIn} onClick={() => send({ type: 'callNext', by: 'desk' })}>{cur ? 'Finish & call next' : 'Call next'}<Icon name="right" size={17} /></button>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn btn-ghost-dark btn-sm grow" onClick={onWalkIn}><Icon name="plus" size={15} />Walk-in</button>
          <button className="btn btn-sm grow" style={{ background: 'var(--coral)', color: '#fff' }} onClick={onUrgent}><Icon name="zap" size={15} />Urgent</button>
        </div>
      </div>
    </section>
  );
};

// ---------------------------------------------------------------- the line

const Line = ({ s, now, send }: { s: ClinicState; now: number; send: Send }) => {
  const [menu, setMenu] = useState<string | null>(null);
  const tz = s.settings.timeZone;
  return (
    <section className="card" style={{ padding: '6px 0' }}>
      <div className="row" style={{ padding: '10px 16px', justifyContent: 'space-between' }}>
        <strong className="display" style={{ fontSize: 17 }}>Up next <span className="faint num" style={{ fontWeight: 600 }}>· {s.order.length}</span></strong>
        <span className="muted" style={{ fontSize: 12 }}>Late rule {s.settings.lateRuleMin} min · check at {s.settings.checkAheadMin} min · check-in by {s.settings.checkInBy === 'secretary' ? 'secretary only' : 'secretary or patient'}</span>
      </div>
      {s.order.length === 0 && <p className="muted" style={{ padding: '6px 16px 14px', margin: 0 }}>Nobody waiting. Add a walk-in or wait for bookings.</p>}
      {s.order.map((id, i) => {
        const e = s.entries[id];
        if (!e) return null;
        const w = waitFor(s, id, now);
        const needsCheckIn = e.status === 'booked' || e.status === 'coming' || e.status === 'here_claimed';
        const late = e.lateMoves > 0 || (i === 0 && s.doctorStatus.status === 'in' && needsCheckIn);
        return (
          <div key={id} className="rise" style={{ display: 'grid', gridTemplateColumns: '50px minmax(0,1fr) auto', gap: 12, alignItems: 'center', padding: '10px 16px', borderTop: '1px solid var(--line)', background: e.status === 'here_claimed' ? '#fffaf0' : e.urgent ? '#fff5f5' : undefined }}>
            <span className="display num" style={{ width: 46, height: 46, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 16, background: e.urgent ? 'var(--coral)' : i === 0 ? 'var(--ink)' : 'var(--paper)', color: e.urgent || i === 0 ? '#fff' : 'var(--ink)' }}>#{e.token}</span>
            <div style={{ minWidth: 0 }}>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <strong>{e.name}</strong>
                <SourceChip source={e.source} />
                <ReasonChip reason={e.reason} min={e.expectedMin} />
                <StatusChip e={e} />
                {e.pushes > 0 && <span className="pill pill-amber">pushed ×{e.pushes}</span>}
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 3 }} dir="auto">
                {e.note ? `“${e.note}” · ` : ''}<span className="num">est. {w ? fmtWait(w, tz) : '–'}</span>
              </div>
            </div>
            <div className="row" style={{ gap: 6, position: 'relative' }}>
              {needsCheckIn && <button className={`btn btn-sm ${e.status === 'here_claimed' ? 'btn-mint' : 'btn-ghost'}`} onClick={() => send({ type: 'checkIn', entryId: id })}><Icon name="check" size={15} />Check in</button>}
              {e.phone && late && <a className="btn btn-sm btn-ghost" href={`tel:${e.phone}`} aria-label={`Call ${e.name}`}><Icon name="phone" size={15} />Call</a>}
              <button className="icon-btn" style={{ width: 34, height: 34 }} aria-label={`More for ${e.name}`} aria-expanded={menu === id} onClick={() => setMenu(menu === id ? null : id)}><Icon name="plus" size={16} /></button>
              {menu === id && (
                <div className="card col rise" style={{ position: 'absolute', right: 0, top: 40, zIndex: 20, padding: 6, gap: 2, width: 210 }} onMouseLeave={() => setMenu(null)}>
                  {e.phone && <MenuItem icon="chat" text="Nudge on WhatsApp" onClick={() => { void send({ type: 'nudge', entryId: id }, 'Nudge sent'); setMenu(null); }} />}
                  <MenuItem icon="push" text="Push back one place" onClick={() => { void send({ type: 'pushBack', entryId: id }); setMenu(null); }} />
                  <div className="label" style={{ padding: '6px 8px 2px' }}>Visit type</div>
                  {(['new', 'followup', 'results', 'procedure'] as Reason[]).map((r) => (
                    <MenuItem key={r} icon={r === e.reason ? 'check' : 'clock'} text={`${REASONS[r].label} · ~${Math.round(s.settings.avgByReason[r])}m`} onClick={() => { void send({ type: 'setReason', entryId: id, reason: r }); setMenu(null); }} />
                  ))}
                  <span style={{ height: 1, background: 'var(--line)', margin: '4px 0' }} />
                  <MenuItem icon="x" text="Mark no-show" danger onClick={() => { void send({ type: 'markNoShow', entryId: id }); setMenu(null); }} />
                  <MenuItem icon="x" text="Cancel booking" danger onClick={() => { void send({ type: 'cancel', entryId: id }); setMenu(null); }} />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
};

const MenuItem = ({ icon, text, onClick, danger }: { icon: IconName; text: string; onClick: () => void; danger?: boolean }) => (
  <button onClick={onClick} className="row" style={{ border: 'none', background: 'none', padding: '8px', borderRadius: 8, fontSize: 13, fontWeight: 600, color: danger ? 'var(--coral-ink)' : 'var(--ink)', textAlign: 'left' }}
    onMouseEnter={(ev) => (ev.currentTarget.style.background = 'var(--paper)')} onMouseLeave={(ev) => (ev.currentTarget.style.background = 'none')}>
    <Icon name={icon} size={15} />{text}
  </button>
);

// ---------------------------------------------------------------- side: ranges, buffer, stats, log

const Side = ({ s, now }: { s: ClinicState; now: number }) => {
  const tz = s.settings.timeZone;
  const done = Object.values(s.entries).filter((e) => e.status === 'done');
  const waits = done.map((e) => (e.times.called && e.times.checkedIn ? (e.times.called - e.times.checkedIn) / 60_000 : null)).filter((x): x is number => x !== null);
  const avgWait = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null;
  return (
    <aside style={{ borderLeft: '1px solid var(--line)', background: '#fff', overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
        {[['Seen', String(s.seen)], ['Waiting', String(s.order.length)], ['Avg wait', avgWait === null ? '–' : `${avgWait}m`]].map(([k, v]) => (
          <div key={k} style={{ background: 'var(--paper)', borderRadius: 12, padding: '8px 10px' }}>
            <div className="display num" style={{ fontSize: 19, fontWeight: 800 }}>{v}</div>
            <div className="muted" style={{ fontSize: 10.5, fontWeight: 600 }}>{k}</div>
          </div>
        ))}
      </div>
      <section>
        <div className="label" style={{ marginBottom: 8 }}>Tonight’s ranges</div>
        {s.ranges.map((r) => {
          const used = usedMin(s, r.id);
          const cap = capacityMin(s, r);
          const total = (r.end - r.start) / 60_000;
          const pct = (v: number) => `${Math.min(100, (v / total) * 100)}%`;
          const past = r.end < now;
          return (
            <div key={r.id} style={{ marginBottom: 12, opacity: past ? 0.5 : 1 }}>
              <div className="row" style={{ justifyContent: 'space-between', fontSize: 12.5 }}>
                <strong className="num">{fmtRange(r, tz)}</strong>
                <span className="muted num">{Math.round(used)}/{Math.round(cap)} min</span>
              </div>
              <div style={{ position: 'relative', height: 10, borderRadius: 999, background: 'var(--paper)', overflow: 'hidden', marginTop: 5 }} title="Booked minutes · free minutes · protected buffer">
                <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: pct(Math.min(used, cap)), background: used >= cap ? 'var(--amber)' : 'var(--blue)', borderRadius: 999 }} />
                <span style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: pct(total - cap), background: 'repeating-linear-gradient(135deg, var(--mint) 0 4px, var(--mint-soft) 4px 8px)' }} />
              </div>
            </div>
          );
        })}
        <div className="row muted" style={{ fontSize: 11.5, gap: 6 }}>
          <span style={{ width: 14, height: 8, borderRadius: 3, background: 'repeating-linear-gradient(135deg, var(--mint) 0 3px, var(--mint-soft) 3px 6px)' }} />
          {s.settings.bufferMinPerHour} min/hour kept free for late & urgent
        </div>
      </section>
      <section>
        <div className="label" style={{ marginBottom: 8 }}>Visit lengths (learned)</div>
        {(['new', 'followup', 'results', 'procedure', 'urgent'] as Reason[]).map((r) => (
          <div key={r} className="row" style={{ justifyContent: 'space-between', fontSize: 12.5, padding: '3px 0' }}>
            <span>{REASONS[r].label}</span><strong className="num">{Math.round(s.settings.avgByReason[r])} min</strong>
          </div>
        ))}
      </section>
      <section>
        <div className="label" style={{ marginBottom: 8 }}>Activity</div>
        {s.log.slice(0, 12).map((l, i) => (
          <div key={i} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px dashed var(--line)' }}>
            <span className="faint num" style={{ marginRight: 6 }}>{fmtClock(l.at, tz)}</span>{l.text}
          </div>
        ))}
      </section>
    </aside>
  );
};

// ---------------------------------------------------------------- forms & settings

const PatientForm = ({ kind, close, send }: { kind: 'walkin' | 'urgent'; close: () => void; send: Send }) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState<Reason>('new');
  const [note, setNote] = useState('');
  const submit = async () => {
    if (!name.trim()) return;
    const r = kind === 'urgent'
      ? await send({ type: 'urgent', name: name.trim(), phone: phone.trim() || undefined, note: note.trim() }, 'Urgent case added to the front')
      : await send({ type: 'walkIn', name: name.trim(), phone: phone.trim() || undefined, reason, note: note.trim() }, 'Walk-in added');
    if (r.ok) close();
  };
  return (
    <div role="dialog" aria-modal="true" aria-label={kind === 'urgent' ? 'Add urgent case' : 'Add walk-in'} style={{ position: 'absolute', inset: 0, background: 'rgba(6,26,46,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }} onClick={close}>
      <form className="card col rise" style={{ width: 420, padding: 20, gap: 12 }} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong className="display" style={{ fontSize: 20 }}>{kind === 'urgent' ? 'Urgent case' : 'Walk-in patient'}</strong>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><Icon name="x" /></button>
        </div>
        {kind === 'urgent' && <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>Goes to the front of the line. Everyone after gets an updated estimate.</p>}
        <label className="field"><span>Patient name</span><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Phone <span className="faint" style={{ fontWeight: 500 }}>(for WhatsApp updates)</span></span><input className="input num" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+20 1xx xxx xxxx" /></label>
        {kind === 'walkin' && (
          <label className="field"><span>Visit type</span>
            <select className="select" value={reason} onChange={(e) => setReason(e.target.value as Reason)}>
              {(['new', 'followup', 'results', 'procedure'] as Reason[]).map((r) => <option key={r} value={r}>{REASONS[r].label}</option>)}
            </select>
          </label>
        )}
        <label className="field"><span>Problem</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Short description" dir="auto" /></label>
        <button className={`btn ${kind === 'urgent' ? 'btn-coral' : 'btn-primary'}`} type="submit" disabled={!name.trim()}>{kind === 'urgent' ? 'Add to the front' : 'Add to the line'}</button>
      </form>
    </div>
  );
};

const SettingsDrawer = ({ s, close, send }: { s: ClinicState; close: () => void; send: Send }) => {
  const st = s.settings;
  const num = (key: 'lateRuleMin' | 'checkAheadMin' | 'maxPushBacks' | 'bufferMinPerHour', label: string, hint: string, min: number, max: number) => (
    <label className="field">
      <span>{label}</span>
      <div className="row">
        <input type="range" min={min} max={max} value={st[key]} onChange={(e) => void send({ type: 'updateSettings', patch: { [key]: Number(e.target.value) } })} className="grow" />
        <strong className="num" style={{ width: 44, textAlign: 'right' }}>{st[key]}</strong>
      </div>
      <small className="muted">{hint}</small>
    </label>
  );
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'rgba(6,26,46,0.35)', zIndex: 50 }} onClick={close}>
      <aside role="dialog" aria-modal="true" aria-label="Clinic rules" className="col rise" onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 360, background: '#fff', padding: 20, gap: 16, overflowY: 'auto', boxShadow: 'var(--shadow-2)' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong className="display" style={{ fontSize: 20 }}>Clinic rules</strong>
          <button className="icon-btn" aria-label="Close" onClick={close}><Icon name="x" /></button>
        </div>
        <div className="field">
          <span>Who can check patients in?</span>
          {(['secretary', 'secretary_or_patient'] as const).map((v) => (
            <label key={v} className="row card" style={{ padding: 12, cursor: 'pointer', borderColor: st.checkInBy === v ? 'var(--blue)' : 'var(--line)' }}>
              <input type="radio" name="checkin" checked={st.checkInBy === v} onChange={() => void send({ type: 'updateSettings', patch: { checkInBy: v } })} />
              <span>
                <strong>{v === 'secretary' ? 'Secretary only' : 'Secretary or patient'}</strong>
                <span className="muted" style={{ display: 'block', fontSize: 12 }}>{v === 'secretary' ? 'Patients tap “I’m here”; you confirm at the desk.' : 'Patients can check themselves in from the app or WhatsApp.'}</span>
              </span>
            </label>
          ))}
        </div>
        {num('bufferMinPerHour', 'Buffer per hour', 'Minutes never booked, kept for late arrivals and urgent cases.', 0, 30)}
        {num('lateRuleMin', 'Late rule (minutes)', 'Grace before a late patient moves behind the next one.', 0, 15)}
        {num('checkAheadMin', '“Will you make it?” check', 'Minutes before the turn when we ask by WhatsApp or app.', 10, 60)}
        {num('maxPushBacks', 'Push-backs per visit', 'How often a patient can move themselves back.', 0, 3)}
        <label className="row card" style={{ padding: 12 }}>
          <input type="checkbox" checked={st.learnDurations} onChange={(e) => void send({ type: 'updateSettings', patch: { learnDurations: e.target.checked } })} />
          <span><strong>Learn visit lengths</strong><span className="muted" style={{ display: 'block', fontSize: 12 }}>Update the average for each visit type from real visits.</span></span>
        </label>
      </aside>
    </div>
  );
};

