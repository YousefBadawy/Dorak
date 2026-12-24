import { useEffect, useRef, useState } from 'react';
import { fmtClock, type ClinicState, type Message } from '@dorak/core';
import { useBackend, useClinic } from '../lib/hooks';
import { Device, Icon } from '../lib/ui';

// A stand-in for the patient's WhatsApp, so the AI assistant can be tried without a real number.
// In production these messages arrive through Meta's webhook instead.

type Contact = { phone: string; name: string; note: string };
const CONTACTS: Contact[] = [
  { phone: '+201234445556', name: 'Hany Ramzy', note: '#20 · booked, not here yet' },
  { phone: '+201150009988', name: 'Ahmed Kamal', note: 'New patient, mid-booking' },
  { phone: '+201005557788', name: 'Mariam Osama', note: '#21 · on the way' },
  { phone: '+201001234567', name: 'Laila Ahmed', note: 'Uses the app too' },
  { phone: '+201277770000', name: 'New number', note: 'Never booked before' },
];

const QUICK = ['احجز ميعاد', 'وصلت', 'في الطريق', 'هتأخر ١٠ دقايق', 'دوري امتى؟', 'Push me back'];

export const WhatsAppSim = ({ fullscreen = false }: { fullscreen?: boolean }) => {
  const s = useClinic();
  const backend = useBackend();
  const [phone, setPhone] = useState(CONTACTS[0]!.phone);
  const [text, setText] = useState('');
  const [picker, setPicker] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  // a chat about a visit on another day is held by that day's evening; its messages are kept here to show them
  const [far, setFar] = useState<Message[]>([]);
  const msgs = s ? [...s.messages, ...far].filter((m) => m.phone === phone && m.channel === 'whatsapp') : [];
  useEffect(() => { const box = end.current?.parentElement; if (box) box.scrollTop = box.scrollHeight; }, [msgs.length, phone]);
  if (!s) return null;
  const contact = CONTACTS.find((c) => c.phone === phone)!;
  const say = (t: string, buttonId?: string) => {
    if (!t.trim() && !buttonId) return;
    void backend.whatsapp(phone, t, buttonId).then((r) => {
      if (!r.far) return;
      const at = Date.now();
      setFar((f) => [...f, ...r.far!.map((m, i): Message => (
        { id: `far-${at}-${i}`, at, phone, name: '', direction: m.mine ? 'in' : 'out', channel: 'whatsapp', text: m.text, buttons: m.buttons, by: m.mine ? 'patient' : 'assistant' }
      ))]);
    });
    setText('');
  };
  const lastOut = [...msgs].reverse().find((m) => m.direction === 'out');

  return (
    <div className={fullscreen ? 'fullscreen' : ''} style={fullscreen ? { height: '100vh' } : undefined}>
      <Device>
        <div style={{ background: '#0b5c4c', color: '#fff', padding: '50px 14px 12px', position: 'relative' }}>
          <div className="row">
            <span style={{ width: 38, height: 38, borderRadius: 999, background: 'var(--mint)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="stetho" size={20} color="var(--ink)" />
            </span>
            <div className="grow">
              <div style={{ fontWeight: 700 }}>{s.clinic.name}</div>
              <div style={{ fontSize: 11.5, opacity: 0.8 }}>Booking assistant · replies instantly</div>
            </div>
            <button onClick={() => setPicker((p) => !p)} className="btn btn-sm" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', borderRadius: 999 }} aria-expanded={picker}>
              <Icon name="user" size={14} />{contact.name.split(' ')[0]}
            </button>
          </div>
          {picker && (
            <div className="card col rise" style={{ position: 'absolute', right: 10, top: 98, zIndex: 20, padding: 6, gap: 2, width: 250, color: 'var(--ink)' }}>
              <div className="label" style={{ padding: '6px 8px' }}>Chat as…</div>
              {CONTACTS.map((c) => (
                <button key={c.phone} onClick={() => { setPhone(c.phone); setPicker(false); }} style={{ textAlign: 'left', border: 'none', background: c.phone === phone ? 'var(--paper)' : 'none', padding: 8, borderRadius: 8 }}>
                  <strong style={{ fontSize: 13 }}>{c.name}</strong>
                  <span className="muted" style={{ display: 'block', fontSize: 11.5 }}>{c.note}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="screen-scroll" style={{ background: '#ece5dd', padding: '12px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ alignSelf: 'center', background: '#fff7c4', color: '#5b4a00', fontSize: 11, padding: '5px 10px', borderRadius: 8, textAlign: 'center', maxWidth: 280 }}>
            Simulator: you are <strong>{contact.name}</strong> ({contact.phone}). Write in Arabic or English.
          </div>
          {msgs.map((m) => (
            <div key={m.id} style={{ alignSelf: m.direction === 'in' ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
              <div dir="auto" style={{ background: m.direction === 'in' ? '#d9fdd3' : '#fff', padding: '7px 10px 5px', borderRadius: 10, boxShadow: '0 1px 1px rgba(0,0,0,0.08)', fontSize: 13.5, whiteSpace: 'pre-wrap' }}>
                {m.direction === 'out' && m.by === 'desk' && <div style={{ fontSize: 11, fontWeight: 700, color: '#0b5c4c' }}>Clinic desk</div>}
                {m.text}
                <div className="num" style={{ fontSize: 10, color: '#667781', textAlign: 'right', marginTop: 2 }}>{fmtClock(m.at, s.settings.timeZone)}</div>
              </div>
              {m.buttons && m === lastOut && (
                <div className="col" style={{ gap: 4, marginTop: 4 }}>
                  {m.buttons.map((b) => (
                    <button key={b.id} onClick={() => say(b.title, b.id)} style={{ background: '#fff', border: 'none', borderRadius: 10, padding: '9px 10px', color: '#027eb5', fontWeight: 600, fontSize: 13, boxShadow: '0 1px 1px rgba(0,0,0,0.08)' }}>
                      {b.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div ref={end} />
        </div>

        <div style={{ background: '#f0f2f5', padding: '8px 8px 22px' }}>
          <div className="row" style={{ gap: 6, overflowX: 'auto', paddingBottom: 6 }}>
            {QUICK.map((q) => (
              <button key={q} onClick={() => say(q)} dir="auto" style={{ flexShrink: 0, border: '1px solid #d1d7db', background: '#fff', borderRadius: 999, padding: '5px 10px', fontSize: 12 }}>{q}</button>
            ))}
          </div>
          <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); say(text); }}>
            <input className="input" dir="auto" style={{ borderRadius: 999, minHeight: 42, border: 'none' }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Message" aria-label="Message" />
            <button type="submit" aria-label="Send" style={{ width: 42, height: 42, borderRadius: 999, border: 'none', background: '#0b5c4c', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon name="send" size={18} />
            </button>
          </form>
        </div>
      </Device>
    </div>
  );
};

export type { ClinicState };
