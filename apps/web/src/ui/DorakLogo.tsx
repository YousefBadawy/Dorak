import { useEffect, useId } from 'react';
import { motion, useReducedMotion, type SVGMotionProps } from 'framer-motion';

/* =====================================================================================================
   Dorak · logo animation (design DorakLogo.jsx, copied as is with types). The mark is "D●rak": the blue dot is you.

   variant "dr"     (default) Dr. → Dorak. It opens as "Dr.", the full stop hops between D and r,
                    turns blue and grows into the dot; "ak" slides out. The doctor becomes your turn.
   variant "turn"   Your turn. D is the doctor. Four people wait in line; you are last. One by one they
                    go in, the line moves up, the places they leave become r, a, k. You are next.
   variant "time"   On time. A timer ring sweeps round, closes into the dot, the word rolls out of it.
   variant "pulse"  A heartbeat line crosses the screen, the dot is born on the beat, the word follows.

   <DorakLogo variant="dr" width={240} theme="light" tagline loading onDone={...} />
   still: no animation (use it in headers). Reduced motion also shows the still mark.
   The letters are outlines (Inter ExtraBold), so the logo looks the same on every phone.
   ===================================================================================================== */

type Ch = 'D' | 'r' | 'a' | 'k';
const G: Record<Ch, string> = {"D":"M32.4 0H13.1V-14.7H31.7Q37.9 -14.7 42.3 -16.8Q46.6 -18.9 48.8 -23.7Q51 -28.5 51 -36.4Q51 -44.2 48.7 -49Q46.5 -53.8 42.2 -55.9Q37.8 -58 31.4 -58H12.7V-72.8H32.4Q43.5 -72.8 51.5 -68.4Q59.5 -64 63.9 -55.9Q68.2 -47.7 68.2 -36.4Q68.2 -25 63.9 -16.9Q59.6 -8.7 51.5 -4.3Q43.5 0 32.4 0ZM22.9 -72.8V0H5.7V-72.8Z","r":"M5.6 0V-54.6H22.2V-44.6H22.8Q24.2 -50 27.6 -52.7Q31 -55.3 35.5 -55.3Q36.7 -55.3 38 -55.1Q39.3 -55 40.3 -54.7V-39.8Q39.1 -40.3 37.1 -40.5Q35.2 -40.7 33.6 -40.7Q30.5 -40.7 28 -39.3Q25.5 -37.9 24.1 -35.5Q22.7 -33.1 22.7 -29.8V0Z","a":"M20.9 1Q15.7 1 11.6 -0.8Q7.5 -2.6 5.2 -6.2Q2.9 -9.8 2.9 -15.1Q2.9 -19.7 4.5 -22.8Q6.1 -25.9 8.9 -27.9Q11.8 -29.8 15.4 -30.9Q19.1 -31.9 23.2 -32.2Q27.9 -32.6 30.7 -33.1Q33.5 -33.5 34.9 -34.5Q36.2 -35.4 36.2 -37.1V-37.3Q36.2 -39.2 35.3 -40.5Q34.4 -41.8 32.8 -42.5Q31.1 -43.2 28.8 -43.2Q26.4 -43.2 24.6 -42.5Q22.8 -41.8 21.6 -40.5Q20.4 -39.3 19.9 -37.5L4.5 -39.6Q5.6 -44.2 8.7 -47.8Q11.9 -51.3 17 -53.3Q22.1 -55.3 28.9 -55.3Q34 -55.3 38.4 -54.1Q42.8 -52.9 46.1 -50.6Q49.5 -48.2 51.3 -44.8Q53.2 -41.5 53.2 -37.1V0H37.2V-7.7H36.7Q35.3 -4.8 33 -2.9Q30.7 -1 27.7 -0Q24.7 1 20.9 1ZM26.1 -10.3Q29 -10.3 31.3 -11.5Q33.6 -12.6 35 -14.7Q36.3 -16.7 36.3 -19.4V-24.7Q35.6 -24.3 34.5 -23.9Q33.4 -23.6 32.1 -23.3Q30.8 -23 29.4 -22.8Q28.1 -22.6 26.9 -22.4Q24.4 -22.1 22.7 -21.2Q20.9 -20.4 20 -19.1Q19 -17.8 19 -15.9Q19 -14.1 20 -12.9Q20.9 -11.6 22.5 -11Q24 -10.3 26.1 -10.3Z","k":"M21 -14.5V-34.9H23.4L39.1 -54.6H58.4L35.5 -26.6H31.1ZM5.6 0V-72.8H22.7V0ZM39.6 0 25 -22.8 36.2 -34.9 59.2 0Z"};
const M = {"W":292.33,"cap":72.75,"x":{"D":0.0,"r":134.18,"a":174.22,"k":233.06},"c":{"D":[36.94,-36.38],"r":[157.15,-27.64],"a":[202.27,-27.15],"k":[265.48,-36.38]}} as const; // W: width · cap: capital height · x: where each letter starts · c: each letter's centre (baseline is y = 0)
const O = {"cx":103.2,"cy":-27.12,"r":27.6}; // the dot
const PAD = 24, BLUE = '#0A84FF';
const THEME = { light: { fg: '#000000', mute: '#C7C7CC', sub: '#6B6B6B' }, dark: { fg: '#FFFFFF', mute: '#48484A', sub: '#8E8E93' } };
const FONT = { fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, system-ui, sans-serif' };
const GLIDE = [0.65, 0, 0.35, 1] as const;
export const LOGO_SECONDS = { dr: 2.2, turn: 2.15, time: 2.0, pulse: 1.75 };

type Colors = (typeof THEME)['light'];
type ArtProps = { c: Colors; loading: boolean; id: string };
type Point = { t: number } & Record<string, number>;

const Letter = ({ ch, fill, ...p }: { ch: Ch; fill: string } & SVGMotionProps<SVGPathElement>) => <g transform={`translate(${M.x[ch]} 0)`}><motion.path d={G[ch]} fill={fill} {...p} /></g>;
// a ring leaving the dot: once when it lands, then softly forever while the app is loading
const Ping = ({ at, loading }: { at: number; loading: boolean }) => (
  <motion.circle cx={O.cx} cy={O.cy} r={O.r} fill="none" stroke={BLUE} strokeWidth="2.5" initial={{ opacity: 0 }} animate={{ scale: [1, 1, 2.3], opacity: [0, 0.6, 0] }}
    transition={{ duration: 0.8, times: [0, 0.04, 1], delay: at, ease: 'easeOut', repeat: loading ? Infinity : 0, repeatDelay: 0.9 }} />
);
const Lockup = ({ c }: { c: Colors }) => (<><circle cx={O.cx} cy={O.cy} r={O.r} fill={BLUE} />{(['D', 'r', 'a', 'k'] as const).map((ch) => <Letter key={ch} ch={ch} fill={c.fg} />)}</>);
// turns a list of moments [{ t, x, y, ... }] into framer keyframes that all share one clock
function keyframes(points: Point[], total: number) {
  const last = points[points.length - 1]!;
  const pts = last.t < total ? [...points, { ...last, t: total }] : points;
  const out: { times: number[] } & Record<string, number[]> = { times: pts.map((p) => p.t / total) } as { times: number[] } & Record<string, number[]>;
  Object.keys(pts[0]!).filter((k) => k !== 't').forEach((k) => { out[k] = pts.map((p) => p[k]!); });
  return out;
}

// ---------------------------------------------------------------- 0 · Dr. → Dorak
// It opens as "Dr." (doctor). The full stop hops into the gap between D and r, turns blue and grows
// into the "o": you. "ak" slides out from behind the r and the word is Dorak.
const DR = { r: 72.27, dot: [125.64, -8.08, 9.2] as const, w: 134.87 }; // "Dr." set in the same font: where r and the full stop sit
function Dr({ c, loading }: ArtProps) {
  const { cx, cy, r } = O;
  const IN = 0.15, HOLD = 1.05, MOVE = 0.6, LAND = HOLD + MOVE;
  const [px, py, pr] = DR.dot;
  const glide = { delay: HOLD, duration: MOVE, ease: GLIDE };
  return (
    <motion.g initial={{ x: (M.W - DR.w) / 2 }} animate={{ x: 0 }} transition={{ ...glide, duration: MOVE + 0.25 }}>
      <Letter ch="D" fill={c.fg} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: IN, ease: [0.22, 1, 0.36, 1] }} />
      {/* r makes room for the dot */}
      <Letter ch="r" fill={c.fg} initial={{ opacity: 0, y: 10, x: DR.r - M.x.r }} animate={{ opacity: 1, y: 0, x: 0 }}
        transition={{ opacity: { duration: 0.45, delay: IN + 0.07 }, y: { duration: 0.45, delay: IN + 0.07, ease: [0.22, 1, 0.36, 1] }, x: glide }} />
      {(['a', 'k'] as const).map((ch, i) => (
        <Letter key={ch} ch={ch} fill={c.fg} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 24, delay: LAND - 0.12 + i * 0.08 }} />
      ))}
      <Ping at={LAND} loading={loading} />
      {/* the full stop: hops over the r in an arc and becomes you */}
      <motion.g initial={{ x: px, y: py, scale: pr / r, opacity: 0 }}
        animate={{ opacity: 1, x: [px, (px + cx) / 2, cx], y: [py, cy - 46, cy], scale: [pr / r, 0.55, 1] }}
        transition={{ opacity: { duration: 0.3, delay: IN + 0.2 }, default: { ...glide, times: [0, 0.5, 1] } }}>
        <motion.circle r={r} initial={{ fill: c.fg }} animate={{ fill: BLUE, scaleX: [1, 1, 1.14, 0.96, 1], scaleY: [1, 1, 0.84, 1.06, 1] }}
          transition={{ fill: { ...glide, duration: MOVE * 0.6 }, default: { duration: LAND + 0.4, times: [0, (LAND - 0.03) / (LAND + 0.4), (LAND + 0.1) / (LAND + 0.4), (LAND + 0.25) / (LAND + 0.4), 1] } }} />
      </motion.g>
    </motion.g>
  );
}

