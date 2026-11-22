import { useEffect, useState, type ReactNode } from 'react';
import { REASONS, startDelayMin, type ClinicState, type Entry, type Profile, type VitalReading } from '@dorak/core';
import { useClinic, useCommand, useConnection, useNow } from '../lib/hooks';
import { LangSwitch, useT, type I18n } from '../lib/i18n';
import { Avatar, Device, Icon, Toast } from '../lib/ui';
import { videoUrl, vitalStatus, vitalText, VITALS } from './Health';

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
    callSec: 'Call the secretary', secComing: 'Secretary is on the way…', secCalled: 'The secretary has been called', phoneDesk: 'Phone the desk',
    seen: 'Seen', waiting: 'Waiting', doneBy: 'Done by', upNext: 'Up next', allergyShort: 'allergy',
    st_booked: 'Not here yet', st_coming: 'On the way', st_here_claimed: 'Says arrived', st_checked_in: 'Here', st_with_doctor: 'With you', st_done: 'Done', st_no_show: 'No-show', st_cancelled: 'Cancelled', st_late: 'Late',
  },
  ar: {
    tonight: 'العيادة النهارده', toldLate: 'المرضى عرفوا إنك متأخر {n} دقيقة', booked: 'مريض حاجز', atHome: 'مستنيين في بيوتهم، مش في الصالة.',
    arriveHint: 'دوس أول ما توصل. مواعيد الكل هتتحدّث والدور هيبدأ.', arrived: 'أنا وصلت العيادة', notified: 'العيادة والمرضى عرفوا',
    late: 'أنا متأخر', lateMin: '+{n} د', lateTold: 'المرضى عرفوا: متأخر {n} دقيقة',
    nowWithYou: 'معاك دلوقتي', roomFree: 'الأوضة فاضية', callFirst: 'نادي أول مريض', nobody: 'مفيش حد مستني',
    yrs: '{n} سنة', pastVisits: '{n} كشوفات قبل كده', firstVisit: 'أول كشف', allergy: 'حساسية', inRoom: '{n} دقيقة جوّه', planned: 'المتوقع {n} دقيقة',
    finishNext: 'خلّص · نادي اللي بعده', callNext: 'نادي المريض اللي بعده', finishLast: 'خلّص الكشف',
    callSec: 'نادي السكرتيرة', secComing: 'السكرتيرة جاية…', secCalled: 'السكرتيرة اتنادت', phoneDesk: 'كلّم المكتب',
    seen: 'اتكشف', waiting: 'مستني', doneBy: 'تخلص حوالي', upNext: 'اللي بعده', allergyShort: 'حساسية',
    st_booked: 'لسه موصلش', st_coming: 'في الطريق', st_here_claimed: 'بيقول وصل', st_checked_in: 'موجود', st_with_doctor: 'معاك', st_done: 'خلص', st_no_show: 'مجاش', st_cancelled: 'اتلغى', st_late: 'متأخر',
  },
} as const;
type K = keyof typeof TEXT.en;
type Tx = (k: K, vars?: Record<string, string | number>) => string;
const txFor = (i: I18n): Tx => (k, vars) => {
  let s: string = TEXT[i.lang][k];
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
  useEffect(() => {
    if (!locked) return;
    const t = setTimeout(() => setLocked(false), 2000);
    return () => clearTimeout(t);
  }, [locked]);

  const shell = (body: ReactNode, footer?: ReactNode) => (
    <div className={fullscreen ? 'fullscreen' : ''} style={fullscreen ? { height: '100vh' } : undefined}>
      <Device dark>
        <div className="dk lt ap dk-screen" dir={i.dir} lang={i.lang}>
          {net !== 'live' && s && <div className={`netbar${net === 'connecting' ? ' soft' : ''}`} role="status"><Icon name="alert" size={16} />{i.t(net === 'offline' ? 'net.offline' : 'net.reconnecting')}</div>}
          <Toast flash={flash} />
          <div className="screen-scroll">{body}</div>
          {footer}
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

  return shell(
    <div className="col" style={{ padding: '52px 16px 24px', gap: 14 }}>
      <header className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <Avatar name={s.doctor.name} size={44} tone="mint" />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="display ellipsis" style={{ fontSize: 19, fontWeight: 800 }}>{s.doctor.name}</div>
          <div className="ellipsis" style={{ fontSize: 12.5, color: 'var(--muted)' }}>{s.clinic.area} · {s.settings.room} · <time className="num">{i.clock(now, tz)}</time></div>
        </div>
        <LangSwitch />
      </header>
      {account && <div className="row" style={{ gap: 8, justifyContent: 'flex-end', marginTop: -4 }}>{account}</div>}

      {!inClinic ? (
        <section className="board">
          <div className="board-head" style={{ color: s.doctorStatus.status === 'late' ? 'var(--coral-text)' : 'var(--amber-text)' }}>
            <span className={`live-dot${s.doctorStatus.status === 'late' ? ' coral' : ' amber'}`} />
            <span className="grow">{s.doctorStatus.status === 'late' ? tx('toldLate', { n: s.doctorStatus.lateMin }) : tx('tonight')}</span>
          </div>
          <div className="col" style={{ padding: 16, gap: 14 }}>
            <div className="row" style={{ alignItems: 'flex-end', gap: 12 }}>
              <span className="display num" style={{ fontSize: 80, fontWeight: 800, lineHeight: 0.85, color: 'var(--mint)' }}>{s.order.length}</span>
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
        <section className="board" style={cur ? { boxShadow: '0 0 0 2px var(--mint), var(--card-shadow)' } : undefined} aria-live="polite">
          <div className="board-head"><span className="live-dot" /><span className="grow">{cur ? tx('nowWithYou') : tx('roomFree')}</span></div>
          {cur && h ? (
            <div className="col" style={{ padding: 16, gap: 12 }}>
              <div className="row" style={{ alignItems: 'center', gap: 14 }}>
                <span className="display num" style={{ fontSize: 52, fontWeight: 800, lineHeight: 0.9, color: 'var(--mint)' }}>#{cur.token}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="display" style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.15 }} dir="auto">{cur.name}</div>
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                    {h.age !== undefined ? <span className="num">{tx('yrs', { n: h.age })} · </span> : null}{h.visits ? tx('pastVisits', { n: h.visits }) : tx('firstVisit')}
                  </div>
                </div>
              </div>
              {h.allergies.length > 0 && (
                <div role="alert" style={{ background: 'var(--coral)', color: 'var(--on-fill)', borderRadius: 14, padding: '10px 12px', fontWeight: 800, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Icon name="alert" size={18} />{tx('allergy')}: <span dir="auto">{h.allergies.join(' · ')}</span>
                </div>
              )}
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
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button className={`btn btn-lg ${deskAsked ? 'btn-danger' : 'btn-ghost'}`} onClick={() => send({ type: 'callDesk' }, tx('secCalled'))} disabled={!!deskAsked} style={{ fontSize: 14.5 }}>
          <Icon name="bell" size={19} />{deskAsked ? tx('secComing') : tx('callSec')}
        </button>
        <a className="btn btn-lg btn-ghost" style={{ fontSize: 14.5 }} href={`tel:${s.clinic.deskPhone}`}><Icon name="phone" size={18} />{tx('phoneDesk')}</a>
      </div>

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
        {s.order.slice(0, 6).map((id, n) => {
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
    </div>,
    footer,
  );
};
