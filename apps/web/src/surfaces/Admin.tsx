import { REASONS, SPECIALTIES, type Reason } from '@dorak/core';
import { useCallback, useEffect, useState } from 'react';
import type { Clinic, Doctor, Session, Settings } from '@dorak/core';
import { api, ApiError } from '../lib/api';
import { errorText } from '../lib/hooks';
import { useSession } from '../lib/session';
import { Icon, Logo } from '../lib/ui';

interface ClinicRecord {
  clinic: Clinic;
  doctor: Doctor;
  settings: Settings;
  sessions: Session[];
  rangeMinutes: number;
  waPhoneNumberId: string | null;
  active: boolean;
}
interface StaffRow {
  userId: string;
  role: 'owner' | 'secretary' | 'doctor';
  name: string;
  phone: string | null;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const msg = (err: unknown) => {
  // Meta's own words say what to fix
  const detail = err instanceof ApiError ? (err.body as { detail?: string } | undefined)?.detail : undefined;
  return detail ?? errorText(err instanceof ApiError ? err.code : 'network');
};

/**
 * Admin console: create clinics and doctors, set opening hours, add staff by phone number.
 * Clinic owners see only their own clinics and can manage hours and staff (not owners).
 */
export const AdminApp = ({ clinicIds, onExit }: { clinicIds?: string[]; onExit?: () => void }) => {
  const { me, logout } = useSession();
  const isAdmin = Boolean(me?.user.isAdmin);
  const [clinics, setClinics] = useState<ClinicRecord[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [reports, setReports] = useState<{ id: string; question: string; answer: string; at: string }[]>([]);

  const load = useCallback(async () => {
    try {
      if (isAdmin) setReports((await api.request<{ reports: typeof reports }>('GET', '/api/admin/assistant-reports')).reports);
      if (isAdmin) setClinics((await api.request<{ clinics: ClinicRecord[] }>('GET', '/api/admin/clinics')).clinics);
      else {
        const list = await Promise.all((clinicIds ?? []).map((id) => api.request<{ clinic: ClinicRecord }>('GET', `/api/admin/clinics/${id}`)));
        setClinics(list.map((r) => r.clinic));
      }
    } catch (err) {
      setError(msg(err));
    }
  }, [isAdmin, clinicIds]);
  useEffect(() => void load(), [load]);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--paper)', paddingTop: 'var(--sat)' }}>
      <header className="row" style={{ padding: '14px 20px', background: 'var(--ink)', color: '#fff', justifyContent: 'space-between' }}>
        <div className="row" style={{ gap: 12 }}>
          <Logo light />
          <span className="pill" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}>{isAdmin ? 'Admin' : 'Clinic owner'}</span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {onExit && <button className="btn btn-ghost-dark btn-sm" onClick={onExit}>Switch</button>}
          <button className="btn btn-ghost-dark btn-sm" onClick={() => void logout()}>Sign out</button>
        </div>
      </header>
      <main className="col" style={{ maxWidth: 980, margin: '0 auto', padding: 20, gap: 16 }}>
        {error && <p className="card" style={{ padding: 12, color: 'var(--coral-ink)', margin: 0 }}>{error}</p>}
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h1 className="display" style={{ margin: 0, fontSize: 24 }}>Clinics</h1>
          {isAdmin && <button className="btn btn-primary btn-sm" onClick={() => { setCreating(true); setSelected(null); }}><Icon name="plus" size={15} />New clinic</button>}
        </div>
        {isAdmin && <JoinRequests onApproved={load} />}
        {creating && <NewClinic onDone={async (id) => { setCreating(false); await load(); if (id) setSelected(id); }} />}
        <div className="col" style={{ gap: 10 }}>
          {clinics.map((c) => (
            <section key={c.clinic.id} className="card" style={{ padding: 16 }}>
              <button onClick={() => setSelected(selected === c.clinic.id ? null : c.clinic.id)} className="row"
                style={{ width: '100%', border: 'none', background: 'none', padding: 0, textAlign: 'left', justifyContent: 'space-between' }}>
                <span>
                  <strong className="display" style={{ fontSize: 17 }}>{c.clinic.name}</strong>
                  <span className="muted" style={{ display: 'block', fontSize: 13 }}>{c.doctor.name} · {c.clinic.area} · <code>{c.clinic.id}</code></span>
                </span>
                <span className={`pill ${c.active ? 'pill-mint' : 'pill-grey'}`}>{c.active ? 'Live' : 'Hidden'}</span>
              </button>
              {selected === c.clinic.id && <ClinicEditor record={c} isAdmin={isAdmin} onSaved={load} />}
            </section>
          ))}
          {!clinics.length && !creating && <p className="muted">No clinics yet.</p>}
        </div>
        {isAdmin && <Health />}
        {isAdmin && <Templates />}
        {isAdmin && <RulebookEditor />}
        {isAdmin && (
          <section className="col" style={{ gap: 10 }}>
            <h2 className="display" style={{ margin: '12px 0 0', fontSize: 20 }}>Reported assistant answers</h2>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Answers from the health assistant that patients flagged as wrong or offensive, newest first.</p>
            {reports.map((r) => (
              <article key={r.id} className="card col" style={{ padding: 14, gap: 6, fontSize: 14 }}>
                <span className="muted" style={{ fontSize: 12 }}>{new Date(r.at).toLocaleString()}</span>
                <span dir="auto"><strong>Patient:</strong> {r.question}</span>
                <span dir="auto"><strong>Assistant:</strong> {r.answer}</span>
              </article>
            ))}
            {!reports.length && <p className="muted" style={{ margin: 0 }}>Nothing reported.</p>}
          </section>
        )}
      </main>
    </div>
  );
};

