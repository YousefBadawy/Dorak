import { motion } from 'framer-motion';
import { SPRING } from './motion';

/** iOS switch. */
export const Toggle = ({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`q-toggle${on ? ' on' : ''}`}>
    <motion.span layout transition={SPRING} className="q-toggle-knob" style={{ insetInlineStart: on ? 22 : 2 }} />
  </button>
);
