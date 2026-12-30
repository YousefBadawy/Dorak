import { useEffect, useState, type ReactNode } from 'react';
import { ENOUGH, addDays, weekdayOf, type ClinicState, type PointId, type Slot } from '@dorak/core';
import { api, type ClinicAnalytics } from '../lib/api';
import { isLocalMode } from '../lib/backend';
import { useT } from '../lib/i18n';
import { Icon, type IconName } from '../lib/ui';
import { Segmented } from '../lib/viz';

/** The doctor's own numbers: money, busy hours, strong and weak points with what to do, similar clinics and ratings. */

const TEXT = {
  en: {
    period: 'Period', d7: '7 days', d30: '30 days', d90: '90 days',
    collected: 'Collected', missing: '{n} visits have no payment recorded', payHow: 'The secretary records payments on the desk, under Payments.', onlyYou: 'Only you see this',
    patients: 'Patients seen', perDay: 'per day', perWeek: 'per week',
    wait: 'Wait', lateStart: 'Late start', noShow: 'No-shows', none: '–',
    busy: 'Busy hours', busyHint: 'Average patients in each hour', busiest: 'Busiest', quietest: 'Quietest',
    quietTip: 'Offer follow-ups in {quiet} to take pressure off {busy}.',
    strong: 'Strong points', weak: 'What to do better', noWeak: 'Nothing stands out as weak in this period.', noStrong: 'Nothing stands out yet.',
    more: 'Shows after {e} evenings and {v} visits.',
    cases: 'Your cases', plan: 'planned {n}',
    reviews: 'Reviews', reviewsNone: 'Shows after 3 patients rate their visit.', ratings: '{n} ratings',
    similar: 'Similar clinics', similarNone: 'Shows once 5 other clinics in your specialty are busy on Dorak. No clinic’s own numbers are ever shown.', you: 'You', others: 'Others',
    empty: 'Your numbers start with your first finished visit.', loadErr: 'Couldn’t load your numbers.', retry: 'Try again',
    start_good: 'You start on time', start_weak: 'You start {n} min late', start_do: 'Start on time, or move your opening time later so nobody waits for it.',
    wait_good: 'Short wait: {n} min', wait_weak: 'Patients wait {n} min', wait_do: 'Ask the secretary to keep more free minutes each hour (Rules → Buffer per hour).',
    noshow_good: 'Patients show up: {n}% missed', noshow_weak: '{n}% don’t come', noshow_do: 'Ask the secretary to call unconfirmed patients before the clinic opens.',
    length_good: 'Visits keep to plan', length_weak: 'Visits run {n}% longer than planned', length_do: 'See which cases run over below, and have the secretary set the right visit type.',
    rating_good: 'Patients rate you {n}', rating_weak: 'Patients rate you {n}', rating_do: 'Start with the weak points above: long waits are a common reason.',
  },
  ar: {
    period: 'الفترة', d7: '7 أيام', d30: '30 يوم', d90: '90 يوم',
    collected: 'الدخل المتسجّل', missing: '{n} كشف من غير دفع متسجّل', payHow: 'السكرتارية بتسجّل الدفع من شاشة المكتب، تحت المدفوعات.', onlyYou: 'إنت بس اللي شايف ده',
    patients: 'مرضى اتكشف عليهم', perDay: 'في اليوم', perWeek: 'في الأسبوع',
    wait: 'الانتظار', lateStart: 'تأخير البداية', noShow: 'مجوش', none: '–',
    busy: 'ساعات الزحمة', busyHint: 'متوسط المرضى في كل ساعة', busiest: 'الأزحم', quietest: 'الأهدى',
    quietTip: 'حوّل المتابعات لـ {quiet} عشان تخفف عن {busy}.',
    strong: 'نقاط القوة', weak: 'تعمل إيه أحسن', noWeak: 'مفيش نقطة ضعف واضحة في الفترة دي.', noStrong: 'مفيش حاجة واضحة لسه.',
    more: 'هتظهر بعد {e} أيام شغل و{v} كشوفات.',
    cases: 'حالاتك', plan: 'المتوقع {n}',
    reviews: 'التقييمات', reviewsNone: 'هتظهر لما 3 مرضى يقيّموا الزيارة.', ratings: '{n} تقييم',
    similar: 'عيادات شبهك', similarNone: 'هتظهر لما 5 عيادات تانية في تخصصك تشتغل على دورك. عمرنا ما بنعرض أرقام عيادة لوحدها.', you: 'إنت', others: 'الباقي',
    empty: 'أرقامك هتبدأ مع أول كشف يخلص.', loadErr: 'مقدرناش نحمّل أرقامك.', retry: 'جرّب تاني',
    start_good: 'بتبدأ في ميعادك', start_weak: 'بتبدأ متأخر {n} دقيقة', start_do: 'ابدأ في ميعادك، أو أخّر ميعاد الفتح عشان محدش يستنى.',
    wait_good: 'انتظار قليل: {n} دقيقة', wait_weak: 'المرضى بيستنوا {n} دقيقة', wait_do: 'خلّي السكرتارية تزوّد الدقايق الفاضية في كل ساعة من القواعد.',
    noshow_good: 'المرضى بييجوا: {n}% بس غابوا', noshow_weak: '{n}% مبيجوش', noshow_do: 'خلّي السكرتارية تكلّم اللي مأكدوش قبل ما العيادة تفتح.',
    length_good: 'الكشوفات ماشية على الخطة', length_weak: 'الكشف بياخد {n}% أكتر من المتوقع', length_do: 'شوف تحت أنهي حالات بتطوّل، وخلّي السكرتارية تختار نوع الكشف الصح.',
    rating_good: 'المرضى مقيّمينك {n}', rating_weak: 'المرضى مقيّمينك {n}', rating_do: 'ابدأ بالنقط اللي فوق: الانتظار الطويل سبب شائع.',
  },
} as const;
type K = keyof typeof TEXT.en;
const POINT_ICON: Record<PointId, IconName> = { start: 'alarm', wait: 'clock', noshow: 'walk', length: 'timer', rating: 'star' };

