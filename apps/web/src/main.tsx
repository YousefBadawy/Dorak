import { StrictMode, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { createBackend } from './lib/backend';
import { BackendContext, useClinic } from './lib/hooks';
import { DeskApp } from './surfaces/Desk';
import { DoctorApp } from './surfaces/Doctor';
import { LivePage } from './surfaces/Live';
import { PatientApp } from './surfaces/Patient';
import { Preview } from './surfaces/Preview';
import { Studio } from './surfaces/Studio';
import { WhatsAppSim } from './surfaces/WhatsApp';

const useHash = () => {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return hash.replace(/^#\/?/, '');
};

const Loading = () => (
  <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--ink)', color: '#fff' }}>
    Connecting to the clinic…
  </div>
);

const Router = () => {
  const route = useHash();
  const s = useClinic();
  // routes: #patient, #desk, #doctor, #whatsapp, #live-CODE (also #/patient, #/live/CODE)
  const [name = '', arg] = route.split(/[/-]/);
  if (name === 'live' && arg) return <WithBack><LivePage code={arg} /></WithBack>;
  if (!s) return <Loading />;
  switch (name) {
    case 'patient': return <WithBack><PatientApp fullscreen /></WithBack>;
    case 'desk': return <WithBack><DeskApp fullscreen /></WithBack>;
    case 'doctor': return <WithBack><DoctorApp fullscreen /></WithBack>;
    case 'whatsapp': return <WithBack><WhatsAppSim fullscreen /></WithBack>;
    case 'preview': return <Preview />;
    default: return <Studio />;
  }
};

/** A small way back to the studio from any single screen. */
const WithBack = ({ children }: { children: ReactNode }) => (
  <>
    {children}
    <a href="#" className="pill pill-ink" style={{ position: 'fixed', left: 12, bottom: 12, zIndex: 100, textDecoration: 'none', boxShadow: 'var(--shadow-2)' }}>← All screens</a>
  </>
);

const App = () => {
  const backend = useMemo(createBackend, []);
  return (
    <BackendContext.Provider value={backend}>
      <Router />
    </BackendContext.Provider>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
