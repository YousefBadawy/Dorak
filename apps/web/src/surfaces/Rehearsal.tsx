import { useCallback, useEffect, useState } from 'react';
import { REHEARSAL_NEEDS, dayKey, type ClinicState, type Rehearsal as Played } from '@dorak/core';
import { api } from '../lib/api';
import { isLocalMode } from '../lib/backend';
import { errorText } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { Icon } from '../lib/ui';

/** The next evening, played out hundreds of times from this doctor's past ones, and the one change that saves the most waiting. */

const TEXT = {
  en: {
    title: 'Rehearsal', today: 'Today', wait: 'Expected wait per patient', mostly: 'Mostly {a}–{b} min', finish: 'Finish', booked: 'Booked',
    how: 'Played out 300 times from your past evenings', best: 'Best change',
    move: 'Move {name} from {a} to {b}', ask: 'Ask {name}', asking: 'Asking…', waiting: 'Waiting for {name} to answer about {b}', keep: 'Nothing changes unless they say yes.',
    start: 'Start on time', startSub: 'You usually start {n} min late', before: 'Now', after: 'After', fine: 'No single change would help much. You’re set.', off: 'Its last guesses were off, so no advice yet. It’s still learning your clinic.',
    checks: 'Was it right?', said: 'Said', was: 'Was', more: 'Starts after {e} evenings and {v} visits', evenings: 'Evenings', visits: 'Visits',
  },
  ar: {
    title: 'البروفة', today: 'النهارده', wait: 'الانتظار المتوقع لكل مريض', mostly: 'غالبًا {a}–{b} دقيقة', finish: 'هتخلّص', booked: 'حجوزات',
    how: 'اتلعبت 300 مرة من أيام شغلك اللي فاتت', best: 'أحسن تغيير',
    move: 'انقل {name} من {a} لـ {b}', ask: 'اسأل {name}', asking: 'بنسأل…', waiting: 'مستنيين رد {name} على {b}', keep: 'مفيش حاجة هتتغير غير لو وافق.',
    start: 'ابدأ في ميعادك', startSub: 'بتبدأ متأخر {n} دقيقة في العادة', before: 'دلوقتي', after: 'بعد التغيير', fine: 'مفيش تغيير واحد هيفرق كتير. اليوم مظبوط.', off: 'آخر توقعات ماكانتش دقيقة، فمفيش نصيحة دلوقتي. لسه بنتعلم من عيادتك.',
    checks: 'طلعت صح؟', said: 'قالت', was: 'حصل', more: 'هتبدأ بعد {e} أيام شغل و{v} كشف', evenings: 'أيام', visits: 'كشوفات',
  },
} as const;

export const Rehearsal = ({ s }: { s: ClinicState }) => {
  const i = useT();
  const tz = s.settings.timeZone;
  const tx = (k: keyof typeof TEXT.en, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce((t, [a, b]) => t.replaceAll(`{${a}}`, String(b)), TEXT[i.lang === 'ar' ? 'ar' : 'en'][k] as string);
  const [data, setData] = useState<Played | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // the card is an extra: when it can't load, the numbers below still show
  const load = useCallback(() => api.rehearsal(s.clinic.id).then((r) => setData(r.rehearsal), () => {}), [s.clinic.id]);
  useEffect(() => { if (!isLocalMode) void load(); }, [load]);
  if (!data) return null;

  const { plan, change } = data;
  const min = i.t('common.min');
  const day = (d: string) => (d === dayKey(Date.now(), tz) ? tx('today')
    : new Intl.DateTimeFormat(i.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d)));
  const first = (name: string) => name.split(' ')[0] ?? '';
  const ask = async (entryId: string, rangeId: string) => {
    setBusy(true);
    setError('');
    try {
      const r = await api.command(s.clinic.id, data.day, { type: 'offerRange', entryId, rangeId });
      if (!r.ok) setError(errorText(r.error, i.lang));
      await load();
    } catch (e) {
      setError(errorText((e as { code?: string }).code, i.lang));
    }
    setBusy(false);
  };
  const compare = change && plan && [[tx('before'), plan.waitMin], [tx('after'), change.after.waitMin]] as const;

  return (
    <section className="dcl dn-card rh" aria-label={tx('title')}>
      <div className="dn-head"><h2>{tx('title')}</h2><span className="dn-side">{day(data.day)}</span></div>
      {!plan ? (
        <>
          <p className="dn-quiet">{tx('more', { e: REHEARSAL_NEEDS.evenings, v: REHEARSAL_NEEDS.visits })}</p>
          {([['evenings', data.have.evenings, REHEARSAL_NEEDS.evenings], ['visits', data.have.visits, REHEARSAL_NEEDS.visits]] as const).map(([k, have, need]) => (
            <div key={k} className="rh-bar"><span>{tx(k)}</span><i><i style={{ width: `${Math.min(100, (have / need) * 100)}%` }} /></i><b>{Math.min(have, need)}/{need}</b></div>
          ))}
        </>
      ) : (
        <>
          <div>
            <p className="dn-cap">{tx('wait')}</p>
            <div className="dcl-big">{plan.waitMin}<span className="dcl-day"> {min}</span></div>
          </div>
          <p className="rh-facts"><span>{tx('mostly', { a: plan.low, b: plan.high })}</span><span>{tx('finish')} <b><time>{i.clock(plan.finish, tz)}</time></b></span><span>{tx('booked')} <b>{data.patients}</b></span></p>

          {data.asked.map((a) => <p key={a.name} className="dn-note" role="status"><Icon name="clock" size={16} />{tx('waiting', { name: first(a.name), b: i.range(a.to, tz) })}</p>)}
          {change && compare ? (
            <div className="rh-do">
              <p className="rh-k">{tx('best')}</p>
              <b className="rh-t">{change.kind === 'start' ? tx('start') : tx('move', { name: first(change.name), a: i.range(change.from, tz), b: i.range(change.to, tz) })}</b>
              {compare.map(([label, v], n) => (
                <div key={label} className={`rh-bar${n ? ' new' : ''}`}><span>{label}</span><i><i style={{ width: `${(v / Math.max(1, plan.waitMin)) * 100}%` }} /></i><b>{v} {min}</b></div>
              ))}
              {change.kind === 'move'
                ? <><button className="rh-ask" disabled={busy} onClick={() => void ask(change.entryId, change.to.id)}>{busy ? tx('asking') : tx('ask', { name: first(change.name) })}</button><p className="rh-s">{tx('keep')}</p></>
                : <p className="rh-s">{tx('startSub', { n: change.lateMin })}</p>}
            </div>
          ) : data.offTrack ? <p className="dn-note"><i className="dn-dot weak" />{tx('off')}</p> : !data.asked.length && <p className="dn-note"><Icon name="checkCircle" size={20} color="#34C759" weight="fill" />{tx('fine')}</p>}
          {error && <p className="dn-note" role="alert"><i className="dn-dot weak" />{error}</p>}

          {data.checks.length > 0 && (
            <table className="rh-checks">
              <thead><tr><th scope="col">{tx('checks')}</th><th scope="col">{tx('said')}</th><th scope="col">{tx('was')}</th></tr></thead>
              <tbody>{data.checks.map((c) => <tr key={c.day}><th scope="row">{day(c.day)}</th><td>{c.said} {min}</td><td><b>{c.was} {min}</b></td></tr>)}</tbody>
            </table>
          )}
          <p className="dn-cap">{tx('how')}</p>
        </>
      )}
    </section>
  );
};
