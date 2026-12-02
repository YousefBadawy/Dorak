import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { SHEET, TONE, type Tone } from './motion';

/**
 * iPhones with a Dynamic Island have a top safe area of 59 points or more (notch phones about 47, Android less).
 * There the pill sits on the hardware island, as Live Activities do; everywhere else it stays below the status bar.
 */
const useHardwareIsland = () => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!/iPhone/.test(navigator.userAgent)) return;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;height:var(--sat);visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
    setOn(probe.offsetHeight >= 54);
    probe.remove();
  }, []);
  return on;
};

/** A Live Activity style pill that stays at the top while the patient scrolls; tap to expand. */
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
  const hw = useHardwareIsland();
  return (
    <div className={`q-island-wrap${hw ? ' hw' : ''}`}>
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
