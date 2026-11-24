import { motion } from 'framer-motion';
import { SHEET } from './motion';

/** Uber-style trip progress: done steps black, the current one in the status colour with moving stripes. */
export const TripProgress = ({ steps, step, color }: { steps: string[]; step: number; color: string }) => (
  <ol className="q-trip" aria-label={steps.join(', ')}>
    {steps.map((s, i) => (
      <li key={s} aria-current={i === step ? 'step' : undefined}>
        <span className="q-trip-track">
          <motion.span className={`q-trip-fill${i === step ? ' q-stripe' : ''}`} initial={false} transition={SHEET}
            animate={{ width: i < step ? '100%' : i === step ? '55%' : '0%', backgroundColor: i === step ? color : '#000000' }} />
        </span>
        <span className={i === step ? 'q-trip-on' : 'q-trip-off'}>{s}</span>
      </li>
    ))}
  </ol>
);
