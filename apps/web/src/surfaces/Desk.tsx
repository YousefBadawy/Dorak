import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  capacityMin, isPayable, usedMin, waitFor,
  type ClinicState, type DeskAlert, type Entry, type Message, type Reason,
} from '@dorak/core';
import { useClinic, useCommand, useConnection, useNow } from '../lib/hooks';
import { LangSwitch, useT, type I18n } from '../lib/i18n';
import { Avatar, Icon, Logo, minutesAgo, Toast, type IconName } from '../lib/ui';
import { NowServingBoard } from '../ui/DorakMoments';

/**
 * The secretary's desk: run a busy evening without mistakes.
 * One primary action per moment (check in, call next), destructive actions ask twice, and the
 * doctor's call takes over the top of the screen until it is answered.
 * Desktop: inbox | line | today. Tablet: inbox | line (today below the line). Phone: tabs.
 */

type Send = ReturnType<typeof useCommand>['send'];

const TEXT = {
  en: {
    desk: 'Secretary desk', screen: 'Waiting-room screen', rules: 'Rules', onMyWay: 'On my way to the doctor', ago: '{t} ago',
    docIn: 'Doctor in clinic', docLate: 'Doctor {n} min late', docOut: 'Doctor not arrived', docDone: 'Clinic finished',
    inbox: 'Inbox', new: '{n} new', all: 'All', whatsapp: 'WhatsApp', app: 'App', ai: 'AI handled', youPrefix: 'You: ', aiPrefix: 'AI: ',
    inboxEmpty: 'No messages yet. WhatsApp and app chats land here.',
    backInbox: 'Back to inbox', call: 'Call', reply: 'Reply as the clinic…', send: 'Send', buttons: 'Buttons',
    byAi: 'AI assistant', byYou: 'You', byAuto: 'Auto',
    attention: 'Needs attention', checkIn: 'Check in', nudge: 'Nudge', nudged: 'WhatsApp nudge sent', dismiss: 'Dismiss',
    nowWith: 'Now with the doctor', roomFree: 'Room is free', waitingDoc: 'Waiting for the doctor', inRoom: '{n} min in room', over: 'over by {n} min',
    finishNext: 'Finish & call next', callNext: 'Call next', walkIn: 'Walk-in', urgent: 'Urgent',
    upNext: 'Up next', lineRules: 'Late rule {late} min · check {ahead} min before · check-in by {by}', bySec: 'secretary', bySecPat: 'secretary or patient',
    nobody: 'Nobody waiting. Add a walk-in or wait for bookings.', est: 'est.', pushed: 'pushed ×{n}', more: 'More for {name}',
    nudgeWa: 'Nudge on WhatsApp', pushOne: 'Push back one place', visitType: 'Visit type', noShow: 'Mark no-show', cancelBooking: 'Cancel booking',
    confirmNoShow: 'Mark {name} as no-show?', confirmCancel: 'Cancel {name}’s booking?', yes: 'Yes', no: 'No',
    seen: 'Seen', waiting: 'Waiting', avgWait: 'Avg wait', ranges: 'Today’s ranges', bufferNote: '{n} min/hour kept free for late & urgent',
    depDue: 'Deposit {n} due by {t}', depSent: 'Says deposit {n} sent', depPaid: 'Deposit {n} paid', depGot: 'Deposit received', depOk: 'Deposit confirmed',
    payments: 'Payments', paid: 'Paid', paidFor: 'EGP paid by {name}', paidSaved: 'Payment saved', payNone: 'Patients show here once they check in.',
    lengths: 'Visit lengths (learned)', activity: 'Activity', today: 'Today', line: 'Line',
    urgentTitle: 'Urgent case', walkInTitle: 'Walk-in patient', urgentHint: 'Goes to the front of the line. Everyone after gets an updated estimate.',
    name: 'Patient name', phone: 'Phone', phoneHint: '(for WhatsApp updates)', problem: 'Problem', problemPh: 'Short description',
    addFront: 'Add to the front', addLine: 'Add to the line', urgentAdded: 'Urgent case added to the front', walkInAdded: 'Walk-in added', close: 'Close',
    rulesTitle: 'Clinic rules', whoChecks: 'Who can check patients in?', secOnly: 'Secretary only', secOrPat: 'Secretary or patient',
    secOnlyHint: 'Patients tap “I’m here”; you confirm at the desk.', secOrPatHint: 'Patients can check themselves in from the app or WhatsApp.',
    buffer: 'Buffer per hour', bufferHint: 'Minutes never booked, kept for late arrivals and urgent cases.',
    lateRule: 'Late rule (minutes)', lateRuleHint: 'Grace before a late patient moves behind the next one.',
    check: '“Will you make it?” check', checkHint: 'Minutes before the turn when we ask by WhatsApp or app.',
    pushes: 'Push-backs per visit', pushesHint: 'How often a patient can move themselves back.',
    learn: 'Learn visit lengths', learnHint: 'Update the average for each visit type from real visits.',
    st_booked: 'Not here yet', st_coming: 'On the way', st_here_claimed: 'Says arrived', st_checked_in: 'Checked in', st_with_doctor: 'With doctor', st_done: 'Done', st_no_show: 'No-show', st_cancelled: 'Cancelled', st_late: 'Late · moved',
    src_app: 'App', src_whatsapp: 'WhatsApp', src_walkin: 'Walk-in', src_desk: 'Desk',
  },
  ar: {
    desk: 'مكتب السكرتارية', screen: 'شاشة الانتظار', rules: 'القواعد', onMyWay: 'رايحة للدكتور', ago: 'من {t}',
    docIn: 'الدكتور موجود', docLate: 'الدكتور متأخر {n} دقيقة', docOut: 'الدكتور لسه موصلش', docDone: 'العيادة خلصت',
    inbox: 'الرسائل', new: '{n} جديد', all: 'الكل', whatsapp: 'واتساب', app: 'التطبيق', ai: 'رد آلي', youPrefix: 'إنتي: ', aiPrefix: 'آلي: ',
    inboxEmpty: 'مفيش رسايل لسه. رسايل الواتساب والتطبيق بتوصل هنا.',
    backInbox: 'رجوع للرسائل', call: 'اتصال', reply: 'اكتبي رد العيادة…', send: 'إرسال', buttons: 'الأزرار',
    byAi: 'المساعد الآلي', byYou: 'إنتي', byAuto: 'تلقائي',
    attention: 'محتاج انتباه', checkIn: 'سجّلي الوصول', nudge: 'تذكير', nudged: 'اتبعت تذكير على واتساب', dismiss: 'إخفاء',
    nowWith: 'مع الدكتور دلوقتي', roomFree: 'الأوضة فاضية', waitingDoc: 'مستنيين الدكتور', inRoom: '{n} دقيقة جوّه', over: 'زيادة {n} دقيقة',
    finishNext: 'خلّص ونادي اللي بعده', callNext: 'نادي اللي بعده', walkIn: 'بدون حجز', urgent: 'طارئ',
    upNext: 'الدور', lineRules: 'قاعدة التأخير {late} د · التأكيد قبلها بـ {ahead} د · التسجيل: {by}', bySec: 'السكرتيرة', bySecPat: 'السكرتيرة أو المريض',
    nobody: 'مفيش حد مستني. ضيفي حد بدون حجز أو استني الحجوزات.', est: 'متوقع', pushed: 'اتأجل ×{n}', more: 'خيارات {name}',
    nudgeWa: 'تذكير على واتساب', pushOne: 'أجّليه دور واحد', visitType: 'نوع الكشف', noShow: 'مجاش', cancelBooking: 'إلغاء الحجز',
    confirmNoShow: 'تسجّلي {name} إنه مجاش؟', confirmCancel: 'تلغي حجز {name}؟', yes: 'أيوه', no: 'لأ',
    seen: 'اتكشف', waiting: 'مستني', avgWait: 'متوسط الانتظار', ranges: 'فترات النهارده', bufferNote: '{n} د/ساعة فاضية للمتأخرين والطوارئ',
    depDue: 'مقدم {n} قبل {t}', depSent: 'بيقول حوّل مقدم {n}', depPaid: 'مقدم {n} وصل', depGot: 'المقدم وصل', depOk: 'المقدم اتأكد',
    payments: 'المدفوعات', paid: 'دفع', paidFor: 'المبلغ اللي دفعه {name}', paidSaved: 'الدفع اتسجّل', payNone: 'المرضى هيظهروا هنا أول ما يتسجّل حضورهم.',
    lengths: 'مدة الكشف (متعلّمة)', activity: 'النشاط', today: 'النهارده', line: 'الدور',
    urgentTitle: 'حالة طارئة', walkInTitle: 'مريض بدون حجز', urgentHint: 'بيدخل أول الدور، والباقيين بيوصلهم ميعاد جديد.',
    name: 'اسم المريض', phone: 'الموبايل', phoneHint: '(لرسايل الواتساب)', problem: 'المشكلة', problemPh: 'وصف قصير',
    addFront: 'ضيفيه أول الدور', addLine: 'ضيفيه للدور', urgentAdded: 'الحالة الطارئة اتضافت أول الدور', walkInAdded: 'اتضاف للدور', close: 'إغلاق',
    rulesTitle: 'قواعد العيادة', whoChecks: 'مين يسجّل وصول المرضى؟', secOnly: 'السكرتيرة بس', secOrPat: 'السكرتيرة أو المريض',
    secOnlyHint: 'المريض يدوس «وصلت» وإنتي تأكدي من المكتب.', secOrPatHint: 'المريض يقدر يسجّل وصوله من التطبيق أو الواتساب.',
    buffer: 'وقت احتياطي كل ساعة', bufferHint: 'دقايق مش بتتحجز، للمتأخرين والحالات الطارئة.',
    lateRule: 'قاعدة التأخير (دقايق)', lateRuleHint: 'السماح قبل ما المتأخر يتأجل بعد اللي وراه.',
    check: 'سؤال «هتلحق؟»', checkHint: 'قبل الدور بكام دقيقة نسأل على الواتساب أو التطبيق.',
    pushes: 'مرات التأجيل للكشف', pushesHint: 'المريض يقدر يأجّل نفسه كام مرة.',
    learn: 'تعلّم مدة الكشف', learnHint: 'تحديث متوسط كل نوع كشف من الكشوفات الحقيقية.',
    st_booked: 'لسه موصلش', st_coming: 'في الطريق', st_here_claimed: 'بيقول وصل', st_checked_in: 'اتسجّل', st_with_doctor: 'مع الدكتور', st_done: 'خلص', st_no_show: 'مجاش', st_cancelled: 'اتلغى', st_late: 'متأخر · اتأجل',
    src_app: 'التطبيق', src_whatsapp: 'واتساب', src_walkin: 'بدون حجز', src_desk: 'المكتب',
  },
} as const;
type K = keyof typeof TEXT.en;
type Tx = (k: K, vars?: Record<string, string | number>) => string;
const txFor = (i: I18n): Tx => (k, vars) => {
  let s: string = TEXT[i.lang === 'ar' ? 'ar' : 'en'][k];
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, String(b));
  return s;
};

