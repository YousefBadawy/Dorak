import { useEffect, useMemo, useState } from 'react';
import { healthScore, insightsFor, ownReadings, vitalStatus, vitalText, type Insight, type InsightId, type Profile, type VitalKind } from '@dorak/core';
import { useT } from '../lib/i18n';
import { Icon, type IconName } from '../lib/ui';
import { AreaTrend, InsightOrb, MiniWave, ScoreRing, Segmented, useCountUp, type TrendPoint } from '../lib/viz';
import { todaysDoses, useHx, VITALS } from './Health';

/**
 * Health score, plain-language insights and trends, all from the patient's own readings and doses.
 * A guide, not a diagnosis: every message points to the doctor, and urgent ones to emergency care.
 */

const TEXT = {
  en: {
    score: 'Your health score', of100: '/100', vsLast: '{d} vs last week', scoreHint: 'Medicines taken, readings in range and how often you measure.',
    scoreEmpty: 'Log a reading or add a medicine to see your score.', meds: 'Medicines', inRange: 'In range', logging: 'Measuring',
    insights: 'Dorak insights', thinking: 'Looking at your readings', guide: 'A guide from your own readings, not a diagnosis.',
    trends: 'Trends', week: 'Week', month: 'Month', year: 'Year', scoreTrend: 'Health score', noTrend: 'Not enough readings yet for this period.',
    upper: 'upper number', overview: 'Health overview', seeAll: 'See all', glance: 'Today at a glance', dosesToday: 'Doses today', tapLog: 'Tap to log', addMed: 'Add a medicine', allTaken: 'All taken',
    bpVeryHigh: 'Your last blood pressure was {v}, which is very high. Rest 5 minutes and measure again. If it stays this high, or you have chest pain, shortness of breath, weakness or a bad headache, go to the emergency room now.',
    bpHigh: 'Your last 3 blood pressure readings average {v}, above 135/85. Keep measuring and show this to your doctor.',
    bpLow: 'Your blood pressure was low ({v}). If you feel dizzy or faint, sit down and tell your doctor.',
    spo2VeryLow: 'Oxygen {v}% is low. If you are short of breath or your lips look blue, get medical help now.',
    spo2Low: 'Oxygen {v}% is a little below normal. Measure again at rest with warm hands.',
    sugarLow: 'Blood sugar {v} mg/dL is low. Take fast sugar (half a cup of juice) and measure again in 15 minutes.',
    sugarHigh: 'Blood sugar {v} mg/dL is high. Drink water and tell your doctor if it stays high.',
    pulseHigh: 'Your heart rate was {v} bpm, higher than usual. Measure again after resting for 5 minutes.',
    pulseLow: 'Your heart rate was {v} bpm, lower than usual. Tell your doctor if you feel dizzy or tired.',
    fever: 'Temperature {v}°C. Rest, drink fluids, and call your doctor if it lasts more than 2 days.',
    medsLow: 'You took {n}% of your doses this week. Phone reminders can help you keep on track.',
    medsGood: 'You took {n}% of your doses this week. Keep it up!',
    logAgain: 'No readings for {d} days. A quick measurement keeps your doctor up to date.',
    allNormal: 'Your latest readings are all in the normal range.',
    start: 'Log a reading or add a medicine and Dorak will start spotting patterns for you.',
  },
  ar: {
    score: 'مؤشر صحتك', of100: '/100', vsLast: '{d} عن الأسبوع اللي فات', scoreHint: 'الأدوية اللي اتاخدت، والقياسات الطبيعية، وكل قد إيه بتقيس.',
    scoreEmpty: 'سجّل قياس أو ضيف دوا عشان تشوف المؤشر.', meds: 'الأدوية', inRange: 'طبيعي', logging: 'القياس',
    insights: 'ملاحظات دورك', thinking: 'بنراجع قياساتك', guide: 'إرشاد من قياساتك، مش تشخيص.',
    trends: 'التطور', week: 'أسبوع', month: 'شهر', year: 'سنة', scoreTrend: 'مؤشر الصحة', noTrend: 'مفيش قياسات كفاية للفترة دي.',
    upper: 'الرقم العالي', overview: 'نظرة على صحتك', seeAll: 'الكل', glance: 'نظرة سريعة على النهارده', dosesToday: 'جرعات النهارده', tapLog: 'دوس وسجّل', addMed: 'ضيف دوا', allTaken: 'خدتها كلها',
    bpVeryHigh: 'آخر ضغط {v} وده عالي جدًا. ارتاح ٥ دقايق وقيس تاني. لو فضل عالي، أو عندك ألم في الصدر أو نهجان أو ضعف أو صداع شديد، روح الطوارئ فورًا.',
    bpHigh: 'متوسط آخر ٣ قياسات ضغط {v}، أعلى من ١٣٥/٨٥. كمّل قياس ووري الدكتور.',
    bpLow: 'ضغطك كان واطي ({v}). لو حاسس بدوخة اقعد وبلّغ الدكتور.',
    spo2VeryLow: 'الأكسجين {v}% واطي. لو عندك نهجان أو شفايفك لونها أزرق، اطلب مساعدة طبية فورًا.',
    spo2Low: 'الأكسجين {v}% أقل شوية من الطبيعي. قيس تاني وانت مرتاح وإيدك دافية.',
    sugarLow: 'السكر {v} واطي. خد حاجة مسكّرة بسرعة (نص كوباية عصير) وقيس تاني بعد ١٥ دقيقة.',
    sugarHigh: 'السكر {v} عالي. اشرب مية وبلّغ الدكتور لو فضل عالي.',
    pulseHigh: 'نبضك كان {v}، أعلى من المعتاد. قيس تاني بعد ما ترتاح ٥ دقايق.',
    pulseLow: 'نبضك كان {v}، أقل من المعتاد. بلّغ الدكتور لو حاسس بدوخة أو تعب.',
    fever: 'الحرارة {v}°. ارتاح واشرب سوايل، وكلّم الدكتور لو استمرت أكتر من يومين.',
    medsLow: 'خدت {n}% من جرعاتك الأسبوع ده. التذكير على الموبايل هيساعدك.',
    medsGood: 'خدت {n}% من جرعاتك الأسبوع ده. استمر كده!',
    logAgain: 'مفيش قياسات من {d} يوم. قياس سريع بيخلّي الدكتور متابع معاك.',
    allNormal: 'آخر قياساتك كلها في المعدل الطبيعي.',
    start: 'سجّل قياس أو ضيف دوا، ودورك هيبدأ يلاحظ معاك.',
  },
} as const;
type IKey = keyof typeof TEXT.en;
const useIx = () => {
  const i = useT();
  return (k: IKey, vars?: Record<string, string | number>) => {
    let s: string = TEXT[i.lang][k];
    if (vars) for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, String(b));
    return s;
  };
};

