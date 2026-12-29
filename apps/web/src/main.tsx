import { lazy, StrictMode, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence } from 'framer-motion';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { LangProvider } from './lib/i18n';
import { DEMO_PATIENT, isLocalMode, localBackend, type Backend } from './lib/backend';
import { BackendContext, MeContext, useBackend, useClinic, useMe, type MeApi } from './lib/hooks';
import { triageChat, type SpecialtyId } from '@dorak/core';
import { api } from './lib/api';
import { needsConsent, SessionProvider, useSession } from './lib/session';
// Staff, admin and demo screens load only when opened: patients don't download or parse them at start.
const DeskApp = lazy(() => import('./surfaces/Desk').then((m) => ({ default: m.DeskApp })));
const DoctorApp = lazy(() => import('./surfaces/Doctor').then((m) => ({ default: m.DoctorApp })));
import { DeleteAccountPage, PrivacyPage, TermsPage } from './surfaces/Legal';
import { LivePage } from './surfaces/Live';
import { Login, Onboarding } from './surfaces/Login';
import { PatientApp } from './surfaces/Patient';
import { PatientLanding } from './surfaces/PatientLanding';
const Preview = lazy(() => import('./surfaces/Preview').then((m) => ({ default: m.Preview })));
const Studio = lazy(() => import('./surfaces/Studio').then((m) => ({ default: m.Studio })));
const WhatsAppSim = lazy(() => import('./surfaces/WhatsApp').then((m) => ({ default: m.WhatsAppSim })));
const Workspace = lazy(() => import('./surfaces/Workspace').then((m) => ({ default: m.Workspace })));
import { LaunchSplash } from './ui/Welcome';
import { plip, tap } from './lib/feel';

// a light tap under the finger on the main buttons (book, call next, save, on my way)
document.addEventListener('click', (e) => {
  const b = (e.target as Element | null)?.closest?.('button.btn-lg, button.md-save, button.q-btn-black, button.dk-tab-plus, button.mo-skip');
  if (b && !(b as HTMLButtonElement).disabled) tap();
});

if (!isLocalMode) {
  addEventListener('error', (e) => { if (e.error) api.reportCrash(e.error); });
  addEventListener('unhandledrejection', (e) => api.reportCrash(e.reason));
}

const useHash = () => {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return hash.replace(/^#\/?/, '');
};

const Loading = ({ text = 'Connecting to the clinic…' }: { text?: string }) => (
  <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--ink)', color: '#fff', padding: 24, textAlign: 'center' }}>
    {text}
  </div>
);

