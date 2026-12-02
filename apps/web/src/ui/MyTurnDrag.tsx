import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, animate, useMotionValue, useTransform } from 'framer-motion';
import { chime, tap } from '../lib/feel';

/* Dorak · things you move with your finger (design MyTurnDrag.jsx; only SlideToCheckIn is used so far, its
   Tailwind classes are the sl-* rules in styles.css).
   Slide to check in: drag your dot into the clinic door when you arrive. `dark` for the black visit card. */

const BLUE = '#0A84FF';
const SANS = { fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, "Noto Sans Arabic", system-ui, sans-serif' };

export function SlideToCheckIn({ hint, doneLabel, done: doneIn = false, onDone, dark = false }: {
  hint: string; doneLabel: string; done?: boolean; onDone?: () => void; dark?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [max, setMax] = useState(260);
  const [done, setDone] = useState(doneIn);
  const x = useMotionValue(0);
  const fill = useTransform(x, (v) => v + 56);
  const fade = useTransform(x, [0, max * 0.5], [1, 0]);
  const open = useTransform(x, [max * 0.6, max], [0, 1]); // the door opens as you arrive
  const doorSkew = useTransform(open, [0, 1], [0, -38]);
  useEffect(() => { const m = () => setMax((track.current?.offsetWidth ?? 316) - 60); m(); window.addEventListener('resize', m); return () => window.removeEventListener('resize', m); }, []);
  useEffect(() => { if (doneIn) { setDone(true); x.set(max); } }, [doneIn, max, x]);
  const end = () => {
    if (x.get() > max * 0.82) { void animate(x, max, { type: 'spring', stiffness: 400, damping: 30 }); setDone(true); chime(); onDone?.(); }
    else void animate(x, 0, { type: 'spring', stiffness: 500, damping: 32 });
  };
  return (
    <div style={SANS} dir="ltr">
      <div ref={track} className={`sl-track${dark ? ' dark' : ''}`}>
        <motion.div className="sl-fill" style={{ width: fill, background: done ? (dark ? '#34C759' : '#000') : 'rgba(10,132,255,.18)' }} />
        <motion.span className="sl-hint" style={{ opacity: fade }}>{hint}</motion.span>
        <AnimatePresence>{done && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="sl-done" role="status">{doneLabel}</motion.span>}</AnimatePresence>
        {/* the clinic door at the end of the track */}
        <div className="sl-door" style={{ perspective: 120 }}>
          <div className="sl-door-glow" />
          <motion.div className="sl-door-leaf" style={{ skewY: doorSkew, originX: 0 }} />
        </div>
        <motion.div drag={done ? false : 'x'} dragConstraints={{ left: 0, right: max }} dragElastic={0.04} dragMomentum={false} onDragEnd={end} onDragStart={tap} style={{ x }}
          className="sl-knob" whileTap={{ scale: 0.94 }} role="button" tabIndex={done ? -1 : 0} aria-label={hint}
          onKeyDown={(e) => { if (!done && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); x.set(max); setDone(true); chime(); onDone?.(); } }}>
          <span className="sl-knob-bg" style={{ background: BLUE }} />
          {!done && <motion.span className="sl-knob-ico" animate={{ x: [0, 4, 0] }} transition={{ duration: 1, repeat: Infinity, repeatDelay: 1.6 }}>→</motion.span>}
          {done && <span className="sl-knob-ico">✓</span>}
        </motion.div>
      </div>
    </div>
  );
}