const TONE_ICON: Record<Insight['tone'], IconName> = { alert: 'alert', watch: 'eye', good: 'checkCircle', tip: 'sparkle' };

// ---------------------------------------------------------------- health score (Home)

export const HealthScoreCard = ({ me, onOpen }: { me: Profile; onOpen: () => void }) => {
  const ix = useIx();
  const now = new Date();
  const s = healthScore(me, now);
  const before = healthScore(me, new Date(now.getTime() - 7 * 86_400_000)).score;
  const shown = useCountUp(s.score ?? 0);
  const daily = useMemo(() => Array.from({ length: 7 }, (_, n) => healthScore(me, new Date(now.getTime() - (6 - n) * 86_400_000)).score ?? 0), [me]); // eslint-disable-line react-hooks/exhaustive-deps
  const delta = s.score !== null && before !== null ? s.score - before : null;
  return (
    <button className="score-card tap" onClick={onOpen} aria-label={`${ix('score')}: ${s.score ?? '—'}`}>
      <div className="score-main">
        <span className="score-k">{ix('score')}</span>
        {s.score !== null ? (
          <>
            <span className="score-v num">{shown}<small>{ix('of100')}</small></span>
            {delta !== null && delta !== 0 && (
              <span className={`score-delta ${delta > 0 ? 'up' : 'down'}`}><Icon name={delta > 0 ? 'arrowUp' : 'arrowDown'} size={13} weight="bold" />{ix('vsLast', { d: `${delta > 0 ? '+' : ''}${delta}` })}</span>
            )}
          </>
        ) : <span className="score-empty">{ix('scoreEmpty')}</span>}
        <MiniWave values={s.score !== null ? daily : []} className="score-wave" />
      </div>
      <span className="score-heart" aria-hidden="true">
        {s.score !== null && <ScoreRing score={s.score} size={104} stroke={9} />}
        <span className="glass-heart"><Icon name="heart" size={40} weight="fill" /></span>
      </span>
    </button>
  );
};

