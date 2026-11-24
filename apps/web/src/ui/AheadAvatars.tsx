import { AnimatePresence, motion } from 'framer-motion';
import { SPRING } from './motion';

/** The numbers ahead of you, overlapping like avatars, ending with you. Shows at most four, then "+n". */
export const AheadAvatars = ({ label, tokens, you }: { label: string; tokens: number[]; you: string }) => {
  const shown = tokens.slice(0, 4);
  const more = tokens.length - shown.length;
  return (
    <div className="q-ahead">
      <span className="q-sub">{label}</span>
      <span className="q-ahead-row">
        <AnimatePresence initial={false} mode="popLayout">
          {shown.map((t) => (
            <motion.span key={t} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}
              transition={SPRING} className="q-av q-tnum">{t}</motion.span>
          ))}
          {more > 0 && <motion.span key="more" layout transition={SPRING} className="q-av q-tnum">+{more}</motion.span>}
          <motion.span key="you" layout transition={SPRING} className="q-av q-av-you">{you}</motion.span>
        </AnimatePresence>
      </span>
    </div>
  );
};
