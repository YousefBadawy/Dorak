import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Star } from 'lucide-react';
import type { BookingPreview, PreviewSlot } from '@dorak/core';
import { useT } from '../lib/i18n';

/**
 * Doctor card that answers the only question a patient has: "if I book now, when am I seen?"
 * A live strip of the doctor's next 90 minutes: the visit in progress fills up, the people in line are
 * blocks sized by their expected length (lengths only: no names, no reasons), and YOUR block slides into
 * the slot you pick. "Seen at" is the queue's own estimate (engine waitFor, buffer included).
 */
const SPRING = { type: 'spring', stiffness: 420, damping: 34 } as const;
const WINDOW = 90; // minutes shown on the strip
const MIN = 60_000;

const Roll = ({ value }: { value: string | number }) => (
  <span className="dcl-roll">
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={value} initial={{ y: '70%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-70%', opacity: 0 }} transition={SPRING}>{value}</motion.span>
    </AnimatePresence>
  </span>
);

/** A translated sentence with one part in bold, e.g. "{n} min wait" with the number bold. */
const Bold = ({ text, value }: { text: string; value: ReactNode }) => {
  const [a, b] = text.split('{n}');
  return <>{a}<b className="dcl-tnum">{value}</b>{b}</>;
};

type Slot = { id: string; label: string; slot: PreviewSlot };