/** Latest own readings as small tiles with a wave (Home). */
export const OverviewTiles = ({ me, onOpen }: { me: Profile; onOpen: () => void }) => {
  const hx = useHx();
  const kinds: VitalKind[] = ['pulse', 'spo2', 'bp', 'temp', 'sugar'];
  const tiles = kinds.map((k) => ({ k, rs: ownReadings(me.vitals, k) })).filter((x) => x.rs.length).slice(0, 3);
  if (!tiles.length) return null;
  return (
    <div className="ov-tiles">
      {tiles.map(({ k, rs }, n) => {
        const meta = VITALS.find((v) => v.kind === k)!;
        const last = rs[rs.length - 1]!;
        return (
          <button key={k} className="ov-tile tap" onClick={onOpen} style={{ animationDelay: `${n * 70}ms` }}>
            <span className="row" style={{ justifyContent: 'space-between', width: '100%' }}>
              <span className="hx-ico"><Icon name={meta.icon} size={15} weight="fill" /></span>
              <span className={`ov-dot ${vitalStatus(last)}`} />
            </span>
            <span className="ov-v num">{vitalText(last)}<small>{meta.unit}</small></span>
            <span className="ov-k">{hx(k)}</span>
            <MiniWave values={rs.slice(-8).map((r) => r.value)} />
          </button>
        );
      })}
    </div>
  );
};

// ---------------------------------------------------------------- today at a glance (Home)

/** Bold colour tiles: today's doses as a ring, heart rate with a beating heart, blood pressure, oxygen. */
const ECG = 'M0 30 H50 L58 20 L66 42 L74 6 L82 40 L90 30 H190 L198 20 L206 42 L214 6 L222 40 L230 30 H330 L338 20 L346 42 L354 6 L362 40 L370 30 H470 L478 20 L486 42 L494 6 L502 40 L510 30 H600';

export const TodayBento = ({ me, onOpen }: { me: Profile; onOpen: () => void }) => {
  const ix = useIx();
  const hx = useHx();
  const doses = todaysDoses(me.reminders ?? []);
  const taken = doses.filter((d) => d.state === 'taken').length;
  const pct = doses.length ? Math.round((taken / doses.length) * 100) : 0;
  const shown = useCountUp(taken, 700);
  const lastPulse = ownReadings(me.vitals, 'pulse').slice(-1)[0];
  const bpm = lastPulse ? Math.min(160, Math.max(40, lastPulse.value)) : 72;
  const tile = (k: VitalKind, grad: string) => {
    const rs = ownReadings(me.vitals, k);
    const last = rs[rs.length - 1];
    const meta = VITALS.find((v) => v.kind === k)!;
    return (
      <button key={k} className={`hc-card ${grad} tap`} onClick={onOpen}>
        <span className="hc-head"><span className={k === 'pulse' ? 'hc-beat' : 'hc-ico'} style={k === 'pulse' ? { animationDuration: `${(60 / bpm).toFixed(2)}s` } : undefined}><Icon name={meta.icon} size={15} weight="fill" /></span><span className="grow">{hx(k)}</span><Icon name="right" size={13} weight="bold" /></span>
        {last
          ? <span className="hc-val num">{vitalText(last)}<small>{meta.unit}</small></span>
          : <span className="hc-empty">{ix('tapLog')}</span>}
        {k === 'pulse'
          ? (
            <svg className="heartline hc-ecg" viewBox="0 0 600 50" preserveAspectRatio="none" aria-hidden="true">
              <path className="track" d={ECG} />
              <path className="pulse" d={ECG} style={{ animationDuration: `${((60 / bpm) * 4).toFixed(2)}s` }} />
            </svg>
          )
          : last && <MiniWave values={rs.slice(-8).map((r) => r.value)} className="hc-wave" />}
      </button>
    );
  };
  return (
    <div className="bento">
      <button className="hc-card bento-tall tap" onClick={onOpen}>
        <span className="hc-head"><Icon name="pill" size={15} weight="fill" /><span className="grow">{hx('meds')}</span><Icon name="right" size={13} weight="bold" /></span>
        <span className="bento-ring">
          <ScoreRing score={pct} size={96} stroke={9} />
          <span className="bento-ring-v num">{doses.length ? <>{shown}<small>/{doses.length}</small></> : '+'}</span>
        </span>
        <span className="bento-k">{doses.length ? (taken === doses.length ? ix('allTaken') : ix('dosesToday')) : ix('addMed')}</span>
      </button>
      {tile('pulse', 'g-coral')}
      {tile('bp', 'g-blue')}
      {tile('spo2', 'g-mint')}
    </div>
  );
};

// ---------------------------------------------------------------- insights

