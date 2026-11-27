import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

/**
 * Dorak · My turn, illustrated (design TurnArt.jsx): four scenes from one evening in Cairo, picked by the
 * visit status. Every number comes from the queue; nothing here ticks on its own. Reduced motion: no
 * loops, no drawing, no sweeping.
 */
export type TurnStage = 'booked' | 'onway' | 'checkedin' | 'doctor';

const SOFT = { type: 'spring', stiffness: 200, damping: 28 } as const;
const INK = { sky1: '#0D1626', sky2: '#1C2B42', far: '#1B2638', mid: '#121A28', near: '#090D15', wall: '#14141A', floor: '#0C0C10', warm: '#FFB547', blue: '#0A84FF', green: '#34C759' };

// ---------------------------------------------------------------- shared pieces
const Defs = ({ id }: { id: string }) => ( // mashrabiya lattice + sky + light falloff
  <defs>
    <pattern id={`mash-${id}`} width="18" height="18" patternUnits="userSpaceOnUse">
      <path d="M9 1.5 L11.2 6.8 L16.5 9 L11.2 11.2 L9 16.5 L6.8 11.2 L1.5 9 L6.8 6.8 Z" fill="none" stroke="currentColor" strokeWidth=".9" />
      <path d="M0 0 L4 4 M18 0 L14 4 M0 18 L4 14 M18 18 L14 14" stroke="currentColor" strokeWidth=".9" />
      <circle cx="9" cy="9" r="1.3" fill="currentColor" />
    </pattern>
    <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={INK.sky1} /><stop offset="1" stopColor={INK.sky2} /></linearGradient>
    <linearGradient id={`fall-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={INK.warm} stopOpacity=".34" /><stop offset="1" stopColor={INK.warm} stopOpacity="0" /></linearGradient>
    <linearGradient id={`water-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#13203A" /><stop offset="1" stopColor="#070A12" /></linearGradient>
  </defs>
);
const Stars = ({ pts }: { pts: [number, number, number?][] }) => {
  const reduce = useReducedMotion();
  return <>{pts.map(([x, y, r = 0.9], i) => <motion.circle key={i} cx={x} cy={y} r={r} fill="#fff" opacity={reduce ? 0.6 : undefined} animate={reduce ? undefined : { opacity: [0.2, 0.9, 0.2] }} transition={{ duration: 2.5 + (i % 4), repeat: Infinity, delay: i * 0.3 }} />)}</>;
};
const Moon = ({ x, y, r = 10, bg }: { x: number; y: number; r?: number; bg: string }) => <g><circle cx={x} cy={y} r={r} fill="#F4EFE6" /><circle cx={x + r * 0.45} cy={y - r * 0.25} r={r * 0.92} fill={bg} /></g>;
/** A band of buildings with lit windows; deterministic so it doesn't flicker on re-render. */
const Band = ({ y, h, fill, seed = 1, lights = 0.25, width = 390, tower }: { y: number; h: number; fill: string; seed?: number; lights?: number; width?: number; tower?: number }) => {
  const blocks: [number, number, number][] = [];
  let x = -10, k = seed;
  while (x < width + 10) { k = (k * 9301 + 49297) % 233280; const w = 18 + (k % 26); const bh = h * (0.45 + ((k >> 3) % 55) / 100); blocks.push([x, w, bh]); x += w + 2; }
  return (
    <g>
      {tower !== undefined && (<g fill={fill}><path d={`M${tower} ${y} L${tower + 4} ${y - h * 1.9} L${tower - 2} ${y - h * 1.95} Q${tower + 6} ${y - h * 2.25} ${tower + 14} ${y - h * 1.95} L${tower + 8} ${y - h * 1.9} L${tower + 12} ${y} Z`} /><rect x={tower + 5} y={y - h * 2.3} width="2" height={h * 0.15} /></g>)}
      {blocks.map(([bx, w, bh], i) => (
        <g key={i}>
          <rect x={bx} y={y - bh} width={w} height={bh + 2} fill={fill} />
          {Array.from({ length: Math.floor(bh / 9) - 1 }, (_, r) => Array.from({ length: Math.floor((w - 4) / 6) }, (_, c) => ((i * 7 + r * 5 + c * 3 + seed) % 11) / 11 < lights &&
            <rect key={`${r}-${c}`} x={bx + 3 + c * 6} y={y - bh + 5 + r * 9} width="2.4" height="3.4" fill={INK.warm} fillOpacity={0.55 + ((r + c) % 3) * 0.15} />))}
        </g>
      ))}
    </g>
  );
};

// ---------------------------------------------------------------- 1 · Booked: your window at home, tea steaming on the sill
const SceneHome = () => {
  const reduce = useReducedMotion();
  const id = 'home';
  return (
    <svg viewBox="0 0 390 240" className="ta-svg" aria-hidden="true">
      <Defs id={id} />
      <rect width="390" height="240" fill={INK.wall} />
      <clipPath id="ta-win"><path d="M70 214 V70 Q70 22 195 22 Q320 22 320 70 V214 Z" /></clipPath>
      <g clipPath="url(#ta-win)">
        <rect width="390" height="240" fill={`url(#sky-${id})`} />
        <Stars pts={[[110, 50], [150, 38], [250, 44], [290, 70], [200, 60, 1.2], [128, 88]]} />
        <Moon x={262} y={62} r={12} bg="#13203A" />
        <motion.path d="M90 80 q20 -8 40 0 q14 -6 28 0" fill="none" stroke="#fff" strokeOpacity=".12" strokeWidth="6" strokeLinecap="round" animate={reduce ? undefined : { x: [0, 40, 0] }} transition={{ duration: 40, repeat: Infinity, ease: 'easeInOut' }} />
        <Band y={214} h={118} fill={INK.far} seed={3} lights={0.14} />
        <Band y={214} h={70} fill={INK.mid} seed={6} lights={0.22} />
        <Band y={214} h={36} fill={INK.near} seed={8} lights={0.32} />
      </g>
      <g style={{ color: '#E9DCC6' }} opacity=".55">
        <path d="M70 214 V70 Q70 40 112 28 V214 Z" fill={`url(#mash-${id})`} />
        <path d="M320 214 V70 Q320 40 278 28 V214 Z" fill={`url(#mash-${id})`} />
      </g>
      <path d="M70 214 V70 Q70 22 195 22 Q320 22 320 70 V214" fill="none" stroke="#2A2A33" strokeWidth="8" />
      <path d="M112 28 V214 M278 28 V214" stroke="#2A2A33" strokeWidth="3" />
      <rect x="50" y="212" width="290" height="10" rx="2" fill="#24242C" />
      <rect x="0" y="222" width="390" height="18" fill="#0F0F14" />
      <g transform="translate(232 212)">
        <path d="M-9 0 L-11 -24 H11 L9 0 Z" fill="#C46A2B" fillOpacity=".85" stroke="#F4EFE6" strokeOpacity=".6" strokeWidth="1" />
        <path d="M-11 -24 H11" stroke="#F4EFE6" strokeWidth="1.2" />
        <path d="M2 -24 q4 -6 8 -4" fill="none" stroke={INK.green} strokeWidth="1.4" />
        <ellipse cx="0" cy="1" rx="15" ry="2.5" fill="#F4EFE6" fillOpacity=".35" />
        {[0, 1, 2].map((k) => (
          <motion.path key={k} d={`M${-4 + k * 4} -28 q-5 -8 0 -16 q5 -8 0 -16`} fill="none" stroke="#fff" strokeWidth="1.2" strokeLinecap="round"
            initial={{ opacity: reduce ? 0.35 : 0 }} animate={reduce ? { opacity: 0.35 } : { opacity: [0, 0.5, 0], y: [4, -10] }} transition={reduce ? { duration: 0 } : { duration: 3.2, repeat: Infinity, delay: k * 1.05, ease: 'easeOut' }} />
        ))}
      </g>
      <g transform="translate(140 212)"><path d="M-8 0 L-6 -12 H6 L8 0 Z" fill="#3A2E28" /><path d="M0 -12 Q-10 -24 -14 -30 M0 -12 Q2 -28 8 -34 M0 -12 Q10 -20 16 -22" fill="none" stroke="#5E8C6A" strokeWidth="1.6" strokeLinecap="round" /></g>
    </svg>
  );
};

// ---------------------------------------------------------------- 2 · On my way: crossing a Nile bridge, the lamps sweeping past
const SceneBridge = () => {
  const reduce = useReducedMotion();
  const id = 'bridge';
  const lamps = Array.from({ length: 10 }, (_, i) => i * 70);
  return (
    <svg viewBox="0 0 390 240" className="ta-svg" aria-hidden="true">
      <Defs id={id} />
      <rect width="390" height="240" fill={`url(#sky-${id})`} />
      <Stars pts={[[40, 30], [120, 22], [210, 40], [300, 26], [360, 52]]} />
      <Moon x={330} y={44} r={10} bg={INK.sky1} />
      <motion.g animate={reduce ? undefined : { x: [0, -390] }} transition={{ duration: 60, repeat: Infinity, ease: 'linear' }}>
        <Band y={150} h={52} fill={INK.far} seed={5} lights={0.16} width={800} tower={260} />
      </motion.g>
      <rect y="150" width="390" height="90" fill={`url(#water-${id})`} />
      {Array.from({ length: 14 }, (_, i) => (
        <motion.rect key={i} x={(i * 53) % 390} y={160 + (i % 5) * 14} width={10 + (i % 3) * 8} height="1.4" rx=".7" fill={INK.warm}
          initial={{ opacity: 0.35 }} animate={reduce ? { opacity: 0.35 } : { opacity: [0.1, 0.55, 0.1], x: [(i * 53) % 390, (i * 53) % 390 + 6] }} transition={reduce ? { duration: 0 } : { duration: 2 + (i % 4), repeat: Infinity, repeatType: 'mirror' }} />
      ))}
      <path d="M0 178 H390" stroke="#2E3A52" strokeWidth="10" />
      <path d="M0 172 H390 M0 166 H390" stroke="#8A93A6" strokeOpacity=".55" />
      <motion.g animate={reduce ? undefined : { x: [0, -70] }} transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}>
        {Array.from({ length: 50 }, (_, i) => <path key={i} d={`M${i * 10} 166 V172`} stroke="#8A93A6" strokeOpacity=".45" />)}
        {lamps.map((x) => (
          <g key={x}>
            <path d={`M${x} 166 V104 q0 -6 8 -6 h4`} fill="none" stroke="#5A6378" strokeWidth="2" />
            <path d={`M${x + 12} 100 L${x - 6} 166 H${x + 30} Z`} fill={INK.warm} fillOpacity=".06" />
            <circle cx={x + 12} cy="100" r="3" fill={INK.warm} />
          </g>
        ))}
      </motion.g>
      <g fill="none" stroke="#2E3A52" strokeWidth="6">{[0, 1, 2, 3].map((i) => <path key={i} d={`M${-20 + i * 120} 240 Q${40 + i * 120} 186 ${100 + i * 120} 240`} />)}</g>
      <motion.g animate={reduce ? undefined : { y: [0, -0.8, 0] }} transition={{ duration: 0.5, repeat: Infinity }}>
        <g transform="translate(160 150)">
          <path d="M0 22 Q0 12 10 11 L22 2 Q26 0 32 0 H52 Q58 0 62 4 L72 11 Q84 12 86 18 V22 Z" fill="#F2F2F7" />
          <path d="M25 4 H41 V11 H17 Z M45 4 H54 Q57 4 60 7 L64 11 H45 Z" fill="#1C2B42" />
          <circle cx="18" cy="22" r="6.5" fill="#0B0F18" /><circle cx="18" cy="22" r="2.6" fill="#8A93A6" />
          <circle cx="68" cy="22" r="6.5" fill="#0B0F18" /><circle cx="68" cy="22" r="2.6" fill="#8A93A6" />
          <rect x="82" y="13" width="5" height="3" rx="1.5" fill={INK.blue} />
          <path d="M87 14 L130 8 V22 Z" fill={INK.blue} fillOpacity=".12" />
          <rect x="-1" y="13" width="3" height="3" fill="#FF3B30" />
        </g>
      </motion.g>
    </svg>
  );
};

