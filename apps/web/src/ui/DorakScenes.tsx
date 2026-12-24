import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Defs, INK, keyTap, Lamp, Minaret, Moon, Palm, Skyline, SOFT, Stars, Svg } from './scenes/kit';

/**
 * Dorak · illustrated scenes for every screen (design DorakScenes.jsx). Same world as TurnArt: one
 * evening in Cairo. Every scene shows something real (open or closed, doses taken, readings logged,
 * family members) and moves a little; reduced motion stops every loop and drawing.
 */

// ---------------------------------------------------------------- Sign-in: the whole city at night
export const SceneWelcome = () => {
  const reduce = useReducedMotion();
  const id = 'welcome';
  return (
    <Svg h={420}>
      <Defs id={id} />
      <rect width="390" height="420" fill={`url(#sky-${id})`} />
      <Stars pts={[[30, 40], [80, 90], [140, 30], [200, 70, 1.2], [260, 40], [320, 100], [360, 50], [110, 140], [300, 160], [50, 180]]} />
      <Moon x={300} y={96} r={18} bg={INK.sky1} />
      <Skyline y={290} h={110} fill={INK.far} seed={2} lights={0.1} tower={96} />
      <Minaret x={250} y={290} s={1.2} fill={INK.far} />
      <Minaret x={330} y={290} s={0.9} fill={INK.far} />
      <Skyline y={290} h={56} fill={INK.mid} seed={7} lights={0.24} />
      <rect y="288" width="390" height="132" fill={`url(#water-${id})`} />
      <path d="M0 300 H390" stroke="#2E3A52" strokeWidth="5" />
      {Array.from({ length: 13 }, (_, i) => <circle key={i} cx={12 + i * 31} cy="294" r="2" fill={INK.warm} />)}
      {Array.from({ length: 13 }, (_, i) => <motion.rect key={`r${i}`} x={9 + i * 31} y={310} width="6" height={30 + (i % 3) * 10} fill={INK.warm} fillOpacity=".12" animate={reduce ? undefined : { opacity: [0.4, 1, 0.4] }} transition={{ duration: 3 + (i % 4), repeat: Infinity }} />)}
      {([[0, 360, 1, 70], [1, 392, 0.7, 95]] as const).map(([k, y, s, dur]) => (
        <motion.g key={k} initial={false} animate={reduce ? { x: k ? 290 : 110 } : { x: k ? [420, -80] : [-80, 420] }} transition={reduce ? { duration: 0 } : { duration: dur, repeat: Infinity, ease: 'linear', delay: -dur / 3 }}>
          <g transform={`translate(0 ${y}) scale(${s})`}>
            <path d="M-26 0 Q0 10 26 0 Z" fill="#0A0E16" stroke={INK.cream} strokeOpacity=".5" />
            <path d="M-4 0 V-58 L30 -8 Z" fill={INK.cream} fillOpacity=".92" />
            <path d="M-4 -58 L-24 -30" stroke={INK.cream} strokeWidth="1.4" />
            <path d="M-4 4 V58 L30 10 Z" fill={INK.cream} fillOpacity=".08" />
          </g>
        </motion.g>
      ))}
    </Svg>
  );
};

// ---------------------------------------------------------------- Home · See your doctor: the clinic on its street

export type DayTime = 'day' | 'dusk' | 'night';
/** The sky for each time of day; `top` also paints the card behind the text. */
export const SKY: Record<DayTime, { top: string; bottom: string; far: string; lit: boolean }> = {
  day: { top: '#2F7FD3', bottom: '#9CCBF2', far: '#5D7C9C', lit: false },
  dusk: { top: '#2A2C5E', bottom: '#E3875C', far: '#3A3456', lit: true },
  night: { top: INK.sky1, bottom: INK.sky2, far: INK.far, lit: true },
};
/** Day, dusk or night at the clinic right now (its own time zone, not the phone's). */
export const dayTime = (now: number, timeZone: string): DayTime => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(now));
  return h < 5 || h >= 19 ? 'night' : h < 7 || h >= 17 ? 'dusk' : 'day';
};

