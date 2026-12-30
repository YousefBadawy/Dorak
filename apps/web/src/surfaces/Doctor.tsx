import { useEffect, useState, type ReactNode } from 'react';
import { REASONS, addDays, dayKey, startDelayMin, type ClinicState, type Entry, type Profile, type VitalKind, type VitalReading } from '@dorak/core';
import { api, ApiError } from '../lib/api';
import { isLocalMode } from '../lib/backend';
import { errorText } from '../lib/hooks';
import { useClinic, useCommand, useConnection, useNow } from '../lib/hooks';
import { LangSwitch, useT, type I18n } from '../lib/i18n';
import { SceneCard, SceneDoctorRoom } from '../ui/DorakScenes';
import { SceneRoom } from '../ui/TurnArt';
import { Avatar, Device, Icon, Logo, Toast } from '../lib/ui';
import { roomText } from '../lib/labels';
import { DoctorNumbers } from './DoctorNumbers';
import { useHx, useTimeFmt, videoUrl, vitalStatus, vitalText, VITALS } from './Health';

/**
 * The doctor's phone, glanced at between patients. Who is in the room (allergies in solid coral,
 * impossible to miss), how long they've been in, and one big thumb-zone button to finish and call
 * the next. That button locks for a moment after a tap so a double tap can't skip a patient.
 */

const TEXT = {
  en: {
    tonight: 'Clinic tonight', toldLate: 'Patients told you’re {n} min late', booked: 'patients booked', atHome: 'They’re waiting at home, not in your hall.',
    arriveHint: 'Tap when you arrive. Everyone’s estimate updates and the line starts moving.', arrived: 'I’m at the clinic', notified: 'Clinic and patients notified',
    late: 'I’m running late', lateMin: '+{n} min', lateTold: 'Patients told: {n} min late',
    nowWithYou: 'Now with you', roomFree: 'Room is free', callFirst: 'Call your first patient', nobody: 'Nobody waiting',
    yrs: '{n} yrs', pastVisits: '{n} past visits', firstVisit: 'First visit', allergy: 'Allergy', inRoom: '{n} min in room', planned: 'planned {n} min',
    finishNext: 'Finish · call next', callNext: 'Call next patient', finishLast: 'Finish visit',
    callSec: 'Call the secretary', secComing: 'Secretary is on the way…', secCalled: 'The secretary has been called',
    seen: 'Seen', waiting: 'Waiting', doneBy: 'Done by', upNext: 'Up next', allergyShort: 'allergy',
    tabRoom: 'Room', tabLine: 'Line', tabFollow: 'Follow-up', tabNumbers: 'My numbers',
    plan: 'Home plan', planSub: 'Daily reminders on {name}’s phone. They tick each dose and log each reading.', track: 'Track every day', meds: 'Medicines',
    medName: 'Medicine', dosePh: 'Dose', add: 'Add', at: 'At', forDays: 'For', days: '{n} days', sendPlan: 'Send to {name}’s phone', sending: 'Sending…',
    planSent: 'Plan sent to {name}', notOnApp: '{name} isn’t on the Dorak app yet, so a home plan can’t be sent.',
    again: 'See again in', againW1: '1 week', againW2: '2 weeks', againM1: '1 month', againM3: '3 months', againSaved: '{date}. We’ll remind {name} 3 days before.', againNone: 'We’ll remind {name} to book.', noPhone: '{name} has no phone number here, so we can’t remind them.',
    dueTitle: 'Due back', dueBooked: 'Booked', dueReminded: 'Reminded', dueLate: 'Not booked',
    follow: 'Follow-up', followSub: 'Patients on a home plan from you: their readings and the doses they took this week.',
    followNone: 'No one is on a home plan yet. Send one from the Room tab while a patient is with you.', dosesWeek: '{a} of {b} doses this week', ended: 'Plan ended',
    noReadings: 'No readings yet', loadErr: 'Couldn’t load follow-ups.', retry: 'Try again',
    st_booked: 'Not here yet', st_coming: 'On the way', st_here_claimed: 'Says arrived', st_checked_in: 'Here', st_with_doctor: 'With you', st_done: 'Done', st_no_show: 'No-show', st_cancelled: 'Cancelled', st_late: 'Late',
  },
  ar: {
    tonight: 'العيادة النهارده', toldLate: 'المرضى عرفوا إنك متأخر {n} دقيقة', booked: 'مريض حاجز', atHome: 'مستنيين في بيوتهم، مش في الصالة.',
    arriveHint: 'دوس أول ما توصل. مواعيد الكل هتتحدّث والدور هيبدأ.', arrived: 'أنا وصلت العيادة', notified: 'العيادة والمرضى عرفوا',
    late: 'أنا متأخر', lateMin: '+{n} د', lateTold: 'المرضى عرفوا: متأخر {n} دقيقة',
    nowWithYou: 'معاك دلوقتي', roomFree: 'الأوضة فاضية', callFirst: 'نادي أول مريض', nobody: 'مفيش حد مستني',
    yrs: '{n} سنة', pastVisits: '{n} كشوفات قبل كده', firstVisit: 'أول كشف', allergy: 'حساسية', inRoom: '{n} دقيقة جوّه', planned: 'المتوقع {n} دقيقة',
    finishNext: 'خلّص · نادي اللي بعده', callNext: 'نادي المريض اللي بعده', finishLast: 'خلّص الكشف',
    callSec: 'نادي السكرتيرة', secComing: 'السكرتيرة جاية…', secCalled: 'السكرتيرة اتنادت',
    seen: 'اتكشف', waiting: 'مستني', doneBy: 'تخلص حوالي', upNext: 'اللي بعده', allergyShort: 'حساسية',
    tabRoom: 'الأوضة', tabLine: 'الدور', tabFollow: 'المتابعة', tabNumbers: 'أرقامي',
    plan: 'خطة البيت', planSub: 'تذكير يومي على موبايل {name}. بيعلّم كل جرعة ويسجّل كل قياس.', track: 'يقيس كل يوم', meds: 'أدوية',
    medName: 'الدوا', dosePh: 'الجرعة', add: 'ضيف', at: 'الساعة', forDays: 'لمدة', days: '{n} يوم', sendPlan: 'ابعت لموبايل {name}', sending: 'بيتبعت…',
    planSent: 'الخطة اتبعتت لـ {name}', notOnApp: '{name} مش على أبلكيشن دورك لسه، فمينفعش نبعت خطة البيت.',
    again: 'أشوفه تاني بعد', againW1: 'أسبوع', againW2: 'أسبوعين', againM1: 'شهر', againM3: '3 شهور', againSaved: '{date}. هنفكّر {name} قبلها بـ 3 أيام.', againNone: 'هنفكّر {name} يحجز.', noPhone: 'مفيش رقم موبايل لـ {name} هنا، فمش هنقدر نفكّره.',
    dueTitle: 'المفروض يرجعوا', dueBooked: 'حجز', dueReminded: 'اتفكّر', dueLate: 'محجزش',
    follow: 'المتابعة', followSub: 'المرضى اللي معاهم خطة منك: قياساتهم والجرعات اللي خدوها الأسبوع ده.',
    followNone: 'مفيش حد على خطة بيت لسه. ابعت خطة من تاب الأوضة والمريض معاك.', dosesWeek: '{a} من {b} جرعة الأسبوع ده', ended: 'الخطة خلصت',
    noReadings: 'مفيش قياسات لسه', loadErr: 'مقدرناش نحمّل المتابعة.', retry: 'جرّب تاني',
    st_booked: 'لسه موصلش', st_coming: 'في الطريق', st_here_claimed: 'بيقول وصل', st_checked_in: 'موجود', st_with_doctor: 'معاك', st_done: 'خلص', st_no_show: 'مجاش', st_cancelled: 'اتلغى', st_late: 'متأخر',
  },
} as const;
type K = keyof typeof TEXT.en;
type Tx = (k: K, vars?: Record<string, string | number>) => string;
const txFor = (i: I18n): Tx => (k, vars) => {
  let s: string = TEXT[i.lang === 'ar' ? 'ar' : 'en'][k];
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, String(b));
  return s;
};