// ---------------------------------------------------------------- running Dorak

interface JoinRequest { id: string; phone: string | null; createdAt: string; details: { doctor: string; specialty: string; syndicateId: string; fee: number; clinic: string; area: string; address: string; deskPhone: string } }

/** Doctors who asked to list their clinic. Approving makes the clinic and gives them its Doctor and Admin screens. */
const JoinRequests = ({ onApproved }: { onApproved: () => Promise<void> }) => {
  const [list, setList] = useState<JoinRequest[]>([]);
  const [note, setNote] = useState('');
  const load = useCallback(async () => setList((await api.request<{ requests: JoinRequest[] }>('GET', '/api/admin/join-requests')).requests), []);
  useEffect(() => void load().catch((err) => setNote(msg(err))), [load]);
  const decide = async (id: string, decision: 'approve' | 'reject') => {
    setNote('');
    try {
      await api.request('POST', `/api/admin/join-requests/${id}/${decision}`, {});
      setNote(decision === 'approve' ? 'Approved. Tell the doctor to sign in and set their opening hours; patients can book after that.' : 'Rejected.');
      await Promise.all([load(), onApproved()]);
    } catch (err) {
      setNote(msg(err));
    }
  };
  if (!list.length && !note) return null;
  return (
    <section className="col" style={{ gap: 10 }}>
      <h2 className="display" style={{ margin: 0, fontSize: 20 }}>Doctors asking to join</h2>
      {list.map(({ id, phone, details: d }) => (
        <article key={id} className="card col" style={{ padding: 14, gap: 6, fontSize: 14 }}>
          <strong dir="auto">{d.doctor} · {d.specialty}</strong>
          <span dir="auto">{d.clinic}, {d.address}, {d.area} · {d.fee} EGP</span>
          <span className="num">Syndicate no. {d.syndicateId} · {phone} · clinic {d.deskPhone}</span>
          <span className="muted" style={{ fontSize: 12.5 }}>Check the syndicate number before approving. Patients see this doctor right after.</span>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-primary btn-sm" onClick={() => void decide(id, 'approve')}>Approve</button>
            <button className="btn btn-ghost btn-sm" onClick={() => void decide(id, 'reject')}>Reject</button>
          </div>
        </article>
      ))}
      {note && <p role="status" className="muted" style={{ margin: 0 }}>{note}</p>}
    </section>
  );
};

interface AppError { key: string; source: string; message: string; stack: string; place: string; count: number; lastAt: string }
interface Week { users: number; newUsers: number; bookings: number; seen: number; clinics: number }

