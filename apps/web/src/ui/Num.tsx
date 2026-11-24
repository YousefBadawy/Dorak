import { AnimatePresence, motion } from 'framer-motion';
import { SPRING } from './motion';

/** A number that rolls to its new value: a clean tick, no blur. */
export const Num = ({ value, className = '' }: { value: number | string; className?: string }) => (
  <span className={`q-num ${className}`}>
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={value} initial={{ y: '60%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-60%', opacity: 0 }} transition={SPRING}>
        {value}
      </motion.span>
    </AnimatePresence>
  </span>
);
