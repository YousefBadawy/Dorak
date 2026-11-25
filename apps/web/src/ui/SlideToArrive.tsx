import { useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { haptic } from '../lib/haptics';
import { SPRING, TONE } from './motion';

/**
 * Slide to say "I'm here". `state` comes from the entry: 'claimed' waits for the secretary,
 * 'in' means the desk confirmed. Enter or Space on the knob does the same for keyboard users.
 */
export const SlideToArrive = ({ label, claimedLabel, inLabel, state, onDone, rtl }: {
  label: string; claimedLabel: string; inLabel: string; state: 'idle' | 'claimed' | 'in'; onDone: () => void; rtl: boolean;
}) => {
  const track = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const [max, setMax] = useState(280);
  useEffect(() => { if (track.current) setMax(track.current.offsetWidth - 60); }, []);
  const fade = useTransform(x, (v) => 1 - Math.min(1, Math.abs(v) / (max * 0.5)));

  if (state === 'claimed') {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING} role="status" className="q-slide-done q-slide-wait">
        <span className="q-shimmer" aria-hidden="true" />{claimedLabel}
      </motion.div>
    );
  }
  if (state === 'in') {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING} role="status"
        className="q-slide-done" style={{ background: TONE.ready }}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <motion.path d="M5 12.5 L10 17.5 L19 7" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45 }} />
        </svg>
        {inLabel}
      </motion.div>
    );
  }
  const dir = rtl ? -1 : 1;
  return (
    <div ref={track} className="q-slide">
      <motion.span style={{ opacity: fade }} className="q-slide-label" aria-hidden="true">{label}</motion.span>
      <motion.button drag="x" dragConstraints={rtl ? { left: -max, right: 0 } : { left: 0, right: max }} dragElastic={0.02} dragMomentum={false}
        style={{ x }} aria-label={label} className="q-slide-knob" onDragStart={() => haptic('light')}
        onDragEnd={() => {
          if (Math.abs(x.get()) > max * 0.85) {
            void animate(x, dir * max, SPRING);
            setTimeout(onDone, 160);
          } else void animate(x, 0, SPRING);
        }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDone(); } }}>
        <ArrowRight size={20} strokeWidth={2.5} className="q-flip" aria-hidden="true" />
      </motion.button>
    </div>
  );
};
