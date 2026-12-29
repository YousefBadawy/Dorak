import { lazy, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { rangesFor, defaultSettings, SPECIALTIES, type SpecialtyId } from '@dorak/core';
import { scheduleReminders } from '../lib/reminders';
import { api, ApiError, type Me, type PublicClinic } from '../lib/api';
import { remoteBackend } from '../lib/backend';
import { BackendContext, MeContext, errorText, useClinic, type MeApi } from '../lib/hooks';
import { registerPush } from '../lib/push';
import { plip } from '../lib/feel';
import { LEGAL_VERSION, useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { Icon, Logo } from '../lib/ui';
import { PatientApp, type DayPick } from './Patient';
import { PatientLanding } from './PatientLanding';
// A signed-in patient never downloads the staff screens (main.tsx shows nothing while one loads).
const AdminApp = lazy(() => import('./Admin').then((m) => ({ default: m.AdminApp })));
const DeskApp = lazy(() => import('./Desk').then((m) => ({ default: m.DeskApp })));
const DoctorApp = lazy(() => import('./Doctor').then((m) => ({ default: m.DoctorApp })));
const WhatsAppSim = lazy(() => import('./WhatsApp').then((m) => ({ default: m.WhatsAppSim })));

type Mode =
  | { kind: 'patient' }
  | { kind: 'desk'; clinicId: string }
  | { kind: 'doctor'; clinicId: string }
  | { kind: 'admin'; clinicIds?: string[] };

const modeKey = (m: Mode) => (m.kind === 'desk' || m.kind === 'doctor' ? `${m.kind}:${m.clinicId}` : m.kind);
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

/** What a signed-in person can open: their staff roles, the admin console, and the patient app. */
const modesFor = (me: Me): Mode[] => {
  const out: Mode[] = [];
  for (const r of me.roles) {
    if (r.role === 'owner' || r.role === 'secretary') {
      if (!out.some((m) => m.kind === 'desk' && m.clinicId === r.clinicId)) out.push({ kind: 'desk', clinicId: r.clinicId });
    }
    if (r.role === 'doctor') out.push({ kind: 'doctor', clinicId: r.clinicId });
  }
  const owned = me.roles.filter((r) => r.role === 'owner').map((r) => r.clinicId);
  if (me.user.isAdmin) out.push({ kind: 'admin' });
  else if (owned.length) out.push({ kind: 'admin', clinicIds: owned });
  out.push({ kind: 'patient' });
  return out;
};

export const Workspace = ({ me }: { me: Me }) => {
  const modes = useMemo(() => modesFor(me), [me]);
  const saved = store.get('dorak-mode');
  const pick = store.get('dorak-role-pick');
  const picked = pick === 'doctor' ? modes.find((m) => m.kind === 'doctor') : pick === 'desk' ? modes.find((m) => m.kind === 'desk') : pick === 'patient' ? modes.find((m) => m.kind === 'patient') : undefined;
  // Picked a staff role this number does not have: say so instead of silently opening the patient app.
  const missingRole = (pick === 'doctor' || pick === 'desk') && !picked ? pick : null;
  const [mode, setMode] = useState<Mode | null>(() =>
    modes.find((m) => modeKey(m) === saved) ?? picked ?? (missingRole ? null : modes.length === 1 ? modes[0]! : null));
  const choose = (m: Mode | null) => {
    store.set('dorak-mode', m ? modeKey(m) : null);
    setMode(m);
  };

  useEffect(() => void registerPush(), []);

  if (!mode) return <ModeChooser me={me} modes={modes} choose={choose} missing={missingRole} />;
  const switcher = modes.length > 1 ? () => choose(null) : undefined;

  const roleSwitch = modes.length > 1 ? <RoleSwitch modes={modes} mode={mode} choose={choose} /> : undefined;

  switch (mode.kind) {
    case 'admin':
      return <AdminApp clinicIds={mode.clinicIds} onExit={switcher} />;
    case 'desk':
      return (
        <ClinicBackend clinicId={mode.clinicId} day="current">
          {/* Development: #whatsapp plays a patient on WhatsApp against this clinic. */}
          {import.meta.env.DEV && location.hash.replace(/^#\/?/, '') === 'whatsapp'
            ? <><WhatsAppSim fullscreen /><StaffBar onSwitch={switcher} /></>
            : <DeskApp fullscreen account={<AccountButtons onSwitch={switcher} />} roleSwitch={roleSwitch} />}
        </ClinicBackend>
      );
    case 'doctor':
      return (
        <ClinicBackend clinicId={mode.clinicId} day="current">
          <DoctorApp fullscreen account={<>{roleSwitch}<AccountButtons onSwitch={switcher} /></>} />
        </ClinicBackend>
      );
    case 'patient':
      return <PatientHome me={me} onSwitch={switcher} roleSwitch={roleSwitch} />;
  }
};

/** One tap between the apps this account can open. Shown in each app's settings; "Switch" still opens the full list. */
const RoleSwitch = ({ modes, mode, choose }: { modes: Mode[]; mode: Mode; choose: (m: Mode) => void }) => {
  const i = useT();
  return (
    <div className="st-langs" role="group" aria-label={i.t('common.switch')} style={{ flexWrap: 'wrap' }}>
      {modes.map((m) => {
        const on = modeKey(m) === modeKey(mode);
        // staff at two clinics: say which one
        const clinic = 'clinicId' in m && modes.filter((o) => o.kind === m.kind).length > 1 ? ` · ${m.clinicId}` : '';
        return <button key={modeKey(m)} className={on ? 'on' : ''} aria-pressed={on} style={{ width: 'auto', padding: '0 12px' }} onClick={() => choose(m)}>{i.t(`role.${m.kind}`)}{clinic}</button>;
      })}
    </div>
  );
};

const MODE_LABEL = { patient: 'Book as a patient', desk: 'Secretary desk', doctor: 'Doctor app', admin: 'Admin console' } as const;

const ModeChooser = ({ me, modes, choose, missing }: { me: Me; modes: Mode[]; choose: (m: Mode) => void; missing?: string | null }) => {
  const { logout } = useSession();
  return (
    <div className="dk lt ap fx" style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', paddingTop: 'var(--sat)' }}>
      <div className="col" style={{ width: '100%', maxWidth: 420, padding: '36px 22px', gap: 14 }}>
        <Logo />
        <div className="ap-title" style={{ fontSize: 28 }}>Hi {me.user.name.replace(/^Dr\.?\s+/i, '').split(' ')[0]}, open…</div>
        {missing && (
          <p className="role-missing">This number isn’t registered as a {missing === 'doctor' ? 'doctor' : 'secretary'} at any clinic yet. Ask the clinic owner to add you in Admin → Staff, then sign in again.{missing === 'doctor' && ' Have your own clinic? Ask to join below.'}</p>
        )}
        {missing === 'doctor' && <JoinAsDoctor name={me.user.name} />}
        {modes.map((m) => (
          <button key={modeKey(m)} className="btn btn-ghost btn-lg btn-block ap-pick" style={{ justifyContent: 'space-between' }} onClick={() => choose(m)}>
            <span>{MODE_LABEL[m.kind]}{'clinicId' in m ? ` · ${m.clinicId}` : ''}</span><Icon name="right" size={18} />
          </button>
        ))}
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => void logout()}>Sign out</button>
      </div>
    </div>
  );
};

/** A doctor nobody has added yet asks to list their clinic; Dorak checks the syndicate number, then approves. */
const JoinAsDoctor = ({ name }: { name: string }) => {
  const i = useT();
  const [f, setF] = useState({ doctor: name, specialty: '', syndicateId: '', fee: '', clinic: '', area: '', address: '', deskPhone: '' });
  const [status, setStatus] = useState<'loading' | 'pending' | 'approved' | 'rejected' | null>('loading');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.request<{ status: 'pending' | 'approved' | 'rejected' | null }>('GET', '/api/me/join-request').then((r) => setStatus(r.status), () => setStatus(null));
  }, []);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.request('POST', '/api/me/join-request', { ...f, fee: Number(f.fee) });
      setStatus('pending');
    } catch (err) {
      setError(errorText(err instanceof ApiError ? err.code : 'network', i.lang));
    } finally {
      setBusy(false);
    }
  };
  const field = (k: keyof typeof f, extra: { type?: string; inputMode?: 'numeric'; list?: string; min?: number } = {}) => (
    <label className="field"><span>{i.t(`join.${k}`)}</span><input className="input" dir="auto" required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} /></label>
  );
  if (status === 'loading') return null;
  if (status === 'pending') return <p role="status" className="card" style={{ margin: 0, padding: 14 }} dir={i.dir}>{i.t('join.pending')}</p>;
  if (!open) return (
    <div className="col" style={{ gap: 8 }} dir={i.dir}>
      {status === 'rejected' && <p style={{ margin: 0 }}>{i.t('join.rejected')}</p>}
      <button className="btn btn-primary btn-lg btn-block" onClick={() => setOpen(true)}>{i.t('join.open')}</button>
    </div>
  );
  return (
    <form className="card col" style={{ padding: 16, gap: 10 }} dir={i.dir} lang={i.lang} onSubmit={(e) => void send(e)}>
      <strong>{i.t('join.open')}</strong>
      {field('doctor')}
      {field('specialty', { list: 'join-specialties' })}
      <datalist id="join-specialties">{SPECIALTIES.map((s) => <option key={s.id} value={i.lang === 'ar' ? s.ar : s.en} />)}</datalist>
      {field('syndicateId')}
      {field('clinic')}
      {field('area')}
      {field('address')}
      {field('deskPhone', { type: 'tel' })}
      {field('fee', { type: 'number', inputMode: 'numeric', min: 0 })}
      {error && <p role="alert" style={{ margin: 0, color: 'var(--coral-ink)' }}>{error}</p>}
      <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{i.t('join.send')}</button>
    </form>
  );
};