/** The week in numbers, and what broke lately. */
const Health = () => {
  const [d, setD] = useState<{ errors: AppError[]; week: Week } | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => { api.request<{ errors: AppError[]; week: Week }>('GET', '/api/admin/health').then(setD, (err) => setNote(msg(err))); }, []);
  if (!d) return note ? <p className="muted">{note}</p> : null;
  const tiles: [string, number][] = [['People', d.week.users], ['New this week', d.week.newUsers], ['Bookings this week', d.week.bookings], ['Visits done', d.week.seen], ['Active clinics', d.week.clinics]];
  return (
    <section className="col" style={{ gap: 10 }}>
      <h2 className="display" style={{ margin: '12px 0 0', fontSize: 20 }}>This week</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
        {tiles.map(([label, n]) => <div key={label} className="card col" style={{ padding: 14, gap: 2 }}><strong className="num" style={{ fontSize: 24 }}>{n}</strong><span className="muted" style={{ fontSize: 13 }}>{label}</span></div>)}
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="display" style={{ margin: 0, fontSize: 20 }}>Errors</h2>
        {d.errors.length > 0 && (
          <button className="btn btn-ghost btn-sm" onClick={() => void api.request('DELETE', '/api/admin/errors').then(() => setD({ ...d, errors: [] }), (err) => setNote(msg(err)))}>Clear</button>
        )}
      </div>
      {d.errors.map((e) => (
        <details key={e.key} className="card" style={{ padding: 14, fontSize: 14 }}>
          <summary style={{ overflowWrap: 'anywhere' }}><strong>{e.message}</strong> <span className="muted">{e.source} {e.place} · {e.count}× · {new Date(e.lastAt).toLocaleString()}</span></summary>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12, margin: '8px 0 0' }}>{e.stack || 'No more details.'}</pre>
        </details>
      ))}
      {!d.errors.length && <p className="muted" style={{ margin: 0 }}>Nothing broke.</p>}
      {note && <p className="muted" style={{ margin: 0 }}>{note}</p>}
    </section>
  );
};

interface MetaSide { numbers: { id: string; phone: string; name: string; connected: boolean }[]; templates: { name: string; status: string }[]; problem?: string }
const TEMPLATE_USE: Record<number, string> = { 0: 'Login codes', 1: 'Updates when the patient hasn’t written for a day' };

/** The message templates Meta has to approve before Dorak can write first. */
const Templates = () => {
  const [list, setList] = useState<MetaSide['templates']>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.request<MetaSide>('GET', '/api/admin/whatsapp').then((r) => { setList(r.templates); setNote(r.problem ?? ''); }, (err) => setNote(msg(err))); }, []);
  const create = async () => {
    setBusy(true);
    setNote('');
    try {
      setList((await api.request<Pick<MetaSide, 'templates'>>('POST', '/api/admin/whatsapp/templates', {})).templates);
      setNote('Sent to Meta. Approval usually takes minutes, at most a day.');
    } catch (err) {
      setNote(msg(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="col" style={{ gap: 10 }}>
      <h2 className="display" style={{ margin: '12px 0 0', fontSize: 20 }}>WhatsApp templates</h2>
      {list.map((t, n) => (
        <div key={t.name} className="row" style={{ justifyContent: 'space-between' }}>
          <span>{TEMPLATE_USE[n]} <code className="muted">{t.name}</code></span>
          <span className={`pill ${t.status === 'APPROVED' ? 'pill-mint' : 'pill-grey'}`}>{t.status.toLowerCase()}</span>
        </div>
      ))}
      {list.some((t) => t.status === 'MISSING') && <button className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void create()}>Send missing ones to Meta</button>}
      {note && <p role="status" className="muted" style={{ margin: 0 }}>{note}</p>}
    </section>
  );
};

/** Pick one of our Meta numbers: Dorak registers it and links it. The ID box next to it stays for trials and when Meta can't be asked. */
const NumberPicker = ({ clinicId, current, run, onLinked }: { clinicId: string; current: string | null; run: (f: () => Promise<unknown>, ok: string) => Promise<void>; onLinked: (id: string) => void }) => {
  const [numbers, setNumbers] = useState<MetaSide['numbers']>([]);
  const [pick, setPick] = useState(current ?? '');
  const [note, setNote] = useState('');
  useEffect(() => { api.request<MetaSide>('GET', '/api/admin/whatsapp').then((r) => setNumbers(r.numbers), (err) => setNote(msg(err))); }, []);
  if (!numbers.length) return note ? <p className="muted" style={{ margin: 0, fontSize: 13, flexBasis: '100%' }}>{note}</p> : null;
  return (
    <>
      <select className="select" style={{ width: 280, minHeight: 38 }} aria-label="WhatsApp number" value={numbers.some((n) => n.id === pick) ? pick : ''} onChange={(e) => setPick(e.target.value)}>
        <option value="">Choose a number…</option>
        {numbers.map((n) => <option key={n.id} value={n.id}>{n.phone} · {n.name}{n.connected ? '' : ' (not registered yet)'}</option>)}
      </select>
      <button className="btn btn-primary btn-sm" disabled={!numbers.some((n) => n.id === pick)} onClick={() => void run(async () => {
        await api.request('POST', `/api/admin/clinics/${clinicId}/whatsapp`, { phoneNumberId: pick });
        onLinked(pick);
      }, 'Connected. Patients can write to this number now.')}>Connect</button>
    </>
  );
};

interface ClinicInsights { reasons: { reason: Reason; n: number; median: number; p80: number; close: number }[]; hours: { hour: number; n: number }[]; recentMin: number | null; earlierMin: number | null }

/** What the clinic's real visits say: how long they take and how close the estimates were. */
const Insights = ({ id }: { id: string }) => {
  const [d, setD] = useState<ClinicInsights | null>(null);
  useEffect(() => { api.request<ClinicInsights>('GET', `/api/admin/clinics/${id}/insights`).then(setD, () => {}); }, [id]);
  if (!d) return null;
  const change = d.recentMin !== null && d.earlierMin !== null ? Math.round(d.recentMin - d.earlierMin) : null;
  return (
    <section className="col" style={{ gap: 8 }}>
      <div className="label">Real visit times</div>
      {!d.reasons.length ? <p className="muted" style={{ margin: 0, fontSize: 13 }}>No finished visits yet. After 10 of one kind, Dorak plans that kind from this doctor’s real times.</p> : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: 14, textAlign: 'left', borderSpacing: '0 6px' }}>
              <thead className="muted" style={{ fontSize: 12.5 }}><tr><th>Visit</th><th>Count</th><th>Usual</th><th>4 in 5 end by</th><th>Estimate within 5 min</th></tr></thead>
              <tbody>{d.reasons.map((r) => <tr key={r.reason} className="num"><td>{REASONS[r.reason].label}</td><td>{r.n}</td><td>{Math.round(r.median)} min</td><td>{Math.round(r.p80)} min</td><td>{Math.round(r.close * 100)}%</td></tr>)}</tbody>
            </table>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Busiest hours: {d.hours.map((h) => `${h.hour}:00`).join(', ')}.
            {change !== null && ` Last 30 days: ${change === 0 ? 'same pace as the 30 before' : `${Math.abs(change)} min ${change < 0 ? 'faster' : 'slower'} per visit than the 30 before`}.`}
          </p>
        </>
      )}
    </section>
  );
};

