import { dayKey, type ClinicState, type Entry } from '@dorak/core';
import type { useCommand } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { dayLabel } from '../surfaces/PatientLanding';

/** This clinic asks for a deposit after missed visits: how much, where to, by when. The money never passes through Dorak. */
export const DepositCard = ({ s, entry, now, send }: { s: ClinicState; entry: Entry; now: number; send: ReturnType<typeof useCommand>['send'] }) => {
  const i = useT();
  const tz = s.settings.timeZone;
  const d = entry.deposit;
  if (!d || d.paid || (entry.status !== 'booked' && entry.status !== 'coming')) return null;
  if (!d.until) return <section className="offer rise" aria-live="polite"><b>{i.t('dep.checking')}</b></section>;
  return (
    <section className="offer rise" aria-live="polite">
      <b>{i.t('dep.q')}</b>
      <p className="offer-times"><strong>{d.amount} {i.t('common.egp')}</strong><bdi className="offer-to">{d.payTo}</bdi></p>
      <button className="q-btn-black" onClick={() => void send({ type: 'depositSent', entryId: entry.id })}>{i.t('dep.sent')}</button>
      <small>{i.t('dep.until', { t: `${dayLabel(dayKey(d.until, tz), dayKey(now, tz), i)} ${i.clock(d.until, tz)}` })}</small>
    </section>
  );
};
