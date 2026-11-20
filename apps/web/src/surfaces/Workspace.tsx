import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { rangesFor, defaultSettings } from '@dorak/core';
import { api, ApiError, type Me, type PublicClinic } from '../lib/api';
import { remoteBackend } from '../lib/backend';
import { BackendContext, MeContext, errorText, useClinic, type MeApi } from '../lib/hooks';
import { registerPush } from '../lib/push';
import { useSession } from '../lib/session';
import { Avatar, Icon, Logo } from '../lib/ui';
import { AdminApp } from './Admin';
import { DeskApp } from './Desk';
import { DoctorApp } from './Doctor';
import { PatientApp } from './Patient';
import { WhatsAppSim } from './WhatsApp';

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
  const [mode, setMode] = useState<Mode | null>(() => modes.find((m) => modeKey(m) === saved) ?? (modes.length === 1 ? modes[0]! : null));
  const choose = (m: Mode | null) => {
    store.set('dorak-mode', m ? modeKey(m) : null);
    setMode(m);
  };

  useEffect(() => void registerPush(), []);

  if (!mode) return <ModeChooser me={me} modes={modes} choose={choose} />;
  const switcher = modes.length > 1 ? () => choose(null) : undefined;

  switch (mode.kind) {
    case 'admin':
      return <AdminApp clinicIds={mode.clinicIds} onExit={switcher} />;
    case 'desk':
      return (
        <ClinicBackend clinicId={mode.clinicId} day="current">
          {/* Development: #whatsapp plays a patient on WhatsApp against this clinic. */}
          {import.meta.env.DEV && location.hash.replace(/^#\/?/, '') === 'whatsapp' ? <WhatsAppSim fullscreen /> : <DeskApp fullscreen />}
          <StaffBar onSwitch={switcher} />
        </ClinicBackend>
      );
    case 'doctor':
      return (
        <ClinicBackend clinicId={mode.clinicId} day="current">
          <DoctorApp fullscreen />
          <StaffBar onSwitch={switcher} />
        </ClinicBackend>
      );
    case 'patient':
      return <PatientHome me={me} onSwitch={switcher} />;
  }
};

const MODE_LABEL = { patient: 'Book as a patient', desk: 'Secretary desk', doctor: 'Doctor app', admin: 'Admin console' } as const;

const ModeChooser = ({ me, modes, choose }: { me: Me; modes: Mode[]; choose: (m: Mode) => void }) => {
  const { logout } = useSession();
  return (
    <div style={{ minHeight: '100vh', background: 'var(--ink)', color: '#fff', display: 'flex', justifyContent: 'center', paddingTop: 'var(--sat)' }}>
      <div className="col" style={{ width: '100%', maxWidth: 420, padding: '36px 22px', gap: 14 }}>
        <Logo light />
        <div className="display" style={{ fontSize: 24, fontWeight: 800 }}>Hi {me.user.name.split(' ')[0]}, open…</div>
        {modes.map((m) => (
          <button key={modeKey(m)} className="btn btn-ghost-dark btn-lg btn-block" style={{ justifyContent: 'space-between' }} onClick={() => choose(m)}>
            <span>{MODE_LABEL[m.kind]}{'clinicId' in m ? ` · ${m.clinicId}` : ''}</span><Icon name="right" size={18} />
          </button>
        ))}
        <button className="btn btn-ghost-dark btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => void logout()}>Sign out</button>
      </div>
    </div>
  );
};

/** Small floating bar on staff screens: switch role or sign out. */
const StaffBar = ({ onSwitch }: { onSwitch?: () => void }) => {
  const { logout } = useSession();
  return (
    <nav className="row" aria-label="Account" style={{ position: 'fixed', right: 12, bottom: 12, zIndex: 100, gap: 6, padding: 4, borderRadius: 999, background: 'rgba(6,26,46,0.85)', boxShadow: 'var(--shadow-2)' }}>
      {onSwitch && <button className="pill" style={{ color: '#fff', background: 'transparent', border: 'none' }} onClick={onSwitch}>Switch</button>}
      <button className="pill" style={{ color: '#fff', background: 'transparent', border: 'none' }} onClick={() => void logout()}>Sign out</button>
    </nav>
  );
};

// ---------------------------------------------------------------- one clinic evening from the server

const Connecting = ({ text = 'Connecting to the clinic…' }: { text?: string }) => (
  <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--ink)', color: '#fff' }}>{text}</div>
);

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