// ---------------------------------------------------------------- 3 · Checked in: the waiting room, light through the mashrabiya, the board counting
const pad2 = (n: number | null) => (n === null ? '––' : String(n).padStart(2, '0'));

const SceneRoom = ({ ahead, serving, you, servingLabel, youLabel }: { ahead: number; serving: number | null; you: number; servingLabel: string; youLabel: string }) => {
  const reduce = useReducedMotion();
  const id = 'room';
  const seated = Math.min(ahead, 4); // five seats: up to four ahead of you, then you
  const people = Array.from({ length: seated + 1 }, (_, i) => i); // 0 = first in line … seated = you
  return (
    <svg viewBox="0 0 390 240" className="ta-svg" aria-hidden="true">
      <Defs id={id} />
      <rect width="390" height="240" fill={INK.wall} />
      <path d="M0 186 H390 V240 H0 Z" fill={INK.floor} />
      <path d="M0 186 H390" stroke="#26262E" strokeWidth="2" />
      <rect x="268" y="28" width="96" height="128" rx="48" ry="48" fill={INK.warm} fillOpacity=".22" />
      <g style={{ color: '#E9DCC6' }}><rect x="268" y="28" width="96" height="128" rx="48" fill={`url(#mash-${id})`} opacity=".8" /></g>
      <rect x="268" y="28" width="96" height="128" rx="48" fill="none" stroke="#2E2E38" strokeWidth="5" />
      <motion.g style={{ color: INK.warm }} opacity={reduce ? 0.65 : undefined} animate={reduce ? undefined : { opacity: [0.55, 0.8, 0.55] }} transition={{ duration: 6, repeat: Infinity }}>
        <path d="M262 188 H370 L346 240 H196 Z" fill={`url(#mash-${id})`} opacity=".35" />
        <path d="M262 188 H370 L346 240 H196 Z" fill={`url(#fall-${id})`} />
      </motion.g>
      <g transform="translate(26 30)">
        <rect width="146" height="58" rx="6" fill="#050507" stroke="#2A2A33" strokeWidth="2" />
        <text x="12" y="20" fontSize="8" fontWeight="700" fill="#fff" fillOpacity=".5" letterSpacing="1.5">{servingLabel}</text>
        <text x="12" y="47" fontSize="24" fontWeight="800" fill={INK.warm} style={{ fontVariantNumeric: 'tabular-nums' }}>{pad2(serving)}</text>
        <text x="96" y="20" fontSize="8" fontWeight="700" fill="#fff" fillOpacity=".5" letterSpacing="1.5">{youLabel}</text>
        <text x="96" y="47" fontSize="24" fontWeight="800" fill={INK.blue} style={{ fontVariantNumeric: 'tabular-nums' }}>{pad2(you)}</text>
      </g>
      <g transform="translate(232 186)"><path d="M-10 0 L-8 -18 H8 L10 0 Z" fill="#3A2E28" /><path d="M0 -18 Q-14 -40 -20 -52 M0 -18 Q-2 -48 6 -64 M0 -18 Q12 -36 22 -44 M0 -18 Q-8 -30 -22 -30" fill="none" stroke="#5E8C6A" strokeWidth="2" strokeLinecap="round" /></g>
      <rect x="22" y="150" width="200" height="8" rx="3" fill="#2A2A33" />
      {[0, 1, 2, 3, 4].map((s) => <path key={s} d={`M${34 + s * 40} 158 V186`} stroke="#2A2A33" strokeWidth="3" />)}
      {/* each person keeps their key (places before you), so when the first is called they walk to the door */}
      <AnimatePresence initial={false}>
        {people.map((i) => {
          const me = i === seated;
          const fill = me ? INK.blue : '#D9D4CC';
          return (
            <motion.g key={`p${i - seated}`} initial={false} animate={{ x: 192 - i * 40, opacity: 1 }} transition={reduce ? { duration: 0 } : SOFT}
              exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { x: 300, y: -6, opacity: 0, transition: { duration: 1.4, ease: 'easeIn' } }}>
              <circle cx="0" cy="118" r="8" fill={fill} />
              <path d="M-12 152 Q-12 130 0 130 Q12 130 12 152 Z" fill={fill} />
              <path d="M-6 152 V176 M6 152 V176" stroke={fill} strokeWidth="5" strokeLinecap="round" />
              {me && <text x="0" y="102" textAnchor="middle" fontSize="10" fontWeight="800" fill={INK.blue} letterSpacing="1">{youLabel}</text>}
            </motion.g>
          );
        })}
      </AnimatePresence>
    </svg>
  );
};

