import { useEffect, useState, type ReactNode } from 'react';
import { ENOUGH, addDays, weekdayOf, type ClinicState, type NightReport, type PointId, type Slot } from '@dorak/core';
import { api, type ClinicAnalytics } from '../lib/api';
import { isLocalMode } from '../lib/backend';
import { Toggle } from '../ui/Toggle';
import { useT } from '../lib/i18n';
import { Icon, type IconName } from '../lib/ui';
import { useCountUp } from '../lib/viz';
import { Rehearsal } from './Rehearsal';

/**
 * The doctor's own numbers: money, busy hours, strong and weak points with what to do, similar clinics and ratings.
 * Same look as the patient app's doctor card (.dcl): white cells, one big number, black for what matters.
 */

const TEXT = {
  en: {
    title: 'My numbers', onlyYou: 'Only you see this',
    report: 'Last evening', missed: 'Didn’t come', tip: 'One tip', tipNone: 'A good evening. Nothing to fix.', t_start: 'You started {n} min late', t_wait: 'Patients waited {n} min', t_noshow: '{n}% didn’t come',
    period: 'Period', d7: '7 days', d30: '30 days', d90: '90 days',
    chart: 'Chart', money: 'Money', collected: 'Collected', patients: 'Patients', seen: 'Patients seen', missing: 'Visits with no payment recorded: {n}', week: 'Week of {d}',
    wait: 'Wait', lateStart: 'Late start', noShow: 'No-shows', none: '–',
    busy: 'Busy hours', perHour: 'patients', less: 'Quiet', moreBusy: 'Busy', quietTip: 'Move follow-ups to {quiet}',
    strong: 'Going well', weak: 'Do better', noWeak: 'No weak points in this period', more: 'Strong and weak points show after {e} evenings and {v} visits.',
    cases: 'Your cases', actual: 'Actual', over: 'Over plan', plan: 'Planned', visits: '{n} visits',
    reviews: 'Reviews', reviewsNone: 'Shows after 3 ratings', ratings: '{n} ratings',
    dep: 'Deposit for no-shows', depHow: 'Asked only from patients who missed 2 visits with you in the past year. Your desk confirms it arrived.', depAmount: 'EGP', depTo: 'Send to (InstaPay or wallet)', depErr: 'Check the amount and where to send it. It can’t be more than your fee ({n} EGP).',
    google: 'Google review link', googleHow: 'Every patient gets it after the visit. Find it in your Google Business Profile, under “Ask for reviews”.', save: 'Save', saved: 'Saved', googleErr: 'Paste a link from Google, starting with https://',
    similar: 'Similar clinics', similarNone: 'Shows when 5 clinics like yours are busy on Dorak', you: 'You', others: 'Others',
    empty: 'Your numbers start with your first finished visit.', loadErr: 'Couldn’t load your numbers.', retry: 'Try again',
    start_good: 'You start on time', start_weak: 'You start {n} min late', start_do: 'Start on time, or open later',
    wait_good: 'Short wait, {n} min', wait_weak: 'Patients wait {n} min', wait_do: 'Ask the desk for more free minutes each hour',
    noshow_good: 'Only {n}% don’t come', noshow_weak: '{n}% don’t come', noshow_do: 'Have the desk call unconfirmed patients first',
    length_good: 'Visits keep to plan', length_weak: 'Visits run {n}% over plan', length_do: 'Have the desk pick the right visit type',
    rating_good: 'Patients rate you {n}', rating_weak: 'Patients rate you {n}', rating_do: 'Cut the wait first',
  },
  ar: {
    title: 'أرقامي', onlyYou: 'إنت بس اللي شايف ده',
    report: 'آخر يوم شغل', missed: 'مجوش', tip: 'نصيحة واحدة', tipNone: 'يوم كويس. مفيش حاجة تتصلّح.', t_start: 'بدأت متأخر {n} دقيقة', t_wait: 'المرضى استنوا {n} دقيقة', t_noshow: '{n}% مجوش',
    period: 'الفترة', d7: '7 أيام', d30: '30 يوم', d90: '90 يوم',
    chart: 'الرسم', money: 'الفلوس', collected: 'الدخل المتسجّل', patients: 'المرضى', seen: 'مرضى اتكشف عليهم', missing: 'كشوفات من غير دفع متسجّل: {n}', week: 'أسبوع {d}',
    wait: 'الانتظار', lateStart: 'تأخير البداية', noShow: 'مجوش', none: '–',
    busy: 'ساعات الزحمة', perHour: 'مريض', less: 'هادي', moreBusy: 'زحمة', quietTip: 'انقل المتابعات لـ {quiet}',
    strong: 'ماشي كويس', weak: 'تعمل إيه أحسن', noWeak: 'مفيش نقط ضعف في الفترة دي', more: 'نقط القوة والضعف هتظهر بعد {e} أيام شغل و{v} كشوفات.',
    cases: 'حالاتك', actual: 'الفعلي', over: 'زيادة عن المتوقع', plan: 'المتوقع', visits: '{n} كشف',
    reviews: 'التقييمات', reviewsNone: 'هتظهر بعد 3 تقييمات', ratings: '{n} تقييم',
    dep: 'مقدم لمن يتكرر غيابه', depHow: 'بيتطلب بس من اللي فاته كشفين عندك في آخر سنة. الاستقبال بيأكد إنه وصل.', depAmount: 'جنيه', depTo: 'يتبعت على (إنستاباي أو محفظة)', depErr: 'راجع المبلغ ومكان التحويل. مينفعش يزيد عن سعر الكشف ({n} جنيه).',
    google: 'لينك تقييم جوجل', googleHow: 'بيوصل لكل مريض بعد الكشف. هتلاقيه في ملف نشاطك على جوجل، من «طلب مراجعات».', save: 'حفظ', saved: 'اتحفظ', googleErr: 'حط لينك من جوجل يبدأ بـ https://',
    similar: 'عيادات شبهك', similarNone: 'هتظهر لما 5 عيادات شبهك تشتغل على دورك', you: 'إنت', others: 'الباقي',
    empty: 'أرقامك هتبدأ مع أول كشف يخلص.', loadErr: 'مقدرناش نحمّل أرقامك.', retry: 'جرّب تاني',
    start_good: 'بتبدأ في ميعادك', start_weak: 'بتبدأ متأخر {n} دقيقة', start_do: 'ابدأ في ميعادك، أو افتح متأخر شوية',
    wait_good: 'انتظار قليل، {n} دقيقة', wait_weak: 'المرضى بيستنوا {n} دقيقة', wait_do: 'خلّي السكرتارية تزوّد الدقايق الفاضية كل ساعة',
    noshow_good: '{n}% بس مبيجوش', noshow_weak: '{n}% مبيجوش', noshow_do: 'خلّي السكرتارية تكلّم اللي مأكدوش',
    length_good: 'الكشوفات ماشية على الخطة', length_weak: 'الكشف بياخد {n}% زيادة', length_do: 'خلّي السكرتارية تختار نوع الكشف الصح',
    rating_good: 'المرضى مقيّمينك {n}', rating_weak: 'المرضى مقيّمينك {n}', rating_do: 'قلّل الانتظار الأول',
  },
} as const;
type K = keyof typeof TEXT.en;
const POINT_ICON: Record<PointId, IconName> = { start: 'alarm', wait: 'clock', noshow: 'walk', length: 'timer', rating: 'star' };