// ---------------------------------------------------------------- rule book

interface Rulebook { shared: string[]; health: string[]; whatsapp: string[] }
interface RulebookDetail { rulebook: Rulebook; isDefault: boolean; updatedAt: string | null }
type Part = keyof Rulebook;
const PARTS: { key: Part; title: string; hint: string }[] = [
  { key: 'shared', title: 'Both assistants', hint: 'Rules the health assistant and the WhatsApp assistant both follow.' },
  { key: 'health', title: 'Health assistant only', hint: 'The in-app chat. It writes its own replies, so these rules shape what patients read.' },
  { key: 'whatsapp', title: 'WhatsApp assistant only', hint: 'It only works out what a message means (book, cancel, late…); the replies themselves are fixed by the app.' },
];
const toText = (b: Rulebook): Record<Part, string> => ({ shared: b.shared.join('\n'), health: b.health.join('\n'), whatsapp: b.whatsapp.join('\n') });
const toLines = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);

/** The rules both AI assistants follow. Saved in the database and used on the next message; no app update needed. */
const RulebookEditor = () => {
  const [detail, setDetail] = useState<RulebookDetail | null>(null);
  const [text, setText] = useState<Record<Part, string>>({ shared: '', health: '', whatsapp: '' });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const show = (d: RulebookDetail) => {
    setDetail(d);
    setText(toText(d.rulebook));
  };
  useEffect(() => {
    api.request<RulebookDetail>('GET', '/api/admin/rulebook').then(show, (err) => setNote(msg(err)));
  }, []);

  const send = async (method: 'PUT' | 'DELETE', ok: string) => {
    setBusy(true);
    setNote('');
    try {
      const body = method === 'PUT' ? { rulebook: { shared: toLines(text.shared), health: toLines(text.health), whatsapp: toLines(text.whatsapp) } } : undefined;
      show(await api.request<RulebookDetail>(method, '/api/admin/rulebook', body));
      setNote(ok);
    } catch (err) {
      setNote(msg(err));
    } finally {
      setBusy(false);
      setConfirmReset(false);
    }
  };

  const changed = detail !== null && PARTS.some((p) => toLines(text[p.key]).join('\n') !== detail.rulebook[p.key].join('\n'));
  return (
    <section className="col" style={{ gap: 10 }}>
      <h2 className="display" style={{ margin: '12px 0 0', fontSize: 20 }}>Assistant rule book</h2>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        One rule per line, written to the assistant (“You…”). Saved rules apply to the next message. The app’s own rules
        (who can check in, the late rule) are still enforced by the queue whatever is written here, and emergency advice always comes first.
      </p>
      {detail && (
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>
          {detail.isDefault ? 'Using Dorak’s starting rules.' : `Last saved ${new Date(detail.updatedAt ?? '').toLocaleString()}.`}
        </p>
      )}
      {PARTS.map((p) => (
        <label key={p.key} className="card col" style={{ padding: 14, gap: 6 }}>
          <strong style={{ fontSize: 15 }}>{p.title}</strong>
          <span className="muted" style={{ fontSize: 12 }}>{p.hint}</span>
          <textarea className="textarea" dir="auto" rows={Math.max(3, toLines(text[p.key]).length + 1)} value={text[p.key]}
            disabled={!detail || busy} onChange={(e) => setText({ ...text, [p.key]: e.target.value })} style={{ fontSize: 14 }} />
          <span className="muted" style={{ fontSize: 11 }}>{toLines(text[p.key]).length} rules</span>
        </label>
      ))}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn btn-primary btn-sm" disabled={!changed || busy} onClick={() => void send('PUT', 'Rule book saved. The assistants use it from the next message.')}>Save rule book</button>
        {changed && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => detail && setText(toText(detail.rulebook))}>Undo changes</button>}
        {detail && !detail.isDefault && (confirmReset
          ? <button className="btn btn-ghost btn-sm" style={{ color: 'var(--coral-ink)' }} disabled={busy} onClick={() => void send('DELETE', 'Back to Dorak’s starting rules.')}>Yes, replace all rules with the starting ones</button>
          : <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setConfirmReset(true)}>Reset to starting rules</button>)}
      </div>
      {note && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{note}</p>}
    </section>
  );
};