// ---------------------------------------------------------------- 4 · Doctor: the door opens, warm light pours across the floor
const SceneDoctor = ({ room }: { room: string }) => {
  const reduce = useReducedMotion();
  const id = 'doc';
  const plate = Math.max(34, 12 + room.length * 8);
  return (
    <svg viewBox="0 0 390 240" className="ta-svg" aria-hidden="true">
      <Defs id={id} />
      <rect width="390" height="240" fill={INK.wall} />
      <path d="M0 192 H390 V240 H0 Z" fill={INK.floor} />
      <rect x="150" y="44" width="100" height="148" fill="#2A2016" />
      <rect x="150" y="44" width="100" height="148" fill={INK.warm} fillOpacity=".28" />
      <g style={{ color: '#FFE2B0' }}><rect x="196" y="58" width="44" height="60" rx="22" fill={`url(#mash-${id})`} opacity=".6" /></g>
      <rect x="156" y="150" width="74" height="6" fill="#120E0A" />
      <path d="M162 156 V192 M224 156 V192" stroke="#120E0A" strokeWidth="4" />
      <rect x="166" y="120" width="40" height="28" rx="3" fill="#050507" stroke="#3A2E22" />
      <motion.path d="M170 136 H180 L183 130 L187 142 L190 126 L193 136 H202" fill="none" stroke={INK.green} strokeWidth="1.6" strokeLinejoin="round"
        initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={reduce ? { duration: 0 } : { duration: 1.6, repeat: Infinity, repeatDelay: 0.4 }} />
      <path d="M220 150 V128 L232 118" fill="none" stroke="#120E0A" strokeWidth="2.5" /><path d="M226 112 L240 120 L232 126 Z" fill="#120E0A" />
      <path d="M146 192 V40 H254 V192" fill="none" stroke="#2E2E38" strokeWidth="6" />
      <motion.path d="M150 44 L150 192 L104 206 L104 34 Z" fill="#1E1E26" stroke="#34343E" strokeWidth="1.5"
        initial={reduce ? false : { d: 'M150 44 L150 192 L250 192 L250 44 Z' }} animate={{ d: 'M150 44 L150 192 L104 206 L104 34 Z' }} transition={reduce ? { duration: 0 } : { duration: 1.6, ease: [0.65, 0, 0.35, 1] }} />
      <circle cx="112" cy="122" r="2.5" fill="#8A8A94" />
      <motion.g initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={reduce ? { duration: 0 } : { delay: 0.8, duration: 1.2 }} style={{ color: INK.warm }}>
        <path d="M150 192 H250 L330 240 H70 Z" fill={`url(#fall-${id})`} />
        <path d="M150 192 H250 L330 240 H70 Z" fill={`url(#mash-${id})`} opacity=".18" />
      </motion.g>
      <rect x="262" y="70" width={plate} height="22" rx="4" fill="#050507" stroke="#2A2A33" />
      <text x={262 + plate / 2} y="86" textAnchor="middle" fontSize="12" fontWeight="800" fill="#fff">{room}</text>
    </svg>
  );
};

