import { AnimatePresence, motion } from 'framer-motion';
import { SHEET } from './motion';

export type Stage = 'home' | 'drive' | 'wait' | 'room';

const LOOP = { repeat: Infinity, ease: 'easeInOut' } as const;
const GREY = '#D1D1D6';
const LINE = '#C7C7CC';

/** A small medical sign: white tile with a plus in the status colour. */
const Sign = ({ x, y, color }: { x: number; y: number; color: string }) => (
  <g transform={`translate(${x} ${y})`}>
    <rect x="-12" y="-12" width="24" height="24" rx="6" fill="#fff" stroke="#000" strokeWidth="2" />
    <path d="M0 -6 V6 M-6 0 H6" stroke={color} strokeWidth="3" strokeLinecap="round" />
  </g>
);

/** A seated or standing person: head and rounded body. */
const Person = ({ x, y = 0, fill }: { x: number; y?: number; fill: string }) => (
  <g transform={`translate(${x} ${y})`}>
    <circle cx="0" cy="50" r="7" fill={fill} />
    <rect x="-10" y="60" width="20" height="20" rx="8" fill={fill} />
  </g>
);

const Chair = ({ x }: { x: number }) => (
  <path d={`M${x - 14} 82 H${x + 14} M${x - 11} 82 V96 M${x + 11} 82 V96`} stroke={LINE} strokeWidth="4" strokeLinecap="round" />
);

const Clinic = ({ color }: { color: string }) => (
  <g>
    <rect x="240" y="40" width="64" height="56" rx="6" fill="#000" />
    {[252, 268, 284].map((wx) => <rect key={wx} x={wx} y="50" width="8" height="8" rx="2" fill="#fff" opacity=".9" />)}
    <rect x="263" y="70" width="18" height="26" rx="3" fill="#fff" />
    <Sign x={272} y={26} color={color} />
  </g>
);

const Car = ({ color }: { color: string }) => (
  <g>
    <path d="M6 -16 L12 -26 H28 L35 -16 Z" fill="#000" />
    <rect x="0" y="-17" width="42" height="13" rx="5" fill="#000" />
    <path d="M15 -23 H26 L29 -17 H13 Z" fill="#fff" opacity=".85" />
    <circle cx="40" cy="-11" r="2" fill={color} />
    <circle cx="10" cy="-3" r="5" fill="#fff" stroke="#000" strokeWidth="3" />
    <circle cx="32" cy="-3" r="5" fill="#fff" stroke="#000" strokeWidth="3" />
  </g>
);

/** At home: the car waits by the house, the clinic is down the road. */
const Home = ({ color }: { color: string }) => (
  <>
    <path d="M14 96 V66 L36 50 L58 66 V96" fill="none" stroke="#000" strokeWidth="2.5" strokeLinejoin="round" />
    <rect x="30" y="76" width="12" height="20" rx="2" fill="#000" />
    <motion.rect x="44" y="64" width="8" height="8" rx="2" fill={color} animate={{ opacity: [0.3, 1, 0.3] }} transition={{ ...LOOP, duration: 2.4 }} />
    <path d="M0 104 H320" stroke={GREY} strokeWidth="2" strokeDasharray="8 8" />
    <g transform="translate(76 96)"><Car color={color} /></g>
    <Clinic color={color} />
  </>
);

/** On the way: the car drives along a moving road towards the clinic. */
const Drive = ({ color }: { color: string }) => (
  <>
    <path d="M14 96 V66 L36 50 L58 66 V96" fill="none" stroke={LINE} strokeWidth="2.5" strokeLinejoin="round" />
    <motion.path d="M0 104 H320" stroke={GREY} strokeWidth="2" strokeDasharray="8 8" animate={{ strokeDashoffset: [0, -32] }}
      transition={{ repeat: Infinity, ease: 'linear', duration: 0.8 }} />
    <Clinic color={color} />
    <motion.g animate={{ x: [66, 190], y: [96, 95, 96] }} transition={{ x: { ...LOOP, duration: 3.4, repeatDelay: 0.5 }, y: { repeat: Infinity, duration: 0.35 } }}>
      <Car color={color} />
      <motion.path d="M-14 -12 H-4 M-18 -6 H-6" stroke={LINE} strokeWidth="2" strokeLinecap="round"
        animate={{ opacity: [0, 1, 0] }} transition={{ repeat: Infinity, duration: 0.7 }} />
    </motion.g>
  </>
);