// ---------------------------------------------------------------- create

/** "30.0626, 31.2197" (what Google Maps copies) → coordinates, or null when it isn't a valid pair. */
export const parseLatLng = (text: string): { lat: number; lng: number } | null => {
  const m = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};

const NewClinic = ({ onDone }: { onDone: (id?: string) => void }) => {
  const [f, setF] = useState({ id: '', name: '', area: '', address: '', deskPhone: '', location: '', doctor: '', specialty: '', fee: '300', waPhoneNumberId: '' });
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async () => {
    setError('');
    const at = parseLatLng(f.location);
    if (f.location.trim() && !at) return setError('Location must look like 30.0626, 31.2197');
    try {
      const r = await api.request<{ clinic: ClinicRecord }>('POST', '/api/admin/clinics', {
        ...(f.id.trim() ? { id: f.id.trim() } : {}),
        clinic: { name: f.name, area: f.area, address: f.address, deskPhone: f.deskPhone, ...at },
        doctor: { name: f.doctor, specialty: f.specialty, fee: Number(f.fee) || 0 },
        sessions: [0, 1, 2, 3, 4, 6].map((weekday) => ({ weekday, start: '18:00', end: '22:00' })),
        rangeMinutes: 60,
        waPhoneNumberId: f.waPhoneNumberId.trim() || null,
      });
      onDone(r.clinic.clinic.id);
    } catch (err) {
      setError(msg(err));
    }
  };
  const field = (k: keyof typeof f, label: string, extra: Record<string, unknown> = {}) => (
    <label className="field"><span>{label}</span><input className="input" value={f[k]} onChange={set(k)} {...extra} /></label>
  );
  return (
    <form className="card col" style={{ padding: 16, gap: 10 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="label">New clinic</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        {field('name', 'Clinic name')}
        {field('area', 'Area (e.g. Zamalek)')}
        {field('address', 'Address')}
        {field('deskPhone', 'Desk phone', { type: 'tel' })}
        {field('location', 'Location: lat, lng (optional, copy from Google Maps)', { placeholder: '30.0626, 31.2197', inputMode: 'decimal' })}
        {field('doctor', 'Doctor’s name')}
        {field('specialty', 'Specialty', { list: 'dorak-specialties', placeholder: 'e.g. Dentistry, ENT, Orthopedics' })}
        <datalist id="dorak-specialties">{SPECIALTIES.map((sp) => <option key={sp.id} value={sp.en} />)}</datalist>
        {field('fee', 'Fee (EGP)', { inputMode: 'numeric' })}
        {field('id', 'Short id (optional, e.g. dr-mona-zamalek)')}
        {field('waPhoneNumberId', 'WhatsApp phone number ID, or OpenWA session ID on a trial (optional)')}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>Starts open Sat–Thu 6–10 PM. Change the hours after creating it.</p>
      {error && <p style={{ margin: 0, color: 'var(--coral-ink)' }}>{error}</p>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => onDone()}>Cancel</button>
        <button className="btn btn-primary btn-sm" disabled={!f.name.trim() || !f.doctor.trim()}>Create clinic</button>
      </div>
    </form>
  );
};

// ---------------------------------------------------------------- edit

const ClinicEditor = ({ record, isAdmin, onSaved }: { record: ClinicRecord; isAdmin: boolean; onSaved: () => Promise<void> }) => {
  const id = record.clinic.id;
  const [sessions, setSessions] = useState<Session[]>(record.sessions);
  const [rangeMinutes, setRangeMinutes] = useState(record.rangeMinutes);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [add, setAdd] = useState({ phone: '', name: '', role: 'secretary' as StaffRow['role'] });
  const [wa, setWa] = useState(record.waPhoneNumberId ?? '');
  const [photo, setPhoto] = useState(record.doctor.photo ?? '');
  const c0 = record.clinic;
  const [where, setWhere] = useState(c0.lat !== undefined && c0.lng !== undefined ? `${c0.lat}, ${c0.lng}` : '');
  const [note, setNote] = useState('');

  const loadStaff = useCallback(async () => {
    const r = await api.request<{ staff: StaffRow[] }>('GET', `/api/admin/clinics/${id}`);
    setStaff(r.staff);
  }, [id]);
  useEffect(() => void loadStaff().catch((err) => setNote(msg(err))), [loadStaff]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setNote('');
    try {
      await fn();
      setNote(ok);
      await onSaved();
    } catch (err) {
      setNote(msg(err));
    }
  };

  const toggleDay = (weekday: number) =>
    setSessions(sessions.some((s) => s.weekday === weekday) ? sessions.filter((s) => s.weekday !== weekday) : [...sessions, { weekday, start: '18:00', end: '22:00' }]);
  const setTime = (weekday: number, key: 'start' | 'end', v: string) =>
    setSessions(sessions.map((s) => (s.weekday === weekday ? { ...s, [key]: v } : s)));

  return (
    <div className="col" style={{ gap: 16, marginTop: 14, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
      <Details record={record} run={run} />

      <section className="col" style={{ gap: 8 }}>
        <div className="label">Opening hours ({record.settings.timeZone})</div>
        {DAYS.map((d, weekday) => {
          const s = sessions.find((x) => x.weekday === weekday);
          return (
            // the two times share the width that's left, so a row fits a phone
            <div key={d} style={{ display: 'grid', gridTemplateColumns: '58px minmax(0, 1fr) auto minmax(0, 1fr)', alignItems: 'center', gap: 6 }}>
              <label className="row" style={{ gap: 6 }}>
                <input type="checkbox" checked={Boolean(s)} onChange={() => toggleDay(weekday)} /> {d}
              </label>
              {s ? (
                <>
                  <input className="input num adm-time" type="time" value={s.start} onChange={(e) => setTime(weekday, 'start', e.target.value)} />
                  <span className="muted">to</span>
                  <input className="input num adm-time" type="time" value={s.end} onChange={(e) => setTime(weekday, 'end', e.target.value)} />
                </>
              ) : <span className="faint" style={{ gridColumn: 'span 3' }}>Closed</span>}
            </div>
          );
        })}
        <label className="row" style={{ gap: 8 }}>
          <span>Each booking range is</span>
          <select className="select" style={{ width: 120, minHeight: 38 }} value={rangeMinutes} onChange={(e) => setRangeMinutes(Number(e.target.value))}>
            {[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
        <button className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}
          onClick={() => void run(() => api.request('PUT', `/api/admin/clinics/${id}/schedule`, { sessions, rangeMinutes }), 'Hours saved.')}>
          Save hours
        </button>
      </section>

      <section className="col" style={{ gap: 8 }}>
        <div className="label">Staff</div>
        {staff.map((s) => (
          <div key={`${s.userId}-${s.role}`} className="row" style={{ justifyContent: 'space-between' }}>
            <span><strong>{s.name || 'No name yet'}</strong> <span className="muted num">{s.phone}</span> <span className="pill pill-blue">{s.role}</span></span>
            {(isAdmin || s.role !== 'owner') && (
              <button className="btn btn-ghost btn-sm" onClick={() => void run(async () => {
                await api.request('DELETE', `/api/admin/clinics/${id}/staff/${s.userId}/${s.role}`);
                await loadStaff();
              }, 'Removed.')}>Remove</button>
            )}
          </div>
        ))}
        <form className="row" style={{ gap: 8, flexWrap: 'wrap' }} onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api.request('POST', `/api/admin/clinics/${id}/staff`, add);
            setAdd({ phone: '', name: '', role: add.role });
            await loadStaff();
          }, 'Added. They sign in with that number.');
        }}>
          <input className="input num" style={{ width: 160, minHeight: 38 }} type="tel" placeholder="Mobile" value={add.phone} onChange={(e) => setAdd({ ...add, phone: e.target.value })} />
          <input className="input" style={{ width: 160, minHeight: 38 }} placeholder="Name" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} />
          <select className="select" style={{ width: 130, minHeight: 38 }} value={add.role} onChange={(e) => setAdd({ ...add, role: e.target.value as StaffRow['role'] })}>
            <option value="secretary">Secretary</option>
            <option value="doctor">Doctor</option>
            {isAdmin && <option value="owner">Owner</option>}
          </select>
          <button className="btn btn-primary btn-sm" disabled={!add.phone.trim()}>Add staff</button>
        </form>
      </section>

      <section className="col" style={{ gap: 8 }}>
        <div className="label">Clinic location</div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input className="input num" style={{ width: 240, minHeight: 38 }} placeholder="30.0626, 31.2197" inputMode="decimal" value={where} onChange={(e) => setWhere(e.target.value)} aria-label="Clinic location, latitude and longitude" />
          <button className="btn btn-ghost btn-sm" onClick={() => {
            const at = parseLatLng(where);
            if (where.trim() && !at) return setNote('Location must look like 30.0626, 31.2197');
            const { id: _id, lat: _lat, lng: _lng, ...rest } = c0;
            void run(() => api.request('PATCH', `/api/admin/clinics/${id}`, { clinic: { ...rest, ...at } }), 'Location saved. Patients see it on the map now.');
          }}>Save</button>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>In Google Maps, long-press the clinic and copy the two numbers. Patients see the clinic on the map of their live turn.</p>
      </section>

      <RoomFloor id={id} settings={record.settings} run={run} />

      <section className="col" style={{ gap: 8 }}>
        <div className="label">Doctor photo</div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {photo && <img src={photo} alt="" width={44} height={44} style={{ borderRadius: 999, objectFit: 'cover' }} />}
          <input className="input" style={{ width: 320, minHeight: 38 }} placeholder="https://… or /doctors/mona.jpg" value={photo} onChange={(e) => setPhoto(e.target.value)} />
          <button className="btn btn-ghost btn-sm" onClick={() => void run(() => api.request('PATCH', `/api/admin/clinics/${id}`, { doctor: { ...docFields(record.doctor), photo: photo.trim() } }), 'Photo saved.')}>Save</button>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>Use only photos you have the rights to. Put app-bundled files in apps/web/public/doctors/.</p>
      </section>

      {isAdmin && (
        <section className="col" style={{ gap: 8 }}>
          <div className="label">WhatsApp and visibility</div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <NumberPicker clinicId={id} current={record.waPhoneNumberId} run={run} onLinked={setWa} />
            <button className="btn btn-ghost btn-sm" onClick={() => void run(() => api.request('PATCH', `/api/admin/clinics/${id}`, { active: !record.active }), record.active ? 'Hidden from patients.' : 'Live for patients.')}>
              {record.active ? 'Hide from patients' : 'Make live'}
            </button>
          </div>
          <details>
            <summary className="muted" style={{ fontSize: 13 }}>Paste an ID instead (Meta’s ID, not the phone number)</summary>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <input className="input num" style={{ width: 240, minHeight: 38 }} placeholder="WhatsApp phone number ID" value={wa} onChange={(e) => setWa(e.target.value)} />
              <button className="btn btn-ghost btn-sm" onClick={() => void run(() => api.request('PATCH', `/api/admin/clinics/${id}`, { waPhoneNumberId: wa.trim() || null }), 'WhatsApp number saved.')}>Save</button>
            </div>
          </details>
        </section>
      )}
      <Insights id={id} />
      {isAdmin && <DeleteClinic record={record} onDeleted={onSaved} />}
      {note && <p className="muted" style={{ margin: 0 }}>{note}</p>}
    </div>
  );
};