// ---------------------------------------------------------------- 1 · your turn
// D is the doctor. Four people stand in line where o, r, a, k will be; you are last (blue).
// One by one the front person goes in to the D, everyone moves up, and each place left empty
// at the back becomes its letter. You end up first in line, as the "o".
function Turn({ c, loading }: ArtProps) {
  const { cx, cy, r } = O;
  const small = 17;                                    // people in line are smaller than the finished dot
  const slots = [cx, cx + 50, cx + 100, cx + 150];     // an even line that stands (almost exactly) where o, r, a, k will be
  const door = [M.c.D[0] + 6, M.c.D[1]] as const;      // the hollow of the D
  const START = 0.5, STEP = 0.42, HOP = 0.3, IN = 0.32;
  const leave = [START, START + STEP, START + 2 * STEP]; // when each person ahead goes in
  const arrive = leave[2]! + HOP;                        // when you reach the front
  const END = LOGO_SECONDS.turn;
  const track = (place: number) => {
    const you = place === 3, size = you ? small / r : 1; // you are drawn full size and scaled down until you land
    let i = place;
    const p: Point[] = [{ t: 0, x: slots[i]!, y: cy, scale: 0, opacity: 1 }, { t: 0.16 + place * 0.05, x: slots[i]!, y: cy, scale: size, opacity: 1 }];
    for (let h = 0; h < place; h++) { // move up one place each time someone goes in, with a little hop
      const t = leave[h]!, last = you && i === 1;
      p.push({ t, x: slots[i]!, y: cy, scale: size, opacity: 1 }, { t: t + HOP / 2, x: (slots[i]! + slots[i - 1]!) / 2, y: cy - 9, scale: size, opacity: 1 }, { t: t + HOP, x: slots[i - 1]!, y: cy, scale: last ? 1 : size, opacity: 1 });
      i -= 1;
    }
    if (!you) p.push({ t: leave[place]!, x: slots[0]!, y: cy, scale: 1, opacity: 1 }, { t: leave[place]! + IN, x: door[0], y: door[1], scale: 0.3, opacity: 0 });
    const { times, ...k } = keyframes(p, END);
    return { animate: k, transition: { duration: END, times, ease: 'easeInOut' as const } };
  };
  // the D swallows each person with a small bump
  const gulp = keyframes([{ t: 0, scale: 1 }, ...leave.flatMap((t) => [{ t: t + IN - 0.1, scale: 1 }, { t: t + IN, scale: 1.07 }, { t: t + IN + 0.14, scale: 1 }])], END);
  return (<>
    <Letter ch="D" fill={c.fg} initial={{ x: -18, opacity: 0, scale: 1 }} animate={{ x: 0, opacity: 1, scale: gulp.scale }}
      transition={{ x: { type: 'spring', stiffness: 260, damping: 22 }, opacity: { duration: 0.3 }, scale: { duration: END, times: gulp.times } }} />
    {(['k', 'a', 'r'] as const).map((ch, h) => (
      <Letter key={ch} ch={ch} fill={c.fg} initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 19, delay: leave[h]! + HOP * 0.8 }} />
    ))}
    {[0, 1, 2].map((place) => <motion.g key={place} initial={{ x: slots[place], y: cy, scale: 0 }} {...track(place)}><circle r={small} fill={c.mute} /></motion.g>)}
    <Ping at={arrive} loading={loading} />
    <motion.g initial={{ x: slots[3], y: cy, scale: 0 }} {...track(3)}>
      {/* you land at the front with a small squash */}
      <motion.circle r={r} fill={BLUE} animate={{ scaleX: [1, 1, 1.14, 0.96, 1], scaleY: [1, 1, 0.84, 1.06, 1] }} transition={{ duration: arrive + 0.4, times: [0, (arrive - 0.03) / (arrive + 0.4), (arrive + 0.1) / (arrive + 0.4), (arrive + 0.25) / (arrive + 0.4), 1] }} />
    </motion.g>
  </>);
}

