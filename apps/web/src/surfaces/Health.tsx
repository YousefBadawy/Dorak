import { useState } from 'react';
import type { Entry, MedReminder, Profile, Reason, VitalKind, VitalReading } from '@dorak/core';
import type { MeApi } from '../lib/hooks';
import { useT, type I18n } from '../lib/i18n';
import { remindersSupported, scheduleReminders } from '../lib/reminders';
import { Icon, type IconName } from '../lib/ui';
import { Segmented } from '../lib/viz';
import { InsightsCard, TrendsView } from './Insights';

/**
 * The patient's Health tab: home vitals (blood pressure, sugar, ...) with a trend line each, and
 * daily medicine reminders with today's doses to tick off. Everything is saved to the profile.
 */

// ---------------------------------------------------------------- text

const TEXT = {
  en: {
    title: 'Health', vitals: 'Vitals', meds: 'Medicines', today: 'Today’s doses', addMed: 'Add medicine', medName: 'Medicine name',
    medPh: 'e.g. Panadol', dose: 'Dose', dosePh: 'e.g. 1 tablet after food', times: 'Remind me at', save: 'Save', cancel: 'Cancel',
    take: 'Take', taken: 'Taken', missed: 'Missed', due: 'Now', upcoming: 'Later', remove: 'Remove',
    noMeds: 'No medicines yet. Add one and we’ll remind you every day.', remindHint: 'Reminders ring on this phone even when the app is closed.',
    webHint: 'Phone reminders ring in the Dorak app for Android and iPhone.', addReading: 'Add reading', noReading: 'No reading yet',
    normal: 'Normal', high: 'High', low: 'Low', upper: 'Upper', lower: 'Lower', value: 'Reading', saved: 'Saved', nextDose: 'Next dose',
    allDone: 'All of today’s doses are taken', setupMeds: 'Never miss a dose', setupMedsSub: 'Add your medicines and get a daily reminder.',
    vitalsSub: 'Log readings at home; your doctor can see the trend at your visit.', for: 'For', me: 'Me',
    bp: 'Blood pressure', pulse: 'Heart rate', temp: 'Temperature', sugar: 'Blood sugar', weight: 'Weight', spo2: 'Oxygen',
    morning: 'Morning', noon: 'Afternoon', evening: 'Evening', night: 'Bedtime', todayAt: 'today {t}',
    titleA: 'Health', titleB: 'Status', feelA: 'How are you', feelB: 'feeling today?', bpChart: 'Your blood pressure', bpSub: 'Last {n} readings · upper and lower',
    log: 'Log', fromDr: 'From {n}', plan: 'Your home plan', planUntil: 'until {d}', measure: 'Measure',
    peopleAhead: 'People ahead of you', imComing: 'I’m coming', track: 'Track', papers: 'Papers', papersN: '{n} saved', doctors: 'Doctors', doctorsSub: 'Find care',
    tlBooked: 'Booked', tlCheck: '30-min check', tlComing: 'On my way', tlChecked: 'Checked in', tlTurn: 'Your turn', inLine: 'in line', liveQueue: 'Live queue',
    week: 'This week', weekSub: 'of doses taken', tapLog: 'Tap to log', review: 'Review', live: 'Live', trends: 'Trends',
    where: 'Where?', atClinic: 'At the clinic', videoCall: 'Video call', videoHint: 'See the doctor from home. Same fee; the call opens when your turn comes.',
    complaint: 'What are you feeling?', complaintHint: 'Pick all that apply. It tells the doctor how much time to keep for you.', since: 'Since when?',
    estTitle: 'Time with the doctor', estVal: 'about {n} min', docAvg: 'This doctor averages {n} min a visit', visitType: 'Type of visit',
    joinCall: 'Join the video call', joinSoon: 'The call opens when you’re next', ready: 'I’m ready for the call', videoVisit: 'Video visit',
    fromHome: 'From home', callNow: 'Your doctor is waiting on the call', quickBook: 'Book a visit', quickVideo: 'Video visit', aheadShort: 'Ahead of you', subCheck: 'Log a reading', subMeds: 'Today’s doses', subRecords: 'Papers and visits', subDoctors: 'Find care', turnIn: 'Your turn in', hShort: 'h', minShort: 'min', bookTitle: 'See your doctor', openToday: 'Booking open', videoTitle: 'Video visit', videoSub: 'See a doctor from home. No travel, no waiting room.', videoGo: 'Start a video visit', heartT: 'Heart rate', heartLast: 'Last reading {t}', heartLog: 'Tap to log your heart rate',
    hello: 'Hello,', takeCare: 'Take care of yourself today.', quickCheck: 'Health check', quickResults: 'My records', glanceT: 'Today at a glance', overview: 'Health overview', seeAll: 'See all',
    quickMeds: 'Medicines', quickVitals: 'Vitals', avgVisit: 'Avg visit', perVisit: '{n} min / visit', tab: 'Health',
  },
  ar: {
    title: 'صحتي', vitals: 'القياسات', meds: 'أدويتي', today: 'جرعات النهارده', addMed: 'ضيف دوا', medName: 'اسم الدوا',
    medPh: 'مثلاً بنادول', dose: 'الجرعة', dosePh: 'مثلاً قرص بعد الأكل', times: 'فكرني الساعة', save: 'احفظ', cancel: 'إلغاء',
    take: 'خدته', taken: 'اتاخد', missed: 'فاتت', due: 'دلوقتي', upcoming: 'بعدين', remove: 'شيل',
    noMeds: 'مفيش أدوية لسه. ضيف دوا وهنفكرك كل يوم.', remindHint: 'التذكير بيرن على الموبايل ده حتى لو الأبلكيشن مقفول.',
    webHint: 'التذكير بيرن في أبلكيشن دورك على أندرويد وآيفون.', addReading: 'سجّل قياس', noReading: 'مفيش قياس لسه',
    normal: 'طبيعي', high: 'عالي', low: 'واطي', upper: 'العالي', lower: 'الواطي', value: 'القياس', saved: 'اتحفظ', nextDose: 'الجرعة الجاية',
    allDone: 'خدت كل جرعات النهارده', setupMeds: 'متنساش جرعة', setupMedsSub: 'ضيف أدويتك وخد تذكير كل يوم.',
    vitalsSub: 'سجّل قياساتك في البيت، والدكتور يشوف التطور في الكشف.', for: 'لمين', me: 'أنا',
    bp: 'الضغط', pulse: 'النبض', temp: 'الحرارة', sugar: 'السكر', weight: 'الوزن', spo2: 'الأكسجين',
    morning: 'الصبح', noon: 'الضهر', evening: 'بالليل', night: 'قبل النوم', todayAt: 'النهارده {t}',
    titleA: 'حالتك', titleB: 'الصحية', feelA: 'عامل إيه', feelB: 'النهارده؟', bpChart: 'ضغطك', bpSub: 'آخر {n} قياسات · العالي والواطي',
    log: 'سجّل', fromDr: 'من {n}', plan: 'خطتك في البيت', planUntil: 'لحد {d}', measure: 'قيس',
    peopleAhead: 'قدامك في الدور', imComing: 'أنا جاي', track: 'تابع', papers: 'ملفاتي', papersN: '{n} ملف', doctors: 'الدكاترة', doctorsSub: 'دوّر على دكتور',
    tlBooked: 'اتحجز', tlCheck: 'سؤال قبلها بنص ساعة', tlComing: 'في الطريق', tlChecked: 'وصلت العيادة', tlTurn: 'دورك', inLine: 'في الدور', liveQueue: 'الدور لايف',
    week: 'الأسبوع ده', weekSub: 'من الجرعات اتاخدت', tapLog: 'دوس وسجّل', review: 'متابعة', live: 'دلوقتي', trends: 'التطور',
    where: 'فين؟', atClinic: 'في العيادة', videoCall: 'مكالمة فيديو', videoHint: 'اكشف من البيت. نفس سعر الكشف، والمكالمة بتفتح لما ييجي دورك.',
    complaint: 'بتشتكي من إيه؟', complaintHint: 'اختار كل اللي عندك. ده بيعرّف الدكتور يحجزلك وقت قد إيه.', since: 'من امتى؟',
    estTitle: 'وقتك مع الدكتور', estVal: 'حوالي {n} دقيقة', docAvg: 'متوسط الكشف عند الدكتور ده {n} دقيقة', visitType: 'نوع الكشف',
    joinCall: 'ادخل مكالمة الفيديو', joinSoon: 'المكالمة هتفتح لما تبقى اللي عليه الدور', ready: 'أنا جاهز للمكالمة', videoVisit: 'كشف أونلاين',
    fromHome: 'من البيت', callNow: 'الدكتور مستنيك في المكالمة', quickBook: 'احجز كشف', quickVideo: 'كشف أونلاين', aheadShort: 'قدامك', subCheck: 'سجّل قياس', subMeds: 'جرعات النهارده', subRecords: 'الأوراق والزيارات', subDoctors: 'دوّر على دكتور', turnIn: 'دورك بعد', hShort: 'س', minShort: 'د', bookTitle: 'اكشف عند دكتورك', openToday: 'الحجز مفتوح', videoTitle: 'كشف أونلاين', videoSub: 'اكشف من البيت. من غير مشوار ولا انتظار.', videoGo: 'ابدأ كشف أونلاين', heartT: 'نبض القلب', heartLast: 'آخر قياس {t}', heartLog: 'دوس عشان تسجل النبض',
    hello: 'أهلًا يا', takeCare: 'خلّي بالك من صحتك النهارده.', quickCheck: 'افحص نفسك', quickResults: 'ملفاتي', glanceT: 'نظرة سريعة على النهارده', overview: 'نظرة على صحتك', seeAll: 'الكل',
    quickMeds: 'أدويتي', quickVitals: 'قياساتي', avgVisit: 'متوسط الكشف', perVisit: '{n} دقيقة للكشف', tab: 'صحتي',
  },
} as const;
export type HKey = keyof typeof TEXT.en;
export const useHx = () => {
  const i = useT();
  return (k: HKey, vars?: Record<string, string | number>) => {
    let s: string = TEXT[i.lang][k];
    if (vars) for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, String(b));
    return s;
  };
};