const useMedia = (q: string) =>
  useSyncExternalStore(
    (fn) => { const m = matchMedia(q); m.addEventListener('change', fn); return () => m.removeEventListener('change', fn); },
    () => matchMedia(q).matches,
    () => true,
  );

export const DeskApp = ({ fullscreen = false, account, roleSwitch }: { fullscreen?: boolean; /** Switch / sign-out buttons from the workspace. */ account?: ReactNode; /** This account's other apps, shown in Settings. */ roleSwitch?: ReactNode }) => {
  const i = useT();
  const tx = txFor(i);
  const [screen, setScreen] = useState(false);
  const s = useClinic();
  const now = useNow(5_000);
  const net = useConnection();
  const { send, flash } = useCommand(i.lang);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [form, setForm] = useState<null | 'walkin' | 'urgent'>(null);
  const [pane, setPane] = useState<'line' | 'inbox' | 'today'>('line');
  const wide = useMedia('(min-width: 1180px)');
  const tablet = useMedia('(min-width: 760px)');

  const frame = { position: 'relative' as const, height: fullscreen ? '100vh' : 820, display: 'flex', flexDirection: 'column' as const, borderRadius: fullscreen ? 0 : 24, overflow: 'hidden', border: fullscreen ? 'none' : '1px solid var(--line)' };
  if (!s) {
    return (
      <div className="dk lt ap" dir={i.dir} lang={i.lang} style={frame} aria-busy="true">
        <div className="skel" style={{ height: 64, borderRadius: 0 }} />
        <div className="col" style={{ padding: 16, gap: 12 }}>
          <div className="skel" style={{ height: 130, borderRadius: 22 }} />
          {[0, 1, 2, 3].map((n) => <div key={n} className="skel" style={{ height: 68 }} />)}
        </div>
      </div>
    );
  }
  const tz = s.settings.timeZone;
  const doctorCall = s.alerts.find((a) => a.open && a.kind === 'doctor_call');
  const unread = s.messages.filter((m) => m.direction === 'in' && !m.read).length;

  const lineCol = (
    <main className="desk-main" style={{ overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14, minHeight: 0 }}>
      <Alerts s={s} now={now} send={send} tx={tx} />
      <NowCard s={s} now={now} send={send} tx={tx} onWalkIn={() => setForm('walkin')} onUrgent={() => setForm('urgent')} />
      <Line s={s} now={now} send={send} tx={tx} />
      {tablet && !wide && <Side s={s} now={now} send={send} tx={tx} />}
      <span style={{ height: 56, flexShrink: 0 }} />
    </main>
  );

  return (
    <div className="dk lt ap" dir={i.dir} lang={i.lang} style={frame}>
      <Toast flash={flash} />
      <header className="row" style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)', padding: '10px 16px', paddingTop: fullscreen ? 'calc(10px + var(--sat))' : 10, gap: 12, flexWrap: 'wrap' }}>
        <Logo size={20} />
        <span style={{ width: 1, height: 24, background: 'var(--border-2)' }} />
        <div className="grow" style={{ minWidth: 150 }}>
          <div className="ellipsis" style={{ fontWeight: 800 }}>{s.clinic.name}</div>
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{tx('desk')} · {s.settings.room}</div>
        </div>
        <DoctorPill s={s} tx={tx} />
        <time className="num display" style={{ fontWeight: 800, fontSize: 18 }}>{i.clock(now, tz)}</time>
        <LangSwitch />
        <button className="btn btn-ghost btn-sm" onClick={() => setScreen(true)} aria-label={tx('screen')}><Icon name="bell" size={16} /><span className="hide-narrow">{tx('screen')}</span></button>
        <button className="btn btn-ghost btn-sm" onClick={() => setSettingsOpen(true)} aria-label={tx('rules')}><Icon name="settings" size={16} /><span className="hide-narrow">{tx('rules')}</span></button>
        {account}
      </header>
      {screen && (
        // for a TV or tablet in the hall: the number with the doctor, chiming on every call
        <div className="mo-display" role="dialog" aria-modal="true" aria-label={tx('screen')} lang={i.lang}>
          <button className="mo-display-close" onClick={() => setScreen(false)}>{tx('close')}</button>
          <NowServingBoard serving={s.nowId ? s.entries[s.nowId]?.token ?? null : null} room={s.settings.room} />
        </div>
      )}
      {net !== 'live' && <div className={`netbar${net === 'connecting' ? ' soft' : ''}`} role="status"><Icon name="alert" size={16} />{i.t(net === 'offline' ? 'net.offline' : 'net.reconnecting')}</div>}

      {doctorCall && (
        <div className="row rise" role="alert" style={{ background: 'var(--coral)', color: 'var(--on-fill)', padding: '10px 16px', fontWeight: 800, gap: 12, flexWrap: 'wrap' }}>
          <Icon name="stetho" size={20} />
          <span className="grow" dir="auto">{doctorCall.text} <span style={{ fontWeight: 600 }}>· {tx('ago', { t: minutesAgo(doctorCall.at, now) })}</span></span>
          <button className="btn" style={{ background: 'var(--surface)', color: 'var(--text)' }} onClick={() => send({ type: 'resolveAlert', alertId: doctorCall.id })}>{tx('onMyWay')}</button>
        </div>
      )}

      {tablet ? (
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: wide ? '320px minmax(0,1fr) 300px' : '300px minmax(0,1fr)' }}>
          <Inbox s={s} now={now} send={send} tx={tx} />
          {lineCol}
          {wide && <Side s={s} now={now} send={send} tx={tx} aside />}
        </div>
      ) : (
        <>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {pane === 'line' ? lineCol : pane === 'inbox' ? <Inbox s={s} now={now} send={send} tx={tx} /> : <div style={{ overflowY: 'auto', padding: 16 }}><Side s={s} now={now} send={send} tx={tx} /></div>}
          </div>
          <nav className="dk-tabbar" aria-label={tx('desk')}>
            {([['line', tx('line'), 'pulse', s.order.length], ['inbox', tx('inbox'), 'chat', unread], ['today', tx('today'), 'clock', 0]] as const).map(([id, label, icon, badge]) => (
              <button key={id} className="dk-tab" aria-current={pane === id ? 'page' : undefined} onClick={() => setPane(id)}>
                <span style={{ position: 'relative', display: 'flex' }}>
                  <Icon name={icon} size={22} />
                  {badge > 0 && <span className="num" style={{ position: 'absolute', top: -6, insetInlineEnd: -12, background: id === 'inbox' ? 'var(--coral)' : 'var(--invert)', color: id === 'inbox' ? 'var(--on-fill)' : 'var(--invert-text)', borderRadius: 999, fontSize: 10.5, fontWeight: 800, minWidth: 18, height: 18, padding: '0 4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{badge}</span>}
                </span>
                {label}
              </button>
            ))}
          </nav>
        </>
      )}

      {form && <PatientForm kind={form} close={() => setForm(null)} send={send} tx={tx} />}
      {settingsOpen && <SettingsDrawer s={s} close={() => setSettingsOpen(false)} send={send} tx={tx} roleSwitch={roleSwitch} />}
    </div>
  );
};

