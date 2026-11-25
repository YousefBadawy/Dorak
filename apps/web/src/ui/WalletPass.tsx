import { useMemo } from 'react';
import qrcode from 'qrcode-generator';
import { Num } from './Num';

/** The QR holds the same live link the WhatsApp messages send, so scanning it opens the live turn. */
const QR = ({ text, label }: { text: string; label: string }) => {
  const { n, path } = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const size = q.getModuleCount();
    let d = '';
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { n: size, path: d };
  }, [text]);
  return (
    <svg className="q-pass-qr" viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" role="img" aria-label={label}>
      <path d={path} fill="#000" />
    </svg>
  );
};

/** A Wallet-style pass for the visit: ticket, room, place in line, who is being seen, and a scannable live link. */
export const WalletPass = ({ title, sub, ticketLabel, ticket, roomLabel, room, lineLabel, position, servingLabel, serving, linkLabel, link }: {
  title: string; sub: string; ticketLabel: string; ticket: number; roomLabel: string; room: string; lineLabel: string; position: number;
  servingLabel: string; serving: number | null; linkLabel: string; link: string;
}) => (
  <article className="q-pass">
    <header className="q-pass-head">
      <span className="q-pass-brand"><span className="q-d q-d-lg">D</span><b>{title}</b></span>
      <span className="q-pass-field q-end"><small>{ticketLabel}</small><b className="q-tnum">{ticket}</b></span>
    </header>
    <div className="q-pass-sub" dir="auto">{sub}</div>
    <div className="q-pass-grid">
      <span className="q-pass-field"><small>{roomLabel}</small><b dir="auto">{room}</b></span>
      <span className="q-pass-field"><small>{lineLabel}</small><b className="q-tnum"><span dir="ltr">#<Num value={position} /></span></b></span>
      <span className="q-pass-field"><small>{servingLabel}</small><b className="q-tnum">{serving === null ? '–' : <span dir="ltr">#<Num value={serving} /></span>}</b></span>
    </div>
    <div className="q-pass-code">
      <span className="q-pass-qrbox"><QR text={`https://${link}`} label={`${linkLabel}: ${link}`} /></span>
      <span className="q-pass-link" dir="ltr">{link}</span>
    </div>
  </article>
);