// ---------------------------------------------------------------- 2 · on time
function Time({ c, loading, id }: ArtProps) {
  const { cx, cy, r } = O;
  const SWEEP = 0.9, MOVE = SWEEP + 0.28;
  return (
    <motion.g initial={{ x: M.W / 2 - cx }} animate={{ x: 0 }} transition={{ duration: 0.6, delay: MOVE, ease: GLIDE }}>
      <motion.circle cx={cx} cy={cy} r={r - 2} fill="none" stroke={c.mute} strokeWidth="4" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: SWEEP + 0.2, times: [0, 0.12, 0.85, 1] }} />
      {/* the timer runs round from 12 o'clock */}
      <g transform={`rotate(-90 ${cx} ${cy})`}>
        <motion.circle cx={cx} cy={cy} r={r - 2} fill="none" stroke={BLUE} strokeWidth="4" strokeLinecap="round" initial={{ pathLength: 0, opacity: 1 }} animate={{ pathLength: 1, opacity: [1, 1, 0] }}
          transition={{ pathLength: { duration: SWEEP, ease: [0.5, 0, 0.2, 1] }, opacity: { duration: SWEEP + 0.2, times: [0, 0.85, 1] } }} />
      </g>
      {/* time's up: the ring closes into the dot */}
      <motion.circle cx={cx} cy={cy} r={r} fill={BLUE} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 17, delay: SWEEP - 0.02 }} />
      <Ping at={SWEEP} loading={loading} />
      {/* the word rolls up from the baseline, like the numbers in the app */}
      <clipPath id={id}><rect x={-6} y={-M.cap - 8} width={M.W + 12} height={M.cap + 10} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <Letter ch="D" fill={c.fg} initial={{ x: 44, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 24, delay: MOVE + 0.1 }} />
        {(['r', 'a', 'k'] as const).map((ch, i) => <Letter key={ch} ch={ch} fill={c.fg} initial={{ y: 82 }} animate={{ y: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 26, delay: MOVE + 0.14 + i * 0.07 }} />)}
      </g>
    </motion.g>
  );
}

