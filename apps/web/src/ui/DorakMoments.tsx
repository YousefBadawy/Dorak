import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useMotionValue, useTransform, useReducedMotion, type PanInfo } from 'framer-motion';
import { printSound, tearSound, tick, chime, yourTurn } from '../lib/feel';
import { useT } from '../lib/i18n';
import DorakLogo from './DorakLogo';

/* Dorak · two moments from a real Egyptian clinic (design DorakMoments.jsx; its Tailwind classes are the mo-* rules in styles.css).
   <QueueTicket>      after booking: a paper ticket prints out of the machine; pull it down to tear it off.
   <NowServingBoard>  the clinic's split-flap board: digits flip, it chimes, and turns blue on your number.
   `room` is the clinic's own room label ("Room 2"), shown as it is. */

const BLUE = '#0A84FF';
const SANS = { fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, "Noto Sans Arabic", system-ui, sans-serif' };
const pad = (n: number) => String(n).padStart(2, '0');
// a torn edge: teeth along the bottom (stub) or the top (ticket)
const zig = (edge: 'top' | 'bottom', n = 18, d = 5) => {
  const pts = Array.from({ length: n * 2 + 1 }, (_, i) => `${(i / (n * 2)) * 100}% ${edge === 'bottom' ? (i % 2 ? `calc(100% - ${d}px)` : '100%') : (i % 2 ? `${d}px` : '0')}`);
  return edge === 'bottom' ? `polygon(0 0, 100% 0, ${pts.reverse().join(', ')})` : `polygon(${pts.join(', ')}, 100% 100%, 0 100%)`;
};

// =====================================================================================================
// QUEUE TICKET
// =====================================================================================================
const STEPS = 16, EVERY = 0.085; // the paper comes out in small jerks, like a thermal printer
export function QueueTicket({ number, doctor, spec, when, room, onTorn }: { number: number; doctor: string; spec: string; when: string; room: string; onTorn?: () => void }) {
  const i = useT();
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<'printing' | 'ready' | 'torn'>(reduce ? 'ready' : 'printing');
  const [shown, setShown] = useState(reduce ? number : 0);
  const y = useMotionValue(0);
  const tilt = useTransform(y, [0, 90], [0, -4]);
  const perf = useTransform(y, [0, 70], [0.6, 1]); // the perforation darkens as you pull

  useEffect(() => {
    if (reduce) return undefined;
    printSound(STEPS, EVERY);
    const t = setTimeout(() => setPhase('ready'), STEPS * EVERY * 1000 + 80);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // once printed, the number counts up to yours (it arrives with the live evening, maybe a moment later)
    if (phase === 'printing' || shown >= number) return undefined;
    if (reduce) { setShown(number); return undefined; }
    const t = setTimeout(() => { setShown((s) => s + 1); tick(); }, 120);
    return () => clearTimeout(t);
  }, [phase, shown, number, reduce]);

  const tear = (_: unknown, info: PanInfo) => {
    if (phase !== 'ready' || info.offset.y < 60) return;
    tearSound(); setPhase('torn');
    setTimeout(() => onTorn?.(), 650);
  };

  return (
    <div className="mo-tk" style={SANS} dir="ltr">
      {/* the machine */}
      <div className="mo-tk-machine">
        <span className="mo-tk-label">{i.t('mo.take')}</span>
        <span className="mo-led">
          {phase === 'printing' && <motion.span style={{ background: BLUE }} animate={{ scale: [1, 2.4], opacity: [0.7, 0] }} transition={{ duration: 0.7, repeat: Infinity }} />}
          <span style={{ background: phase === 'printing' ? BLUE : '#34C759' }} />
        </span>
      </div>
      <div className="mo-tk-slot"><div /></div>
      {/* the paper: hidden until it comes out of the slot */}
      <div className="mo-tk-paper">
        <motion.div initial={reduce ? false : { clipPath: 'inset(0px 0px 100% 0px)' }} animate={{ clipPath: 'inset(0px 0px 0% 0px)' }} transition={{ duration: STEPS * EVERY, ease: (t: number) => Math.ceil(t * STEPS) / STEPS }} style={{ paddingBottom: 24 }}>
          {/* the stub stays in the machine when you tear */}
          <div className="mo-tk-stub" style={{ clipPath: phase === 'torn' ? zig('bottom') : undefined }} />
          <AnimatePresence>
            {phase !== 'torn' ? (
              <motion.div key="ticket" drag={phase === 'ready' ? 'y' : false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.55 }} onDragEnd={tear} style={{ y, rotate: tilt, transformOrigin: '50% 0%' }}
                exit={{ y: 460, rotate: -9, opacity: 0, transition: { duration: 0.6, ease: [0.5, 0, 0.75, 0] } }}
                className={`mo-tk-ticket${phase === 'ready' ? ' ready' : ''}`}>
                <motion.div className="mo-tk-perf" style={{ opacity: perf }} />
                <div className="mo-tk-head"><DorakLogo still width={76} /><span className="mo-muted" dir="auto">{when}</span></div>
                <div className="mo-tk-k">{i.t('mo.yourNumber')}</div>
                <div className="mo-tk-num" aria-live="polite">{pad(shown)}</div>
                <div className="mo-tk-doc"><div style={{ fontWeight: 600 }} dir="auto">{doctor}</div><div className="mo-muted" dir="auto">{spec} · {room}</div></div>
                {/* a barcode, printed like everything else on the ticket */}
                <div className="mo-tk-bar" aria-hidden="true">{Array.from({ length: 38 }, (_, k) => <span key={k} style={{ width: [1, 2, 1, 3, 1, 1, 2][(k * 5 + number) % 7] }} />)}</div>
                <AnimatePresence>{phase === 'ready' && shown >= number && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, y: [0, 4, 0] }} exit={{ opacity: 0 }} transition={{ opacity: { duration: 0.3 }, y: { duration: 1.2, repeat: Infinity, ease: 'easeInOut' } }} className="mo-tk-pull">{i.t('mo.pull')}</motion.div>
                )}</AnimatePresence>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}

