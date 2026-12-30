import type { ClinicState, Entry } from '@dorak/core';
import type { useCommand } from '../lib/hooks';
import { useT } from '../lib/i18n';

/** The clinic asked this patient to move to another time the same day: one question, two answers. Nothing changes until they say yes. */
export const TimeOffer = ({ s, entry, now, send }: { s: ClinicState; entry: Entry; now: number; send: ReturnType<typeof useCommand>['send'] }) => {
  const i = useT();
  const tz = s.settings.timeZone;
  const to = entry.offer && entry.offer.until > now ? s.ranges.find((r) => r.id === entry.offer!.rangeId) : undefined;
  const from = s.ranges.find((r) => r.id === entry.rangeId);
  if (!to || !from) return null;
  return (
    <section className="offer rise" aria-live="polite">
      <b>{i.t('offer.q', { name: entry.name.split(' ')[0] ?? '' })}</b>
      <p className="offer-times"><s><time>{i.range(from, tz)}</time></s><strong><time>{i.range(to, tz)}</time></strong></p>
      <span className="offer-btns">
        <button className="q-btn-black" onClick={() => void send({ type: 'answerOffer', entryId: entry.id, take: true }, i.t('offer.moved'))}>{i.t('offer.take')}</button>
        <button className="q-btn-grey" onClick={() => void send({ type: 'answerOffer', entryId: entry.id, take: false }, i.t('offer.kept'))}>{i.t('offer.keep')}</button>
      </span>
      <small>{i.t('offer.until', { t: i.clock(entry.offer!.until, tz) })}</small>
    </section>
  );
};