type Bar = { key: string; label: string; value: number };

/** One measure over time. Tap or hover a bar to read it; the last one is read first. */
const Bars = ({ bars, unit, label }: { bars: Bar[]; unit: string; label: string }) => {
  const [on, setOn] = useState<string | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const cur = bars.find((b) => b.key === on) ?? bars[bars.length - 1];
  if (!cur) return null;
  return (
    <div className="col" style={{ gap: 6 }}>
      <div aria-live="polite" style={{ fontSize: 13, color: 'var(--muted)' }}>{cur.label}: <strong className="num" style={{ color: 'var(--text)' }}>{cur.value.toLocaleString('en-US')} {unit}</strong></div>
      <div role="group" aria-label={label} style={{ display: 'flex', gap: 2, height: 92, borderBottom: '1px solid var(--border-2)' }}>
        {bars.map((b) => (
          <button key={b.key} type="button" aria-label={`${b.label}: ${b.value} ${unit}`} aria-pressed={b.key === cur.key} onClick={() => setOn(b.key)} onPointerEnter={() => setOn(b.key)}
            style={{ flex: 1, minWidth: 0, maxWidth: 44, padding: 0, minHeight: 0, border: 'none', background: 'none', display: 'flex', alignItems: 'flex-end' }}>
            <span style={{ width: '100%', maxWidth: 24, margin: '0 auto', height: `${(b.value / max) * 100}%`, minHeight: b.value ? 3 : 0, borderRadius: '4px 4px 0 0', background: 'var(--mint)', opacity: b.key === cur.key ? 1 : 0.45 }} />
          </button>
        ))}
      </div>
    </div>
  );
};