/** The clinic's and doctor's details: what patients see on the doctor list, the booking and the ticket. */
const Details = ({ record, run }: { record: ClinicRecord; run: (f: () => Promise<unknown>, ok: string) => Promise<void> | void }) => {
  const c = record.clinic, d = record.doctor;
  const [f, setF] = useState({ name: c.name, area: c.area, address: c.address, deskPhone: c.deskPhone, doctor: d.name, specialty: d.specialty, fee: String(d.fee) });
  const field = (key: keyof typeof f, label: string, extra: { inputMode?: 'numeric' | 'tel'; placeholder?: string } = {}) => (
    <label className="col" style={{ gap: 4 }}>
      <span className="muted" style={{ fontSize: 12.5 }}>{label}</span>
      <input className="input" style={{ minHeight: 38, width: '100%' }} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} dir="auto" {...extra} />
    </label>
  );
  const fee = Number(f.fee.replace(/\D/g, ''));
  const { id: _id, ...clinic } = c;
  return (
    <section className="col" style={{ gap: 8 }}>
      <div className="label">Clinic and doctor</div>
      {field('name', 'Clinic name')}
      {field('area', 'Area (e.g. Zamalek)')}
      {field('address', 'Address')}
      {field('deskPhone', 'Desk phone', { inputMode: 'tel' })}
      {field('doctor', 'Doctor’s name')}
      {field('specialty', 'Specialty', { placeholder: 'e.g. Pediatrician, Dentist' })}
      {field('fee', 'Fee (EGP)', { inputMode: 'numeric' })}
      <button className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }} disabled={!f.name.trim() || !f.doctor.trim()}
        onClick={() => void run(() => api.request('PATCH', `/api/admin/clinics/${c.id}`, {
          clinic: { ...clinic, name: f.name.trim(), area: f.area.trim(), address: f.address.trim(), deskPhone: f.deskPhone.trim() },
          doctor: { ...docFields(d), name: f.doctor.trim(), specialty: f.specialty.trim(), fee },
        }), 'Details saved. Patients see them now.')}>Save details</button>
    </section>
  );
};