const DoctorPill = ({ s, tx }: { s: ClinicState; tx: Tx }) => {
  const d = s.doctorStatus;
  const [dot, text] = d.status === 'in' ? ['', tx('docIn')] : d.status === 'late' ? [' coral', tx('docLate', { n: d.lateMin })] : d.status === 'done' ? [' amber', tx('docDone')] : [' amber', tx('docOut')];
  return <span className="pill" style={{ background: 'var(--surface-2)', color: 'var(--text)', gap: 8, padding: '8px 12px', fontSize: 13 }}><span className={`live-dot${dot}`} />{text}</span>;
};

// ---------------------------------------------------------------- chips (localised)

const StatusChip = ({ e, tx }: { e: Entry; tx: Tx }) => {
  const late = e.lateMoves > 0 && (e.status === 'booked' || e.status === 'coming');
  const tone: Record<Entry['status'], string> = { booked: 'pill-grey', coming: 'pill-blue', here_claimed: 'pill-amber', checked_in: 'pill-mint', with_doctor: 'pill-ink', done: 'pill-grey', no_show: 'pill-coral', cancelled: 'pill-grey' };
  return <span className={`pill ${late ? 'pill-amber' : tone[e.status]}`}>{late ? tx('st_late') : tx(`st_${e.status}` as K)}</span>;
};
const SourceChip = ({ source, tx }: { source: Entry['source']; tx: Tx }) => (
  <span className={`pill ${source === 'whatsapp' ? 'pill-wa' : source === 'app' ? 'pill-blue' : 'pill-grey'}`} style={{ fontSize: 11.5, padding: '3px 8px' }}>{tx(`src_${source}` as K)}</span>
);
const ReasonChip = ({ reason, min }: { reason: Reason; min: number }) => {
  const i = useT();
  const tone = reason === 'urgent' ? 'pill-coral' : reason === 'new' ? 'pill-blue' : reason === 'procedure' ? 'pill-amber' : 'pill-grey';
  return <span className={`pill ${tone}`}>{i.reason(reason)}<span className="num" style={{ opacity: 0.85 }}>· ~{Math.round(min)}{i.t('common.min')}</span></span>;
};