/** Health facts about the person being seen (patient or a family member). */
const healthOf = (s: ClinicState, e: Entry) => {
  const p: Profile | undefined = s.patients[e.patientId];
  if (!p) return { age: undefined, allergies: [] as string[], conditions: [] as string[], visits: 0, vitals: [] as VitalReading[] };
  const fam = p.family.find((f) => f.name === e.name);
  const self = p.name === e.name;
  const birth = fam ? fam.birthYear : self ? p.birthYear : undefined;
  return {
    age: birth ? new Date().getFullYear() - birth : undefined,
    // only facts recorded for this exact person: a parent's allergy is not the child's
    allergies: fam ? fam.allergies ?? [] : self ? p.allergies : [],
    conditions: fam ? fam.conditions ?? [] : self ? p.conditions : [],
    visits: p.visits.filter((v) => v.forName === e.name).length,
    // latest home reading of each kind, for this exact person
    vitals: VITALS.map((k) => [...(p.vitals ?? [])].reverse().find((v) => v.kind === k.kind && (fam ? v.forName === e.name : self ? !v.forName : false)))
      .filter((v): v is VitalReading => !!v),
  };
};

export const DoctorApp = ({ fullscreen = false, account }: { fullscreen?: boolean; /** Switch / sign-out buttons from the workspace. */ account?: ReactNode }) => {
  const i = useT();
  const tx = txFor(i);
  const s = useClinic();
  const now = useNow(5_000);
  const net = useConnection();
  const { send, flash } = useCommand(i.lang);
  const [lateOpen, setLateOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const [tab, setTab] = useState<DocTab>('room');
  useEffect(() => {
    if (!locked) return;
    const t = setTimeout(() => setLocked(false), 2000);
    return () => clearTimeout(t);
  }, [locked]);

  const shell = (body: ReactNode, footer?: ReactNode) => (
    <div className={fullscreen ? 'fullscreen' : ''} style={fullscreen ? { height: '100vh' } : undefined}>
      <Device dark>
        {/* the patient app's look: .fx (black and white) and .pt-app (its tab bar) */}
        <div className="dk lt ap fx dk-screen pt-app doc-app" dir={i.dir} lang={i.lang}>
          {net !== 'live' && s && <div className={`netbar${net === 'connecting' ? ' soft' : ''}`} role="status"><Icon name="alert" size={16} />{i.t(net === 'offline' ? 'net.offline' : 'net.reconnecting')}</div>}
          <Toast flash={flash} />
          <div className="screen-scroll" key={tab}><header className="pt-brand"><Logo size={22} /></header>{body}</div>
          {footer}
          {s && <DocTabs tab={tab} go={setTab} waiting={s.order.length} tx={tx} />}
        </div>
      </Device>
    </div>
  );

  if (!s) {
    return shell(
      <div className="col" style={{ padding: '56px 16px', gap: 14 }} aria-busy="true">
        <div className="skel" style={{ height: 48, width: '70%' }} />
        <div className="skel" style={{ height: 240, borderRadius: 22 }} />
        <div className="skel" style={{ height: 56 }} />
        <div className="skel" style={{ height: 160, borderRadius: 22 }} />
      </div>,
    );
  }

  const tz = s.settings.timeZone;
  const cur = s.nowId ? s.entries[s.nowId] : undefined;
  const elapsed = cur?.times.called ? Math.max(0, (now - cur.times.called) / 60_000) : 0;
  const pct = cur ? Math.min(1, elapsed / Math.max(1, cur.expectedMin)) : 0;
  const over = cur ? elapsed > cur.expectedMin : false;
  const totalLeft = Math.round(s.order.reduce((m, id) => m + (s.entries[id]?.expectedMin ?? 0), 0) + (cur ? Math.max(0, cur.expectedMin - elapsed) : 0) + startDelayMin(s, now));
  const deskAsked = s.alerts.find((a) => a.open && a.kind === 'doctor_call');
  const h = cur ? healthOf(s, cur) : null;
  const inClinic = s.doctorStatus.status === 'in';
  const callNext = () => {
    if (locked) return;
    setLocked(true);
    void send({ type: 'callNext', by: 'doctor' });
  };

  const footer = inClinic && (cur || s.order.length > 0) ? (
    <div className="dk-sticky" style={{ position: 'relative' }}>
      <button className="btn btn-mint btn-lg grow" style={{ minHeight: 64, fontSize: 18 }} disabled={locked} onClick={callNext} aria-busy={locked}>
        {cur ? (s.order.length ? tx('finishNext') : tx('finishLast')) : tx('callNext')}<Icon name="right" size={20} />
      </button>
    </div>
  ) : undefined;

  // with a patient in the room it moves below their card: name and allergies come first on a small phone
  const scene = (
    <SceneCard ratio="390 / 220" title={s.nowId ? i.t('sc.roomBusy', { n: s.order.length }) : i.t('sc.roomFree')}>
      <SceneDoctorRoom free={!s.nowId} waiting={s.order.length} />
    </SceneCard>
  );

  if (tab === 'numbers') return shell(<DoctorNumbers s={s} />);

  return shell(
    <div className="col" style={{ padding: '12px 16px 24px', gap: 14 }}>
      <header className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <Avatar name={s.doctor.name} size={44} tone="mint" photo={s.doctor.photo} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="display ellipsis" style={{ fontSize: 19, fontWeight: 800 }}>{s.doctor.name}</div>
          <div className="ellipsis" style={{ fontSize: 12.5, color: 'var(--muted)' }}>{s.clinic.area} · {roomText(s.settings.room, i)} · <time className="num">{i.clock(now, tz)}</time></div>
        </div>
        <LangSwitch />
      </header>
      {account && <div className="row" style={{ gap: 8, justifyContent: 'flex-end', marginTop: -4 }}>{account}</div>}

      {tab === 'room' && (
        <>
      {!cur && scene}
      {!inClinic ? (
        <section className="board">
          <div className="board-head" style={{ color: s.doctorStatus.status === 'late' ? 'var(--coral-text)' : 'var(--amber-text)' }}>
            <span className={`live-dot${s.doctorStatus.status === 'late' ? ' coral' : ' amber'}`} />
            <span className="grow">{s.doctorStatus.status === 'late' ? tx('toldLate', { n: s.doctorStatus.lateMin }) : tx('tonight')}</span>
          </div>
          <div className="col" style={{ padding: 16, gap: 14 }}>
            <div className="row" style={{ alignItems: 'flex-end', gap: 12 }}>
              <span className="display num" style={{ fontSize: 80, fontWeight: 700, lineHeight: 0.85 }}>{s.order.length}</span>
              <span className="display" style={{ fontSize: 20, fontWeight: 700, paddingBottom: 6 }}>{tx('booked')}</span>
            </div>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{tx('atHome')}</p>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13.5 }}>{tx('arriveHint')}</p>
            <button className="btn btn-mint btn-lg" style={{ minHeight: 64, fontSize: 18 }} onClick={() => send({ type: 'doctorArrived' }, tx('notified'))}><Icon name="pin" size={20} />{tx('arrived')}</button>
            {lateOpen ? (
              <div className="row" style={{ gap: 8 }}>
                {[10, 15, 30].map((m) => (
                  <button key={m} className="btn btn-ghost grow num" onClick={() => { void send({ type: 'doctorLate', minutes: m }, tx('lateTold', { n: m })); setLateOpen(false); }}>{tx('lateMin', { n: m })}</button>
                ))}
              </div>
            ) : (
              <button className="btn btn-ghost" onClick={() => setLateOpen(true)}><Icon name="clock" size={18} />{tx('late')}</button>
            )}
          </div>
        </section>
      ) : (
        <section className={`board${cur ? ' bk-now-dark' : ''}`} aria-live="polite">
          <div className="board-head"><span className="live-dot" /><span className="grow">{cur ? tx('nowWithYou') : tx('roomFree')}</span></div>
          {cur && h ? (
            <div className="col" style={{ padding: 16, gap: 12 }}>
              {h.allergies.length > 0 && (
                <div role="alert" style={{ background: 'var(--coral)', color: 'var(--on-fill)', borderRadius: 14, padding: '10px 12px', fontWeight: 800, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Icon name="alert" size={18} />{tx('allergy')}: <span dir="auto">{h.allergies.join(' · ')}</span>
                </div>
              )}
              <div className="row" style={{ alignItems: 'center', gap: 14 }}>
                <span key={cur.token} className="bk-doc-token num flip-in">{cur.token}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="display" style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.15 }} dir="auto">{cur.name}</div>
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                    {h.age !== undefined ? <span className="num">{tx('yrs', { n: h.age })} · </span> : null}{h.visits ? tx('pastVisits', { n: h.visits }) : tx('firstVisit')}
                  </div>
                </div>
              </div>
              <svg className="ecg" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 20 H70 L78 8 L86 32 L94 4 L102 26 L110 20 H180 L188 10 L196 30 L204 6 L212 24 L220 20 H300" /></svg>
              <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                <span className="pill pill-ink">{i.reason(cur.reason)} · <span className="num">~{Math.round(cur.expectedMin)}{i.t('common.min')}</span></span>
                {h.conditions.map((c) => <span key={c} className="pill pill-amber" dir="auto">{c}</span>)}
              </div>
              {cur.note && <div dir="auto" style={{ background: 'var(--surface-2)', borderRadius: 14, padding: '10px 12px', fontSize: 14 }}>“{cur.note}”</div>}
              {h.vitals.length > 0 && (
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} aria-label={i.lang === 'ar' ? 'قياسات البيت' : 'Home readings'}>
                  {h.vitals.map((v) => {
                    const st = vitalStatus(v);
                    const meta = VITALS.find((k) => k.kind === v.kind);
                    return (
                      <span key={v.id} className={`pill ${st === 'high' ? 'pill-coral' : st === 'low' ? 'pill-amber' : 'pill-grey'}`}>
                        {meta && <Icon name={meta.icon} size={13} weight="fill" />}<span className="num">{vitalText(v)}</span> {meta?.unit}
                      </span>
                    );
                  })}
                </div>
              )}
              <div>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: 12.5, fontWeight: 700 }}>
                  <span className="num" style={{ color: over ? 'var(--coral-text)' : 'var(--text)' }}>{tx('inRoom', { n: Math.floor(elapsed) })}</span>
                  <span className="num" style={{ color: 'var(--muted)' }}>{tx('planned', { n: Math.round(cur.expectedMin) })}</span>
                </div>
                <div style={{ height: 8, borderRadius: 999, background: 'var(--surface-2)', marginTop: 6, overflow: 'hidden' }} aria-hidden="true">
                  <div style={{ width: `${pct * 100}%`, height: '100%', background: over ? 'var(--coral)' : 'var(--mint)', transition: 'width 600ms' }} />
                </div>
              </div>
            </div>
          ) : (
            <div className="state" style={{ padding: '24px 16px' }}>
              <span className="state-icon"><Icon name="door" size={28} color="var(--muted)" /></span>
              <h2>{s.order.length ? tx('callFirst') : tx('nobody')}</h2>
            </div>
          )}
        </section>
      )}

      {cur?.mode === 'video' && (
        <a className="btn btn-lg btn-block btn-primary" href={videoUrl(cur)} target="_blank" rel="noreferrer" style={{ fontSize: 16 }}>
          <Icon name="video" size={20} weight="fill" />{i.lang === 'ar' ? `ابدأ مكالمة الفيديو مع ${cur.name.split(' ')[0]}` : `Start video call with ${cur.name.split(' ')[0]}`}
        </a>
      )}
      <button className={`btn doc-callsec btn-lg btn-block ${deskAsked ? 'btn-danger' : 'btn-ghost'}`} onClick={() => send({ type: 'callDesk' }, tx('secCalled'))} disabled={!!deskAsked} style={{ fontSize: 14.5 }}>
        <Icon name="bell" size={19} />{deskAsked ? tx('secComing') : tx('callSec')}
      </button>

          {cur && <SeeAgain key={cur.id} s={s} e={cur} tx={tx} />}
          {cur && <HomePlan s={s} e={cur} tx={tx} />}
          {cur && scene}
        </>
      )}
      {tab === 'line' && (
        <>
      <SceneCard ratio="390 / 240">
        <SceneRoom line={s.order.map((id) => s.entries[id]?.token).filter((t): t is number => t !== undefined)} mark={s.entries[s.order[0] ?? '']?.token ?? null}
          serving={s.nowId ? s.entries[s.nowId]?.token ?? null : null} servingLabel={i.t('ta.serving')} markLabel={i.t('ta.next')} />
      </SceneCard>
      <div className="board" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
        {[[tx('seen'), String(s.seen)], [tx('waiting'), String(s.order.length)], [tx('doneBy'), i.clock(now + totalLeft * 60_000, tz)]].map(([k, v], n) => (
          <div key={k} className="board-cell" style={{ padding: '10px 12px', borderInlineStart: n ? '1px solid var(--border)' : undefined }}>
            <div className="board-k" style={{ fontSize: 10.5 }}>{k}</div>
            <div className="board-v" style={{ fontSize: n === 2 ? 17 : 24 }}><time>{v}</time></div>
          </div>
        ))}
      </div>

      <section className="board">
        <div className="board-head"><span className="grow">{tx('upNext')}</span><span className="num" style={{ color: 'var(--muted)' }}>{s.order.length}</span></div>
        {s.order.length === 0 && <p style={{ color: 'var(--muted)', margin: 0, padding: 16 }}>{tx('nobody')}</p>}
        {s.order.slice(0, 50).map((id, n) => {
          const e = s.entries[id];
          if (!e) return null;
          const hh = healthOf(s, e);
          const late = e.lateMoves > 0 && (e.status === 'booked' || e.status === 'coming');
          const here = e.status === 'checked_in';
          return (
            <div key={id} className="row" style={{ padding: '12px 16px', borderTop: n ? '1px solid var(--border)' : 'none', alignItems: 'flex-start', gap: 12 }}>
              <span className="display num" style={{ fontWeight: 800, fontSize: 18, minWidth: 40, color: e.urgent ? 'var(--coral)' : 'var(--mint)' }}>#{e.token}</span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <strong dir="auto">{e.name}</strong>
                  {hh.allergies.length > 0 && <span className="pill" style={{ background: 'var(--coral)', color: 'var(--on-fill)', padding: '2px 8px', fontSize: 11 }}>{tx('allergyShort')}</span>}
                </div>
                <div dir="auto" className="ellipsis" style={{ fontSize: 12.5, color: 'var(--muted)' }}>{e.note || (i.lang === 'ar' ? i.reason(e.reason) : REASONS[e.reason].hint)}</div>
              </div>
              <div className="col" style={{ gap: 4, alignItems: 'flex-end' }}>
                <span className="pill pill-grey">{i.reason(e.reason)} · <span className="num">~{Math.round(e.expectedMin)}</span></span>
                <span className={`pill ${late ? 'pill-amber' : here ? 'pill-mint' : 'pill-grey'}`}>{late ? tx('st_late') : tx(`st_${e.status}` as K)}</span>
              </div>
            </div>
          );
        })}
      </section>
        </>
      )}
      {tab === 'follow' && <FollowUps s={s} tx={tx} />}
    </div>,
    tab === 'follow' ? undefined : footer,
  );
};