/** Switch role and sign out, placed in a staff screen's own header. */
const AccountButtons = ({ onSwitch }: { onSwitch?: () => void }) => {
  const { logout } = useSession();
  const i = useT();
  return (
    <>
      {onSwitch && <button className="btn btn-ghost btn-sm" onClick={onSwitch}>{i.t('common.switch')}</button>}
      <button className="btn btn-ghost btn-sm" onClick={() => void logout()} aria-label={i.t('common.signOut')}><Icon name="door" size={16} /><span className="hide-narrow">{i.t('common.signOut')}</span></button>
    </>
  );
};

/** Small floating bar for screens without a header of their own (the WhatsApp simulator). */
const StaffBar = ({ onSwitch }: { onSwitch?: () => void }) => {
  const { logout } = useSession();
  const i = useT();
  return (
    <nav className="dk lt ap fx row" dir={i.dir} aria-label="Account" style={{ position: 'fixed', insetInlineEnd: 12, bottom: 'calc(12px + var(--sab))', zIndex: 100, gap: 6, padding: 4, borderRadius: 999, background: 'var(--surface-2)', border: '1px solid var(--border-2)', minHeight: 'auto' }}>
      {onSwitch && <button className="dk-langbtn" style={{ border: 'none' }} onClick={onSwitch}>{i.t('common.switch')}</button>}
      <button className="dk-langbtn" style={{ border: 'none' }} onClick={() => void logout()}>{i.t('common.signOut')}</button>
    </nav>
  );
};

