import { AnimatePresence, motion } from 'framer-motion';
import { SHEET } from './motion';

/** iOS notification banner that slides down from the top. */
export const Banner = ({ text }: { text: string | null }) => (
  <AnimatePresence>
    {text && (
      <motion.div key={text} role="status" className="q-banner" initial={{ y: -90 }} animate={{ y: 0 }} exit={{ y: -90 }} transition={SHEET}>
        <span className="q-d q-d-banner" aria-hidden="true">D</span>
        <span>{text}</span>
      </motion.div>
    )}
  </AnimatePresence>
);