// ---------------------------------------------------------------- tabs

type DocTab = 'room' | 'line' | 'follow' | 'numbers';
const DocTabs = ({ tab, go, waiting, tx }: { tab: DocTab; go: (t: DocTab) => void; waiting: number; tx: Tx }) => (
  <nav className="dk-tabbar" aria-label="Doctor">
    {([['room', tx('tabRoom'), 'door'], ['line', tx('tabLine'), 'family'], ['follow', tx('tabFollow'), 'heartbeat'], ['numbers', tx('tabNumbers'), 'chart']] as const).map(([id, label, icon]) => (
      <button key={id} className="dk-tab" aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>
        <span style={{ position: 'relative', display: 'flex' }}>
          <Icon name={icon} size={24} weight={tab === id ? 'fill' : 'regular'} />
          {id === 'line' && waiting > 0 && (
            <span className="num" style={{ position: 'absolute', top: -6, insetInlineEnd: -12, background: 'var(--mint)', color: 'var(--on-fill)', borderRadius: 999, fontSize: 10.5, fontWeight: 800, minWidth: 18, height: 18, padding: '0 4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{waiting}</span>
          )}
        </span>
        {label}
      </button>
    ))}
  </nav>
);

// ---------------------------------------------------------------- see again (Room tab)

type Due = { patientId: string; name: string; due: string; reminded: boolean; booked: boolean };
const dayText = (d: string, lang: string) =>
  new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d));

