import type { ReactNode } from 'react';
import { isActive } from '@dorak/core';
import { useBackend, useClinic } from '../lib/hooks';
import { Ecg, Icon, Logo, type IconName } from '../lib/ui';
import { DeskApp } from './Desk';
import { DoctorApp } from './Doctor';
import { PatientApp, latestEntry } from './Patient';
import { WhatsAppSim } from './WhatsApp';

const STEPS: [IconName, string][] = [
  ['user', 'Laila (patient app): book Omar for tonight. Pick the visit type and write the problem.'],
  ['chat', 'WhatsApp: chat as Ahmed and book by text, in Arabic or English. The AI assistant handles it.'],
  ['stetho', 'Doctor: tap “I’m at the clinic”. Every patient’s estimate updates.'],
  ['door', 'WhatsApp as Hany: send “وصلت”. The desk gets a check-in request (check-in is secretary only).'],
  ['right', 'Desk or doctor: call next. Anyone not checked in at their turn moves behind the next patient, and the desk can call them.'],
  ['bell', 'Doctor: “Call the secretary”. A red banner appears on the desk.'],
];

const Panel = ({ title, sub, href, children }: { title: string; sub: string; href: string; children: ReactNode }) => (
  <section className="col" data-panel={title} style={{ gap: 12, alignItems: 'flex-start' }}>
    <div className="row" style={{ width: '100%', gap: 8 }}>
      <div className="grow">
        <div className="display" style={{ fontWeight: 800, fontSize: 17 }}>{title}</div>
        <div className="muted" style={{ fontSize: 12.5 }}>{sub}</div>
      </div>
      <a className="btn btn-ghost btn-sm" href={href} target="_blank" rel="noreferrer">Open alone</a>
    </div>
    {children}
  </section>
);

export const Studio = () => {
  const backend = useBackend();
  const s = useClinic();
  const laila = s ? latestEntry(s, 'p-laila') : undefined;
  const lailaLive = laila && isActive(laila) ? laila : undefined;
  return (
    <div style={{ minHeight: '100vh', background: 'var(--paper)' }}>
      <header style={{ background: 'var(--ink)', color: '#fff', padding: '22px 32px 0' }}>
        <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
          <Logo light size={26} />
          <span className="pill" style={{ background: 'rgba(25,227,166,0.14)', color: 'var(--mint)' }}><span className="live-dot" />Live clinic</span>
          <span className="grow" />
          {lailaLive && <a className="btn btn-ghost-dark btn-sm" href={`#/live/${lailaLive.liveCode}`} target="_blank" rel="noreferrer"><Icon name="link" size={15} />Laila’s live link</a>}
          <button className="btn btn-ghost-dark btn-sm" onClick={() => void backend.reset()}><Icon name="refresh" size={15} />Reset evening</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.1fr) minmax(0,1fr)', gap: 32, padding: '26px 0 20px', alignItems: 'end' }}>
          <div>
            <h1 className="display" style={{ margin: 0, fontSize: 52, lineHeight: 0.98, fontWeight: 800 }}>
              Your turn,<br /><span style={{ color: 'var(--mint)' }}>on time.</span>
            </h1>
            <p style={{ margin: '14px 0 0', fontSize: 16, color: 'rgba(255,255,255,0.78)', maxWidth: 520 }}>
              One evening at {s?.doctor.name ?? 'the clinic'}’s clinic. The patient app, WhatsApp, the secretary’s desk and the doctor’s phone all share one live queue. Act on any screen and watch the others update.
            </p>
          </div>
          <ol className="col" style={{ listStyle: 'none', margin: 0, padding: 16, gap: 8, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 20 }}>
            <li className="label" style={{ color: 'var(--mint)' }}>Try this</li>
            {STEPS.map(([icon, text], i) => (
              <li key={i} className="row" style={{ alignItems: 'flex-start', fontSize: 13, color: 'rgba(255,255,255,0.88)' }}>
                <span className="num" style={{ width: 22, height: 22, borderRadius: 999, background: 'var(--mint)', color: 'var(--ink)', fontWeight: 800, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{i + 1}</span>
                <Icon name={icon} size={16} color="var(--mint)" />
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </div>
        <Ecg opacity={0.5} />
      </header>

      <main style={{ padding: '28px 32px 60px', display: 'flex', flexDirection: 'column', gap: 36 }}>
        <Panel title="Secretary desk" sub="Tablet at reception · WhatsApp and app in one inbox" href="#/desk">
          <div style={{ width: '100%' }}><DeskApp /></div>
        </Panel>
        <div style={{ display: 'flex', gap: 40, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <Panel title="Patient app" sub="Laila books for her son Omar" href="#/patient"><PatientApp /></Panel>
          <Panel title="Patient on WhatsApp" sub="AI booking assistant · no app needed" href="#/whatsapp"><WhatsAppSim /></Panel>
          <Panel title="Doctor app" sub="Dr. Mona runs the evening" href="#/doctor"><DoctorApp /></Panel>
        </div>
      </main>
    </div>
  );
};