export const SceneClinic = ({ open, room, openLabel, closedLabel, time = 'night' }: { open: boolean; room?: string; openLabel: string; closedLabel: string; time?: DayTime }) => {
  const reduce = useReducedMotion();
  const id = 'clinic';
  const sky = SKY[time];
  const sign = open ? (room ? `${openLabel} · ${room}` : openLabel) : closedLabel;
  const signW = Math.max(36, 10 + sign.length * 4.4);
  return (
    <Svg h={260}>
      <Defs id={id} />
      <defs><linearGradient id={`sky-${id}-${time}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={sky.top} /><stop offset="1" stopColor={sky.bottom} /></linearGradient></defs>
      <rect width="390" height="260" fill={`url(#sky-${id}-${time})`} />
      {time === 'night' && <><Stars pts={[[30, 30], [90, 50], [330, 28], [360, 70], [70, 90]]} /><Moon x={60} y={46} r={11} bg={INK.sky1} /></>}
      {time === 'day' && (<>
        <circle cx="60" cy="46" r="22" fill="#FFE9A8" fillOpacity=".35" /><circle cx="60" cy="46" r="13" fill="#FFE08A" />
        <g fill="#fff" fillOpacity=".75"><rect x="250" y="40" width="64" height="14" rx="7" /><rect x="268" y="31" width="30" height="16" rx="8" /><rect x="96" y="88" width="48" height="11" rx="5.5" /></g>
      </>)}
      {time === 'dusk' && <><circle cx="60" cy="150" r="30" fill="#FFB37A" fillOpacity=".3" /><circle cx="60" cy="150" r="16" fill="#FFC98F" /></>}
      <Skyline y={226} h={60} fill={sky.far} seed={4} lights={sky.lit ? 0.12 : 0} />
      <Minaret x={346} y={226} s={0.9} fill={sky.far} />
      {/* pharmacy next door, its green cross breathing */}
      <rect x="0" y="120" width="104" height="110" fill={INK.mid} />
      <rect x="14" y="186" width="76" height="40" fill="#0F2A1C" /><rect x="14" y="186" width="76" height="40" fill={INK.green} fillOpacity=".12" />
      <motion.g opacity={reduce ? 0.85 : undefined} animate={reduce ? undefined : { opacity: [0.65, 1, 0.65] }} transition={{ duration: 2.4, repeat: Infinity }}>
        <path d="M46 138 h12 v12 h12 v12 h-12 v12 h-12 v-12 h-12 v-12 h12 Z" fill={INK.green} />
      </motion.g>
      {/* the clinic */}
      <rect x="112" y="54" width="176" height="176" fill="#1A2030" />
      <rect x="112" y="54" width="176" height="8" fill="#222A3C" />
      {[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => { const lit = open && sky.lit && (r + c) % 3 !== 1; return <rect key={`${r}${c}`} x={126 + c * 40} y={72 + r * 30} width="22" height="18" rx="2" fill={lit ? INK.warm : time === 'day' ? '#3E5576' : '#0E1320'} fillOpacity={lit ? 0.75 : 1} />; }))}
      <g style={{ color: INK.cream }}><rect x="164" y="70" width="72" height="66" fill="#140F0A" /><rect x="164" y="70" width="72" height="66" fill={`url(#mash-${id})`} opacity=".55" /></g>
      <rect x="164" y="70" width="72" height="66" fill={INK.warm} fillOpacity={open ? 0.14 : 0} />
      <rect x="158" y="136" width="84" height="5" fill="#2A3245" />
      <path d="M176 230 V186 Q176 166 200 166 Q224 166 224 186 V230 Z" fill={open ? '#3A2A16' : '#0B0F18'} />
      {open && <path d="M176 230 V186 Q176 166 200 166 Q224 166 224 186 V230 Z" fill={INK.warm} fillOpacity=".45" />}
      <rect x={200 - signW / 2} y="154" width={signW} height="9" rx="2" fill="#050507" /><text x="200" y="161" textAnchor="middle" fontSize="6.5" fontWeight="800" fill={open ? INK.warm : '#6B6B6B'} letterSpacing="1">{sign}</text>
      {open && <path d="M176 230 H224 L248 260 H152 Z" fill={`url(#fall-${id})`} />}
      <Palm x={318} y={232} s={0.9} fill="#0A0E16" />
      <Lamp x={110} y={232} h={66} on={sky.lit} />
      <rect y="230" width="390" height="30" fill="#0B0E15" /><path d="M0 230 H390" stroke="#222836" strokeWidth="2" />
    </Svg>
  );
};

// ---------------------------------------------------------------- Home · Video visit: on the sofa, the doctor on the phone
export const SceneVideo = () => {
  const reduce = useReducedMotion();
  const id = 'video';
  return (
    <Svg h={240}>
      <Defs id={id} />
      <rect width="390" height="240" fill={INK.wall} />
      <path d="M0 196 H390 V240 H0 Z" fill={INK.floor} />
      <clipPath id="sc-vwin"><rect x="40" y="26" width="110" height="120" rx="55" /></clipPath>
      <g clipPath="url(#sc-vwin)"><rect x="40" y="26" width="110" height="120" fill={`url(#sky-${id})`} /><Moon x={118} y={58} r={8} bg={INK.sky1} /><Skyline y={146} h={52} fill={INK.far} seed={9} lights={0.2} /></g>
      <g style={{ color: INK.cream }}><rect x="40" y="26" width="110" height="120" rx="55" fill={`url(#mash-${id})`} opacity=".35" /></g>
      <rect x="40" y="26" width="110" height="120" rx="55" fill="none" stroke="#2A2A33" strokeWidth="5" />
      <path d="M352 196 V70" stroke="#2E2E38" strokeWidth="3" /><path d="M336 70 H368 L360 50 H344 Z" fill="#E9C48A" />
      <path d="M336 70 L300 196 H390 V196 L368 70 Z" fill={INK.warm} fillOpacity=".07" />
      <path d="M170 196 V150 Q170 138 182 138 H320 Q332 138 332 150 V196" fill="#2B2F3D" />
      <rect x="160" y="160" width="182" height="30" rx="10" fill="#353A4A" />
      <path d="M170 196 V204 M332 196 V204" stroke="#1C1F29" strokeWidth="5" />
      <circle cx="232" cy="116" r="12" fill="#D9D4CC" />
      <path d="M212 166 Q212 134 232 134 Q252 134 252 166 Z" fill="#D9D4CC" />
      <path d="M246 150 L262 140" stroke="#D9D4CC" strokeWidth="7" strokeLinecap="round" />
      <g transform="translate(262 120) rotate(-12)">
        <rect x="0" y="0" width="22" height="38" rx="4" fill="#050507" />
        <rect x="2" y="3" width="18" height="32" rx="2" fill={`url(#screen-${id})`} />
        <circle cx="11" cy="15" r="4" fill={INK.cream} /><path d="M4 30 Q4 21 11 21 Q18 21 18 30 Z" fill={INK.cream} />
        <motion.circle cx="11" cy="15" r="4" fill="none" stroke={INK.green} opacity={reduce ? 0 : undefined} animate={reduce ? undefined : { r: [4, 8], opacity: [0.9, 0] }} transition={{ duration: 1.8, repeat: Infinity }} />
      </g>
      <path d="M262 124 L236 110 L240 132 Z" fill="#6CA6FF" fillOpacity=".12" />
      <rect x="120" y="168" width="40" height="4" fill="#2A2A33" /><path d="M126 172 V196 M154 172 V196" stroke="#2A2A33" strokeWidth="3" />
      <path d="M134 168 L133 154 H145 L144 168 Z" fill="#C46A2B" fillOpacity=".85" />
      {[0, 1].map((k) => <motion.path key={k} d={`M${137 + k * 5} 150 q-4 -6 0 -12 q4 -6 0 -12`} fill="none" stroke="#fff" strokeWidth="1.1" initial={{ opacity: reduce ? 0.3 : 0 }} animate={reduce ? { opacity: 0.3 } : { opacity: [0, 0.45, 0], y: [3, -8] }} transition={reduce ? { duration: 0 } : { duration: 3, repeat: Infinity, delay: k * 1.4 }} />)}
    </Svg>
  );
};

// ---------------------------------------------------------------- Health · Medicines: a bedside pill organiser
/** `days`: seven booleans, Saturday first, true when that day's doses were all taken; `today`: index into them. */
export const SceneMeds = ({ days, today, labels }: { days: boolean[]; today: number; labels: string[] }) => {
  const reduce = useReducedMotion();
  const id = 'meds';
  return (
    <Svg h={220}>
      <Defs id={id} />
      <rect width="390" height="220" fill={INK.wall} />
      <clipPath id="sc-mwin"><rect x="250" y="18" width="110" height="110" rx="55" /></clipPath>
      <g clipPath="url(#sc-mwin)"><rect x="250" y="18" width="110" height="110" fill={`url(#sky-${id})`} /><Moon x={318} y={52} r={10} bg={INK.sky1} /><Stars pts={[[270, 40], [290, 80], [340, 96]]} /></g>
      <g style={{ color: INK.cream }}><rect x="250" y="18" width="110" height="110" rx="55" fill={`url(#mash-${id})`} opacity=".3" /></g>
      <rect x="250" y="18" width="110" height="110" rx="55" fill="none" stroke="#2A2A33" strokeWidth="5" />
      <rect x="0" y="166" width="390" height="10" fill="#2A2A33" /><rect x="0" y="176" width="390" height="44" fill="#101015" />
      <path d="M40 166 V122" stroke="#3A3A44" strokeWidth="3" /><path d="M22 122 H58 L50 96 H30 Z" fill="#E9C48A" />
      <path d="M22 122 L4 166 H80 L58 122 Z" fill={INK.warm} fillOpacity=".08" />
      <path d="M304 166 L300 132 H322 L318 166 Z" fill="#9FC4FF" fillOpacity=".12" stroke={INK.cream} strokeOpacity=".5" />
      <path d="M301.5 144 H320.5" stroke="#9FC4FF" strokeOpacity=".6" />
      <g transform="translate(76 112) scale(1.4)">
        <rect x="-4" y="-4" width="128" height="40" rx="8" fill="#1E1E26" />
        {labels.map((l, i) => {
          const done = !!days[i];
          const now = i === today;
          return (
            <g key={i} transform={`translate(${i * 17.5} 0)`}>
              <rect width="15" height="32" rx="4" fill={done ? INK.warm : '#2E2E38'} fillOpacity={done ? 0.9 : 1} stroke={now ? INK.blue : 'none'} strokeWidth="1.5" />
              {!done && i >= today && <g><circle cx="5" cy="21" r="2.6" fill={INK.cream} /><circle cx="10.5" cy="25" r="2.6" fill="#FF9F0A" /></g>}
              <text x="7.5" y="12" textAnchor="middle" fontSize="7" fontWeight="800" fill={done ? '#3A2200' : '#8A8A94'}>{l}</text>
              {now && <motion.rect x="-2" y="-2" width="19" height="36" rx="5" fill="none" stroke={INK.blue} opacity={reduce ? 0.6 : undefined} animate={reduce ? undefined : { opacity: [0.9, 0.2, 0.9] }} transition={{ duration: 1.8, repeat: Infinity }} />}
            </g>
          );
        })}
      </g>
    </Svg>
  );
};

// ---------------------------------------------------------------- Health · Readings: a Cairo rooftop, the readings a constellation
export interface RoofStar { kind: string; label: string; on: boolean }
const STAR_POS: [number, number][] = [[70, 70], [150, 40], [232, 66], [300, 36], [342, 96], [250, 120]];

/** One star per vital, lit when it was logged today. Tapping a star calls `onPick` to log that vital. */
export const SceneRooftop = ({ stars, onPick, label }: { stars: RoofStar[]; onPick: (kind: string) => void; label: string }) => {
  const reduce = useReducedMotion();
  const id = 'roof';
  const pts = stars.map((s, i) => ({ ...s, p: STAR_POS[i % STAR_POS.length]! }));
  return (
    <Svg h={260} label={label}>
      <Defs id={id} />
      <rect width="390" height="260" fill={`url(#sky-${id})`} />
      <Stars pts={[[20, 20], [110, 100], [190, 20], [280, 100], [370, 30], [40, 130], [200, 110]]} />
      {pts.slice(0, -1).map((s, i) => {
        const n = pts[i + 1]!;
        const both = s.on && n.on;
        return <motion.path key={i} d={`M${s.p[0]} ${s.p[1]} L${n.p[0]} ${n.p[1]}`} stroke="#fff" strokeOpacity={both ? 0.7 : 0.16} strokeDasharray={both ? undefined : '2 5'} initial={reduce || !both ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, delay: 0.3 + i * 0.2 }} />;
      })}
      {pts.map((s, i) => {
        const [x, y] = s.p;
        const r = s.on ? 7 : 4;
        return (
          <g key={s.kind} className="sc-hit" role="button" tabIndex={0} aria-label={s.label} onClick={() => onPick(s.kind)} onKeyDown={keyTap(() => onPick(s.kind))}>
            <circle cx={x} cy={y + 6} r="22" fill="transparent" />
            {s.on && <motion.circle cx={x} cy={y} r="10" fill="#fff" fillOpacity=".1" animate={reduce ? undefined : { r: [8, 13, 8] }} transition={{ duration: 3, repeat: Infinity, delay: i * 0.4 }} />}
            <path d={`M${x} ${y - r} L${x + 1.5} ${y - 1.5} L${x + r} ${y} L${x + 1.5} ${y + 1.5} L${x} ${y + r} L${x - 1.5} ${y + 1.5} L${x - r} ${y} L${x - 1.5} ${y - 1.5} Z`} fill="#fff" fillOpacity={s.on ? 1 : 0.35} />
            <text x={x} y={y + 20} textAnchor="middle" fontSize="9" fontWeight="600" fill="#fff" fillOpacity={s.on ? 0.85 : 0.4}>{s.label}</text>
          </g>
        );
      })}
      <Skyline y={206} h={40} fill={INK.far} seed={11} lights={0.15} />
      <Minaret x={60} y={206} s={0.7} fill={INK.far} /><Minaret x={310} y={206} s={0.55} fill={INK.far} />
      <rect y="204" width="390" height="56" fill="#0B0E15" />
      <path d="M0 204 H390" stroke="#2A3142" strokeWidth="3" />
      <g fill="#141A26"><rect x="268" y="150" width="62" height="34" rx="6" /><path d="M276 184 V204 M322 184 V204 M276 194 L322 204 M322 194 L276 204" stroke="#141A26" strokeWidth="3" /></g>
      <path d="M86 204 V176" stroke="#2A3142" strokeWidth="2.5" /><path d="M70 160 Q86 192 108 166 Z" fill="#1C2333" stroke="#2A3142" /><path d="M89 176 L96 168" stroke="#2A3142" strokeWidth="2" />
      <path d="M130 172 Q195 184 252 170" fill="none" stroke="#3A4258" />
      {([[150, '#C46A2B'], [184, INK.cream], [216, '#5E8C6A']] as const).map(([x, c], i) => (
        <motion.path key={i} d={`M${x} ${176 + i} h20 v18 h-20 Z`} fill={c} fillOpacity=".75" style={{ originX: `${x + 10}px`, originY: `${176 + i}px` }} animate={reduce ? undefined : { skewX: [-4, 4, -4] }} transition={{ duration: 4 + i, repeat: Infinity, ease: 'easeInOut' }} />
      ))}
    </Svg>
  );
};