/** One tap: when to come back. The patient is reminded near the day; tapping the same choice again takes it back. */
const SeeAgain = ({ s, e, tx }: { s: ClinicState; e: Entry; tx: Tx }) => {
  const i = useT();
  const [due, setDue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const known = UUID.test(e.patientId);
  useEffect(() => {
    if (isLocalMode || !known) return;
    api.request<{ due: Due[] }>('GET', `/api/clinics/${s.clinic.id}/followups`)
      .then((r) => setDue(r.due.find((d) => d.patientId === e.patientId && d.name === e.name && !d.booked)?.due ?? null), () => {});
  }, [s.clinic.id, e.patientId, e.name, known]);
  if (isLocalMode) return null;
  const first = e.name.split(' ')[0] ?? '';
  const today = dayKey(Date.now(), s.settings.timeZone);
  const pick = async (inDays: number) => {
    setBusy(true);
    setError('');
    try {
      const r = await api.request<{ due: string | null }>('POST', `/api/clinics/${s.clinic.id}/followup`, { entryId: e.id, inDays });
      setDue(r.due);
    } catch (err) {
      setError(errorText(err instanceof ApiError ? err.code : 'network', i.lang));
    }
    setBusy(false);
  };
  return (
    <section className="ap-card col" style={{ gap: 12 }} aria-label={tx('again')}>
      <strong style={{ fontSize: 17 }}>{tx('again')}</strong>
      {known && (
        <div className="ap-chips">
          {([['againW1', 7], ['againW2', 14], ['againM1', 30], ['againM3', 90]] as const).map(([k, n]) => {
            const on = due === addDays(today, n);
            return <button key={k} className="ap-chipbtn" aria-pressed={on} disabled={busy} onClick={() => void pick(on ? 0 : n)}>{tx(k)}</button>;
          })}
        </div>
      )}
      <span role="status" style={{ fontSize: 13, color: 'var(--muted)' }}>{!known ? tx('noPhone', { name: first }) : due ? tx('againSaved', { date: dayText(due, i.lang), name: first }) : tx('againNone', { name: first })}</span>
      {error && <p role="alert" style={{ margin: 0, color: 'var(--coral-text)', fontSize: 13.5 }}>{error}</p>}
    </section>
  );
};

// ---------------------------------------------------------------- home plan (Room tab)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAN_TIMES: [string, 'sunrise' | 'sun' | 'moon'][] = [['08:00', 'sunrise'], ['14:00', 'sun'], ['20:00', 'moon']];

/** The doctor sends daily measurements and medicines to the patient in the room; they arrive as phone reminders. */
const HomePlan = ({ s, e, tx }: { s: ClinicState; e: Entry; tx: Tx }) => {
  const i = useT();
  const hx = useHx();
  const fmt = useTimeFmt();
  const [track, setTrack] = useState<VitalKind[]>([]);
  const [times, setTimes] = useState<string[]>(['08:00']);
  const [days, setDays] = useState(14);
  const [meds, setMeds] = useState<{ name: string; dose: string }[]>([]);
  const [draft, setDraft] = useState({ name: '', dose: '' });
  const [status, setStatus] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState('');
  useEffect(() => { setTrack([]); setMeds([]); setStatus('idle'); setError(''); }, [e.id]);
  if (isLocalMode) return null;
  const first = e.name.split(' ')[0] ?? '';
  if (!UUID.test(e.patientId)) {
    return <p className="row" style={{ margin: 0, gap: 8, fontSize: 13, color: 'var(--muted)' }}><Icon name="alert" size={16} />{tx('notOnApp', { name: first })}</p>;
  }
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const count = track.length + meds.length;
  const send = async () => {
    if (!count || !times.length) return;
    setStatus('busy');
    setError('');
    try {
      await api.request('POST', `/api/clinics/${s.clinic.id}/plan`, {
        entryId: e.id, days,
        items: [...track.map((vital) => ({ vital, times })), ...meds.map((m) => ({ name: m.name, dose: m.dose || undefined, times }))],
      });
      setStatus('sent');
      setTrack([]);
      setMeds([]);
    } catch (err) {
      setStatus('idle');
      setError(errorText(err instanceof ApiError ? err.code : 'network', i.lang));
    }
  };
  return (
    <section className="ap-card col" style={{ gap: 14 }} aria-label={tx('plan')}>
      <div className="row" style={{ gap: 12 }}>
        <span className="ap-ico c-blue"><Icon name="calendar" size={20} color="#fff" weight="fill" /></span>
        <div className="grow" style={{ minWidth: 0 }}>
          <strong style={{ fontSize: 17, display: 'block' }}>{tx('plan')}</strong>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>{tx('planSub', { name: first })}</span>
        </div>
      </div>

      <div className="col" style={{ gap: 8 }}>
        <span className="ap-k">{tx('track')}</span>
        <div className="ap-chips">
          {VITALS.map((v) => (
            <button key={v.kind} className="ap-chipbtn" aria-pressed={track.includes(v.kind)} onClick={() => setTrack(toggle(track, v.kind))}>
              <Icon name={v.icon} size={16} weight={track.includes(v.kind) ? 'fill' : 'regular'} />{hx(v.kind)}
            </button>
          ))}
        </div>
      </div>

      <div className="col" style={{ gap: 8 }}>
        <span className="ap-k">{tx('meds')}</span>
        {meds.map((m, n) => (
          <div key={n} className="row" style={{ gap: 10, padding: '8px 10px', borderRadius: 14, background: 'var(--surface-2)' }}>
            <span className="ap-ico sm c-orange"><Icon name="pill" size={15} color="#fff" weight="fill" /></span>
            <span className="grow" dir="auto"><strong>{m.name}</strong>{m.dose ? <span style={{ color: 'var(--muted)' }}> · {m.dose}</span> : null}</span>
            <button className="btn btn-ghost btn-sm" aria-label={`× ${m.name}`} onClick={() => setMeds(meds.filter((_, k) => k !== n))}><Icon name="x" size={15} /></button>
          </div>
        ))}
        <form className="row" style={{ gap: 8 }} onSubmit={(ev) => { ev.preventDefault(); if (!draft.name.trim()) return; setMeds([...meds, { name: draft.name.trim(), dose: draft.dose.trim() }]); setDraft({ name: '', dose: '' }); }}>
          <input className="input grow" style={{ minWidth: 0 }} value={draft.name} onChange={(ev) => setDraft({ ...draft, name: ev.target.value })} placeholder={tx('medName')} aria-label={tx('medName')} dir="auto" maxLength={80} />
          <input className="input" style={{ width: 110 }} value={draft.dose} onChange={(ev) => setDraft({ ...draft, dose: ev.target.value })} placeholder={tx('dosePh')} aria-label={tx('dosePh')} dir="auto" maxLength={60} />
          <button className="btn btn-ghost" type="submit" disabled={!draft.name.trim()} aria-label={tx('add')}><Icon name="plus" size={16} weight="bold" /></button>
        </form>
      </div>

      <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
        <div className="col" style={{ gap: 8 }}>
          <span className="ap-k">{tx('at')}</span>
          <div className="ap-chips">
            {PLAN_TIMES.map(([t, icon]) => (
              <button key={t} className="ap-chipbtn soft" aria-pressed={times.includes(t)} onClick={() => setTimes(toggle(times, t).sort())}><Icon name={icon} size={15} weight="fill" /><span className="num">{fmt(t)}</span></button>
            ))}
          </div>
        </div>
        <div className="col" style={{ gap: 8 }}>
          <span className="ap-k">{tx('forDays')}</span>
          <div className="ap-chips">
            {[7, 14, 30].map((d) => <button key={d} className="ap-chipbtn soft" aria-pressed={days === d} onClick={() => setDays(d)}><span className="num">{tx('days', { n: d })}</span></button>)}
          </div>
        </div>
      </div>

      {error && <p role="alert" style={{ margin: 0, color: 'var(--coral-text)', fontSize: 13.5 }}>{error}</p>}
      {status === 'sent' && !count ? (
        <div className="row rise" style={{ gap: 10, padding: 12, borderRadius: 14, background: 'var(--mint-soft)', color: 'var(--mint-ink)', fontWeight: 700 }}>
          <Icon name="checkCircle" size={20} weight="fill" />{tx('planSent', { name: first })}
        </div>
      ) : (
        <button className="btn btn-primary btn-lg btn-block" disabled={!count || !times.length || status === 'busy'} onClick={() => void send()} aria-busy={status === 'busy'}>
          <Icon name="send" size={18} weight="fill" />{status === 'busy' ? tx('sending') : tx('sendPlan', { name: first })}
        </button>
      )}
    </section>
  );
};

// ---------------------------------------------------------------- follow-up tab

type FollowUp = {
  patientId: string; name: string; active: boolean;
  items: { id: string; name: string; dose: string; vital?: VitalKind; times: string[]; until?: string }[];
  readings: Partial<Record<VitalKind, { value: number; value2?: number; at: number }[]>>;
  adherence: { taken: number; expected: number };
};

const FollowUps = ({ s, tx }: { s: ClinicState; tx: Tx }) => {
  const i = useT();
  const hx = useHx();
  const [list, setList] = useState<FollowUp[] | null>(null);
  const [due, setDue] = useState<Due[]>([]);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (isLocalMode) { setList([]); return; }
    let live = true;
    setError(false);
    api.request<{ patients: FollowUp[]; due: Due[] }>('GET', `/api/clinics/${s.clinic.id}/followups`)
      .then((r) => { if (live) { setList(r.patients); setDue(r.due); } }, () => { if (live) setError(true); });
    return () => { live = false; };
  }, [s.clinic.id, attempt]);

  return (
    <section className="col" style={{ gap: 12 }}>
      <div>
        <h1 className="ap-title" style={{ margin: 0 }}>{tx('follow')}</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>{tx('followSub')}</p>
      </div>
      {error && (
        <div className="state" style={{ padding: '24px 12px' }} role="alert">
          <span className="state-icon"><Icon name="alert" size={28} /></span>
          <p>{tx('loadErr')}</p>
          <button className="btn btn-primary" onClick={() => { setList(null); setAttempt((a) => a + 1); }}>{tx('retry')}</button>
        </div>
      )}
      {!error && list === null && [0, 1].map((n) => <div key={n} className="skel" style={{ height: 150, borderRadius: 22 }} />)}
      {!error && due.length > 0 && (
        <article className="ap-card col" style={{ gap: 12 }} aria-label={tx('dueTitle')}>
          <strong style={{ fontSize: 17 }}>{tx('dueTitle')}</strong>
          {due.map((d) => (
            <div key={d.patientId + d.name} className="row" style={{ gap: 12 }}>
              <Avatar name={d.name} size={36} tone="mint" />
              <div className="grow" style={{ minWidth: 0 }}>
                <strong className="ellipsis" style={{ display: 'block', fontSize: 15 }} dir="auto">{d.name}</strong>
                <span className="ap-k">{dayText(d.due, i.lang)}</span>
              </div>
              {(d.booked || d.reminded) && <span className={`pill ${d.booked ? 'pill-mint' : 'pill-grey'}`}>{tx(d.booked ? 'dueBooked' : d.due < dayKey(Date.now(), s.settings.timeZone) ? 'dueLate' : 'dueReminded')}</span>}
            </div>
          ))}
        </article>
      )}
      {list && list.length === 0 && due.length === 0 && (
        <div className="state" style={{ padding: '24px 12px' }}>
          <span className="state-icon"><Icon name="chart" size={30} /></span>
          <p>{tx('followNone')}</p>
        </div>
      )}
      {list?.map((f) => {
        const pct = f.adherence.expected ? Math.round((f.adherence.taken / f.adherence.expected) * 100) : null;
        const tone = pct === null ? 'var(--muted)' : pct >= 80 ? '#248A3D' : pct >= 50 ? 'var(--amber-text)' : 'var(--coral-text)';
        return (
          <article key={f.patientId + f.name} className="ap-card col" style={{ gap: 12 }}>
            <div className="row" style={{ gap: 12 }}>
              <Avatar name={f.name} size={44} tone="mint" />
              <div className="grow" style={{ minWidth: 0 }}>
                <strong className="ellipsis" style={{ display: 'block', fontSize: 16 }} dir="auto">{f.name}</strong>
                <span className="ap-k">{f.active ? tx('dosesWeek', { a: f.adherence.taken, b: f.adherence.expected }) : tx('ended')}</span>
              </div>
              {pct !== null && <span className="ap-v" style={{ fontSize: 24, color: tone }}><span className="num">{pct}</span><span className="ap-unit">%</span></span>}
            </div>
            {pct !== null && (
              <div style={{ height: 8, borderRadius: 999, background: 'var(--surface-3)', overflow: 'hidden' }} aria-hidden="true">
                <div style={{ width: `${pct}%`, height: '100%', background: tone, borderRadius: 999, transition: 'width 900ms var(--spring)' }} />
              </div>
            )}
            <div className="col" style={{ gap: 8 }}>
              {f.items.map((it) => {
                const meta = it.vital ? VITALS.find((v) => v.kind === it.vital) : undefined;
                const rs = it.vital ? f.readings[it.vital] ?? [] : [];
                const last = rs[rs.length - 1];
                const reading = last && it.vital ? { id: '', kind: it.vital, value: last.value, value2: last.value2, at: last.at } : undefined;
                const st = reading ? vitalStatus(reading) : null;
                return (
                  <div key={it.id} className="row" style={{ gap: 10 }}>
                    <span className={`ap-ico sm ${meta?.tone ?? 'c-orange'}`}><Icon name={meta?.icon ?? 'pill'} size={15} color="#fff" weight="fill" /></span>
                    <span className="grow" style={{ minWidth: 0 }}>
                      <strong className="ellipsis" style={{ display: 'block', fontSize: 14 }} dir="auto">{it.vital ? hx(it.vital) : it.name}{it.dose ? <span style={{ color: 'var(--muted)', fontWeight: 500 }}> · {it.dose}</span> : null}</strong>
                      {it.vital && (
                        <span className="row" style={{ gap: 6, fontSize: 12.5, color: 'var(--muted)' }}>
                          {reading ? <><span className="num" style={{ color: 'var(--text)', fontWeight: 700 }}>{vitalText(reading)} {meta?.unit}</span><span className={`vital-st ${st}`}>{hx(st ?? 'normal')}</span></> : tx('noReadings')}
                        </span>
                      )}
                    </span>
                    {rs.length > 1 && <MiniTrend values={rs.map((r) => r.value)} />}
                  </div>
                );
              })}
            </div>
          </article>
        );
      })}
    </section>
  );
};

const MiniTrend = ({ values }: { values: number[] }) => {
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, n) => `${(n / (values.length - 1)) * 60},${20 - ((v - lo) / span) * 16}`).join(' ');
  return (
    <svg className="spark" viewBox="0 0 60 22" style={{ width: 60, height: 22, marginTop: 0 }} aria-hidden="true">
      <polyline points={pts} fill="none" stroke="var(--mint)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} vectorEffect="non-scaling-stroke" />
    </svg>
  );
};