export const DoctorCardLive = ({ initials, photo, name, specialty, area, rating, reviews, fee, status, preview, at, dayText, tz, onBook, onOpen }: {
  initials: string; photo?: string; name: string; specialty: string; area: string; rating: number; reviews: number; fee: number;
  /** The doctor right now: in (green dot), late (orange), or not arrived (no dot). */
  status: 'in' | 'late' | 'not_arrived' | 'done' | null;
  /** From the API: the first open day's ranges and line, lengths only. Null when nothing is open soon. */
  preview: BookingPreview | null;
  /** When the preview was computed (ms); the strip counts from here. */
  at: number;
  /** "Tomorrow" etc. when the preview isn't for today. */
  dayText: string | null;
  tz: string;
  /** Leave out where the screen already has its own book button (Home). */
  onBook?: (rangeId: string | null) => void;
  onOpen: () => void;
}) => {
  const i = useT();
  // every card on the doctor list re-renders on this clock: 15 s keeps the bars current without lag
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setTick(Date.now()), 15_000); return () => clearInterval(id); }, []);

  const open = (preview?.slots ?? []).filter((s) => !s.full && s.seenAt !== null);
  const first = [...open].sort((a, b) => (a.seenAt ?? 0) - (b.seenAt ?? 0))[0];
  const slots: Slot[] = useMemo(() => (first ? [{ id: 'next', label: i.t('dc.nextFree'), slot: first }] : [])
    .concat(open.map((s) => ({ id: s.rangeId, label: i.range(s, tz), slot: s }))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [preview, i.lang, tz]);
  const [pick, setPick] = useState('next');
  const chosen = slots.find((s) => s.id === pick) ?? slots[0];

  const rating5 = rating > 0 ? rating : null;
  const reviewsText = reviews >= 1000 ? `${(reviews / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(reviews);
  const clock = (m: number) => i.clock(at + m * MIN, tz);
  const short = (m: number) => clock(m).replace(/\s?(AM|PM|ص|م)$/i, '');
  const room = preview?.room ?? '';

  if (!preview || !chosen) {
    return (
      <section className="dcl">
        <Identity initials={initials} photo={photo} name={name} sub={<>{specialty} · {area}</>} status={status} onOpen={onOpen} />
        <p className="dcl-empty">{i.t('dc.none')}</p>
        <div className="dcl-act">
          <motion.button whileTap={{ scale: 0.97 }} transition={SPRING} className="dcl-book" onClick={onOpen}>
            <span>{i.t('dc.open')}</span><ArrowRight size={16} className="q-flip" aria-hidden="true" />
          </motion.button>
        </div>
      </section>
    );
  }

  // the doctor's timeline, in minutes from `at`
  const cur = preview.current;
  const curLeft = cur ? Math.max(2, cur.lengthMin - cur.startedMin) : 0; // the queue never counts less than 2 min left
  const blocks: { kind: 'current' | 'wait'; start: number; end: number }[] = [];
  if (cur) blocks.push({ kind: 'current', start: -cur.startedMin, end: curLeft });
  let t = preview.startDelayMin + curLeft;
  for (const len of chosen.slot.ahead) { blocks.push({ kind: 'wait', start: t, end: t + len }); t += len; }
  const youStart = Math.max(0, Math.round(((chosen.slot.seenAt ?? at) - at) / MIN));
  const windowStart = -10;
  const windowEnd = Math.max(WINDOW, youStart + preview.visitMin + 10);
  const total = windowEnd - windowStart;
  const pct = (m: number) => `${((m - windowStart) / total) * 100}%`;
  const span = (a: number, b: number) => `calc(${((b - a) / total) * 100}% - 3px)`;
  const nowMin = Math.min((tick - at) / MIN, windowEnd);
  const curProgress = cur ? Math.min(1, (cur.startedMin + Math.max(0, (tick - at) / MIN)) / Math.max(1, cur.lengthMin)) : 0;
  const ticks: number[] = [];
  const step = [20, 30, 60, 120, 180, 360].find((s) => windowEnd / s <= 6) ?? 720; // about six labels, however long the wait
  for (let m = 0; m <= windowEnd - 8; m += step) ticks.push(m);
  const inLine = chosen.slot.ahead.length;
  // a range that hasn't started: say when it opens, never hours of "wait" counted toward it
  const opens = chosen.slot.start > at ? i.clock(chosen.slot.start, tz) : null;
  const waitText = opens ? i.t('dc.opens', { t: opens }) : i.t('dc.wait').replace('{n}', String(youStart));

  return (
    <section className="dcl">
      <Identity initials={initials} photo={photo} name={name} status={status} onOpen={onOpen}
        sub={<>{specialty} · {area}{rating5 !== null && <> · <span className="dcl-rate"><Star size={14} className="dcl-star" aria-hidden="true" /><b>{rating5}</b>{reviews > 0 && <span className="dcl-faint">({reviewsText})</span>}</span></>}</>} />

      {/* the answer */}
      <div className="dcl-cap">{chosen.id === 'next' ? i.t('dc.seenNow') : i.t('dc.seenIn', { range: chosen.label })}</div>
      <div className="dcl-answer">
        <div>
          <div className="dcl-big">{dayText && <span className="dcl-day">{dayText} </span>}<Roll value={clock(youStart)} /></div>
        </div>
        <div className="dcl-side">
          <div>{opens ? <Bold text={i.t('dc.opens', { t: '{n}' })} value={opens} /> : <Bold text={i.t('dc.wait')} value={<Roll value={youStart} />} />}</div>
          <div><Bold text={i.t('dc.line', { m: preview.visitMin })} value={inLine} /></div>
        </div>
      </div>

      {/* live strip of the doctor's next hour and a half (only once the evening has started) */}
      {!opens && <><div className="dcl-strip" role="img" aria-label={`${i.t('dc.schedule')}: ${waitText}`}>
        {ticks.map((m) => (
          <div key={m} className="dcl-tick" style={{ insetInlineStart: pct(m) }}>
            <i />
            <span className="dcl-tnum">{m === 0 ? '' : short(m)}</span>
          </div>
        ))}
        <div className="dcl-lane">
          {blocks.map((b, n) => (
            <motion.div key={`${b.kind}-${n}`} layout transition={SPRING} className={`dcl-block${b.kind === 'current' ? ' dcl-cur' : ''}`}
              style={{ insetInlineStart: pct(Math.max(windowStart, b.start)), width: span(Math.max(windowStart, b.start), b.end) }}>
              {b.kind === 'current'
                ? <span className="dcl-fill" style={{ width: `${curProgress * 100}%` }} />
                : <span className="dcl-len dcl-tnum">{i.t('dc.mins', { n: Math.round(b.end - b.start) })}</span>}
            </motion.div>
          ))}
          <motion.div layout transition={SPRING} className="dcl-you" style={{ insetInlineStart: pct(youStart), width: span(youStart, youStart + preview.visitMin) }}>
            <span>{i.t('dc.you')}</span>
          </motion.div>
        </div>
        <div className="dcl-needle" style={{ insetInlineStart: pct(Math.max(0, nowMin)) }}>
          <i />
          <span>{i.t('dc.now')}</span>
        </div>
      </div>

      <div className="dcl-legend">
        <span><i className="dcl-sw dcl-sw-cur" />{i.t('dc.inRoom')}</span>
        <span><i className="dcl-sw dcl-sw-wait" />{i.t('dc.waiting')}</span>
        <span><i className="dcl-sw dcl-sw-you" />{i.t('dc.you')}</span>
      </div></>}

      {/* choose when */}
      <div className="dcl-slots" role="radiogroup" aria-label={i.t('dc.when')}>
        {slots.map((s) => (
          <button key={s.id} role="radio" aria-checked={chosen.id === s.id} onClick={() => setPick(s.id)} className="dcl-slot">
            {chosen.id === s.id ? <motion.span layoutId={`slot-${name}`} transition={SPRING} className="dcl-slot-on" /> : <span className="dcl-slot-off" />}
            <span className="dcl-slot-text" dir="auto">{s.label}</span>
          </button>
        ))}
      </div>

      {/* action */}
      {onBook && <div className="dcl-act">
        <motion.button whileTap={{ scale: 0.97 }} transition={SPRING} className="dcl-book" onClick={() => onBook(chosen.slot.rangeId)}>
          <span>{i.t('dc.book', { room })}</span>
          <span className="dcl-fee"><span className="dcl-tnum">{fee} {i.t('common.egp')}</span><ArrowRight size={16} className="q-flip" aria-hidden="true" /></span>
        </motion.button>
      </div>}
    </section>
  );
};

const Identity = ({ initials, photo, name, sub, status, onOpen }: {
  initials: string; photo?: string; name: string; sub: ReactNode; status: 'in' | 'late' | 'not_arrived' | 'done' | null; onOpen: () => void;
}) => (
  <button className="dcl-id" onClick={onOpen}>
    <span className="dcl-avatar">
      {photo ? <img src={photo} alt="" loading="lazy" /> : initials}
      {(status === 'in' || status === 'late') && <span className={`dcl-dot${status === 'late' ? ' late' : ''}`} />}
    </span>
    <span className="dcl-who">
      <span className="dcl-name" dir="auto">{name}</span>
      <span className="dcl-sub" dir="auto">{sub}</span>
    </span>
  </button>
);