// ---------------------------------------------------------------- Profile · your family on one felucca
/** `members`: you first, then your family. The empty seat adds someone. */
export const SceneFamily = ({ members, onAdd, label, addLabel }: { members: { id: string; initials: string }[]; onAdd: () => void; label: string; addLabel: string }) => {
  const reduce = useReducedMotion();
  const id = 'family';
  const shown = members.slice(0, 5); // five fit on the boat; the list below has everyone
  const n = shown.length;
  const startX = 195 - (n * 26) / 2 - 6;
  return (
    <Svg h={250} label={label}>
      <Defs id={id} />
      <rect width="390" height="250" fill={`url(#sky-${id})`} />
      <Stars pts={[[30, 30], [90, 60], [300, 24], [350, 60], [210, 40]]} />
      <Moon x={330} y={50} r={12} bg={INK.sky1} />
      <Skyline y={150} h={58} fill={INK.far} seed={13} lights={0.14} tower={60} />
      <Minaret x={262} y={150} s={0.8} fill={INK.far} />
      <rect y="148" width="390" height="102" fill={`url(#water-${id})`} />
      {Array.from({ length: 12 }, (_, i) => <motion.rect key={i} x={(i * 61) % 390} y={160 + (i % 5) * 16} width={12 + (i % 3) * 8} height="1.3" fill={INK.warm} initial={{ opacity: 0.3 }} animate={reduce ? { opacity: 0.3 } : { opacity: [0.1, 0.5, 0.1] }} transition={reduce ? { duration: 0 } : { duration: 2.5 + (i % 4), repeat: Infinity }} />)}
      <motion.g animate={reduce ? undefined : { y: [0, -2.5, 0], rotate: [-1, 1, -1] }} transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }} style={{ originX: '195px', originY: '190px' }}>
        <path d="M188 196 V250 L262 204 Z" fill={INK.cream} fillOpacity=".06" />
        <path d="M188 186 V58 L264 176 Z" fill={INK.cream} fillOpacity=".95" />
        <path d="M188 58 L140 112" stroke={INK.cream} strokeWidth="2" />
        <path d="M188 58 V190" stroke="#8A7A62" strokeWidth="2.5" />
        <AnimatePresence initial={false}>
          {shown.map((m, i) => {
            const x = startX + i * 26;
            const you = i === 0;
            return (
              <motion.g key={m.id} initial={reduce ? false : { y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SOFT, delay: reduce ? 0 : 0.2 + i * 0.1 }}>
                <circle cx={x} cy="172" r="7" fill={you ? INK.blue : '#D9D4CC'} />
                <path d={`M${x - 9} 192 Q${x - 9} 180 ${x} 180 Q${x + 9} 180 ${x + 9} 192 Z`} fill={you ? INK.blue : '#D9D4CC'} />
                <text x={x} y="162" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#fff">{m.initials}</text>
              </motion.g>
            );
          })}
        </AnimatePresence>
        <g className="sc-hit" role="button" tabIndex={0} aria-label={addLabel} onClick={onAdd} onKeyDown={keyTap(onAdd)}>
          <circle cx={startX + n * 26} cy="178" r="16" fill="transparent" />
          <circle cx={startX + n * 26} cy="178" r="9" fill="none" stroke="#fff" strokeOpacity=".6" strokeDasharray="2 3" />
          <path d={`M${startX + n * 26 - 4} 178 h8 M${startX + n * 26} 174 v8`} stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
        </g>
        <path d="M120 190 Q195 214 272 190 Z" fill="#0A0E16" stroke={INK.cream} strokeOpacity=".5" />
      </motion.g>
    </Svg>
  );
};