export const InsightsCard = ({ me }: { me: Profile }) => {
  const ix = useIx();
  const list = insightsFor(me, new Date());
  const [busy, setBusy] = useState(true);
  useEffect(() => { const t = setTimeout(() => setBusy(false), 650); return () => clearTimeout(t); }, []);
  return (
    <section className="insights" aria-live="polite">
      <div className="row" style={{ gap: 12 }}>
        <InsightOrb busy={busy} size={52} />
        <div className="grow" style={{ minWidth: 0 }}>
          <strong style={{ display: 'block', fontSize: 17 }}>{ix('insights')}</strong>
          <span className="ap-k" style={{ fontSize: 12.5 }}>{busy ? <span className="thinking">{ix('thinking')}<i /><i /><i /></span> : ix('guide')}</span>
        </div>
      </div>
      {!busy && (
        <ul className="insight-list">
          {list.map((x, n) => (
            <li key={x.id} className={`insight ${x.tone}`} style={{ animationDelay: `${n * 80}ms` }}>
              <span className="insight-ico"><Icon name={TONE_ICON[x.tone]} size={16} weight="bold" /></span>
              <span>{ix(x.id as InsightId, x.vars)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

// ---------------------------------------------------------------- trends

type Range = 'week' | 'month' | 'year';
const DAY = 86_400_000;

const buckets = (range: Range, now: Date, lang: 'en' | 'ar') => {
  const loc = lang === 'ar' ? 'ar-EG' : 'en-GB';
  if (range === 'year') {
    return Array.from({ length: 12 }, (_, n) => {
      const start = new Date(now.getFullYear(), now.getMonth() - (11 - n), 1);
      const end = n === 11 ? now : new Date(now.getFullYear(), now.getMonth() - (10 - n), 0, 23, 59);
      return { label: start.toLocaleDateString(loc, { month: 'narrow' }), start: start.getTime(), end };
    });
  }
  const days = range === 'week' ? 7 : 30;
  return Array.from({ length: days }, (_, n) => {
    const d = new Date(now.getTime() - (days - 1 - n) * DAY);
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const end = n === days - 1 ? now : new Date(start + DAY - 60_000);
    return { label: range === 'week' ? d.toLocaleDateString(loc, { weekday: 'short' }) : String(d.getDate()), start, end };
  });
};

export const TrendsView = ({ me }: { me: Profile }) => {
  const i = useT();
  const ix = useIx();
  const hx = useHx();
  const [range, setRange] = useState<Range>('week');
  const kinds = VITALS.filter((v) => ownReadings(me.vitals, v.kind).length > 0).map((v) => v.kind);
  const [kind, setKind] = useState<VitalKind | null>(kinds[0] ?? null);
  const now = new Date();
  const bs = buckets(range, now, i.lang);
  const scorePts: TrendPoint[] = bs.map((b) => ({ label: b.label, value: healthScore(me, b.end).score }));
  const readings = kind ? ownReadings(me.vitals, kind) : [];
  const vitalPts: TrendPoint[] = bs.map((b) => {
    const inB = readings.filter((r) => r.at >= b.start && r.at <= b.end.getTime());
    return { label: b.label, value: inB.length ? Math.round((inB.reduce((s, r) => s + r.value, 0) / inB.length) * 10) / 10 : null };
  });
  const meta = kind ? VITALS.find((v) => v.kind === kind) : undefined;
  const hasScore = scorePts.some((p) => p.value !== null);
  const hasVital = vitalPts.filter((p) => p.value !== null).length >= 1;
  return (
    <div className="col" style={{ gap: 14 }}>
      <Segmented label={ix('trends')} value={range} onChange={setRange} options={[['week', ix('week')], ['month', ix('month')], ['year', ix('year')]]} />
      <section className="glass-card col" style={{ gap: 6 }}>
        <strong style={{ fontSize: 16 }}>{ix('scoreTrend')}</strong>
        {hasScore ? <AreaTrend key={`s${range}`} points={scorePts} min={0} max={100} ariaLabel={ix('scoreTrend')} /> : <p className="ap-k" style={{ margin: 0 }}>{ix('scoreEmpty')}</p>}
      </section>
      {kinds.length > 0 && (
        <section className="glass-card col" style={{ gap: 10 }}>
          <div className="chip-row">
            {kinds.map((k) => {
              const m = VITALS.find((v) => v.kind === k)!;
              return <button key={k} className={`metric-chip${k === kind ? ' on' : ''}`} onClick={() => setKind(k)}><Icon name={m.icon} size={14} weight="fill" />{hx(k)}</button>;
            })}
          </div>
          {hasVital && meta ? (
            <>
              <AreaTrend key={`${kind}${range}`} points={vitalPts} unit={kind === 'spo2' ? '%' : ''} ariaLabel={`${hx(kind!)} · ${ix(range)}`} />
              <span className="ap-k" style={{ fontSize: 12 }}>{meta.unit}{kind === 'bp' ? ` · ${ix('upper')}` : ''}</span>
            </>
          ) : <p className="ap-k" style={{ margin: 0 }}>{ix('noTrend')}</p>}
        </section>
      )}
    </div>
  );
};


