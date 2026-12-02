import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, MessageCircle, Plus, Stethoscope } from 'lucide-react';
import { MED_FORMS, type MedReminder, type VitalKind } from '@dorak/core';
import { useT } from '../../lib/i18n';
import type { MedOp } from '../../lib/hooks';
import { SPRING } from '../motion';
import { Num } from '../Num';
import { PillIcon, Ring, Sheet } from '../primitives';

/**
 * Medicines (design DorakApp.jsx, Medicines tab): the week as rings, today's doses by morning, afternoon
 * and evening, one tap to take, and a sheet to add a medicine. Times are the phone's own clock. Every
 * change goes to the server (medicines + dose logs); the phone reschedules its own alerts after each one.
 */
type Dose = { r: MedReminder; time: string; slot: string; state: 'taken' | 'skipped' | 'missed' | 'due' | 'upcoming' };

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minutesOf = (t: string) => { const [h = 0, m = 0] = t.split(':').map(Number); return h * 60 + m; };
const runs = (r: MedReminder, day: string) => r.active && (!r.from || r.from <= day) && (!r.until || r.until >= day);

const dosesOn = (list: MedReminder[], day: string, nowMin: number | null): Dose[] =>
  list.filter((r) => runs(r, day)).flatMap((r) => r.times.map((time) => {
    const slot = `${day}T${time}`;
    const late = nowMin === null ? -1 : nowMin - minutesOf(time);
    const state: Dose['state'] = r.taken.includes(slot) ? 'taken' : (r.skipped ?? []).includes(slot) ? 'skipped'
      : nowMin === null ? 'missed' : late > 90 ? 'missed' : late >= 0 ? 'due' : 'upcoming';
    return { r, time, slot, state };
  })).sort((a, b) => minutesOf(a.time) - minutesOf(b.time));

const PRESETS = ['08:00', '09:00', '14:00', '20:00', '22:00'];