// ---------------------------------------------------------------- vitals

export const VITALS: { kind: VitalKind; icon: IconName; tone: string; unit: string; min: number; max: number; step: number }[] = [
  { kind: 'bp', icon: 'heart', tone: 'c-red', unit: 'mmHg', min: 50, max: 260, step: 1 },
  { kind: 'pulse', icon: 'heartbeat', tone: 'c-pink', unit: 'bpm', min: 30, max: 220, step: 1 },
  { kind: 'sugar', icon: 'drop', tone: 'c-orange', unit: 'mg/dL', min: 20, max: 600, step: 1 },
  { kind: 'temp', icon: 'thermo', tone: 'c-teal', unit: '°C', min: 34, max: 43, step: 0.1 },
  { kind: 'weight', icon: 'scale', tone: 'c-blue', unit: 'kg', min: 2, max: 300, step: 0.1 },
  { kind: 'spo2', icon: 'wind', tone: 'c-green', unit: '%', min: 70, max: 100, step: 1 },
];

export { vitalStatus, vitalText } from '@dorak/core';
import { vitalStatus, vitalText } from '@dorak/core';

/** Reminders and home readings use the phone's own clock. */
const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const when = (at: number, i: I18n, hx: ReturnType<typeof useHx>) => {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return today ? hx('todayAt', { t: i.clock(at, LOCAL_TZ) }) : d.toLocaleDateString(i.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' });
};

/** Tiny trend line; draws itself in when it mounts. */
const Spark = ({ values, color }: { values: number[]; color: string }) => {
  if (values.length < 2) return <svg className="spark" viewBox="0 0 100 28" aria-hidden="true" />;
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, n) => `${(n / (values.length - 1)) * 100},${24 - ((v - lo) / span) * 20}`);
  return (
    <svg className="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" pathLength={1} vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

const TONE_COLOR: Record<string, string> = { 'c-red': '#dc2626', 'c-pink': '#db2777', 'c-orange': '#ea580c', 'c-teal': '#0d9488', 'c-blue': '#3b82f6', 'c-green': '#16a34a' };

export type Save = (run: (m: MeApi) => Promise<{ ok: boolean; error?: string }>, okText?: string) => Promise<{ ok: boolean; error?: string }>;

const VitalForm = ({ kind, people, initial, onSave, onCancel }: { kind: VitalKind; people: string[]; initial?: string; onSave: (r: VitalReading) => void; onCancel: () => void }) => {
  const hx = useHx();
  const meta = VITALS.find((v) => v.kind === kind)!;
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [who, setWho] = useState(initial ?? people[0] ?? '');
  const num = (v: string) => Number(v.replace(',', '.'));
  const ok = a !== '' && num(a) >= meta.min && num(a) <= meta.max && (kind !== 'bp' || (b !== '' && num(b) >= 30 && num(b) <= 160));
  return (
    <form className="ap-card col rise" style={{ gap: 12 }} onSubmit={(e) => {
      e.preventDefault();
      if (!ok) return;
      onSave({ id: newId(), kind, value: num(a), value2: kind === 'bp' ? num(b) : undefined, at: Date.now(), forName: who === people[0] ? undefined : who });
    }}>
      <div className="row" style={{ gap: 10 }}>
        <span className={`ap-ico ${meta.tone}`}><Icon name={meta.icon} size={20} color="#fff" weight="fill" /></span>
        <strong style={{ fontSize: 17 }}>{hx(kind)}</strong>
        <span className="grow" />
        <span className="ap-k">{meta.unit}</span>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <label className="field grow"><span>{kind === 'bp' ? hx('upper') : hx('value')}</span>
          <input className="input num" inputMode="decimal" autoFocus value={a} onChange={(e) => setA(e.target.value.replace(/[^\d.,]/g, '').slice(0, 5))} dir="ltr" />
        </label>
        {kind === 'bp' && (
          <label className="field grow"><span>{hx('lower')}</span>
            <input className="input num" inputMode="decimal" value={b} onChange={(e) => setB(e.target.value.replace(/[^\d]/g, '').slice(0, 3))} dir="ltr" />
          </label>
        )}
      </div>
      {people.length > 1 && (
        <div className="seg" role="group" aria-label={hx('for')}>
          {people.map((p, n) => <button type="button" key={p} aria-pressed={who === p} onClick={() => setWho(p)}>{n === 0 ? hx('me') : p.split(' ')[0]}</button>)}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{hx('cancel')}</button>
        <button type="submit" className="btn btn-primary" disabled={!ok}>{hx('save')}</button>
      </div>
    </form>
  );
};

// ---------------------------------------------------------------- medicines

const SLOTS: [HKey, string, IconName][] = [['morning', '08:00', 'sunrise'], ['noon', '14:00', 'sun'], ['evening', '20:00', 'moon'], ['night', '23:00', 'moon']];
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const minutesOf = (t: string) => { const [h = 0, m = 0] = t.split(':').map(Number); return h * 60 + m; };

export type Dose = { r: MedReminder; time: string; key: string; state: 'taken' | 'due' | 'missed' | 'upcoming' };
/** Today's doses in clock order, each with where it stands right now. */
export const todaysDoses = (list: MedReminder[] = [], now = new Date()): Dose[] => {
  const today = dayKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return list.filter((r) => r.active && (!r.until || r.until >= today) && (!r.from || r.from <= today)).flatMap((r) => r.times.map((time) => {
    const key = `${today}T${time}`;
    const diff = nowMin - minutesOf(time);
    const state: Dose['state'] = r.taken.includes(key) ? 'taken' : diff > 90 ? 'missed' : diff >= -30 ? 'due' : 'upcoming';
    return { r, time, key, state };
  })).sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
};

/** Mark one dose taken (or undo it); keeps the newest 60 marks. */
export const toggleTaken = (list: MedReminder[], d: Dose): MedReminder[] =>
  list.map((r) => (r.id !== d.r.id ? r : { ...r, taken: r.taken.includes(d.key) ? r.taken.filter((k) => k !== d.key) : [...r.taken, d.key].slice(-60) }));

export const DoseRow = ({ d, onToggle, fmt }: { d: Dose; onToggle: () => void; fmt: (t: string) => string }) => {
  const hx = useHx();
  const done = d.state === 'taken';
  const meta = d.r.vital ? VITALS.find((v) => v.kind === d.r.vital) : undefined;
  const title = d.r.vital ? hx(d.r.vital) : d.r.name;
  return (
    <div className={`dose dose-${d.state}`}>
      <span className="dose-time num">{fmt(d.time)}</span>
      <span className={`ap-ico sm ${meta?.tone ?? 'c-orange'}`}><Icon name={meta?.icon ?? 'pill'} size={15} color="#fff" weight="fill" /></span>
      <span className="grow" style={{ minWidth: 0 }}>
        <strong className="ellipsis" style={{ display: 'block', fontSize: 15 }} dir="auto">{title}</strong>
        <span className="ellipsis" style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)' }} dir="auto">
          {[d.r.dose, d.r.forName, d.r.by ? hx('fromDr', { n: d.r.by }) : ''].filter(Boolean).join(' · ') || hx(d.state === 'missed' ? 'missed' : d.state === 'due' ? 'due' : d.state === 'taken' ? 'taken' : 'upcoming')}
        </span>
      </span>
      <button className={`dose-btn${done ? ' on' : ''}${d.r.vital ? ' log' : ''}`} onClick={onToggle} aria-pressed={done} aria-label={`${d.r.vital ? hx('log') : hx('take')} ${title} ${d.time}`}>
        {done ? <Icon name="check" size={18} weight="bold" /> : d.r.vital ? hx('log') : hx('take')}
      </button>
    </div>
  );
};

const MedForm = ({ people, onSave, onCancel }: { people: string[]; onSave: (r: MedReminder) => void; onCancel: () => void }) => {
  const hx = useHx();
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [times, setTimes] = useState<string[]>(['08:00']);
  const [custom, setCustom] = useState('');
  const [who, setWho] = useState(people[0] ?? '');
  const toggle = (t: string) => setTimes((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t].sort()));
  return (
    <form className="ap-card col rise" style={{ gap: 12 }} onSubmit={(e) => {
      e.preventDefault();
      if (!name.trim() || !times.length) return;
      onSave({ id: newId(), name: name.trim(), dose: dose.trim(), times, forName: who === people[0] ? undefined : who, taken: [], active: true });
    }}>
      <label className="field"><span>{hx('medName')}</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={hx('medPh')} dir="auto" autoFocus maxLength={80} /></label>
      <label className="field"><span>{hx('dose')}</span><input className="input" value={dose} onChange={(e) => setDose(e.target.value)} placeholder={hx('dosePh')} dir="auto" maxLength={60} /></label>
      <div className="col" style={{ gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>{hx('times')}</span>
        <div className="seg">
          {SLOTS.map(([k, t, icon]) => (
            <button type="button" key={t} aria-pressed={times.includes(t)} onClick={() => toggle(t)}>
              <span className="row" style={{ gap: 6 }}><Icon name={icon} size={16} weight="fill" />{hx(k)} <span className="num" style={{ opacity: 0.8 }}>{t}</span></span>
            </button>
          ))}
          {times.filter((t) => !SLOTS.some(([, s]) => s === t)).map((t) => (
            <button type="button" key={t} aria-pressed onClick={() => toggle(t)}><span className="num">{t}</span> <Icon name="x" size={14} /></button>
          ))}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <input className="input num" type="time" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label={hx('times')} style={{ maxWidth: 150 }} />
          <button type="button" className="btn btn-ghost btn-sm" disabled={!custom || times.includes(custom)} onClick={() => { toggle(custom); setCustom(''); }}><Icon name="plus" size={15} /></button>
        </div>
      </div>
      {people.length > 1 && (
        <div className="seg" role="group" aria-label={hx('for')}>
          {people.map((p, n) => <button type="button" key={p} aria-pressed={who === p} onClick={() => setWho(p)}>{n === 0 ? hx('me') : p.split(' ')[0]}</button>)}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{hx('cancel')}</button>
        <button type="submit" className="btn btn-primary" disabled={!name.trim() || !times.length}>{hx('save')}</button>
      </div>
    </form>
  );
};

/** "08:00" in the reader's clock style. */
export const useTimeFmt = () => {
  const i = useT();
  return (t: string) => {
    const [h = 0, m = 0] = t.split(':').map(Number);
    const d = new Date(); d.setHours(h, m, 0, 0);
    return i.clock(d.getTime(), LOCAL_TZ);
  };
};

// ---------------------------------------------------------------- screen

export const HealthScreen = ({ me, save, focus }: { me: Profile; save: Save; focus?: 'meds' | 'vitals' }) => {
  const i = useT();
  const hx = useHx();
  const fmt = useTimeFmt();
  const [adding, setAdding] = useState<VitalKind | null>(null);
  const [addingMed, setAddingMed] = useState(false);
  const [forDose, setForDose] = useState<Dose | null>(null);
  const [view, setView] = useState<'live' | 'trends'>('live');
  const people = [me.name, ...me.family.map((f) => f.name)];
  const vitals = me.vitals ?? [];
  const reminders = me.reminders ?? [];
  const doses = todaysDoses(reminders);
  const saveReminders = async (next: MedReminder[], ok?: string) => {
    const r = await save((m) => m.update({ reminders: next }), ok);
    if (r.ok) void scheduleReminders(next, i.lang);
    return r;
  };

  return (
    <div className="col ap-page" style={{ gap: 22 }}>
      <header className="ap-large">
        <h1 className="ap-title ap-title-xl">{hx('titleA')} <b>{hx('titleB')}</b></h1>
      </header>
      <Segmented label={hx('tab')} value={view} onChange={setView} options={[['live', hx('live')], ['trends', hx('trends')]]} />
      {view === 'trends' ? <TrendsView me={me} /> : (<>
      <HealthStage vitals={vitals} onLog={(k) => { setAdding(k); document.getElementById('vitals')?.scrollIntoView({ behavior: 'smooth' }); }} />
      <InsightsCard me={me} />

      <section className="col" style={{ gap: 10 }} id="meds">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="kicker" style={{ margin: 0 }}>{hx('today')}</h2>
          {!addingMed && <button className="btn btn-ghost btn-sm" onClick={() => setAddingMed(true)}><Icon name="plus" size={15} weight="bold" />{hx('addMed')}</button>}
        </div>
        {addingMed && <MedForm people={people} onCancel={() => setAddingMed(false)} onSave={async (r) => { const res = await saveReminders([...reminders, r], hx('saved')); if (res.ok) setAddingMed(false); }} />}
        {doses.length > 0 ? (
          <div className="ap-card" style={{ padding: 6 }}>
            {doses.map((d) => <DoseRow key={d.key + d.r.id} d={d} fmt={fmt} onToggle={() => {
              if (d.r.vital && d.state !== 'taken') { setForDose(d); setAdding(d.r.vital); document.getElementById('vitals')?.scrollIntoView({ behavior: 'smooth' }); return; }
              void saveReminders(toggleTaken(reminders, d));
            }} />)}
          </div>
        ) : !addingMed && (
          <div className="ap-card row" style={{ gap: 14 }}>
            <span className="ap-ico c-orange" style={{ width: 52, height: 52, borderRadius: 16 }}><Icon name="alarm" size={26} color="#fff" weight="fill" /></span>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>{hx('noMeds')}</p>
          </div>
        )}
        <p className="row" style={{ margin: 0, gap: 6, fontSize: 12.5, color: 'var(--muted)' }}><Icon name="bell" size={14} />{remindersSupported() ? hx('remindHint') : hx('webHint')}</p>
        {reminders.length > 0 && <WeekDoses reminders={reminders} />}
        {reminders.length > 0 && (
          <div className="ap-card" style={{ padding: 0 }}>
            {reminders.map((r, n) => (
              <div key={r.id} className="row" style={{ gap: 12, padding: '12px 14px', borderTop: n ? '1px solid var(--border)' : 'none' }}>
                <span className={`ap-ico sm ${VITALS.find((v) => v.kind === r.vital)?.tone ?? 'c-orange'}`}><Icon name={VITALS.find((v) => v.kind === r.vital)?.icon ?? 'pill'} size={15} color="#fff" weight="fill" /></span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <strong className="ellipsis" style={{ display: 'block' }} dir="auto">{r.vital ? hx(r.vital) : r.name}{r.forName ? ` · ${r.forName.split(' ')[0]}` : ''}</strong>
                  <span className="num" style={{ fontSize: 12.5, color: 'var(--muted)' }}>{r.times.map(fmt).join(' · ')}{r.until ? ` · ${hx('planUntil', { d: r.until.slice(5).split('-').reverse().join('/') })}` : ''}</span>
                  {r.by && <span className="pill pill-blue row" style={{ gap: 4, marginTop: 4, width: 'fit-content' }}><Icon name="stetho" size={12} weight="fill" />{hx('fromDr', { n: r.by })}</span>}
                </span>
                <button className="btn btn-danger btn-sm" onClick={() => void saveReminders(reminders.filter((x) => x.id !== r.id))} aria-label={`${hx('remove')} ${r.name}`}><Icon name="trash" size={16} /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="col" style={{ gap: 10 }} id="vitals" data-focus={focus === 'vitals' || undefined}>
        <h2 className="kicker" style={{ margin: 0 }}>{hx('vitals')}</h2>
        <p style={{ margin: '-4px 0 2px', fontSize: 13, color: 'var(--muted)' }}>{hx('vitalsSub')}</p>
        {adding && (
          <VitalForm kind={adding} people={people} initial={forDose?.r.forName} onCancel={() => { setAdding(null); setForDose(null); }} onSave={async (r) => {
            const reading = r;
            const nextReminders = forDose && forDose.r.vital === r.kind ? toggleTaken(reminders, forDose) : undefined;
            const res = await save((m) => m.update(nextReminders ? { vitals: [...vitals, reading].slice(-300), reminders: nextReminders } : { vitals: [...vitals, reading].slice(-300) }), hx('saved'));
            if (res.ok) { setAdding(null); setForDose(null); }
          }} />
        )}
        <div className="vital-grid vital-panel">
          {VITALS.map((v) => {
            const mine = vitals.filter((r) => r.kind === v.kind && !r.forName);
            const last = mine[mine.length - 1];
            const st = last ? vitalStatus(last) : null;
            return (
              <button key={v.kind} className="vital tap" onClick={() => setAdding(v.kind)} aria-label={`${hx('addReading')}: ${hx(v.kind)}`}>
                <span className="row" style={{ gap: 8, width: '100%' }}>
                  <span className={`ap-ico sm ${v.tone}`}><Icon name={v.icon} size={15} color="#fff" weight="fill" /></span>
                  <span className="vital-k grow">{hx(v.kind)}</span>
                  <span className="vital-plus"><Icon name="plus" size={14} weight="bold" /></span>
                </span>
                {last ? (
                  <>
                    <span className="vital-v"><span className="num">{vitalText(last)}</span><span className="ap-unit">{v.unit}</span></span>
                    <span className="row" style={{ gap: 6, width: '100%' }}>
                      <span className={`vital-st ${st}`}>{hx(st ?? 'normal')}</span>
                      <span className="ap-k grow" style={{ fontSize: 11.5, textAlign: 'end' }}>{when(last.at, i, hx)}</span>
                    </span>
                    <Spark values={mine.slice(-10).map((r) => r.value)} color={TONE_COLOR[v.tone] ?? '#0d9488'} />
                  </>
                ) : (
                  <span className="vital-empty">{hx('noReading')}</span>
                )}
              </button>
            );
          })}
        </div>
        <BpChart readings={vitals.filter((r) => r.kind === 'bp' && !r.forName)} />
      </section>
      </>)}
    </div>
  );
};

/** A soft line through the latest values (a gentle placeholder wave when there are none yet). */
const Wave = ({ values }: { values: number[] }) => {
  const W = 120, H = 34;
  const vs = values.length >= 2 ? values : [3, 5, 4, 6, 4, 5, 3, 5];
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const pts = vs.map((v, n) => [(n / (vs.length - 1)) * W, H - 4 - ((v - lo) / span) * (H - 8)] as const);
  const d = pts.map(([x, y], n) => {
    if (n === 0) return `M${x.toFixed(1)} ${y.toFixed(1)}`;
    const [px, py] = pts[n - 1]!;
    const mx = (px + x) / 2;
    return `C${mx.toFixed(1)} ${py.toFixed(1)} ${mx.toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg className={`hx-wave${values.length >= 2 ? '' : ' ghost'}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

/** The top of the Health tab: the lungs drawing with three frosted reading cards floating over it. */
const HealthStage = ({ vitals, onLog }: { vitals: VitalReading[]; onLog: (k: VitalKind) => void }) => {
  const hx = useHx();
  const kinds: VitalKind[] = ['spo2', 'pulse', 'bp'];
  return (
    <div className="hx-stage">
      {kinds.map((k, n) => {
        const mine = vitals.filter((r) => r.kind === k && !r.forName);
        const last = mine[mine.length - 1];
        const meta = VITALS.find((v) => v.kind === k)!;
        return (
          <button key={k} className={`hx-glass hx-g${n} tap`} onClick={() => onLog(k)} aria-label={`${hx('addReading')}: ${hx(k)}`}>
            <span className="row" style={{ gap: 8 }}>
              <span className="hx-ico"><Icon name={meta.icon} size={15} weight="bold" /></span>
              <span className="hx-k">{hx(k)}</span>
            </span>
            <span className="hx-v num">{last ? vitalText(last) : '—'}<small>{last ? meta.unit : hx('tapLog')}</small></span>
            <Wave values={mine.slice(-8).map((r) => r.value)} />
          </button>
        );
      })}
    </div>
  );
};

/** Doses taken over the last 7 days as bars, today in blue, with the week's share on top. */
const WeekDoses = ({ reminders }: { reminders: MedReminder[] }) => {
  const i = useT();
  const hx = useHx();
  const now = new Date();
  const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const days = Array.from({ length: 7 }, (_, n) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (6 - n));
    const key = dayKey(d);
    let expected = 0, taken = 0;
    for (const r of reminders) {
      if (!r.active || (r.from && key < r.from) || (r.until && key > r.until)) continue;
      for (const t of r.times) {
        if (n === 6 && t > nowHm) continue;
        expected++;
        if (r.taken.includes(`${key}T${t}`)) taken++;
      }
    }
    return { d, expected, taken };
  });
  const exp = days.reduce((s, x) => s + x.expected, 0);
  const got = days.reduce((s, x) => s + x.taken, 0);
  const pct = exp ? Math.round((got / exp) * 100) : 0;
  return (
    <div className="ap-card week-card">
      <div className="row" style={{ gap: 10 }}>
        <span className="hx-ico solid"><Icon name="chart" size={16} weight="bold" /></span>
        <span className="grow" style={{ minWidth: 0 }}>
          <span className="ap-k" style={{ display: 'block', fontSize: 12.5 }}>{hx('week')}</span>
          <strong className="num" style={{ fontSize: 24, letterSpacing: '-0.03em' }}>{pct}%</strong>
          <span className="ap-k" style={{ fontSize: 12.5 }}> {hx('weekSub')}</span>
        </span>
      </div>
      <div className="week-bars" role="img" aria-label={`${hx('week')}: ${pct}%`}>
        {days.map((x, n) => (
          <span key={n} className={`week-col${n === 6 ? ' today' : ''}`}>
            <span className="week-bar"><span style={{ height: `${x.expected ? Math.max(8, (x.taken / x.expected) * 100) : 8}%`, animationDelay: `${n * 50}ms` }} /></span>
            <span className="week-day">{x.d.toLocaleDateString(i.lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'narrow' })}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

/** Blood pressure as floating bars (lower to upper) for the latest readings, with the normal band marked. */
const BpChart = ({ readings }: { readings: VitalReading[] }) => {
  const i = useT();
  const hx = useHx();
  const last = readings.slice(-12);
  if (last.length < 2) return null;
  const lo = 50, hi = 190, H = 120, W = 300;
  const y = (v: number) => H - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * H;
  const step = W / last.length;
  return (
    <section className="ap-card bp-card" aria-label={hx('bpChart')}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <strong style={{ fontSize: 17 }}>{hx('bpChart')}</strong>
        <span className="ap-k">{hx('bpSub', { n: last.length })}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H + 22}`} width="100%" role="img" aria-label={last.map(vitalText).join(', ')} style={{ marginTop: 10, overflow: 'visible' }}>
        <rect x="0" y={y(120)} width={W} height={y(80) - y(120)} rx="8" fill="rgba(36,87,245,0.07)" />
        {last.map((r, n) => {
          const x = n * step + step / 2;
          const top = y(r.value), bottom = y(r.value2 ?? r.value - 30);
          const high = vitalStatus(r) === 'high';
          return (
            <g key={r.id} className="bp-bar" style={{ animationDelay: `${n * 50}ms` }}>
              <line x1={x} x2={x} y1={top} y2={bottom} stroke={high ? "#e5484d" : "#2457f5"} strokeWidth={Math.min(12, step * 0.42)} strokeLinecap="round" />
              <line x1={x} x2={x} y1={(top + bottom) / 2 - 3} y2={(top + bottom) / 2 + 3} stroke="#fff" strokeWidth={Math.min(12, step * 0.42) - 4} strokeLinecap="round" />
              {n % Math.ceil(last.length / 6) === 0 && (
                <text x={x} y={H + 18} textAnchor="middle" fontSize="11" fill="#64748b">{new Date(r.at).toLocaleDateString(i.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'numeric' })}</text>
              )}
            </g>
          );
        })}
      </svg>
    </section>
  );
};

// ---------------------------------------------------------------- booking: complaints

/** What the patient feels, mapped to the visit type the engine times (durations are learned per type). */
export const COMPLAINTS: { id: string; en: string; ar: string; icon: IconName; reason: Reason }[] = [
  { id: 'fever', en: 'Fever', ar: 'حرارة', icon: 'thermo', reason: 'new' },
  { id: 'cold', en: 'Cough / cold', ar: 'كحة وبرد', icon: 'virus', reason: 'new' },
  { id: 'pain', en: 'Pain', ar: 'ألم', icon: 'bandaid', reason: 'new' },
  { id: 'stomach', en: 'Stomach', ar: 'معدة وبطن', icon: 'food', reason: 'new' },
  { id: 'skin', en: 'Skin / rash', ar: 'جلد وحساسية', icon: 'sparkle', reason: 'new' },
  { id: 'checkup', en: 'Checkup', ar: 'كشف دوري', icon: 'stetho', reason: 'followup' },
  { id: 'followup', en: 'Follow-up', ar: 'متابعة', icon: 'refresh', reason: 'followup' },
  { id: 'results', en: 'Test results', ar: 'نتيجة تحاليل', icon: 'flask', reason: 'results' },
  { id: 'procedure', en: 'Dressing / injection', ar: 'غيار أو حقنة', icon: 'syringe', reason: 'procedure' },
];
export const SINCE: { id: string; en: string; ar: string }[] = [
  { id: 'today', en: 'Since today', ar: 'من النهارده' },
  { id: 'days', en: '2–3 days', ar: 'من يومين تلاتة' },
  { id: 'week', en: 'A week or more', ar: 'من أسبوع أو أكتر' },
];

/** The video room for a visit. VITE_VIDEO_BASE_URL points at the provider (see apps/web/.env.native.example). */
export const videoUrl = (e: Pick<Entry, 'liveCode'>) =>
  `${(import.meta.env.VITE_VIDEO_BASE_URL ?? 'https://meet.jit.si').replace(/\/$/, '')}/dorak-${e.liveCode}`;