// ---------------------------------------------------------------- the card

/** The illustrated scene for one visit status, with the LIVE chip and the line under it. */
export const TurnArt = ({ stage, ahead, serving, you, room, title, sub, servingLabel, youLabel }: {
  stage: TurnStage; ahead: number; serving: number | null; you: number; room: string; title: string; sub: string; servingLabel: string; youLabel: string;
}) => {
  const reduce = useReducedMotion();
  return (
    <figure className="ta-card">
      <div className="ta-stage">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={stage} className="ta-fill" initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.03 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0.15 : 0.45 }}>
            {stage === 'booked' ? <SceneHome /> : stage === 'onway' ? <SceneBridge /> : stage === 'checkedin'
              ? <SceneRoom ahead={ahead} serving={serving} you={you} servingLabel={servingLabel} youLabel={youLabel} /> : <SceneDoctor room={room} />}
          </motion.div>
        </AnimatePresence>
        <span className="ta-live">
          <motion.span className="ta-dot" style={{ background: stage === 'doctor' ? INK.green : INK.blue }} animate={reduce ? undefined : { opacity: [1, 0.3, 1] }} transition={{ duration: 1.4, repeat: Infinity }} />LIVE
        </span>
      </div>
      <figcaption className="ta-cap"><b>{title}</b><span>{sub}</span></figcaption>
    </figure>
  );
};