export const MedsTab = ({ me, people, op, onLogVital, fmt, notifyHint }: {
  me: { reminders?: MedReminder[] };
  people: string[];
  op: (o: MedOp, ok?: string) => Promise<{ ok: boolean }>;
  /** A doctor's daily measurement: open the reading form; the dose is marked when the reading is saved. */
  onLogVital: (kind: VitalKind, slot: string, medId: string, forName?: string) => void;
  fmt: (hhmm: string) => string;
  notifyHint: string;
}) => {
  const i = useT();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<MedReminder | null>(null);
  const list = me.reminders ?? [];
  const today = localDay(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const doses = dosesOn(list, today, nowMin);
  const done = doses.filter((d) => d.state === 'taken').length;

  // the last 7 days, today last: share of doses taken
  const week = useMemo(() => Array.from({ length: 7 }, (_, n) => {
    const d = new Date(now); d.setDate(now.getDate() - (6 - n));
    const day = localDay(d);
    const all = dosesOn(list, day, n === 6 ? nowMin : null).filter((x) => n < 6 || x.state !== 'upcoming');
    const label = new Intl.DateTimeFormat(i.lang === 'ar' ? 'ar-EG-u-nu-latn' : i.lang, { weekday: 'narrow' }).format(d);
    return { day, label, value: all.length ? all.filter((x) => x.state === 'taken').length / all.length : 0, today: n === 6 };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [list, today, nowMin, i.lang]);

  const groups: [string, (m: number) => boolean][] = [
    [i.t('md.morning'), (m) => m < 12 * 60],
    [i.t('md.afternoon'), (m) => m >= 12 * 60 && m < 17 * 60],
    [i.t('md.evening'), (m) => m >= 17 * 60],
  ];
  const label = (r: MedReminder) => (r.vital ? i.t(`md.vital.${r.vital}`) : r.name);

  const tap = (d: Dose) => {
    if (d.r.vital && d.state !== 'taken') return onLogVital(d.r.vital, d.slot, d.r.id, d.r.forName);
    void op({ type: 'dose', id: d.r.id, slot: d.slot, status: d.state === 'taken' ? null : 'taken' });
  };

  return (
    <section className="md" aria-labelledby="md-title">
      <div className="md-head">
        <h2 id="md-title">{i.t('md.title')}</h2>
        <motion.button whileTap={{ scale: 0.92 }} transition={SPRING} className="md-add" onClick={() => setAdding(true)} aria-label={i.t('md.add')}><Plus size={20} /></motion.button>
      </div>

      <div className="md-week" role="img" aria-label={i.t('md.weekLabel')}>
        {week.map((d) => (
          <div key={d.day} className={`md-day${d.today ? ' today' : ''}`}>
            <span>{d.label}</span>
            <Ring value={d.value} today={d.today} />
          </div>
        ))}
      </div>
      <div className="md-count">{doses.length ? <>{i.t('md.ofTaken', { total: doses.length }).split('{n}')[0]}<Num value={done} />{i.t('md.ofTaken', { total: doses.length }).split('{n}')[1]}</> : i.t('md.none')}</div>

      {groups.map(([g, inGroup]) => {
        const rows = doses.filter((d) => inGroup(minutesOf(d.time)));
        if (!rows.length) return null;
        return (
          <div key={g}>
            <h3 className="md-group">{g}</h3>
            <div className="md-list">
              {rows.map((d) => {
                const is = d.state === 'taken';
                return (
                  <motion.div layout key={d.r.id + d.slot} className="md-row">
                    <button className="md-row-main" onClick={() => setEditing(d.r)} aria-label={`${i.t('md.edit')}: ${label(d.r)}`}>
                      {d.r.vital ? <span className="pm-pill" style={{ width: 40, height: 40 }} aria-hidden="true"><Stethoscope size={20} /></span> : <PillIcon form={d.r.form} />}
                      <span className="md-row-text">
                        <b className={is || d.state === 'skipped' ? 'done' : ''} dir="auto">{label(d.r)}</b>
                        <small dir="auto"><span className="md-tnum">{fmt(d.time)}</span>{[d.r.forName, d.r.dose, d.r.by ? i.t('md.fromDr', { n: d.r.by }) : ''].filter(Boolean).map((x) => ` · ${x}`).join('')}{d.state === 'missed' ? ` · ${i.t('md.missed')}` : d.state === 'skipped' ? ` · ${i.t('md.skipped')}` : ''}</small>
                      </span>
                    </button>
                    {d.state === 'missed' && (
                      <button className="md-skip" onClick={() => void op({ type: 'dose', id: d.r.id, slot: d.slot, status: 'skipped' })}>{i.t('md.skip')}</button>
                    )}
                    <motion.button whileTap={{ scale: 0.95 }} transition={SPRING} onClick={() => tap(d)} aria-pressed={is} disabled={d.state === 'upcoming'}
                      title={d.state === 'upcoming' ? i.t('md.notYet', { t: fmt(d.time) }) : undefined}
                      aria-label={is ? `${i.t('md.undo')} ${label(d.r)}` : `${d.r.vital ? i.t('md.log') : i.t('md.take')} ${label(d.r)}`} className={`md-take${is ? ' on' : ''}`}>
                      <AnimatePresence mode="wait" initial={false}>
                        {is
                          ? <motion.span key="t" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={SPRING} className="md-take-in"><Check size={16} strokeWidth={3} />{i.t('md.taken')}</motion.span>
                          : <motion.span key="n" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{d.r.vital ? i.t('md.log') : i.t('md.take')}</motion.span>}
                      </AnimatePresence>
                      {is && <motion.span className="md-take-ring" initial={{ scale: 1, opacity: 0.8 }} animate={{ scale: 1.5, opacity: 0 }} transition={{ duration: 0.6 }} />}
                    </motion.button>
                  </motion.div>
                );
              })}
            </div>
          </div>
        );
      })}

      {list.length > 0 && doses.length === 0 && <p className="md-count">{i.t('md.noneToday')}</p>}

      <div className="md-note"><MessageCircle size={20} aria-hidden="true" /><span>{notifyHint}</span></div>

      <MedSheet key={adding ? 'new' : 'closed'} open={adding} people={people} onClose={() => setAdding(false)}
        onSave={async (m) => { const r = await op({ type: 'add', med: m }, i.t('md.saved')); if (r.ok) setAdding(false); }} />
      <MedSheet key={editing?.id ?? 'none'} open={!!editing} people={people} initial={editing ?? undefined} onClose={() => setEditing(null)}
        onSave={async (m) => { if (!editing) return; const r = await op({ type: 'edit', id: editing.id, patch: m }, i.t('md.saved')); if (r.ok) setEditing(null); }}
        onPause={async () => { if (!editing) return; const r = await op({ type: 'edit', id: editing.id, patch: { active: !editing.active } }); if (r.ok) setEditing(null); }}
        onRemove={async () => { if (!editing) return; const r = await op({ type: 'remove', id: editing.id }, i.t('md.removed')); if (r.ok) setEditing(null); }} />
    </section>
  );
};

type MedInput = { name: string; dose: string; form: string; times: string[]; forName?: string; active: boolean };

/** Add a medicine, or edit one (a doctor's plan item: only its times, pause and remove). */
const MedSheet = ({ open, initial, people, onClose, onSave, onPause, onRemove }: {
  open: boolean; initial?: MedReminder; people: string[]; onClose: () => void;
  onSave: (m: MedInput) => Promise<void>; onPause?: () => Promise<void>; onRemove?: () => Promise<void>;
}) => {
  const i = useT();
  const plan = !!initial?.byClinic;
  const [name, setName] = useState(initial?.name ?? '');
  const [dose, setDose] = useState(initial?.dose ?? '');
  const [form, setForm] = useState(initial?.form ?? 'tablet');
  const [who, setWho] = useState(initial?.forName ?? people[0] ?? '');
  const [times, setTimes] = useState<string[]>(initial?.times ?? ['09:00']);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const toggle = (t: string) => setTimes((l) => (l.includes(t) ? l.filter((x) => x !== t) : [...l, t].sort()));
  const all = [...new Set([...PRESETS, ...times])].sort();
  const fmtPreset = (t: string) => { const [h = 0, m = 0] = t.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); return new Intl.DateTimeFormat(i.lang === 'ar' ? 'ar-EG-u-nu-latn' : i.lang, { hour: 'numeric', minute: m ? '2-digit' : undefined }).format(d); };
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } finally { setBusy(false); } };
  return (
    <Sheet open={open} onClose={onClose} title={initial ? (initial.vital ? i.t(`md.vital.${initial.vital}`) : initial.name) : i.t('md.addTitle')} closeLabel={i.t('md.close')}>
      {!plan && (
        <>
          <label htmlFor="md-name" className="md-label">{i.t('md.name')}</label>
          <input id="md-name" className="md-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={i.t('md.namePh')} dir="auto" autoComplete="off" />
          <label htmlFor="md-dose" className="md-label">{i.t('md.dose')}</label>
          <input id="md-dose" className="md-input" value={dose} onChange={(e) => setDose(e.target.value)} placeholder={i.t('md.dosePh')} dir="auto" autoComplete="off" />
          <div className="md-label">{i.t('md.type')}</div>
          <div className="md-forms" role="radiogroup" aria-label={i.t('md.type')}>
            {MED_FORMS.map((f) => (
              <button key={f} role="radio" aria-checked={form === f} onClick={() => setForm(f)} className={form === f ? 'on' : ''}>
                <PillIcon form={f} size={34} />{i.t(`md.form.${f}`)}
              </button>
            ))}
          </div>
          {people.length > 1 && (
            <>
              <div className="md-label">{i.t('md.for')}</div>
              <div className="md-chips" role="radiogroup" aria-label={i.t('md.for')}>
                {people.map((p, n) => <button key={p} role="radio" aria-checked={who === p} onClick={() => setWho(p)} className={who === p ? 'on' : ''} dir="auto">{n === 0 ? i.t('md.me') : p.split(' ')[0]}</button>)}
              </div>
            </>
          )}
        </>
      )}
      {plan && initial?.by && <p className="md-plan">{i.t('md.fromDr', { n: initial.by })}{initial.until ? ` · ${i.t('md.until', { d: initial.until })}` : ''}</p>}
      <div className="md-label">{i.t('md.remind')}</div>
      <div className="md-chips" role="group" aria-label={i.t('md.remind')}>
        {all.map((t) => <button key={t} aria-pressed={times.includes(t)} onClick={() => toggle(t)} className={times.includes(t) ? 'on' : ''}><span className="md-tnum">{fmtPreset(t)}</span></button>)}
      </div>
      <div className="md-custom">
        <input type="time" className="md-input" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label={i.t('md.otherTime')} />
        <button className="md-chip-add" disabled={!/^\d{2}:\d{2}$/.test(custom)} onClick={() => { if (!times.includes(custom)) setTimes([...times, custom].sort()); setCustom(''); }}>{i.t('md.addTime')}</button>
      </div>
      <motion.button whileTap={{ scale: 0.97 }} transition={SPRING} className="md-save" disabled={busy || (!plan && !name.trim()) || !times.length}
        onClick={() => void run(() => onSave(plan ? { name: initial!.name, dose: initial!.dose, form, times, active: initial!.active } : { name: name.trim(), dose: dose.trim(), form, times, forName: who && who !== people[0] ? who : undefined, active: initial?.active ?? true }))}>
        {initial ? i.t('md.saveChanges') : i.t('md.save')}
      </motion.button>
      {initial && onPause && <button className="md-secondary" disabled={busy} onClick={() => void run(onPause)}>{initial.active ? i.t('md.pause') : i.t('md.resume')}</button>}
      {initial && onRemove && <button className="md-secondary danger" disabled={busy} onClick={() => void run(onRemove)}>{i.t('md.remove')}</button>}
    </Sheet>
  );
};