// ---------------------------------------------------------------- My turn · no visit: the waiting room at night, chairs empty
export const SceneEmpty = () => {
  const id = 'empty';
  return (
    <Svg h={220}>
      <Defs id={id} />
      <rect width="390" height="220" fill={INK.wall} />
      <path d="M0 176 H390 V220 H0 Z" fill={INK.floor} />
      <clipPath id="sc-ewin"><rect x="238" y="22" width="96" height="120" rx="48" /></clipPath>
      <g clipPath="url(#sc-ewin)"><rect x="238" y="22" width="96" height="120" fill={`url(#sky-${id})`} /><Moon x={300} y={56} r={11} bg={INK.sky1} /></g>
      <g style={{ color: INK.cream }}><rect x="238" y="22" width="96" height="120" rx="48" fill={`url(#mash-${id})`} opacity=".45" /></g>
      <rect x="238" y="22" width="96" height="120" rx="48" fill="none" stroke="#2A2A33" strokeWidth="5" />
      <g style={{ color: '#9FB6D9' }}><path d="M238 178 H334 L300 220 H170 Z" fill={`url(#mash-${id})`} opacity=".18" /></g>
      <rect x="30" y="140" width="180" height="7" rx="3" fill="#2A2A33" />
      {[0, 1, 2, 3, 4].map((s) => <path key={s} d={`M${42 + s * 38} 147 V176 M${30 + s * 38} 140 V112 H${56 + s * 38} V140`} fill="none" stroke="#2A2A33" strokeWidth="3" />)}
      <g transform="translate(30 30)"><rect width="110" height="44" rx="6" fill="#050507" stroke="#2A2A33" strokeWidth="2" /><text x="55" y="27" textAnchor="middle" fontSize="13" fontWeight="800" fill="#3A3A44" letterSpacing="3">— —</text></g>
    </Svg>
  );
};

