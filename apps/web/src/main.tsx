import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { createBackend } from './lib/backend';
import { BackendContext, useClinic } from './lib/hooks';
import { DeskApp } from './surfaces/Desk';
import { DoctorApp } from './surfaces/Doctor';
import { LivePage } from './surfaces/Live';
import { PatientApp } from './surfaces/Patient';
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
  const [name, arg] = route.split('/');
  if (name === 'live' && arg) return <LivePage code={arg} />;
  if (!s) return <Loading />;
  switch (name) {
    case 'patient': return <PatientApp fullscreen />;
    case 'desk': return <DeskApp fullscreen />;
    case 'doctor': return <DoctorApp fullscreen />;
    case 'whatsapp': return <WhatsAppSim fullscreen />;
    default: return <Studio />;
  }
};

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