// ---------------------------------------------------------------- one clinic evening from the server

/** Loading: a skeleton of the board right away (no spinner); a quiet line only if it takes a while. */
const Connecting = () => {
  const i = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="dk lt ap fx" dir={i.dir} lang={i.lang} style={{ minHeight: '100vh', paddingTop: 'var(--sat)' }} aria-busy="true">
      <div className="col" style={{ maxWidth: 560, margin: '0 auto', padding: '56px 16px', gap: 16 }}>
        <div className="skel" style={{ height: 40, width: '55%' }} />
        <div className="skel" style={{ height: 190, borderRadius: 22 }} />
        <div className="skel" style={{ height: 140, borderRadius: 22 }} />
        {slow && <p role="status" style={{ textAlign: 'center', color: 'var(--muted)', margin: 0 }}>{i.t('net.reconnecting')}</p>}
      </div>
    </div>
  );
};

/** Couldn't load: say so plainly and offer the way out. */
const LoadError = ({ text, retry }: { text: string; retry: () => void }) => {
  const i = useT();
  return (
    <div className="dk lt ap fx" dir={i.dir} lang={i.lang} style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="state" role="alert">
        <span className="state-icon"><Icon name="alert" size={30} color="var(--amber)" /></span>
        <h2>{i.t('err.load')}</h2>
        <p>{text}</p>
        <button className="btn btn-primary btn-lg" onClick={retry}>{i.t('err.retry')}</button>
      </div>
    </div>
  );
};

