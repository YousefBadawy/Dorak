import { Num } from './Num';

/** A Wallet-style pass for the visit: ticket, room, place in line, who is being seen, and the live link (the same one WhatsApp sends). */
export const WalletPass = ({ title, sub, ticketLabel, ticket, roomLabel, room, lineLabel, position, servingLabel, serving, link }: {
  title: string; sub: string; ticketLabel: string; ticket: number; roomLabel: string; room: string; lineLabel: string; position: number;
  servingLabel: string; serving: number | null; link: string;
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
      <span className="q-pass-link" dir="ltr">{link}</span>
    </div>
  </article>
);
