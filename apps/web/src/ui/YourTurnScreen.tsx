import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { haptic } from '../lib/haptics';
import { SHEET, SPRING, TONE } from './motion';

/** Full screen "It's your turn": a green check that draws itself, the room in big type, one button. */
export const YourTurnScreen = ({ title, body, room, place, button, onClose }: {
  title: string; body: string; room: string; place: string; button: string; onClose: () => void;
}) => {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    btn.current?.focus();
    haptic('success');
  }, []);
  return (
    <motion.div className="q-turn" role="alertdialog" aria-modal="true" aria-label={title} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="q-turn-check" style={{ background: TONE.ready }} initial={{ scale: 0.5 }} animate={{ scale: [0.5, 1.08, 1] }} transition={{ duration: 0.6, times: [0, 0.7, 1] }}>
        <motion.span className="q-turn-ring" style={{ borderColor: TONE.ready }} animate={{ scale: [1, 1.5], opacity: [0.6, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }} />
        <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
          <motion.path d="M14 27 L23 36 L39 18" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.3, duration: 0.45 }} />
        </svg>
      </motion.div>
      <motion.h2 initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SHEET, delay: 0.35 }}>{title}</motion.h2>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>{body}</motion.p>
      <motion.div className="q-turn-room" dir="auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...SPRING, delay: 0.6 }}>{room}</motion.div>
      <div className="q-sub q-turn-place" dir="auto">
        {place}
        <motion.span className="q-flip" aria-hidden="true" animate={{ x: [0, 4, 0] }} transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}>
          <ArrowRight size={16} />
        </motion.span>
      </div>
      <motion.button ref={btn} whileTap={{ scale: 0.97 }} transition={SPRING} className="q-btn-black q-turn-btn" onClick={onClose}>{button}</motion.button>
    </motion.div>
  );
};
