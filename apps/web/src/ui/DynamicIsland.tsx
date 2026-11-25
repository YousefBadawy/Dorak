import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { SHEET, TONE, type Tone } from './motion';

/**
 * A Live Activity style pill that stays at the top while the patient scrolls; tap to expand.
 * It sits below the safe area, so it never overlaps the phone's own notch or island.
 */
export const DynamicIsland = ({ tone, value, position, place, inLine, doctor, filled, pop }: {
  tone: Tone; value: string; position: number; place: string; inLine: string; doctor: string; filled: number;
  /** Change this to open the island by itself for 4 s (e.g. when the patient becomes next). */
  pop?: string | null;
}) => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!pop) return;
    setOpen(true);
    const t = setTimeout(() => setOpen(false), 4000);
    return () => clearTimeout(t);
  }, [pop]);
  const color = tone === 'calm' ? '#FFFFFF' : TONE[tone];
  return (
    <div className="q-island-wrap">
      <motion.button layout transition={SHEET} onClick={() => setOpen(!open)} aria-expanded={open}
        style={{ borderRadius: open ? 36 : 22 }} className={`q-island${open ? ' open' : ''}`}>
        {!open ? (
          <motion.span layout="position" className="q-island-row">
            <span className="q-island-id"><span className="q-d">D</span>{position > 0 && <span className="q-tnum">#{position}</span>}</span>
            <span className="q-tnum" style={{ color }}>{value}</span>
          </motion.span>
        ) : (
          <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12 } }} className="q-island-body">
            <span className="q-island-row q-dim"><span className="q-island-id"><span className="q-d">D</span>{place}</span>{position > 0 && <span className="q-tnum">#{position} {inLine}</span>}</span>
            <span className="q-island-row q-island-big"><b className="q-tnum" style={{ color }}>{value}</b><span className="q-dim">{doctor}</span></span>
            <span className="q-island-bars">{[0, 1, 2, 3].map((n) => <i key={n} style={{ background: n < filled ? color : '#3A3A3C' }} />)}</span>
          </motion.span>
        )}
      </motion.button>
    </div>
  );
};