// ---------------------------------------------------------------- inbox (WhatsApp + app in one place)

const Inbox = ({ s, now, send, tx }: { s: ClinicState; now: number; send: Send; tx: Tx }) => {
  const threads = useMemo(() => {
    const byPhone = new Map<string, Message[]>();
    for (const m of s.messages) {
      const list = byPhone.get(m.phone) ?? [];
      list.push(m);
      byPhone.set(m.phone, list);
    }
    return [...byPhone.entries()]
      .map(([phone, msgs]) => ({ phone, msgs, last: msgs[msgs.length - 1]!, unread: msgs.filter((m) => m.direction === 'in' && !m.read).length }))
      .sort((a, b) => b.last.at - a.last.at);
  }, [s.messages]);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'whatsapp' | 'app'>('all');
  const shown = threads.filter((t) => filter === 'all' || t.msgs.some((m) => m.channel === filter));
  const thread = threads.find((t) => t.phone === open);

  return (
    <aside style={{ background: 'var(--surface)', borderInlineEnd: '1px solid var(--border)', display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
      {thread ? (
        <Thread s={s} phone={thread.phone} msgs={thread.msgs} back={() => setOpen(null)} send={send} tx={tx} />
      ) : (
        <>
          <div style={{ padding: '14px 14px 12px', borderBottom: '1px solid var(--border)' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong className="display" style={{ fontSize: 19 }}>{tx('inbox')}</strong>
              <span className="pill pill-mint num">{tx('new', { n: threads.reduce((n, t) => n + t.unread, 0) })}</span>
            </div>
            <div className="seg" style={{ marginTop: 10, gap: 6 }}>
              {(['all', 'whatsapp', 'app'] as const).map((f) => (
                <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f} style={{ minHeight: 40, padding: '0 14px', fontSize: 13 }}>{tx(f)}</button>
              ))}
            </div>
          </div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {shown.length === 0 && <p style={{ padding: 16, margin: 0, color: 'var(--muted)', fontSize: 13.5 }}>{tx('inboxEmpty')}</p>}
            {shown.map((t) => {
              const e = Object.values(s.entries).filter((x) => x.phone === t.phone).sort((a, b) => b.token - a.token)[0];
              const ai = t.msgs.some((m) => m.by === 'assistant');
              return (
                <button key={t.phone} onClick={() => { setOpen(t.phone); void send({ type: 'markRead', phone: t.phone }); }}
                  style={{ width: '100%', textAlign: 'start', border: 'none', borderBottom: '1px solid var(--border)', background: t.unread ? 'var(--mint-soft)' : 'transparent', color: 'var(--text)', padding: '12px 14px', display: 'flex', gap: 10, minHeight: 72 }}>
                  <Avatar name={t.last.name} size={38} tone={t.last.channel === 'whatsapp' ? 'mint' : 'blue'} />
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="row" style={{ gap: 6 }}>
                      <strong className="grow ellipsis" style={{ fontSize: 14 }} dir="auto">{t.last.name}</strong>
                      <span className="num" style={{ fontSize: 11.5, color: 'var(--muted)' }}>{minutesAgo(t.last.at, now)}</span>
                    </span>
                    <span className="ellipsis" style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)' }}>
                      {t.last.direction === 'out' ? (t.last.by === 'assistant' ? tx('aiPrefix') : tx('youPrefix')) : ''}<bdi>{t.last.text}</bdi>
                    </span>
                    <span className="row" style={{ gap: 5, marginTop: 6 }}>
                      <span className={`pill ${t.last.channel === 'whatsapp' ? 'pill-wa' : 'pill-blue'}`} style={{ fontSize: 11, padding: '2px 8px' }}>{t.last.channel === 'whatsapp' ? tx('whatsapp') : tx('app')}</span>
                      {e && <span className="pill pill-grey num" style={{ fontSize: 11, padding: '2px 8px' }}>#{e.token}</span>}
                      {ai && <span className="pill pill-grey" style={{ fontSize: 11, padding: '2px 8px' }}><Icon name="sparkle" size={11} />{tx('ai')}</span>}
                      {t.unread > 0 && <span className="live-dot" style={{ marginInlineStart: 'auto' }} />}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </aside>
  );
};

const Thread = ({ s, phone, msgs, back, send, tx }: { s: ClinicState; phone: string; msgs: Message[]; back: () => void; send: Send; tx: Tx }) => {
  const i = useT();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = end.current?.parentElement; if (box) box.scrollTop = box.scrollHeight; }, [msgs.length]);
  const name = msgs[msgs.length - 1]?.name ?? phone;
  return (
    <>
      <div className="row" style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>
        <button className="icon-btn" aria-label={tx('backInbox')} onClick={back}><Icon name="back" size={18} /></button>
        <div className="grow" style={{ minWidth: 0 }}>
          <strong className="ellipsis" style={{ fontSize: 14, display: 'block' }} dir="auto">{name}</strong>
          <div className="num" dir="ltr" style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'start' }}>{phone}</div>
        </div>
        <a className="icon-btn" href={`tel:${phone}`} aria-label={`${tx('call')} ${name}`}><Icon name="phone" size={17} /></a>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--bg)' }}>
        {msgs.map((m) => {
          const inbound = m.direction === 'in';
          return (
            <div key={m.id} style={{ alignSelf: inbound ? 'flex-start' : 'flex-end', maxWidth: '86%' }}>
              <div dir="auto" style={{ padding: '9px 12px', borderRadius: 14, fontSize: 13.5, whiteSpace: 'pre-wrap', background: inbound ? 'var(--surface-2)' : m.by === 'assistant' ? 'var(--surface-3)' : 'rgba(31,94,255,0.28)', border: '1px solid var(--border)' }}>
                {m.text}
                {m.buttons && <div style={{ fontSize: 11.5, marginTop: 4, color: 'var(--muted)' }}>{tx('buttons')}: {m.buttons.map((b) => b.title).join(' · ')}</div>}
              </div>
              <div className="num" style={{ fontSize: 11, margin: '3px 4px', color: 'var(--muted)', textAlign: inbound ? 'start' : 'end' }}>
                {!inbound ? `${m.by === 'assistant' ? tx('byAi') : m.by === 'desk' ? tx('byYou') : tx('byAuto')} · ` : ''}<time>{i.clock(m.at, s.settings.timeZone)}</time>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form className="row" style={{ padding: 10, gap: 8, borderTop: '1px solid var(--border)' }} onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; void send({ type: 'deskReply', phone, text: text.trim() }); setText(''); }}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={tx('reply')} aria-label={tx('reply')} dir="auto" />
        <button className="btn btn-primary" type="submit" aria-label={tx('send')} disabled={!text.trim()} style={{ width: 48, padding: 0 }}><Icon name="send" size={18} /></button>
      </form>
    </>
  );
};

// ---------------------------------------------------------------- alerts

const ALERT_STYLE: Record<DeskAlert['kind'], [string, IconName]> = {
  doctor_call: ['var(--coral)', 'stetho'],
  arrival: ['var(--mint)', 'door'],
  late: ['var(--amber)', 'clock'],
  next_absent: ['var(--amber)', 'alert'],
  deposit: ['var(--amber)', 'coins'],
  urgent: ['var(--coral)', 'zap'],
  info: ['var(--blue-text)', 'chat'],
  human: ['var(--coral)', 'chat'],
};

const Alerts = ({ s, now, send, tx }: { s: ClinicState; now: number; send: Send; tx: Tx }) => {
  const open = s.alerts.filter((a) => a.open && a.kind !== 'doctor_call').slice(0, 4);
  if (!open.length) return null;
  return (
    <section className="col" style={{ gap: 8 }} aria-label={tx('attention')}>
      {open.map((a) => {
        const [color, icon] = ALERT_STYLE[a.kind];
        const e = a.entryId ? s.entries[a.entryId] : undefined;
        return (
          <div key={a.id} className="row rise" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderInlineStart: `4px solid ${color}`, borderRadius: 14, padding: '8px 10px', paddingInlineStart: 12, gap: 10, flexWrap: 'wrap' }}>
            <Icon name={icon} size={18} color={color} />
            <span className="grow" style={{ fontWeight: 700, minWidth: 180 }} dir="auto">{a.text} <span style={{ fontWeight: 500, color: 'var(--muted)' }}>· {minutesAgo(a.at, now)}</span></span>
            {e && (a.kind === 'arrival' || a.kind === 'next_absent' || a.kind === 'late') && e.status !== 'checked_in' && (
              <button className="btn btn-sm btn-mint" onClick={() => send({ type: 'checkIn', entryId: e.id })}><Icon name="check" size={15} />{tx('checkIn')}</button>
            )}
            {e?.phone && (a.kind === 'late' || a.kind === 'next_absent') && (
              <>
                <a className="btn btn-sm btn-ghost" href={`tel:${e.phone}`}><Icon name="phone" size={15} />{tx('call')}</a>
                <button className="btn btn-sm btn-ghost" onClick={() => send({ type: 'nudge', entryId: e.id }, tx('nudged'))}><Icon name="chat" size={15} />{tx('nudge')}</button>
              </>
            )}
            <button className="icon-btn" style={{ background: 'transparent', borderColor: 'transparent' }} aria-label={tx('dismiss')} onClick={() => send({ type: 'resolveAlert', alertId: a.id })}><Icon name="x" size={16} /></button>
          </div>
        );
      })}
    </section>
  );
};

// ---------------------------------------------------------------- now with doctor

const NowCard = ({ s, now, send, tx, onWalkIn, onUrgent }: { s: ClinicState; now: number; send: Send; tx: Tx; onWalkIn: () => void; onUrgent: () => void }) => {
  const i = useT();
  const cur = s.nowId ? s.entries[s.nowId] : undefined;
  const elapsed = cur?.times.called ? Math.max(0, Math.round((now - cur.times.called) / 60_000)) : 0;
  const over = cur ? elapsed - Math.round(cur.expectedMin) : 0;
  const pct = cur ? Math.min(100, (elapsed / Math.max(1, cur.expectedMin)) * 100) : 0;
  const docIn = s.doctorStatus.status === 'in';
  return (
    <section className="board" aria-label={tx('nowWith')}>
      <div className="board-head"><span className={`live-dot${docIn ? '' : ' amber'}`} /><span className="grow">{tx('nowWith')}</span></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', padding: 16 }}>
        {cur ? (
          <div className="display num" style={{ fontSize: 60, fontWeight: 800, lineHeight: 0.9, color: 'var(--mint)', minWidth: 96 }}>#{cur.token}</div>
        ) : (
          <span className="state-icon" style={{ width: 64, height: 64 }}><Icon name="door" size={28} color="var(--muted)" /></span>
        )}
        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
          <div className="display" style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.15 }} dir="auto">{cur ? cur.name : docIn ? tx('roomFree') : tx('waitingDoc')}</div>
          {cur && (
            <>
              <div className="row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
                <ReasonChip reason={cur.reason} min={cur.expectedMin} />
                {cur.mode === 'video' && <span className="pill pill-blue row" style={{ gap: 4 }}><Icon name="video" size={13} weight="fill" />{i.lang === 'ar' ? 'فيديو' : 'Video'}</span>}
                <span className={`pill num ${over > 0 ? 'pill-coral' : 'pill-grey'}`}>{tx('inRoom', { n: elapsed })}{over > 0 ? ` · ${tx('over', { n: over })}` : ''}</span>
              </div>
              <div style={{ height: 6, borderRadius: 999, background: 'var(--surface-2)', marginTop: 10, overflow: 'hidden' }} aria-hidden="true">
                <span style={{ display: 'block', height: '100%', width: `${pct}%`, background: over > 0 ? 'var(--coral)' : 'var(--mint)' }} />
              </div>
            </>
          )}
        </div>
        <div className="col" style={{ gap: 8, flex: '1 1 220px', maxWidth: 320 }}>
          <button className="btn btn-mint btn-lg" disabled={!docIn || (!cur && s.order.length === 0)} onClick={() => send({ type: 'callNext', by: 'desk' })}>{cur ? tx('finishNext') : tx('callNext')}<Icon name="right" size={18} /></button>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-ghost grow" onClick={onWalkIn}><Icon name="plus" size={16} />{tx('walkIn')}</button>
            <button className="btn btn-coral grow" onClick={onUrgent}><Icon name="zap" size={16} />{tx('urgent')}</button>
          </div>
        </div>
      </div>
    </section>
  );
};

// ---------------------------------------------------------------- the line

const Line = ({ s, now, send, tx }: { s: ClinicState; now: number; send: Send; tx: Tx }) => {
  const i = useT();
  const [menu, setMenu] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | { id: string; kind: 'noShow' | 'cancel' }>(null);
  const tz = s.settings.timeZone;
  useEffect(() => {
    if (!menu) return;
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setMenu(null); };
    const away = (ev: MouseEvent) => { if (!(ev.target as HTMLElement).closest('[data-menu]')) setMenu(null); };
    addEventListener('keydown', esc);
    addEventListener('mousedown', away);
    return () => { removeEventListener('keydown', esc); removeEventListener('mousedown', away); };
  }, [menu]);

  return (
    <section className="board" style={{ overflow: 'visible' }}>
      <div className="board-head" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
        <span>{tx('upNext')} <span className="num" style={{ color: 'var(--muted)' }}>· {s.order.length}</span></span>
        <span style={{ fontSize: 12, fontWeight: 600, textTransform: 'none', letterSpacing: 0, color: 'var(--muted)' }}>
          {tx('lineRules', { late: s.settings.lateRuleMin, ahead: s.settings.checkAheadMin, by: s.settings.checkInBy === 'secretary' ? tx('bySec') : tx('bySecPat') })}
        </span>
      </div>
      {s.order.length === 0 && <p style={{ padding: 16, margin: 0, color: 'var(--muted)' }}>{tx('nobody')}</p>}
      {s.order.map((id, n) => {
        const e = s.entries[id];
        if (!e) return null;
        const w = waitFor(s, id, now);
        const needsCheckIn = e.status === 'booked' || e.status === 'coming' || e.status === 'here_claimed';
        const late = e.lateMoves > 0 || (n === 0 && s.doctorStatus.status === 'in' && needsCheckIn);
        const asking = confirm?.id === id ? confirm.kind : null;
        return (
          <div key={id} style={{ borderTop: n ? '1px solid var(--border)' : 'none', background: e.status === 'here_claimed' ? 'var(--mint-soft)' : e.urgent ? 'var(--coral-soft)' : undefined }}>
            <div className="line-row">
              <span className="display num" style={{ width: 52, height: 52, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 17, background: e.urgent ? 'var(--coral)' : n === 0 ? 'var(--invert)' : 'var(--surface-2)', color: e.urgent ? 'var(--on-fill)' : n === 0 ? 'var(--invert-text)' : 'var(--text)' }}>#{e.token}</span>
              <div style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 15 }} dir="auto">{e.name}</strong>
                  <SourceChip source={e.source} tx={tx} />
                  {e.mode === 'video' && <span className="pill pill-blue row" style={{ gap: 4 }}><Icon name="video" size={13} weight="fill" />{i.lang === 'ar' ? 'فيديو' : 'Video'}</span>}
                  <ReasonChip reason={e.reason} min={e.expectedMin} />
                  <StatusChip e={e} tx={tx} />
                  {e.deposit && <span className={`pill num ${e.deposit.paid ? 'pill-mint' : 'pill-amber'}`}>{e.deposit.paid ? tx('depPaid', { n: e.deposit.amount }) : e.deposit.until ? tx('depDue', { n: e.deposit.amount, t: i.clock(e.deposit.until, tz) }) : tx('depSent', { n: e.deposit.amount })}</span>}
                  {e.pushes > 0 && <span className="pill pill-amber num">{tx('pushed', { n: e.pushes })}</span>}
                </div>
                <div style={{ fontSize: 12.5, marginTop: 4, color: 'var(--muted)' }}>
                  {e.note ? <span dir="auto">“{e.note}” · </span> : null}
                  <span className="num">{tx('est')} {w ? <time>{w.ahead === 0 ? i.t('common.now') : `${i.clock(w.etaLow, tz)} – ${i.clock(w.etaHigh, tz)}`}</time> : '–'}</span>
                </div>
              </div>
              <div className="row line-actions" style={{ gap: 6, position: 'relative', flexWrap: 'wrap' }} data-menu>
                {e.deposit && !e.deposit.paid && <button className="btn btn-sm btn-primary" onClick={() => send({ type: 'depositReceived', entryId: id }, tx('depOk'))}><Icon name="coins" size={15} />{tx('depGot')}</button>}
                {needsCheckIn && <button className={`btn btn-sm ${e.status === 'here_claimed' ? 'btn-mint' : 'btn-ghost'}`} onClick={() => send({ type: 'checkIn', entryId: id })}><Icon name="check" size={15} />{tx('checkIn')}</button>}
                {e.phone && late && <a className="btn btn-sm btn-ghost" href={`tel:${e.phone}`} aria-label={`${tx('call')} ${e.name}`}><Icon name="phone" size={15} />{tx('call')}</a>}
                <button className="icon-btn" aria-label={tx('more', { name: e.name })} aria-haspopup="menu" aria-expanded={menu === id} onClick={() => setMenu(menu === id ? null : id)}><Icon name="plus" size={16} /></button>
                {menu === id && (
                  <div role="menu" className="col rise" style={{ position: 'absolute', insetInlineEnd: 0, top: 52, zIndex: 20, padding: 6, gap: 2, width: 240, background: 'var(--surface-2)', border: '1px solid var(--border-2)', borderRadius: 14, boxShadow: 'var(--shadow-2)' }}>
                    {e.phone && <MenuItem icon="chat" text={tx('nudgeWa')} onClick={() => { void send({ type: 'nudge', entryId: id }, tx('nudged')); setMenu(null); }} />}
                    <MenuItem icon="push" text={tx('pushOne')} onClick={() => { void send({ type: 'pushBack', entryId: id }); setMenu(null); }} />
                    <div className="label" style={{ padding: '8px 10px 2px' }}>{tx('visitType')}</div>
                    {(['new', 'followup', 'results', 'procedure'] as Reason[]).map((r) => (
                      <MenuItem key={r} icon={r === e.reason ? 'check' : 'clock'} text={`${i.reason(r)} · ~${Math.round(s.settings.avgByReason[r])}${i.t('common.min')}`} onClick={() => { void send({ type: 'setReason', entryId: id, reason: r }); setMenu(null); }} />
                    ))}
                    <span style={{ height: 1, background: 'var(--border-2)', margin: '4px 0' }} />
                    <MenuItem icon="x" text={tx('noShow')} danger onClick={() => { setConfirm({ id, kind: 'noShow' }); setMenu(null); }} />
                    <MenuItem icon="x" text={tx('cancelBooking')} danger onClick={() => { setConfirm({ id, kind: 'cancel' }); setMenu(null); }} />
                  </div>
                )}
              </div>
            </div>
            {asking && (
              <div className="row rise" role="alertdialog" aria-label={asking === 'noShow' ? tx('confirmNoShow', { name: e.name }) : tx('confirmCancel', { name: e.name })}
                style={{ margin: '0 14px 12px', padding: '10px 12px', borderRadius: 12, background: 'var(--coral-soft)', border: '1px solid var(--coral)', gap: 8, flexWrap: 'wrap' }}>
                <strong className="grow" style={{ color: 'var(--coral-text)' }} dir="auto">{asking === 'noShow' ? tx('confirmNoShow', { name: e.name }) : tx('confirmCancel', { name: e.name })}</strong>
                <button className="btn btn-sm btn-ghost" autoFocus onClick={() => setConfirm(null)}>{tx('no')}</button>
                <button className="btn btn-sm btn-coral" onClick={() => { setConfirm(null); void send(asking === 'noShow' ? { type: 'markNoShow', entryId: id } : { type: 'cancel', entryId: id }); }}>{tx('yes')}</button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
};

const MenuItem = ({ icon, text, onClick, danger }: { icon: IconName; text: string; onClick: () => void; danger?: boolean }) => (
  <button role="menuitem" onClick={onClick} className="row desk-mi" style={{ border: 'none', background: 'none', padding: '0 10px', minHeight: 44, borderRadius: 10, fontSize: 13.5, fontWeight: 600, color: danger ? 'var(--coral-text)' : 'var(--text)', textAlign: 'start' }}>
    <Icon name={icon} size={16} />{text}
  </button>
);

// ---------------------------------------------------------------- side: ranges, buffer, stats, log

/** What one patient paid: starts at the doctor's fee, and can be corrected until the day closes. */
const PayRow = ({ e, fee, send, tx }: { e: Entry; fee: number; send: Send; tx: Tx }) => {
  const i = useT();
  const [amount, setAmount] = useState(String(e.paid ?? fee));
  useEffect(() => setAmount(String(e.paid ?? fee)), [e.paid, fee]);
  const saved = e.paid !== undefined && amount === String(e.paid);
  return (
    <form className="row" style={{ gap: 8, padding: '5px 0' }} onSubmit={(ev) => { ev.preventDefault(); if (amount && !saved) void send({ type: 'setPaid', entryId: e.id, amount: Number(amount) }, tx('paidSaved')); }}>
      <span className="grow ellipsis" style={{ minWidth: 0, fontSize: 13.5 }}><strong className="num">#{e.token}</strong> <span dir="auto">{e.name}</span>{e.deposit?.paid && <small className="num" style={{ display: 'block', color: 'var(--muted)' }}>{tx('depPaid', { n: e.deposit.amount })}</small>}</span>
      <input className="input num" style={{ width: 84 }} inputMode="numeric" maxLength={6} value={amount} onChange={(ev) => setAmount(ev.target.value.replace(/\D/g, ''))} aria-label={`${tx('paidFor', { name: e.name })} (${i.t('common.egp')})`} />
      <button className={`btn btn-sm ${saved ? 'btn-ghost' : 'btn-primary'}`} disabled={!amount || saved}><Icon name={saved ? 'check' : 'coins'} size={15} />{tx('paid')}</button>
    </form>
  );
};

const Side = ({ s, now, send, tx, aside = false }: { s: ClinicState; now: number; send: Send; tx: Tx; aside?: boolean }) => {
  const i = useT();
  const tz = s.settings.timeZone;
  const done = Object.values(s.entries).filter((e) => e.status === 'done');
  const waits = done.map((e) => (e.times.called && e.times.checkedIn ? (e.times.called - e.times.checkedIn) / 60_000 : null)).filter((x): x is number => x !== null);
  const avgWait = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null;
  // still to pay first; no total here: what the clinic makes is the doctor's to see
  const payable = Object.values(s.entries).filter(isPayable).sort((a, b) => Number(a.paid !== undefined) - Number(b.paid !== undefined) || a.token - b.token);
  const Wrap = aside ? 'aside' : 'section';
  return (
    <Wrap style={{ ...(aside ? { borderInlineStart: '1px solid var(--border)', background: 'var(--surface)', overflowY: 'auto', padding: 14 } : {}), display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="board" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', background: aside ? 'var(--bg)' : undefined }}>
        {[[tx('seen'), String(s.seen)], [tx('waiting'), String(s.order.length)], [tx('avgWait'), avgWait === null ? '–' : `${avgWait}${i.t('common.min')}`]].map(([k, v], n) => (
          <div key={k} className="board-cell" style={{ padding: '10px 12px', borderInlineStart: n ? '1px solid var(--border)' : undefined }}>
            <div className="board-k" style={{ fontSize: 10.5 }}>{k}</div>
            <div className="board-v num" style={{ fontSize: 22 }}>{v}</div>
          </div>
        ))}
      </div>
      <section>
        <div className="label" style={{ marginBottom: 6 }}>{tx('payments')}</div>
        {payable.length === 0 && <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>{tx('payNone')}</p>}
        {payable.map((e) => <PayRow key={e.id} e={e} fee={s.doctor.fee} send={send} tx={tx} />)}
      </section>
      <section>
        <div className="label" style={{ marginBottom: 10 }}>{tx('ranges')}</div>
        {s.ranges.map((r) => {
          const used = usedMin(s, r.id);
          const cap = capacityMin(s, r);
          const total = (r.end - r.start) / 60_000;
          const pct = (v: number) => `${Math.min(100, (v / total) * 100)}%`;
          const past = r.end < now;
          return (
            <div key={r.id} style={{ marginBottom: 12, opacity: past ? 0.5 : 1 }}>
              <div className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}>
                <strong><time>{i.range(r, tz)}</time></strong>
                <span className="num" style={{ color: 'var(--muted)' }}>{Math.round(used)}/{Math.round(cap)} {i.t('common.min')}</span>
              </div>
              <div style={{ position: 'relative', height: 10, borderRadius: 999, background: 'var(--surface-2)', overflow: 'hidden', marginTop: 6 }}>
                <span style={{ position: 'absolute', insetInlineStart: 0, top: 0, bottom: 0, width: pct(Math.min(used, cap)), background: used >= cap ? 'var(--amber)' : 'var(--blue)', borderRadius: 999 }} />
                <span style={{ position: 'absolute', insetInlineEnd: 0, top: 0, bottom: 0, width: pct(total - cap), background: 'repeating-linear-gradient(135deg, var(--mint) 0 3px, transparent 3px 7px)' }} />
              </div>
            </div>
          );
        })}
        <div className="row" style={{ fontSize: 12, gap: 8, color: 'var(--muted)' }}>
          <span style={{ width: 16, height: 8, borderRadius: 3, background: 'repeating-linear-gradient(135deg, var(--mint) 0 3px, transparent 3px 6px)' }} />
          {tx('bufferNote', { n: s.settings.bufferMinPerHour })}
        </div>
      </section>
      <section>
        <div className="label" style={{ marginBottom: 8 }}>{tx('lengths')}</div>
        {(['new', 'followup', 'results', 'procedure', 'urgent'] as Reason[]).map((r) => (
          <div key={r} className="row" style={{ justifyContent: 'space-between', fontSize: 13.5, padding: '5px 0' }}>
            <span>{i.reason(r)}</span><strong className="num">{Math.round(s.settings.avgByReason[r])} {i.t('common.min')}</strong>
          </div>
        ))}
      </section>
      <section>
        <div className="label" style={{ marginBottom: 8 }}>{tx('activity')}</div>
        {s.log.slice(0, 12).map((l, n) => (
          <div key={n} style={{ fontSize: 12.5, padding: '6px 0', borderBottom: '1px dashed var(--border-2)' }}>
            <time className="num" style={{ marginInlineEnd: 8, color: 'var(--muted)' }}>{i.clock(l.at, tz)}</time><span dir="auto">{l.text}</span>
          </div>
        ))}
      </section>
    </Wrap>
  );
};

// ---------------------------------------------------------------- forms & settings

const useEscape = (close: () => void) =>
  useEffect(() => {
    const on = (ev: KeyboardEvent) => { if (ev.key === 'Escape') close(); };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [close]);

const PatientForm = ({ kind, close, send, tx }: { kind: 'walkin' | 'urgent'; close: () => void; send: Send; tx: Tx }) => {
  const i = useT();
  useEscape(close);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState<Reason>('new');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    const r = kind === 'urgent'
      ? await send({ type: 'urgent', name: name.trim(), phone: phone.trim() || undefined, note: note.trim() }, tx('urgentAdded'))
      : await send({ type: 'walkIn', name: name.trim(), phone: phone.trim() || undefined, reason, note: note.trim() }, tx('walkInAdded'));
    setBusy(false);
    if (r.ok) close();
  };
  const title = kind === 'urgent' ? tx('urgentTitle') : tx('walkInTitle');
  return (
    <div role="dialog" aria-modal="true" aria-label={title} style={{ position: 'absolute', inset: 0, background: 'rgba(2,10,20,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 16 }} onClick={close}>
      <form className="col rise" style={{ width: '100%', maxWidth: 440, padding: 20, gap: 14, background: 'var(--surface)', border: '1px solid var(--border-2)', borderRadius: 22, borderTop: kind === 'urgent' ? '4px solid var(--coral)' : undefined }} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong className="display" style={{ fontSize: 21 }}>{title}</strong>
          <button type="button" className="icon-btn" aria-label={tx('close')} onClick={close}><Icon name="x" /></button>
        </div>
        {kind === 'urgent' && <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>{tx('urgentHint')}</p>}
        <label className="field"><span>{tx('name')}</span><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} dir="auto" /></label>
        <label className="field"><span>{tx('phone')} <span style={{ fontWeight: 500, color: 'var(--muted)' }}>{tx('phoneHint')}</span></span><input className="input num" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01x xxxx xxxx" /></label>
        {kind === 'walkin' && (
          <div className="field"><span>{tx('visitType')}</span>
            <div className="seg">
              {(['new', 'followup', 'results', 'procedure'] as Reason[]).map((r) => <button type="button" key={r} aria-pressed={reason === r} onClick={() => setReason(r)}>{i.reason(r)}</button>)}
            </div>
          </div>
        )}
        <label className="field"><span>{tx('problem')}</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tx('problemPh')} dir="auto" /></label>
        <button className={`btn btn-lg ${kind === 'urgent' ? 'btn-coral' : 'btn-primary'}`} type="submit" disabled={!name.trim() || busy}>{kind === 'urgent' ? tx('addFront') : tx('addLine')}</button>
      </form>
    </div>
  );
};

const SettingsDrawer = ({ s, close, send, tx, roleSwitch }: { s: ClinicState; close: () => void; send: Send; tx: Tx; roleSwitch?: ReactNode }) => {
  const i = useT();
  useEscape(close);
  const st = s.settings;
  const num = (key: 'lateRuleMin' | 'checkAheadMin' | 'maxPushBacks' | 'bufferMinPerHour', label: string, hint: string, min: number, max: number) => (
    <label className="field">
      <span>{label}</span>
      <div className="row">
        <input type="range" min={min} max={max} value={st[key]} onChange={(e) => void send({ type: 'updateSettings', patch: { [key]: Number(e.target.value) } })} className="grow" style={{ accentColor: 'var(--mint)', minHeight: 44 }} />
        <strong className="num display" style={{ width: 44, textAlign: 'end', fontSize: 20 }}>{st[key]}</strong>
      </div>
      <small style={{ color: 'var(--muted)' }}>{hint}</small>
    </label>
  );
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'rgba(2,10,20,0.6)', zIndex: 50 }} onClick={close}>
      <aside role="dialog" aria-modal="true" aria-label={tx('rulesTitle')} className="col rise" onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', insetInlineEnd: 0, top: 0, bottom: 0, width: 'min(380px, 100%)', background: 'var(--surface)', borderInlineStart: '1px solid var(--border-2)', padding: 20, gap: 18, overflowY: 'auto' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong className="display" style={{ fontSize: 21 }}>{tx('rulesTitle')}</strong>
          <button className="icon-btn" aria-label={tx('close')} onClick={close}><Icon name="x" /></button>
        </div>
        {roleSwitch && <div className="field"><span>{i.t('common.switch')}</span>{roleSwitch}</div>}
        <div className="field">
          <span>{tx('whoChecks')}</span>
          {(['secretary', 'secretary_or_patient'] as const).map((v) => (
            <label key={v} className="row choice" aria-checked={st.checkInBy === v} style={{ cursor: 'pointer', gap: 12 }}>
              <input type="radio" name="checkin" checked={st.checkInBy === v} onChange={() => void send({ type: 'updateSettings', patch: { checkInBy: v } })} style={{ accentColor: 'var(--mint)', width: 20, height: 20 }} />
              <span>
                <strong>{v === 'secretary' ? tx('secOnly') : tx('secOrPat')}</strong>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)' }}>{v === 'secretary' ? tx('secOnlyHint') : tx('secOrPatHint')}</span>
              </span>
            </label>
          ))}
        </div>
        {num('bufferMinPerHour', tx('buffer'), tx('bufferHint'), 0, 30)}
        {num('lateRuleMin', tx('lateRule'), tx('lateRuleHint'), 0, 15)}
        {num('checkAheadMin', tx('check'), tx('checkHint'), 10, 60)}
        {num('maxPushBacks', tx('pushes'), tx('pushesHint'), 0, 3)}
        <label className="row choice" style={{ gap: 12 }} aria-checked={st.learnDurations}>
          <input type="checkbox" checked={st.learnDurations} onChange={(e) => void send({ type: 'updateSettings', patch: { learnDurations: e.target.checked } })} style={{ accentColor: 'var(--mint)', width: 20, height: 20 }} />
          <span><strong>{tx('learn')}</strong><span style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)' }}>{tx('learnHint')}</span></span>
        </label>
      </aside>
    </div>
  );
};