/** The patient app's pills: grey, the picked one solid black. */
const Pills = <T extends string>({ options, value, onChange, label, white }: { options: (readonly [T, string])[]; value: T; onChange: (v: T) => void; label: string; white?: boolean }) => (
  <div className={`dcl-slots dn-pills${white ? ' white' : ''}`} role="group" aria-label={label}>
    {options.map(([id, text]) => <button key={id} className="dn-pill" aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>)}
  </div>
);

const Big = ({ value, unit }: { value: number; unit?: string }) => (
  <div className="dcl-big">{useCountUp(value, 700).toLocaleString('en-US')}{unit && <span className="dcl-day"> {unit}</span>}</div>
);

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
  const [report, setReport] = useState<NightReport | null>(null);
  const [show, setShow] = useState<'collected' | 'seen'>('collected');
  const [bar, setBar] = useState<string | null>(null); // the picked day or week
  const [cell, setCell] = useState<string | null>(null); // the picked hour
  useEffect(() => {
    if (isLocalMode) return;
    let live = true;
    setError(false);
    setData(null);
    setBar(null);
    setCell(null);
    api.analytics(s.clinic.id, days).then((r) => { if (live) setData(r); }, () => { if (live) setError(true); });
    return () => { live = false; };
  }, [s.clinic.id, days, attempt]);

  // an extra, like the rehearsal: when it can't load, the numbers below still show
  useEffect(() => { if (!isLocalMode) api.report(s.clinic.id).then((r) => setReport(r.report), () => {}); }, [s.clinic.id]);

  const [link, setLink] = useState(s.doctor.reviewUrl ?? '');
  const [linkState, setLinkState] = useState<'idle' | 'saved' | 'error'>('idle');
  const saveLink = () => api.reviewLink(s.clinic.id, link.trim()).then(() => setLinkState('saved'), () => setLinkState('error'));

  const [dep, setDep] = useState({ on: !!s.doctor.deposit, amount: String(s.doctor.deposit?.amount ?? ''), payTo: s.doctor.deposit?.payTo ?? '' });
  const [depState, setDepState] = useState<'idle' | 'saved' | 'error'>('idle');
  const saveDep = (on: boolean) =>
    api.deposit(s.clinic.id, on ? { amount: Number(dep.amount), payTo: dep.payTo.trim() } : null).then(() => setDepState(on ? 'saved' : 'idle'), () => {
      setDepState('error');
      if (!on) setDep((d) => ({ ...d, on: true })); // still on: say so
    });

  const egp = i.t('common.egp');
  const min = i.t('common.min');
  const page = (body: ReactNode) => (
    <div className="dn">
      <div>
        <p className="dn-only"><Icon name="shield" size={14} />{tx('onlyYou')}</p>
        <h1 className="ap-title">{tx('title')}</h1>
      </div>
      {report && (
        <section className="dcl dn-card" aria-label={tx('report')}>
          <div className="dn-head"><h2>{tx('report')}</h2><span className="dn-side">{weekday(weekdayOf(report.day), 'long')}, {date(report.day)}</span></div>
          <div>
            <p className="dn-cap">{tx('collected')}</p>
            <Big value={report.collected} unit={egp} />
          </div>
          <p className="rh-facts"><span>{tx('seen')} <b>{report.seen}</b></span><span>{tx('missed')} <b>{report.missed}</b></span></p>
          {report.missing > 0 && <p className="dn-note"><i className="dn-dot weak" />{tx('missing', { n: report.missing })}</p>}
          <div className="rh-do">
            <p className="rh-k">{tx('tip')}</p>
            <b className="rh-t">{report.tip ? tx(`${report.tip.id}_do`) : tx('tipNone')}</b>
            {report.tip && <p className="rh-s">{tx(`t_${report.tip.id}`, { n: report.tip.value })}</p>}
          </div>
        </section>
      )}
      <Rehearsal s={s} />
      {!isLocalMode && (
        <form className="dcl dn-card" onSubmit={(ev) => { ev.preventDefault(); void saveLink(); }}>
          <label className="dn-head" htmlFor="review-link"><h2>{tx('google')}</h2></label>
          <div className="dn-link">
            <input id="review-link" className="input" type="url" dir="ltr" placeholder="https://g.page/r/…" maxLength={300} value={link} aria-describedby="review-how" onChange={(ev) => { setLink(ev.target.value); setLinkState('idle'); }} />
            <button className="dn-pill" type="submit">{tx(linkState === 'saved' ? 'saved' : 'save')}</button>
          </div>
          <p id="review-how" className="dn-cap" role={linkState === 'error' ? 'alert' : undefined}>{tx(linkState === 'error' ? 'googleErr' : 'googleHow')}</p>
        </form>
      )}
      {!isLocalMode && (
        <form className="dcl dn-card" onSubmit={(ev) => { ev.preventDefault(); void saveDep(true); }}>
          <div className="dn-head" style={{ alignItems: 'center' }}>
            <h2>{tx('dep')}</h2>
            <Toggle on={dep.on} label={tx('dep')} onChange={(on) => { setDep({ ...dep, on }); setDepState('idle'); if (!on) void saveDep(false); }} />
          </div>
          {dep.on && (
            <>
              <div className="dn-link">
                <label className="dn-field sm"><span className="dn-cap">{tx('depAmount')}</span><input className="input" inputMode="numeric" maxLength={6} value={dep.amount} onChange={(ev) => { setDep({ ...dep, amount: ev.target.value.replace(/\D/g, '') }); setDepState('idle'); }} /></label>
                <label className="dn-field"><span className="dn-cap">{tx('depTo')}</span><input className="input" dir="ltr" maxLength={80} value={dep.payTo} onChange={(ev) => { setDep({ ...dep, payTo: ev.target.value }); setDepState('idle'); }} /></label>
              </div>
              <div className="dn-link"><button className="dn-pill" type="submit">{tx(depState === 'saved' ? 'saved' : 'save')}</button></div>
            </>
          )}
          <p className="dn-cap" role={depState === 'error' ? 'alert' : undefined}>{depState === 'error' ? tx('depErr', { n: s.doctor.fee }) : tx('depHow')}</p>
        </form>
      )}
      <Pills white options={[['7', tx('d7')], ['30', tx('d30')], ['90', tx('d90')]]} value={days} onChange={setDays} label={tx('period')} />
      {body}
    </div>
  );
  const card = (title: string, body: ReactNode, side?: ReactNode) => (
    <section className="dcl dn-card" aria-label={title}>
      <div className="dn-head"><h2>{title}</h2>{side && <span className="dn-side">{side}</span>}</div>
      {body}
    </section>
  );

  if (error) {
    return page(
      <div className="state" style={{ padding: '24px 12px' }} role="alert">
        <span className="state-icon"><Icon name="alert" size={28} /></span>
        <p>{tx('loadErr')}</p>
        <button className="btn btn-primary" onClick={() => setAttempt((a) => a + 1)}>{tx('retry')}</button>
      </div>,
    );
  }
  if (!data && !isLocalMode) return page([300, 96, 180].map((h) => <div key={h} className="skel" style={{ height: h, borderRadius: 24 }} />));
  if (!data || (!data.days.length && !data.noShowPct)) {
    return page(<div className="state" style={{ padding: '24px 12px' }}><span className="state-icon"><Icon name="chart" size={30} /></span><p>{tx('empty')}</p></div>);
  }

  // 90 days of evenings is too many bars for a phone: add them up by week
  const weekly = days === '90';
  const groups = new Map<string, { seen: number; collected: number }>();
  for (const d of data.days) {
    const key = weekly ? addDays(d.day, -weekdayOf(d.day)) : d.day;
    const g = groups.get(key) ?? { seen: 0, collected: 0 };
    groups.set(key, { seen: g.seen + d.seen, collected: g.collected + d.collected });
  }
  const bars = [...groups].map(([key, g]) => ({ key, label: weekly ? tx('week', { d: date(key) }) : date(key), value: g[show] }));
  const maxBar = Math.max(1, ...bars.map((b) => b.value));
  const picked = bars.find((b) => b.key === bar);
  const unit = show === 'collected' ? egp : '';
  const total = show === 'collected' ? data.income.collected : data.seen;

  const sorted = [...data.slots].sort((a, b) => b.avg - a.avg);
  const top = sorted[0];
  const low = sorted[sorted.length - 1];
  const times = [...new Set(data.slots.map((x) => x.time))].sort();
  const weekdays = [...new Set(data.slots.map((x) => x.weekday))].sort();
  const slotKey = (x: Slot) => `${x.weekday} ${x.time}`;
  const name = (x: Slot) => `${weekday(x.weekday, 'long')} ${hour(x.time)}`;
  const slot = data.slots.find((x) => slotKey(x) === cell) ?? top;
  const uneven = top && low && top.avg >= 2 && low.avg <= top.avg * 0.4;

  const good = data.points.filter((p) => p.tone === 'good');
  const weak = data.points.filter((p) => p.tone === 'weak');
  const dot = (id: PointId) => { const p = data.points.find((x) => x.id === id); return p && <i className={`dn-dot ${p.tone}`} />; };
  const maxMin = Math.max(1, ...data.reasons.flatMap((r) => [r.actualMin ?? 0, r.plannedMin ?? 0]));
  const width = (n: number, of: number) => ({ width: `${(n / of) * 100}%` });

  return page(
    <>
      <section className="dcl dn-card" aria-label={tx(show)}>
        <div aria-live="polite">
          <p className="dn-cap">{picked ? picked.label : tx(show)}</p>
          <Big value={picked ? picked.value : total} unit={unit} />
        </div>
        {bars.some((b) => b.value > 0) && (
          <div className="dn-bars" role="group" aria-label={tx(show)}>
            {bars.map((b, n) => (
              <button key={b.key} type="button" aria-label={`${b.label}: ${b.value} ${unit}`} aria-pressed={b.key === bar} onClick={() => setBar(b.key === bar ? null : b.key)}>
                <span style={{ height: `${(b.value / maxBar) * 100}%`, animationDelay: `${n * 12}ms` }} />
              </button>
            ))}
          </div>
        )}
        <div className="dn-axis" aria-hidden="true"><span>{bars[0] && date(bars[0].key)}</span><span>{bars.length > 1 && date(bars[bars.length - 1]!.key)}</span></div>
        <Pills options={[['collected', tx('money')], ['seen', tx('patients')]]} value={show} onChange={setShow} label={tx('chart')} />
        {show === 'collected' && data.income.missing > 0 && <p className="dn-note"><i className="dn-dot weak" />{tx('missing', { n: data.income.missing })}</p>}
      </section>

      <section className="dcl dn-three">
        {([['wait', data.waitMin, min, 'wait'], ['lateStart', data.startLateMin, min, 'start'], ['noShow', data.noShowPct, '%', 'noshow']] as const).map(([k, v, u, id]) => (
          <div key={k}>
            <b>{v === null ? tx('none') : <>{v}<small>{u}</small></>}</b>
            <span>{dot(id)}{tx(k)}</span>
          </div>
        ))}
      </section>

      {!data.enough ? <p className="dcl dn-card dn-quiet">{tx('more', { e: ENOUGH.evenings, v: ENOUGH.visits })}</p> : (
        <>
          <section className="dn-do" aria-label={tx('weak')}>
            <h2>{tx('weak')}</h2>
            {weak.length === 0 && <div className="dn-do-row"><span className="dn-ico"><Icon name="check" size={20} color="#fff" /></span><b>{tx('noWeak')}</b></div>}
            {weak.map((p) => (
              <div key={p.id} className="dn-do-row">
                <span className="dn-ico"><Icon name={POINT_ICON[p.id]} size={20} color="#fff" /></span>
                <div><b>{tx(`${p.id}_weak`, { n: p.value })}</b><p>{tx(`${p.id}_do`)}</p></div>
              </div>
            ))}
          </section>
          {good.length > 0 && card(tx('strong'), good.map((p) => (
            <div key={p.id} className="dn-good"><Icon name="checkCircle" size={22} color="#34C759" weight="fill" /><b>{tx(`${p.id}_good`, { n: p.value })}</b></div>
          )))}
        </>
      )}

      {slot && top && card(tx('busy'), (
        <>
          <p className="dn-pick" aria-live="polite"><b>{name(slot)}</b><span>{slot.avg} {tx('perHour')}</span></p>
          <div className="dn-heat" style={{ gridTemplateColumns: `auto repeat(${times.length}, minmax(0, 1fr))` }}>
            {weekdays.flatMap((w) => [
              <span key={w} className="dn-heat-k">{weekday(w)}</span>,
              ...times.map((t) => {
                const x = data.slots.find((y) => y.weekday === w && y.time === t);
                return x
                  ? <button key={`${w}${t}`} type="button" aria-label={`${name(x)}: ${x.avg} ${tx('perHour')}`} aria-pressed={x === slot} onClick={() => setCell(slotKey(x))} style={{ background: `color-mix(in srgb, #000 ${Math.round(6 + (x.avg / Math.max(1, top.avg)) * 94)}%, #fff)` }} />
                  : <span key={`${w}${t}`} />;
              }),
            ])}
            <span />{times.map((t) => <span key={t} className="dn-heat-k t">{hour(t)}</span>)}
          </div>
          {uneven && <p className="dn-note"><Icon name="push" size={16} />{tx('quietTip', { quiet: name(low) })}</p>}
        </>
      ), <span className="dn-scale" aria-hidden="true">{tx('less')}<i />{tx('moreBusy')}</span>)}

      {data.reasons.length > 0 && card(tx('cases'), (
        <>
          {data.reasons.map((r) => {
            const a = r.actualMin ?? 0;
            const p = r.plannedMin ?? a;
            return (
              <div key={r.reason} className="dn-case">
                <div><b>{i.reason(r.reason)}</b><span>{tx('visits', { n: r.seen })}</span><em>{r.actualMin === null ? tx('none') : <>{a}<small> {min}</small></>}</em></div>
                {r.actualMin !== null && (
                  <div className="dn-track" role="img" aria-label={`${tx('actual')} ${a} ${min}, ${tx('plan')} ${p} ${min}`}>
                    <i style={width(Math.min(a, p), maxMin)} />
                    {a > p && <i className="over" style={width(a - p, maxMin)} />}
                    <u style={{ insetInlineStart: `${(p / maxMin) * 100}%` }} />
                  </div>
                )}
              </div>
            );
          })}
          <div className="dn-legend" aria-hidden="true"><span><i />{tx('actual')}</span><span><i className="over" />{tx('over')}</span><span><u />{tx('plan')}</span></div>
        </>
      ))}

      {card(tx('reviews'), !data.ratings ? <p className="dn-quiet">{tx('reviewsNone')}</p> : (
        <div className="dn-stars">
          <div className="dcl-big">{data.ratings.avg}<Icon name="star" size={26} weight="fill" /></div>
          <div role="img" aria-label={data.ratings.stars.map((n, k) => `${5 - k}★ ${n}`).join(', ')}>
            {data.ratings.stars.map((n, k) => <span key={k}>{5 - k}<i><i style={width(n, data.ratings!.count)} /></i></span>)}
          </div>
        </div>
      ), data.ratings && tx('ratings', { n: data.ratings.count }))}

      {card(tx('similar'), !data.similar ? <p className="dn-quiet">{tx('similarNone')}</p> : ([['wait', 'waitMin', min], ['noShow', 'noShowPct', '%']] as const).map(([k, f, u]) => {
        const both = [data.similar!.you[f], data.similar!.others[f]];
        return (
          <div key={k} className="dn-vs">
            <p className="dn-cap">{tx(k)}</p>
            {both.map((v, n) => (
              <div key={n}><span>{tx(n ? 'others' : 'you')}</span><i><i className={n ? 'them' : ''} style={width(v ?? 0, Math.max(1, ...both.map((x) => x ?? 0)))} /></i><b>{v === null ? tx('none') : `${v} ${u}`}</b></div>
            ))}
          </div>
        );
      }))}
    </>,
  );
};