// ---------------------------------------------------------------- Doctor app · the room: the chair empty when free, a patient seated when not
export const SceneDoctorRoom = ({ free, waiting }: { free: boolean; waiting: number }) => {
  const reduce = useReducedMotion();
  const id = 'droom';
  return (
    <Svg h={220}>
      <Defs id={id} />
      <rect width="390" height="220" fill={INK.wall} />
      <path d="M0 178 H390 V220 H0 Z" fill={INK.floor} />
      <clipPath id="sc-dwin"><rect x="34" y="24" width="88" height="108" rx="44" /></clipPath>
      <g clipPath="url(#sc-dwin)"><rect x="34" y="24" width="88" height="108" fill={`url(#sky-${id})`} /><Skyline y={132} h={46} fill={INK.far} seed={15} lights={0.2} /><Moon x={96} y={52} r={8} bg={INK.sky1} /></g>
      <g style={{ color: INK.cream }}><rect x="34" y="24" width="88" height="108" rx="44" fill={`url(#mash-${id})`} opacity=".3" /></g>
      <rect x="34" y="24" width="88" height="108" rx="44" fill="none" stroke="#2A2A33" strokeWidth="5" />
      <rect x="140" y="132" width="140" height="7" fill="#2A2A33" /><path d="M148 139 V178 M272 139 V178" stroke="#2A2A33" strokeWidth="4" />
      <path d="M262 132 V104 L276 92" fill="none" stroke="#3A3A44" strokeWidth="2.5" /><path d="M270 86 L288 96 L278 102 Z" fill="#E9C48A" />
      <path d="M280 100 L236 132 H300 Z" fill={INK.warm} fillOpacity=".12" />
      <rect x="170" y="98" width="52" height="32" rx="3" fill="#050507" stroke="#2A2A33" />
      <motion.path key={free ? 'free' : 'busy'} d="M174 116 H188 L191 108 L196 124 L200 104 L204 116 H218" fill="none" stroke={free ? '#3A3A44' : INK.green} strokeWidth="1.5"
        initial={reduce || free ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={reduce || free ? { duration: 0 } : { duration: 1.6, repeat: Infinity, repeatDelay: 0.4 }} />
      <path d="M300 178 V150 H334 V178 M334 150 V118" fill="none" stroke="#3A3A44" strokeWidth="3.5" />
      <AnimatePresence>{!free && (
        <motion.g initial={reduce ? false : { opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }} transition={reduce ? { duration: 0 } : SOFT}>
          <circle cx="316" cy="110" r="9" fill="#D9D4CC" /><path d="M302 148 Q302 124 316 124 Q330 124 330 148 Z" fill="#D9D4CC" /><path d="M308 150 H296 V176 M324 150 V176" stroke="#D9D4CC" strokeWidth="5" strokeLinecap="round" fill="none" />
        </motion.g>
      )}</AnimatePresence>
      <rect x="352" y="40" width="38" height="138" fill="#2A2016" /><rect x="352" y="40" width="38" height="138" fill={INK.warm} fillOpacity=".25" />
      <path d="M352 40 L342 46 V184 L352 178" fill="#1E1E26" />
      <path d="M352 178 H390 V220 H322 Z" fill={`url(#fall-${id})`} />
      <rect x="350" y="16" width="36" height="18" rx="4" fill="#050507" stroke="#2A2A33" /><text x="368" y="29" textAnchor="middle" fontSize="10" fontWeight="800" fill={INK.warm} style={{ fontVariantNumeric: 'tabular-nums' }}>{waiting}</text>
    </Svg>
  );
};

/** A scene in its black card with the line under it. */
export const SceneCard = ({ ratio, title, sub, children }: { ratio: string; title?: string; sub?: string; children: ReactNode }) => (
  <figure className="sc-card">
    <div className="sc-stage" style={{ aspectRatio: ratio }}>{children}</div>
    {title && <figcaption className="sc-cap"><b>{title}</b>{sub && <span>{sub}</span>}</figcaption>}
  </figure>
);
