import { Num } from './Num';

/**
 * A Wallet-style pass for the visit. No QR code: nothing at the desk scans one yet, so the pass shows
 * the live link instead of a code that would mean nothing.
 */
export const WalletPass = ({ title, sub, ticketLabel, ticket, roomLabel, room, servingLabel, serving, linkLabel, link }: {
  title: string; sub: string; ticketLabel: string; ticket: number; roomLabel: string; room: string;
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
      <span className="q-pass-field"><small>{servingLabel}</small><b className="q-tnum">{serving === null ? '–' : <span dir="ltr">#<Num value={serving} /></span>}</b></span>
    </div>
    <div className="q-pass-link"><small>{linkLabel}</small><span dir="ltr">{link}</span></div>
  </article>
);