/** The waiting room: you sit, the patient by the door is called in, the wall clock turns. */
const Wait = ({ color, ahead }: { color: string; ahead: number }) => {
  const seats = [56, 106, 156, 206];
  const others = Math.min(ahead, 3); // people shown between you and the door
  const you = seats[3 - others] ?? 56;
  return (
    <>
      <path d="M0 96 H320" stroke="#E8E8E8" strokeWidth="2" />
      <circle cx="24" cy="36" r="13" fill="#fff" stroke="#000" strokeWidth="2" />
      <motion.path d="M24 36 V27" stroke="#000" strokeWidth="2" strokeLinecap="round" style={{ originX: '24px', originY: '36px' }}
        animate={{ rotate: 360 }} transition={{ repeat: Infinity, ease: 'linear', duration: 6 }} />
      <path d="M24 36 H30" stroke="#000" strokeWidth="2" strokeLinecap="round" />
      {seats.map((x) => <Chair key={x} x={x} />)}
      <rect x="262" y="30" width="40" height="66" rx="3" fill="#fff" stroke="#000" strokeWidth="2.5" />
      <circle cx="294" cy="64" r="2.5" fill="#000" />
      <motion.circle cx="282" cy="20" r="5" fill={color} animate={{ opacity: [0.25, 1, 0.25] }} transition={{ ...LOOP, duration: 4 }} />
      {seats.slice(4 - others, 3).map((x) => <Person key={x} x={x} fill={GREY} />)}
      {others > 0 && (
        // the one nearest the door gets up, walks in, and the next patient takes the seat
        <motion.g animate={{ x: [0, 0, 70, 70, 0], opacity: [1, 1, 0, 0, 1] }} transition={{ repeat: Infinity, duration: 4, times: [0, 0.3, 0.6, 0.8, 1] }}>
          <Person x={206} fill={GREY} />
        </motion.g>
      )}
      <motion.g animate={{ y: [0, -1.5, 0] }} transition={{ ...LOOP, duration: 2.6 }}>
        <Person x={you} fill="#000" />
      </motion.g>
    </>
  );
};

/** With the doctor: you sit at the desk, the doctor nods, the monitor traces a heartbeat. */
const Room = ({ color }: { color: string }) => (
  <>
    <path d="M0 96 H320" stroke="#E8E8E8" strokeWidth="2" />
    <rect x="20" y="30" width="36" height="66" rx="3" fill="none" stroke={LINE} strokeWidth="2.5" />
    <Chair x={104} />
    <Person x={104} fill="#000" />
    <rect x="140" y="72" width="110" height="7" rx="3" fill="#000" />
    <path d="M150 79 V96 M240 79 V96" stroke="#000" strokeWidth="3" strokeLinecap="round" />
    <motion.g animate={{ rotate: [0, -6, 0, 0] }} transition={{ repeat: Infinity, duration: 3, times: [0, 0.15, 0.3, 1] }} style={{ originX: '172px', originY: '64px' }}>
      <circle cx="172" cy="44" r="8" fill="#000" />
    </motion.g>
    <rect x="160" y="54" width="24" height="18" rx="8" fill="#fff" stroke="#000" strokeWidth="2.5" />
    <path d="M172 58 V66 M168 62 H176" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
    <rect x="200" y="40" width="44" height="30" rx="4" fill="#fff" stroke="#000" strokeWidth="2.5" />
    <motion.path d="M205 56 H214 L218 47 L223 63 L227 54 H239" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
      animate={{ pathLength: [0, 1, 1], opacity: [1, 1, 0] }} transition={{ repeat: Infinity, duration: 1.6, times: [0, 0.6, 1] }} />
    <Sign x={286} y={50} color={color} />
  </>
);

/**
 * A quiet line drawing of where you are in the visit: at home, on the way, in the waiting room,
 * then with the doctor. Black on white with the status colour; mirrored in Arabic (no text inside).
 */
export const StageScene = ({ stage, color, ahead, caption }: { stage: Stage; color: string; ahead: number; caption: string }) => (
  <figure className="q-scene">
    <div className="q-scene-art">
      <AnimatePresence mode="wait" initial={false}>
        <motion.svg key={stage} viewBox="0 0 320 110" className="q-flip" aria-hidden="true"
          initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={SHEET}>
          {stage === 'home' ? <Home color={color} /> : stage === 'drive' ? <Drive color={color} /> : stage === 'wait' ? <Wait color={color} ahead={ahead} /> : <Room color={color} />}
        </motion.svg>
      </AnimatePresence>
    </div>
    <figcaption aria-live="polite">{caption}</figcaption>
  </figure>
);
