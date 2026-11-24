import { useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { ArrowRight, Check } from 'lucide-react';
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

  if (state !== 'idle') {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING} role="status"
        className="q-slide-done" style={{ background: state === 'in' ? TONE.ready : '#000' }}>
        <Check size={20} strokeWidth={3} aria-hidden="true" />{state === 'in' ? inLabel : claimedLabel}
      </motion.div>
    );
  }
  const dir = rtl ? -1 : 1;
  return (
    <div ref={track} className="q-slide">
      <motion.span style={{ opacity: fade }} className="q-slide-label" aria-hidden="true">{label}</motion.span>
      <motion.button drag="x" dragConstraints={rtl ? { left: -max, right: 0 } : { left: 0, right: max }} dragElastic={0.02} dragMomentum={false}
        style={{ x }} aria-label={label} className="q-slide-knob"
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