const isNative = () => Boolean((window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

/** Public pages that work signed in or not (store listings and WhatsApp messages link here). */
const publicPage = (route: string): ReactNode | null => {
  const [name = '', arg] = route.split(/[/-](.*)/);
  if (name === 'live' && arg) return <LivePage code={arg} />;
  if (route === 'privacy') return <PrivacyPage />;
  if (route === 'terms') return <TermsPage />;
  if (route === 'delete-account') return <DeleteAccountPage />;
  return null;
};

// ---------------------------------------------------------------- the real app (server, sign-in, roles)

let launched = false;
/**
 * Every app launch: the native launch screen hands over to the logo animation, which plays over whatever
 * is loading underneath. It leaves once the animation is over AND the app is ready (`ready`), so nobody
 * sees a half-loaded screen; until then the dot keeps pinging.
 */
const WithLaunch = ({ children, ready = true }: { children: ReactNode; ready?: boolean }) => {
  const [done, setDone] = useState(launched);
  useEffect(() => {
    if (isNative()) void import('@capacitor/splash-screen').then(({ SplashScreen }) => SplashScreen.hide({ fadeOutDuration: 0 })).catch(() => {});
  }, []);
  const finish = useCallback(() => setDone(true), []);
  const gone = done && ready;
  useEffect(() => { if (gone) launched = true; }, [gone]);
  return <>{children}<AnimatePresence>{!gone && <LaunchSplash key="launch" onDone={finish} />}</AnimatePresence></>;
};

const RealApp = () => {
  const route = useHash();
  const { status } = useSession();
  const page = publicPage(route);
  if (page) return <>{page}</>;
  return <WithLaunch ready={status !== 'loading'}><SignedInOrOut /></WithLaunch>;
};

const SignedInOrOut = () => {
  const { status, me, reload } = useSession();
  if (status === 'loading') return <Loading text="Loading…" />;
  if (status === 'offline') {
    return (
      <div onClick={() => void reload()} role="button" tabIndex={0}>
        <Loading text="Can’t reach dorak. Check your connection, then tap to try again." />
      </div>
    );
  }
  if (status === 'signedOut' || !me) return <Login />;
  if (needsConsent(me) || !me.user.name.trim()) return <Onboarding me={me} />;
  return <Workspace me={me} />;
};

// ---------------------------------------------------------------- offline demo (dev tool, never in store builds)

/** In the offline demo the "signed-in" patient is Laila from the demo evening. */
const DemoMe = ({ children }: { children: ReactNode }) => {
  const s = useClinic();
  const backend = useBackend();
  const value: MeApi = {
    me: s?.patients[DEMO_PATIENT] ?? null,
    // no server in the demo: the engine's safety rules answer on the phone (no model, nothing sent anywhere)
    assistant: { ask: async (turns) => ({ reply: null, ...triageChat(turns.filter((t) => t.role === 'user').map((t) => t.text)) }) },
    update: (patch) => backend.send({ type: 'updateProfile', patientId: DEMO_PATIENT, patch }),
    // the offline demo keeps medicines on the demo patient, the same shape the server returns
    medicine: (op) => {
      if (op.type === 'dose' && op.status === 'taken') plip();
      const list = s?.patients[DEMO_PATIENT]?.reminders ?? [];
      const next = op.type === 'add' ? [...list, { id: `md${Date.now()}`, taken: [], skipped: [], ...op.med }]
        : op.type === 'remove' ? list.filter((r) => r.id !== op.id)
          : op.type === 'edit' ? list.map((r) => (r.id === op.id ? { ...r, ...op.patch } : r))
            : list.map((r) => (r.id !== op.id ? r : {
              ...r,
              taken: op.status === 'taken' ? [...r.taken.filter((k) => k !== op.slot), op.slot] : r.taken.filter((k) => k !== op.slot),
              skipped: op.status === 'skipped' ? [...(r.skipped ?? []).filter((k) => k !== op.slot), op.slot] : (r.skipped ?? []).filter((k) => k !== op.slot),
            }));
      return backend.send({ type: 'updateProfile', patientId: DEMO_PATIENT, patch: { reminders: next } });
    },
    addFamily: (member) => backend.send({ type: 'addFamily', patientId: DEMO_PATIENT, member }),
  };
  return <MeContext.Provider value={value}>{children}</MeContext.Provider>;
};

const DemoRouter = () => {
  const hash = useHash();
  // In the phone app (emulator) open straight into the patient app.
  const route = hash || (isNative() ? 'patient' : '');
  const s = useClinic();
  const page = publicPage(route);
  if (page) return <WithBack>{page}</WithBack>;
  const [name = ''] = route.split(/[/-]/);
  if (!s) return <Loading />;
  switch (name) {
    case 'patient': return <WithBack><DemoPatient /></WithBack>;
    case 'desk': return <WithBack><DeskApp fullscreen /></WithBack>;
    case 'doctor': return <WithBack><DoctorApp fullscreen /></WithBack>;
    case 'whatsapp': return <WithBack><WhatsAppSim fullscreen /></WithBack>;
    case 'preview': return <Preview />;
    default: return <Studio />;
  }
};

/** The patient side of the demo, as in the real app: choose a doctor, then that clinic's app. */
const DemoPatient = () => {
  const dir = useBackend().directory!;
  const s = useClinic();
  const [open, setOpen] = useState<{ id: string; tab?: 'visit' | 'book'; rangeId?: string } | null>(() => { const id = dir.picked(); return id ? { id } : null; });
  const [kind, setKind] = useState<SpecialtyId | undefined>();
  const assistant = useMe().assistant;
  if (!open) {
    return <PatientLanding key={kind ?? ''} name={s?.patients[DEMO_PATIENT]?.name ?? ''} source={dir} assistant={assistant} startSpec={kind}
      onPick={(id, tab, rangeId) => { dir.pick(id); setOpen({ id, tab, rangeId }); }} />;
  }
  return <PatientApp key={open.id} fullscreen startTab={open.tab} startRange={open.rangeId} onChangeClinic={(sp) => { setKind(sp); dir.pick(null); setOpen(null); }} />;
};

const ROLES = [['patient', 'Patient'], ['doctor', 'Doctor'], ['desk', 'Desk'], ['whatsapp', 'WhatsApp']] as const;

/** On a phone the demo's four apps sit behind one small corner button, so the switcher covers nothing. */
const RoleSwitch = () => {
  const now = useHash().split(/[/-]/)[0] || 'patient';
  const [open, setOpen] = useState(false);
  return (
    <nav className="demo-roles" aria-label="Demo: switch app">
      <button aria-expanded={open} onClick={() => setOpen((o) => !o)}>{ROLES.find(([id]) => id === now)?.[1] ?? 'Patient'} ▾</button>
      {open && ROLES.filter(([id]) => id !== now).map(([id, label]) => <a key={id} href={`#${id}`} onClick={() => setOpen(false)}>{label}</a>)}
    </nav>
  );
};

/** A small way back to the studio from any single screen (demo only). */
const WithBack = ({ children }: { children: ReactNode }) => {
  const native = isNative();
  return (
    <>
      {children}
      {native ? (
        <RoleSwitch />
      ) : (
        <a href="#" className="pill pill-ink" style={{ position: 'fixed', left: 12, bottom: 12, zIndex: 100, textDecoration: 'none', boxShadow: 'var(--shadow-2)' }}>← All screens</a>
      )}
    </>
  );
};

const DemoApp = () => {
  const backend: Backend = useMemo(localBackend, []);
  const app = (
    <BackendContext.Provider value={backend}>
      <DemoMe>
        <DemoRouter />
      </DemoMe>
    </BackendContext.Provider>
  );
  // on a phone the demo launches like the real app: "Dr." becomes "Dorak" (the browser studio skips it)
  return isNative() ? <WithLaunch>{app}</WithLaunch> : app;
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <Suspense fallback={null}>
      {isLocalMode ? (
        <DemoApp />
      ) : (
        <SessionProvider>
          <RealApp />
        </SessionProvider>
      )}
      </Suspense>
    </LangProvider>
  </StrictMode>,
);