/** Delete a clinic for good, after typing its name. The server refuses while patients have upcoming visits there. */
const DeleteClinic = ({ record, onDeleted }: { record: ClinicRecord; onDeleted: () => Promise<void> }) => {
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const name = record.clinic.name;
  if (!asking) return <button className="btn btn-danger btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setAsking(true)}>Delete clinic…</button>;
  return (
    <section className="col" style={{ gap: 8, padding: 12, borderRadius: 14, background: 'var(--coral-soft, #FFF1F0)' }}>
      <div className="label">Delete {name}?</div>
      <p style={{ margin: 0, fontSize: 13.5 }}>This deletes its hours, staff, evenings and bookings for good. Patients keep their own visit history. To take it off the app for now, use “Hide from patients” instead.</p>
      <input className="input" style={{ minHeight: 38, width: '100%' }} placeholder={`Type “${name}” to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)} dir="auto" />
      {error && <p style={{ margin: 0, color: 'var(--coral-ink)' }}>{error}</p>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn btn-ghost btn-sm" onClick={() => { setAsking(false); setTyped(''); setError(''); }}>Cancel</button>
        <button className="btn btn-danger btn-sm" disabled={typed.trim() !== name.trim()} onClick={async () => {
          try {
            await api.request('DELETE', `/api/admin/clinics/${record.clinic.id}`);
            await onDeleted();
          } catch (err) {
            setError(err instanceof ApiError && err.code === 'clinic_has_bookings'
              ? 'Patients still have upcoming visits here. Cancel them from the desk, or hide the clinic from patients instead.'
              : msg(err));
          }
        }}>Delete for good</button>
      </div>
    </section>
  );
};

/** The doctor fields the admin API accepts (everything but the id). */
const docFields = ({ id: _id, ...d }: Doctor) => d;

/** Where patients go when it's their turn: shown on the live turn, the pass and the lock screen. */
const RoomFloor = ({ id, settings, run }: { id: string; settings: Settings; run: (f: () => Promise<unknown>, ok: string) => Promise<void> | void }) => {
  const [room, setRoom] = useState(settings.room);
  const [floor, setFloor] = useState(settings.floor ?? '');
  return (
    <section className="col" style={{ gap: 8 }}>
      <div className="label">Room and floor</div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input className="input" style={{ width: 160, minHeight: 38 }} placeholder="Room 2" value={room} onChange={(e) => setRoom(e.target.value)} aria-label="Room" />
        <input className="input" style={{ width: 160, minHeight: 38 }} placeholder="Floor 2" value={floor} onChange={(e) => setFloor(e.target.value)} aria-label="Floor" />
        <button className="btn btn-ghost btn-sm" disabled={!room.trim()} onClick={() => void run(() => api.request('PATCH', `/api/admin/clinics/${id}`, { settings: { room: room.trim(), floor: floor.trim() } }), 'Saved.')}>Save</button>
      </div>
    </section>
  );
};