const WaitForState = ({ children }: { children: ReactNode }) => (useClinic() ? <>{children}</> : <Connecting />);

export const ClinicBackend = ({ clinicId, day, children }: { clinicId: string; day: string; children: ReactNode }) => {
  // Created inside the effect so every mount gets its own socket (a useMemo'd one is closed by the
  // first cleanup and then reused dead, which is what React StrictMode's remount does in dev).
  const [backend, setBackend] = useState<ReturnType<typeof remoteBackend> | null>(null);
  useEffect(() => {
    const b = remoteBackend({ clinicId, day });
    setBackend(b);
    return () => b.close();
  }, [clinicId, day]);
  if (!backend) return <Connecting />;
  return (
    <BackendContext.Provider value={backend}>
      <WaitForState>{children}</WaitForState>
    </BackendContext.Provider>
  );
};

// ---------------------------------------------------------------- patients

/** Open evenings that still have a range ahead, for the next week. */
const bookableDays = (clinic: PublicClinic) => {
  const cfg = { sessions: clinic.sessions, rangeMinutes: clinic.rangeMinutes, settings: defaultSettings(clinic.timeZone) };
  return clinic.openDays.filter((d) => rangesFor(cfg, d).some((r) => r.end > Date.now())).slice(0, 7);
};

/** The day a patient's app should show: their upcoming booking there, else the next open evening. */
const patientDay = async (clinic: PublicClinic): Promise<string> => {
  const { bookings } = await api.bookings().catch(() => ({ bookings: [] }));
  // a booking left open on a past day (never checked in or closed) has no live evening to show
  const active = bookings.find((b) => b.clinicId === clinic.id && b.day >= clinic.currentDay && ['booked', 'coming', 'here_claimed', 'checked_in', 'with_doctor'].includes(b.status));
  if (active) return active.day;
  return bookableDays(clinic)[0] ?? clinic.currentDay;
};

