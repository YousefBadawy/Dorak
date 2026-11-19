import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DeskApp } from './Desk';
import { DoctorApp } from './Doctor';
import { PatientApp } from './Patient';
import { WhatsAppSim } from './WhatsApp';

// Phone preview for working in VS Code: open http://localhost:5173/#preview in the Simple Browser
// beside your code. Pick a screen; it scales to fit the panel and reloads as you save.

type Screen = 'patient' | 'whatsapp' | 'doctor' | 'desk' | 'all';
const SCREENS: [Screen, string][] = [['patient', 'Patient'], ['whatsapp', 'WhatsApp'], ['doctor', 'Doctor'], ['desk', 'Desk'], ['all', 'All phones']];
const PHONE_W = 410; // 390 + frame
const PHONE_H = 840;
const KEY = 'dorak-preview-screen';

const readScreen = (): Screen => {
  try {
    const v = localStorage.getItem(KEY) as Screen | null;
    return v && SCREENS.some(([s]) => s === v) ? v : 'patient';
  } catch {
    return 'patient';
  }
};

/** Scale children (natural size w×h) down to fit the space under the toolbar. */
const Fit = ({ w, h, children }: { w: number; h: number; children: ReactNode }) => {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setScale(Math.min(1, (el.clientWidth - 24) / w, (el.clientHeight - 24) / h));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);
  return (
    <div ref={box} style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <div style={{ width: w * scale, height: h * scale }}>
        <div style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left', display: 'flex', gap: 30, justifyContent: 'center', alignItems: 'center' }}>
          {children}
        </div>
      </div>
    </div>
  );
};

export const Preview = () => {
  const [screen, setScreenState] = useState<Screen>(readScreen);
  const setScreen = (s: Screen) => {
    setScreenState(s);
    try {
      localStorage.setItem(KEY, s);
    } catch {
      /* ignore */
    }
  };
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#dfe6ee' }}>
      <nav className="row" aria-label="Screens" style={{ padding: 8, gap: 6, flexWrap: 'wrap', background: 'var(--ink)' }}>
        {SCREENS.map(([id, label]) => (
          <button key={id} onClick={() => setScreen(id)} aria-pressed={screen === id} className="btn btn-sm"
            style={{ borderRadius: 999, background: screen === id ? 'var(--mint)' : 'rgba(255,255,255,0.08)', color: screen === id ? 'var(--ink)' : '#fff', borderColor: 'transparent' }}>
            {label}
          </button>
        ))}
      </nav>
      {screen === 'desk' && <Fit w={1180} h={820}><div style={{ width: 1180 }}><DeskApp /></div></Fit>}
      {screen === 'all' && (
        <Fit w={PHONE_W * 3 + 60} h={PHONE_H}>
          <PatientApp /><WhatsAppSim /><DoctorApp />
        </Fit>
      )}
      {(screen === 'patient' || screen === 'whatsapp' || screen === 'doctor') && (
        <Fit w={PHONE_W} h={PHONE_H}>
          {screen === 'patient' ? <PatientApp /> : screen === 'whatsapp' ? <WhatsAppSim /> : <DoctorApp />}
        </Fit>
      )}
    </div>
  );
};