/** The day a patient's app should show: their upcoming booking there, else the next open evening. */
const patientDay = async (clinic: PublicClinic): Promise<string> => {
  const { bookings } = await api.bookings().catch(() => ({ bookings: [] }));
  const active = bookings.find((b) => b.clinicId === clinic.id && ['booked', 'coming', 'here_claimed', 'checked_in', 'with_doctor'].includes(b.status));
  if (active) return active.day;
  const cfg = { sessions: clinic.sessions, rangeMinutes: clinic.rangeMinutes, settings: defaultSettings(clinic.timeZone) };
  return clinic.openDays.find((d) => rangesFor(cfg, d).some((r) => r.end > Date.now())) ?? clinic.currentDay;
};

const PatientHome = ({ me, onSwitch }: { me: Me; onSwitch?: () => void }) => {
  const { setMe, reload, logout } = useSession();
  const [clinicId, setClinicId] = useState<string | null>(() => store.get('dorak-clinic'));
  const [day, setDay] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!clinicId) return;
    setDay(null);
    api.clinic(clinicId).then(
      async ({ clinic }) => setDay(await patientDay(clinic)),
      (err) => {
        if (err instanceof ApiError && err.status === 404) pick(null);
        else setError(errorText('network'));
      },
    );
  }, [clinicId]);

  const pick = (id: string | null) => {
    store.set('dorak-clinic', id);
    setClinicId(id);
  };

  const meApi: MeApi = {
    me: me.profile,
    update: async (patch) => {
      try {
        const r = await api.updateMe(patch);
        setMe({ ...me, profile: r.profile, user: { ...me.user, name: r.profile.name } });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof ApiError ? err.code : 'network' };
      }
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

  if (!clinicId) return <ClinicPicker onPick={pick} onSwitch={onSwitch} />;
  if (error) return <Connecting text={error} />;
  if (!day) return <Connecting />;
  return (
    <MeContext.Provider value={meApi}>
      <ClinicBackend clinicId={clinicId} day={day}>
        <PatientApp fullscreen onChangeClinic={() => pick(null)} />
        {onSwitch && <StaffBar onSwitch={onSwitch} />}
      </ClinicBackend>
    </MeContext.Provider>
  );
};

const ClinicPicker = ({ onPick, onSwitch }: { onPick: (id: string) => void; onSwitch?: () => void }) => {
  const [clinics, setClinics] = useState<PublicClinic[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api.clinics().then((r) => setClinics(r.clinics), () => setError(errorText('network')));
  }, []);
  const needle = q.trim().toLowerCase();
  const shown = (clinics ?? []).filter((c) =>
    !needle || [c.name, c.area, c.doctor.name, c.doctor.specialty].some((s) => s.toLowerCase().includes(needle)));
  return (
    <div style={{ minHeight: '100vh', background: 'var(--paper)', paddingTop: 'var(--sat)' }}>
      <div style={{ background: 'var(--ink)', color: '#fff', padding: '40px 20px 22px', borderRadius: '0 0 28px 28px' }}>
        <Logo light />
        <div className="display" style={{ fontSize: 26, fontWeight: 800, marginTop: 14 }}>Find your doctor</div>
        <input className="input" style={{ marginTop: 12, background: 'rgba(255,255,255,0.08)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
          placeholder="Doctor, specialty or area" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clinics" />
      </div>
      <main className="col" style={{ padding: 18, gap: 10, maxWidth: 640, margin: '0 auto' }}>
        {error && <p style={{ color: 'var(--coral-ink)' }}>{error}</p>}
        {clinics === null && !error && <p className="muted">Loading clinics…</p>}
        {shown.map((c) => (
          <button key={c.id} className="card row" style={{ padding: 14, textAlign: 'left', gap: 12, width: '100%' }} onClick={() => onPick(c.id)}>
            <Avatar name={c.doctor.name} size={48} tone="ink" />
            <span className="grow">
              <strong className="display" style={{ fontSize: 16 }}>{c.doctor.name}</strong>
              <span className="muted" style={{ display: 'block', fontSize: 12.5 }}>{c.doctor.specialty} · {c.area} · {c.doctor.fee} EGP</span>
              <span className="faint" style={{ display: 'block', fontSize: 12 }}>{c.name}</span>
            </span>
            <Icon name="right" size={18} />
          </button>
        ))}
        {clinics && !shown.length && <p className="muted">No clinics match.</p>}
        {onSwitch && <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={onSwitch}>Switch</button>}
      </main>
    </div>
  );
};