export const DoctorNumbers = ({ s }: { s: ClinicState }) => {
  const i = useT();
  const locale = i.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';
  const tx = (k: K, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce((t, [a, b]) => t.replaceAll(`{${a}}`, String(b)), TEXT[i.lang === 'ar' ? 'ar' : 'en'][k] as string);
  // the days and clock times are the clinic's own already, so they are written as UTC
  const date = (day: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(day));
  const weekday = (w: number, style: 'short' | 'long' = 'short') => new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(Date.UTC(2026, 1, 1 + w)); // 1 Feb 2026 is a Sunday
  const hour = (t: string) => new Intl.DateTimeFormat(locale, { hour: 'numeric', ...(t.endsWith(':00') ? {} : { minute: '2-digit' }), timeZone: 'UTC' }).format(new Date(`2026-02-01T${t}:00Z`));

  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const [data, setData] = useState<ClinicAnalytics | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (isLocalMode) return;
    let live = true;
    setError(false);
    setData(null);
    api.analytics(s.clinic.id, days).then((r) => { if (live) setData(r); }, () => { if (live) setError(true); });
    return () => { live = false; };
  }, [s.clinic.id, days, attempt]);

  const egp = i.t('common.egp');
  const min = i.t('common.min');
  const card = (title: string, body: ReactNode, side?: ReactNode) => (
    <section className="ap-card col" style={{ gap: 12 }} aria-label={title}>
      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}><strong style={{ fontSize: 16 }}>{title}</strong>{side}</div>
      {body}
    </section>
  );
  const quiet = (text: string) => <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>{text}</p>;
  const locked = tx('more', { e: ENOUGH.evenings, v: ENOUGH.visits });

  const picker = <Segmented options={[['7', tx('d7')], ['30', tx('d30')], ['90', tx('d90')]]} value={days} onChange={setDays} label={tx('period')} />;
  if (error) {
    return (
      <div className="state" style={{ padding: '24px 12px' }} role="alert">
        <span className="state-icon"><Icon name="alert" size={28} /></span>
        <p>{tx('loadErr')}</p>
        <button className="btn btn-primary" onClick={() => setAttempt((a) => a + 1)}>{tx('retry')}</button>
      </div>
    );
  }
  if (!data && !isLocalMode) return <>{picker}{[0, 1, 2].map((n) => <div key={n} className="skel" style={{ height: 150, borderRadius: 22 }} />)}</>;
  if (!data || (!data.days.length && !data.noShowPct)) {
    return <>{picker}<div className="state" style={{ padding: '24px 12px' }}><span className="state-icon"><Icon name="chart" size={30} /></span><p>{tx('empty')}</p></div></>;
  }

  // 90 days of evenings is too many bars for a phone: add them up by week
  const weekly = days === '90';
  const groups = new Map<string, { seen: number; collected: number }>();
  for (const d of data.days) {
    const key = weekly ? addDays(d.day, -weekdayOf(d.day)) : d.day;
    const g = groups.get(key) ?? { seen: 0, collected: 0 };
    groups.set(key, { seen: g.seen + d.seen, collected: g.collected + d.collected });
  }
  const bars = (f: 'seen' | 'collected'): Bar[] => [...groups].map(([key, g]) => ({ key, label: date(key), value: g[f] }));
  const per = <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{tx(weekly ? 'perWeek' : 'perDay')}</span>;

  const sorted = [...data.slots].sort((a, b) => b.avg - a.avg);
  const top = sorted[0];
  const low = sorted[sorted.length - 1];
  const times = [...new Set(data.slots.map((x) => x.time))].sort();
  const weekdays = [...new Set(data.slots.map((x) => x.weekday))].sort();
  const name = (x: Slot) => `${weekday(x.weekday, 'long')} ${hour(x.time)}`;
  const uneven = top && low && top.avg >= 2 && low.avg <= top.avg * 0.4;

  const points = (tone: 'good' | 'weak') => data.points.filter((p) => p.tone === tone).map((p) => (
    <div key={p.id} className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
      <span className="ap-ico sm" style={{ background: tone === 'good' ? '#15803d' : '#b4232a' }}><Icon name={POINT_ICON[p.id]} size={15} color="#fff" weight="fill" /></span>
      <div style={{ minWidth: 0 }}>
        <strong style={{ fontSize: 14.5 }}>{tx(`${p.id}_${tone}`, { n: p.value })}</strong>
        {tone === 'weak' && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tx(`${p.id}_do`)}</div>}
      </div>
    </div>
  ));
  const good = points('good');
  const weak = points('weak');
  const maxCases = Math.max(1, ...data.reasons.map((r) => r.seen));

  return (
    <>
      {picker}

      {card(tx('collected'), (
        <>
          <div className="display" style={{ fontSize: 34, fontWeight: 800, lineHeight: 1 }}><span className="num">{data.income.collected.toLocaleString('en-US')}</span> <span style={{ fontSize: 16 }}>{egp}</span></div>
          {data.income.recorded > 0 && <Bars bars={bars('collected')} unit={egp} label={tx('collected')} />}
          {data.income.missing > 0 && quiet(`${tx('missing', { n: data.income.missing })}. ${tx('payHow')}`)}
        </>
      ), <span className="row" style={{ gap: 5, fontSize: 12.5, color: 'var(--muted)' }}><Icon name="shield" size={14} />{tx('onlyYou')}</span>)}

      {card(tx('patients'), (
        <>
          <div className="display num" style={{ fontSize: 34, fontWeight: 800, lineHeight: 1 }}>{data.seen}</div>
          <Bars bars={bars('seen')} unit="" label={tx('patients')} />
        </>
      ), per)}

      <div className="board" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
        {([['wait', data.waitMin, min], ['lateStart', data.startLateMin, min], ['noShow', data.noShowPct, '%']] as const).map(([k, v, unit], n) => (
          <div key={k} className="board-cell" style={{ padding: '10px 12px', borderInlineStart: n ? '1px solid var(--border)' : undefined }}>
            <div className="board-k" style={{ fontSize: 11 }}>{tx(k)}</div>
            <div className="board-v" style={{ fontSize: 22 }}>{v === null ? tx('none') : <><span className="num">{v}</span><span style={{ fontSize: 12 }}> {unit}</span></>}</div>
          </div>
        ))}
      </div>

      {card(tx('weak'), !data.enough ? quiet(locked) : weak.length ? weak : quiet(tx('noWeak')))}
      {card(tx('strong'), !data.enough ? quiet(locked) : good.length ? good : quiet(tx('noStrong')))}

      {card(tx('busy'), !top || !low ? quiet(locked) : (
        <>
          {quiet(tx('busyHint'))}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 2, fontSize: 12, textAlign: 'center' }}>
              <thead><tr><td />{times.map((t) => <th key={t} scope="col" style={{ fontWeight: 600, color: 'var(--muted)', whiteSpace: 'nowrap', padding: '0 4px' }}>{hour(t)}</th>)}</tr></thead>
              <tbody>
                {weekdays.map((w) => (
                  <tr key={w}>
                    <th scope="row" style={{ fontWeight: 600, color: 'var(--muted)', textAlign: 'start' }}>{weekday(w)}</th>
                    {times.map((t) => {
                      const x = data.slots.find((y) => y.weekday === w && y.time === t);
                      const k = x ? x.avg / Math.max(1, top.avg) : 0;
                      return <td key={t} className="num" style={{ height: 32, minWidth: 34, borderRadius: 6, fontWeight: 700, background: x ? `color-mix(in srgb, #2457f5 ${Math.round(8 + k * 92)}%, #fff)` : 'transparent', color: k > 0.55 ? '#fff' : 'var(--text)' }}>{x ? x.avg : ''}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {top !== low && <div style={{ fontSize: 13.5 }}>{tx('busiest')}: <strong>{name(top)}</strong> · {tx('quietest')}: <strong>{name(low)}</strong></div>}
          {uneven && quiet(tx('quietTip', { quiet: name(low), busy: name(top) }))}
        </>
      ))}

      {data.reasons.length > 0 && card(tx('cases'), data.reasons.map((r) => (
        <div key={r.reason}>
          <div className="row" style={{ justifyContent: 'space-between', gap: 8, fontSize: 13.5 }}>
            <strong>{i.reason(r.reason)} · <span className="num">{r.seen}</span></strong>
            {r.actualMin !== null && <span style={{ color: 'var(--muted)' }}><span className="num">{r.actualMin}</span> {min} · {tx('plan', { n: r.plannedMin ?? '–' })}</span>}
          </div>
          <div aria-hidden="true" style={{ height: 8, marginTop: 5, width: `${(r.seen / maxCases) * 100}%`, borderRadius: 4, background: 'var(--mint)' }} />
        </div>
      )))}

      {card(tx('reviews'), !data.ratings ? quiet(tx('reviewsNone')) : (
        <div className="row" style={{ gap: 18 }}>
          <div><div className="display num" style={{ fontSize: 34, fontWeight: 800, lineHeight: 1 }}>{data.ratings.avg}</div><div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{tx('ratings', { n: data.ratings.count })}</div></div>
          <div className="grow col" style={{ gap: 5 }}>
            {data.ratings.stars.map((n, k) => (
              <div key={k} className="row num" style={{ gap: 8, fontSize: 12 }}>
                <span className="row" style={{ gap: 2, width: 26 }}>{5 - k}<Icon name="star" size={11} weight="fill" /></span>
                <span className="grow" style={{ height: 8, borderRadius: 4, background: 'var(--surface-3)' }}><span style={{ display: 'block', height: '100%', width: `${(n / data.ratings!.count) * 100}%`, borderRadius: 4, background: 'var(--mint)' }} /></span>
                <span style={{ width: 22, textAlign: 'end' }}>{n}</span>
              </div>
            ))}
          </div>
        </div>
      ))}

      {card(tx('similar'), !data.similar ? quiet(tx('similarNone')) : ([['wait', 'waitMin', min], ['noShow', 'noShowPct', '%']] as const).map(([k, f, unit]) => (
        <div key={k} className="row" style={{ gap: 14, fontSize: 14 }}>
          <span className="grow">{tx(k)}</span>
          {(['you', 'others'] as const).map((who) => <span key={who} style={{ color: 'var(--muted)' }}>{tx(who)} <strong className="num" style={{ color: 'var(--text)' }}>{data.similar![who][f] ?? tx('none')}</strong> {unit}</span>)}
        </div>
      )))}
    </>
  );
};