const PatientHome = ({ me, onSwitch, roleSwitch }: { me: Me; onSwitch?: () => void; roleSwitch?: ReactNode }) => {
  const { setMe, reload, logout } = useSession();
  const [clinicId, setClinicId] = useState<string | null>(() => store.get('dorak-clinic'));
  const [day, setDay] = useState<string | null>(null);
  const [days, setDays] = useState<Omit<DayPick, 'day' | 'pick'>>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  /** The kind of doctor the health assistant sent the patient to look for (filters the doctor list). */
  const [kind, setKind] = useState<SpecialtyId | undefined>();
  /** The doctor list was opened from "Book a visit": the doctor picked there opens on booking. */
  const [toBook, setToBook] = useState(false);
  const i = useT();

  // the phone rings each medicine time: set up on every start (a new install, a new phone, a doctor's plan), not only after an edit
  const medTimes = JSON.stringify((me.profile.reminders ?? []).map((r) => [r.id, r.name, r.dose, r.times, r.active, r.until, r.forName, r.vital]));
  useEffect(() => { void scheduleReminders(me.profile.reminders ?? [], i.lang); }, [medTimes, i.lang]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!clinicId) return;
    setDay(null);
    setError('');
    api.clinic(clinicId).then(
      // booking from the doctor card opens on the day it previewed (its range ids belong to that evening)
      async ({ clinic }) => {
        setDays({ list: bookableDays(clinic), today: clinic.currentDay });
        setDay(start.day && clinic.openDays.includes(start.day) ? start.day : await patientDay(clinic));
      },
      (err) => {
        if (err instanceof ApiError && err.status === 404) pick(null);
        else setError('network');
      },
    );
  }, [clinicId, attempt]);

  const [start, setStart] = useState<{ tab?: 'visit' | 'book'; rangeId?: string; day?: string }>({});
  const pick = (id: string | null, tab?: 'visit' | 'book', rangeId?: string, day?: string) => {
    setStart({ tab, rangeId, day });
    store.set('dorak-clinic', id);
    setClinicId(id);
  };

  const meApi: MeApi = {
    me: me.profile,
    assistant: {
      child: !!me.profile.birthYear && new Date().getFullYear() - me.profile.birthYear < 16,
      ask: (turns, lang) => api.assistant(turns, lang),
      visitSize: me.consents.some((c) => c.kind === 'ai_assistant' && c.granted)
        ? (note, reason, specialty) => api.visitSize(note, reason, specialty).then((r) => (r.ai ? r.size : null), () => null)
        : undefined,
      report: async (question, answer) => {
        try {
          await api.assistantReport(question, answer);
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof ApiError ? err.code : 'network' };
        }
      },
      consent: {
        given: me.consents.some((c) => c.kind === 'ai_assistant' && c.granted),
        give: async () => {
          try {
            await api.consent([{ kind: 'ai_assistant', version: LEGAL_VERSION, granted: true }]);
            await reload();
            return { ok: true };
          } catch (err) {
            return { ok: false, error: err instanceof ApiError ? err.code : 'network' };
          }
        },
      },
    },
    update: async (patch) => {
      try {
        const r = await api.updateMe(patch);
        setMe({ ...me, profile: r.profile, user: { ...me.user, name: r.profile.name } });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof ApiError ? err.code : 'network' };
      }
    },
    medicine: async (op) => {
      if (op.type === 'dose' && op.status === 'taken') plip();
      try {
        const r = await api.medicine(op);
        setMe({ ...me, profile: r.profile });
        void scheduleReminders(r.profile.reminders ?? [], i.lang);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof ApiError ? err.code : 'network' };
      }
    },
    papers: {
      add: async (paper, file) => {
        try {
          const { paper: saved } = await api.addPaper(paper);
          // a paper whose file was refused is removed again, so the list never shows a half-saved one
          await api.paperFile(saved.id, file).catch(async (err) => { await api.removePaper(saved.id).catch(() => {}); throw err; });
          await reload();
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof ApiError ? err.code : 'network' };
        }
      },
      link: (id) => api.paperLink(id).catch(() => null),
      remove: async (id) => {
        try {
          await api.removePaper(id);
          await reload();
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof ApiError ? err.code : 'network' };
        }
      },
    },
    addFamily: async (member) => {
      try {
        await api.addFamily(member);
        await reload();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof ApiError ? err.code : 'network' };
      }
    },
    account: {
      logout,
      roleSwitch,
      deleteAccount: async () => {
        try {
          await api.deleteAccount();
          store.set('dorak-mode', null);
          store.set('dorak-clinic', null);
          api.forget();
          await reload();
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof ApiError ? err.code : 'network' };
        }
      },
    },
  };

  if (!clinicId) return <PatientLanding key={kind ?? ''} name={me.user.name} onPick={(id, tab, rangeId, d) => pick(id, tab ?? (toBook ? 'book' : undefined), rangeId, d)} onSwitch={onSwitch} assistant={meApi.assistant} startSpec={kind} />;
  if (error) return <LoadError text={errorText(error, i.lang)} retry={() => setAttempt((a) => a + 1)} />;
  if (!day) return <Connecting />;
  return (
    <MeContext.Provider value={meApi}>
      <ClinicBackend clinicId={clinicId} day={day}>
        <PatientApp key={day} fullscreen startTab={start.tab} startRange={start.rangeId} onChangeClinic={(sp, book) => { setKind(sp); setToBook(!!book); pick(null); }}
          days={days && { ...days, day, pick: (d) => { setStart({ tab: 'book' }); setDay(d); } }} />
      </ClinicBackend>
    </MeContext.Provider>
  );
};