// =====================================================================================================
// NOW SERVING · a split-flap board. Each digit is two halves; on change the old top half falls
// forward and the new bottom half lands, like the boards in clinics and stations.
// =====================================================================================================
const H = 72, W = 52;
function Half({ ch, part }: { ch: string; part: 'top' | 'bottom' }) {
  const top = part === 'top';
  return (
    <div className="mo-half" style={{ height: H / 2, top: top ? 0 : H / 2, borderRadius: top ? '9px 9px 0 0' : '0 0 9px 9px' }}>
      <div style={{ height: H, lineHeight: `${H}px`, marginTop: top ? 0 : -H / 2 }}>{ch}</div>
    </div>
  );
}
function Flap({ ch }: { ch: string }) {
  const reduce = useReducedMotion();
  const prevRef = useRef(ch); const first = useRef(true);
  const prev = prevRef.current;
  useEffect(() => { prevRef.current = ch; first.current = false; }, [ch]);
  const still = first.current || reduce || prev === ch;
  return (
    <div style={{ position: 'relative', width: W, height: H, perspective: 320 }}>
      <Half ch={ch} part="top" />
      <Half ch={still ? ch : prev} part="bottom" />
      {!still && (<>
        <motion.div key={`t${ch}`} className="mo-fill" style={{ transformOrigin: `50% ${H / 2}px`, backfaceVisibility: 'hidden' }} initial={{ rotateX: 0 }} animate={{ rotateX: -90 }} transition={{ duration: 0.13, ease: 'easeIn' }}><Half ch={prev} part="top" /></motion.div>
        <motion.div key={`b${ch}`} className="mo-fill" style={{ transformOrigin: `50% ${H / 2}px`, backfaceVisibility: 'hidden' }} initial={{ rotateX: 90 }} animate={{ rotateX: [90, 0, 12, 0] }} transition={{ duration: 0.3, delay: 0.13, times: [0, 0.55, 0.78, 1], ease: 'easeOut' }}><Half ch={ch} part="bottom" /></motion.div>
      </>)}
      <div className="mo-flap-line" style={{ top: H / 2 - 1 }} />
    </div>
  );
}

/**
 * `serving`: the number with the doctor (null: nobody yet). `you`: the patient's own number; leave it out on the
 * waiting-room display. `ahead`: people ahead from the live line (the numbers aren't always in order, so this
 * beats `you - serving`, which is the fallback).
 */
export function NowServingBoard({ serving, you, room, ahead: aheadIn }: { serving: number | null; you?: number; room: string; ahead?: number }) {
  const i = useT();
  const mine = you !== undefined && serving === you;
  const ahead = aheadIn ?? (you !== undefined && serving !== null ? Math.max(0, you - serving) : 0);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } if (serving !== null) (mine ? yourTurn : chime)(); }, [serving]); // eslint-disable-line react-hooks/exhaustive-deps
  const line = you === undefined ? null : mine ? i.t('mo.goIn', { room }) : ahead === 0 ? i.t('mo.first') : ahead === 1 ? i.t('mo.next') : i.t('mo.ahead', { n: ahead });
  return (
    <motion.div initial={false} animate={{ backgroundColor: mine ? BLUE : '#000000' }} transition={{ duration: 0.5 }} className="mo-board" style={SANS} role="status" aria-live="polite">
      <div className="mo-board-top">
        <span className="mo-row8">
          {/* the bell swings when a number is called */}
          <motion.svg key={serving ?? 'none'} viewBox="0 0 16 16" width="16" height="16" initial={false} animate={first.current ? undefined : { rotate: [0, -22, 18, -12, 8, 0] }} transition={{ duration: 0.8 }} style={{ originY: 0.1 }} aria-hidden="true"><path d="M8 1.5a4.5 4.5 0 0 0-4.5 4.5v3L2 11.5h12L12.5 9V6A4.5 4.5 0 0 0 8 1.5zM6.2 13a1.8 1.8 0 0 0 3.6 0z" fill="currentColor" /></motion.svg>
          {mine ? i.t('mo.yourTurn') : i.t('mo.serving')}
        </span>
        <span dir="auto">{room}</span>
      </div>
      <div className="mo-board-mid" dir="ltr">
        <div className="mo-flaps" aria-label={serving === null ? '' : String(serving)}>{(serving === null ? '--' : pad(serving)).split('').map((d, k) => <Flap key={k} ch={d} />)}</div>
        {you !== undefined && <div style={{ textAlign: 'end' }}><div className="mo-board-k">{i.t('mo.yourNumber')}</div><div className="mo-board-you">{pad(you)}</div></div>}
      </div>
      {line && (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={mine ? 'go' : ahead} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }} className="mo-board-line">{line}</motion.div>
        </AnimatePresence>
      )}
    </motion.div>
  );
}