// ---------------------------------------------------------------- 3 · pulse
function Pulse({ c, loading }: ArtProps) {
  const { cx, cy, r } = O;
  const line = `M${-PAD - 6} ${cy} H26 l9 -6 l7 26 l11 -62 l11 54 l7 -12 H${M.W + PAD + 6}`;
  const DRAW = 0.85, LINE = DRAW + 0.45, BEAT = DRAW * 0.52; // the dot is born as the line passes its place, just after the beat
  const beat = { scale: [1, 1.2, 1, 1.12, 1] };
  return (<>
    {/* the line draws across, then its tail catches up and it is gone */}
    <motion.path d={line} fill="none" stroke={BLUE} strokeWidth="3" strokeLinejoin="round" initial={{ pathLength: 0, pathOffset: 0 }} animate={{ pathLength: [0, 1, 1, 0], pathOffset: [0, 0, 0, 1] }}
      transition={{ duration: LINE, times: [0, DRAW / LINE, (DRAW + 0.08) / LINE, 1], ease: ['easeInOut', 'linear', 'easeInOut'] }} />
    <motion.g initial={{ scale: 0 }} animate={{ scale: [0, 1.25, 1, 1.14, 1] }} transition={{ duration: 0.6, delay: BEAT, times: [0, 0.3, 0.5, 0.75, 1] }}>
      {/* while loading it keeps beating: lub-dub */}
      <motion.circle cx={cx} cy={cy} r={r} fill={BLUE} animate={loading ? beat : undefined} transition={{ duration: 0.55, delay: LOGO_SECONDS.pulse + 0.4, repeat: Infinity, repeatDelay: 0.75 }} />
    </motion.g>
    {(['D', 'r', 'a', 'k'] as const).map((ch, i) => <Letter key={ch} ch={ch} fill={c.fg} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: DRAW + 0.2 + i * 0.09 }} />)} {/* each letter waits for the line's tail to pass */}
  </>);
}

