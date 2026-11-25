import { AnimatePresence, motion } from 'framer-motion';
import { SHEET } from './motion';

const LAND = '#EEF0F3', BLOCK = '#F8F8F9', ORANGE = '#FF9500', BLUE = '#0A84FF';
const WAIT = { x: 92, y: 118 }; // "you are here" in the waiting area
const DOOR = { x: 340, y: 88 }; // inside the doctor's room, clear of its label

/**
 * Indoors: a quiet top-down plan in the map colours. Waiting area, reception, corridor and the doctor's
 * room in black. Each time a patient is called a small black dot walks from the waiting area into the
 * room, so the line visibly moves. Next: the room gets a breathing orange outline. Inside: you are in the room.
 * Not mirrored in Arabic (it's a plan, like the map).
 */
export const FloorCard = ({ room, called, mode, label }: { room: string; called: number | null; mode: 'room' | 'next' | 'inside'; label: string }) => {
  const you = mode === 'inside' ? DOOR : WAIT;
  return (
    <motion.div className="q-floor" layout transition={SHEET} role="img" aria-label={label}>
      <svg viewBox="0 0 390 200" preserveAspectRatio="xMidYMid meet" aria-hidden="true" style={{ direction: 'ltr' }}>
        <rect width="390" height="200" fill={LAND} />
        {/* waiting area with rows of seats */}
        <rect x="24" y="72" width="170" height="104" rx="10" fill={BLOCK} />
        {[0, 1, 2].map((r) => [0, 1, 2, 3, 4, 5].map((c) => (
          <rect key={`${r}-${c}`} x={40 + c * 24} y={94 + r * 26} width="14" height="10" rx="3" fill="#E5E5EA" />
        )))}
        {/* reception */}
        <rect x="24" y="20" width="96" height="36" rx="8" fill={BLOCK} />
        <rect x="36" y="32" width="72" height="8" rx="4" fill="#D1D1D6" />
        {/* corridor */}
        <rect x="200" y="20" width="22" height="160" rx="4" fill="#FFFFFF" />
        <rect x="140" y="62" width="82" height="16" rx="4" fill="#FFFFFF" />
        {/* rooms; the doctor's in black */}
        <rect x="236" y="120" width="130" height="56" rx="8" fill={BLOCK} />
        <motion.rect x="236" y="24" width="130" height="80" rx="8" fill="#000" />
        {mode === 'next' && (
          <motion.rect x="233" y="21" width="136" height="86" rx="10" fill="none" stroke={ORANGE} strokeWidth="2"
            animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }} />
        )}
        <text x="290" y="58" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff" fontFamily="-apple-system, Inter, sans-serif">{room}</text>
        {/* one patient walks in each time the line moves */}
        <AnimatePresence>
          {called !== null && mode !== 'inside' && (
            <motion.circle key={called} r="6" fill="#000" initial={{ cx: WAIT.x + 50, cy: WAIT.y - 10, opacity: 1 }}
              animate={{ cx: [WAIT.x + 50, 211, 211, DOOR.x], cy: [WAIT.y - 10, WAIT.y - 10, DOOR.y + 6, DOOR.y + 6], opacity: [1, 1, 1, 0] }}
              transition={{ duration: 1.2, times: [0, 0.35, 0.7, 1] }} />
          )}
        </AnimatePresence>
        {/* you */}
        <motion.g animate={{ x: you.x, y: you.y }} transition={SHEET}>
          <circle r="9" fill="#fff" />
          <circle r="6" fill={BLUE} />
        </motion.g>
      </svg>
    </motion.div>
  );
};