export type LogoVariant = keyof typeof LOGO_SECONDS;

export default function DorakLogo({ variant = 'dr', width = 240, theme = 'light', tagline = false, loading = false, still = false, onDone }: {
  variant?: LogoVariant; width?: number; theme?: 'light' | 'dark'; tagline?: boolean; loading?: boolean; still?: boolean; onDone?: () => void;
}) {
  const reduce = useReducedMotion();
  const id = `dorak${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const off = still || reduce;
  const c = THEME[theme] ?? THEME.light;
  const Art = { dr: Dr, turn: Turn, time: Time, pulse: Pulse }[variant] ?? Dr;
  const seconds = LOGO_SECONDS[variant] ?? LOGO_SECONDS.dr;
  useEffect(() => { // tell the app the intro is over (so the splash can leave)
    if (!onDone) return undefined;
    const t = setTimeout(onDone, off ? 0 : seconds * 1000);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span role="img" aria-label="Dorak" style={{ width, display: 'inline-block', lineHeight: 0 }}>
      <svg viewBox={`${-PAD} ${-M.cap - 24} ${M.W + PAD * 2} ${M.cap + (tagline ? 76 : 48)}`} width="100%" aria-hidden="true">
        {off ? <Lockup c={c} /> : <Art c={c} loading={loading} id={id} />}
        {/* the tagline is part of the drawing, so it scales and animates with the mark */}
        {tagline && (
          <motion.g initial={off ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: seconds - 0.3, duration: 0.45 }}>
            <text x={M.W / 2} y={36} textAnchor="middle" fontSize="22" fill={c.sub} style={FONT}>your turn, on time</text>
          </motion.g>
        )}
      </svg>
    </span>
  );
}
