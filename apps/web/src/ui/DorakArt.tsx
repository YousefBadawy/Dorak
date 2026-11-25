import type { KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useT } from '../lib/i18n';
import { SHEET, SPRING } from './motion';
import { Sheet } from './primitives';

/**
 * Dorak · Art edition (design DorakArt.jsx): evening Cairo in white ink on black. Clinics are the lit
 * buildings and each one's live wait floats above it like an Uber pin. Every drawing respects reduced
 * motion: nothing draws itself or loops when it is on.
 */
const BLUE = '#0A84FF', GREEN = '#34C759', AMBER = '#FF9F0A';
const EASE_INK = [0.65, 0, 0.35, 1] as const;

const useInk = () => {
  const reduce = useReducedMotion();
  return (delay = 0, duration = 1.4) => (reduce ? {} : { initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 }, transition: { duration, delay, ease: EASE_INK } });
};
const wave = (y: number, amp = 3, step = 24, w = 420) => {
  let d = `M-20 ${y}`;
  for (let x = -20; x < w; x += step) d += ` q ${step / 2} ${amp * (((x / step) | 0) % 2 ? 1 : -1)} ${step} 0`;
  return d;
};
const lit = (i: number, j: number, seed: number) => ((i * 7 + j * 13 + seed * 5) % 9) < 3;
/** x, width, height of each building; clinics take them in CLINIC_SLOTS order (tallest, most central first). */
const BUILDINGS: [number, number, number][] = [[96, 36, 86], [136, 36, 118], [176, 40, 70], [220, 42, 104], [266, 34, 132], [304, 36, 90]];
const CLINIC_SLOTS = [3, 1, 4, 5, 0, 2];

const Moon = () => {
  const now = new Date();
  const h = now.getHours() + now.getMinutes() / 60;
  const t = Math.min(1, Math.max(0, ((h - 17 + 24) % 24) / 12)); // 5 PM → 5 AM across the sky
  const x = 40 + t * 310, y = 70 - Math.sin(Math.PI * t) * 34;
  return <g><circle cx={x} cy={y} r="11" fill="#fff" /><circle cx={x + 5} cy={y - 3} r="10" fill="#000" /></g>;
};
const Felucca = ({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path d="M-14 0 Q0 7 14 0 Z" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M-2 0 V-26 L12 -4 Z" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M-2 -26 L-12 -14" stroke="#fff" strokeWidth="1.2" />
  </g>
);

export interface SkyDoc { id: string; label: string; full: boolean; dim?: boolean; name: string }

/** The skyline: up to six clinics on the Nile, each with its live wait. Tap a pin to pick that doctor. */
export const Skyline = ({ docs = [], pick, onPick = () => {}, height = 360 }: { docs?: SkyDoc[]; pick?: string; onPick?: (id: string) => void; height?: number }) => {
  const ink = useInk();
  const reduce = useReducedMotion();
  const bySlot = new Map(docs.slice(0, 6).map((d, n) => [CLINIC_SLOTS[n]!, d]));
  return (
    <svg viewBox="0 0 390 300" className="art-sky" preserveAspectRatio="xMidYMax slice" style={{ height }} role="group" aria-label={docs.map((d) => `${d.name}: ${d.label}`).join(', ') || 'Cairo at night'}>
      <rect width="390" height="300" fill="#000" />
      {[[40, 30], [96, 52], [150, 22], [210, 44], [268, 18], [330, 40], [372, 64], [20, 90]].map(([x, y], i) => (
        <motion.circle key={i} cx={x} cy={y} r="1.1" fill="#fff" animate={reduce ? undefined : { opacity: [0.2, 0.9, 0.2] }} transition={{ duration: 3 + (i % 3), repeat: Infinity, delay: i * 0.4 }} />
      ))}
      <Moon />
      {/* Cairo Tower */}
      <motion.path {...ink(0.1, 1.8)} d="M58 232 L64 118 Q56 110 60 100 L80 100 Q84 110 76 118 L82 232" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
      <motion.path {...ink(0.6, 1.6)} d="M62 150 L78 170 M78 150 L62 170 M61 180 L79 200 M79 180 L61 200 M60 210 L80 228 M80 210 L60 228 M64 92 V100 M76 92 V100 M70 80 V92" fill="none" stroke="#fff" strokeWidth=".8" strokeOpacity=".6" />
      {BUILDINGS.map(([x, w, h], bi) => {
        const doc = bySlot.get(bi);
        const top = 232 - h;
        const on = !!doc && pick === doc.id;
        return (
          <g key={bi} opacity={doc?.dim ? 0.35 : 1} style={{ transition: 'opacity .3s' }}>
            <motion.path {...ink(0.2 + bi * 0.12, 1.2)} d={`M${x} 232 V${top} H${x + w} V232`} fill="none" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
            {Array.from({ length: Math.floor((h - 14) / 16) }, (_, j) => Array.from({ length: Math.floor((w - 8) / 11) }, (_, i) => {
              const lightOn = doc ? lit(i, j, bi) || j === 1 : lit(i, j, bi + 3) && j % 2 === 1;
              return <motion.rect key={`${i}-${j}`} x={x + 6 + i * 11} y={top + 10 + j * 16} width="5" height="7" rx="1" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: lightOn ? 1 : 0.18 }}
                transition={{ delay: reduce ? 0 : 1 + bi * 0.1 + j * 0.04 }} fill={lightOn ? (on ? BLUE : doc ? AMBER : '#fff') : '#fff'} fillOpacity={lightOn ? (doc ? 1 : 0.45) : 1} />;
            }))}
            {doc && (() => {
              const pw = 26 + doc.label.length * 7.5, cx = x + w / 2;
              const fill = doc.full ? '#3A3A3C' : on ? BLUE : '#fff';
              const tc = doc.full || on ? '#fff' : '#000';
              return (
                <motion.g initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, scale: on ? 1.1 : 1 }} transition={{ ...SPRING, delay: reduce ? 0 : 1.3 + bi * 0.08 }}
                  style={{ originX: `${cx}px`, originY: `${top - 12}px`, cursor: 'pointer' }} className="art-hit" role="button" tabIndex={0} aria-label={`${doc.name}: ${doc.label}`} onClick={() => onPick(doc.id)} onKeyDown={keyTap(() => onPick(doc.id))}>
                  <rect x={cx - pw / 2} y={top - 36} width={pw} height="24" rx="12" fill={fill} />
                  <path d={`M${cx - 5} ${top - 13} L${cx} ${top - 7} L${cx + 5} ${top - 13} Z`} fill={fill} />
                  <text x={cx} y={top - 20} textAnchor="middle" fontSize="12" fontWeight="700" fill={tc} style={{ fontVariantNumeric: 'tabular-nums' }}>{doc.label}</text>
                </motion.g>
              );
            })()}
          </g>
        );
      })}
      {/* the Nile */}
      <motion.path {...ink(0, 1)} d="M0 232 H390" stroke="#fff" strokeWidth="1.4" />
      {[246, 262, 280].map((y, i) => (
        <motion.path key={y} d={wave(y, 2.5 - i * 0.5)} fill="none" stroke="#fff" strokeOpacity={0.5 - i * 0.12} strokeWidth="1" strokeDasharray="14 10"
          animate={reduce ? undefined : { strokeDashoffset: [0, -48] }} transition={{ duration: 6 + i * 2, repeat: Infinity, ease: 'linear' }} />
      ))}
      <motion.g animate={reduce ? undefined : { x: [-60, 460] }} transition={{ duration: 46, repeat: Infinity, ease: 'linear' }}><Felucca x={reduce ? 120 : 0} y={256} /></motion.g>
      <motion.g animate={reduce ? undefined : { x: [460, -60] }} transition={{ duration: 70, repeat: Infinity, ease: 'linear', delay: -20 }}><Felucca x={reduce ? 300 : 0} y={276} scale={0.7} /></motion.g>
    </svg>
  );
};

// ---------------------------------------------------------------- specialty line art: each draws itself when picked
const SPEC_ART: Record<string, string> = {
  all: 'M10 14 H38 M10 24 H38 M10 34 H28',
  pediatrics: 'M24 6 C14 6 12 16 16 22 C19 26 22 28 24 30 C26 28 29 26 32 22 C36 16 34 6 24 6 Z M24 30 Q22 36 25 40 Q27 44 24 46',
  cardiology: 'M24 40 C10 30 6 22 10 15 C14 9 21 10 24 16 C27 10 34 9 38 15 C42 22 38 30 24 40 Z M12 25 H18 L21 20 L25 30 L28 24 H36',
  dermatology: 'M10 38 C10 18 22 8 40 8 C40 26 30 38 10 38 Z M10 38 L30 18 M20 28 L20 20 M25 23 L31 23',
  internal: 'M14 8 V20 C14 28 30 28 30 20 V8 M22 26 V34 C22 40 36 40 36 34 V31 M36 31 m-3 -3 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0',
  dentistry: 'M14 10 C10 10 9 16 11 22 C12 30 14 40 17 40 C20 40 20 30 24 30 C28 30 28 40 31 40 C34 40 36 30 37 22 C39 16 38 10 34 10 C30 10 28 12 24 12 C20 12 18 10 14 10 Z',
  ophthalmology: 'M6 24 C14 12 34 12 42 24 C34 36 14 36 6 24 Z M24 24 m-6 0 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0',
};
/** A stethoscope for every specialty without its own drawing. */
const DEFAULT_ART = SPEC_ART.internal!;

const SpecArt = ({ id, on }: { id: string; on: boolean }) => {
  const reduce = useReducedMotion();
  return (
    <svg viewBox="0 0 48 48" className="art-spec-ico" aria-hidden="true">
      <motion.path key={on ? 'on' : 'off'} d={SPEC_ART[id] ?? DEFAULT_ART} fill="none" stroke={on ? '#fff' : '#000'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
        initial={reduce || !on ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: EASE_INK }} />
    </svg>
  );
};

/** Specialty cards (only those with doctors), "All" first. */
export const SpecialtyRow = ({ items, value, onChange, label }: { items: { id: string; name: string; sub: string }[]; value: string; onChange: (id: string) => void; label: string }) => (
  <div className="art-specs" role="radiogroup" aria-label={label}>
    {items.map((s) => {
      const on = value === s.id;
      return (
        <motion.button key={s.id} whileTap={{ scale: 0.97 }} transition={SPRING} role="radio" aria-checked={on} onClick={() => onChange(s.id)} className={`art-spec${on ? ' on' : ''}`}>
          <SpecArt id={s.id} on={on} />
          <b dir="auto">{s.name}</b>
          <small>{s.sub}</small>
        </motion.button>
      );
    })}
  </div>
);

// ---------------------------------------------------------------- My turn: three moments, from the visit status

/** At home: your felucca sails from home to the clinic tower as your turn gets closer. */
export const HomeScene = ({ mins }: { mins: number }) => {
  const ink = useInk();
  const reduce = useReducedMotion();
  const p = Math.min(1, Math.max(0, 1 - mins / 30));
  return (
    <svg viewBox="0 0 390 240" className="art-scene q-flip" aria-hidden="true">
      <rect width="390" height="240" fill="#000" />
      <Moon />
      <motion.path {...ink(0, 1.2)} d="M24 176 V138 L50 116 L76 138 V176" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="44" y="146" width="12" height="14" rx="1.5" fill={AMBER} />
      <motion.path {...ink(0.3, 1.4)} d="M330 176 L336 74 Q328 66 332 58 L352 58 Q356 66 348 74 L354 176" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="337" y="62" width="10" height="7" rx="1" fill={p > 0.8 ? GREEN : '#fff'} fillOpacity={p > 0.8 ? 1 : 0.35} />
      <motion.path {...ink(0, 1)} d="M0 176 H390" stroke="#fff" strokeWidth="1.4" />
      {[192, 208, 224].map((y, i) => <motion.path key={y} d={wave(y, 2.2)} fill="none" stroke="#fff" strokeOpacity={0.45 - i * 0.1} strokeDasharray="14 10" animate={reduce ? undefined : { strokeDashoffset: [0, -48] }} transition={{ duration: 6 + i * 2, repeat: Infinity, ease: 'linear' }} />)}
      <path d="M60 196 H330" stroke="#fff" strokeOpacity=".25" strokeDasharray="2 7" strokeLinecap="round" strokeWidth="2" />
      <motion.path d="M60 196 H330" stroke="#fff" strokeWidth="2" strokeLinecap="round" initial={false} animate={{ pathLength: p }} transition={SHEET} />
      <motion.g initial={false} animate={{ x: 60 + p * 270 }} transition={SHEET}>
        <motion.g animate={reduce ? undefined : { y: [0, -2, 0], rotate: [-2, 2, -2] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}><Felucca x={0} y={192} /></motion.g>
      </motion.g>
    </svg>
  );
};

/** Waiting room: chairs in a row, the door on the right; people move up as each one goes in. */
export const RoomScene = ({ pos, room, you }: { pos: number; room: string; you: string }) => {
  const ink = useInk();
  const people = Array.from({ length: Math.min(6, Math.max(1, pos) + 1) }, (_, i) => i); // before you, you, one behind
  return (
    <svg viewBox="0 0 390 240" className="art-scene q-flip" aria-hidden="true">
      <rect width="390" height="240" fill="#000" />
      <motion.path {...ink(0, 1)} d="M0 196 H390" stroke="#fff" strokeWidth="1.4" />
      <motion.path {...ink(0.2, 1.2)} d="M330 196 V86 H376 V196" fill="none" stroke="#fff" strokeWidth="1.4" />
      <rect x="333" y="89" width="40" height="107" fill={AMBER} fillOpacity=".12" />
      <circle cx="366" cy="144" r="2.2" fill="#fff" />
      <text x="353" y="76" textAnchor="middle" fontSize="10" fontWeight="600" fill="#fff" fillOpacity=".6" className="q-flip" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>{room}</text>
      {Array.from({ length: 6 }, (_, i) => { const x = 280 - i * 46; return <motion.path key={i} {...ink(0.3 + i * 0.08, 0.9)} d={`M${x - 14} 196 V170 H${x + 14} V196 M${x + 14} 170 V146`} fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.2" strokeLinejoin="round" />; })}
      {people.map((i) => {
        const me = i === Math.max(1, pos) - 1;
        return (
          <motion.g key={i} initial={false} animate={{ x: 280 - i * 46 }} transition={SHEET}>
            <circle cx="0" cy="138" r="8" fill={me ? BLUE : '#fff'} />
            <path d="M-10 168 Q-10 150 0 150 Q10 150 10 168 Z" fill={me ? BLUE : '#fff'} fillOpacity={me ? 1 : 0.85} />
            {me && <text x="0" y="118" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff" className="q-flip" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>{you}</text>}
          </motion.g>
        );
      })}
    </svg>
  );
};

/** Inside: the door is open and a calm heartbeat line draws again and again. */
export const InsideScene = () => {
  const reduce = useReducedMotion();
  return (
    <svg viewBox="0 0 390 240" className="art-scene q-flip" aria-hidden="true">
      <rect width="390" height="240" fill="#000" />
      <path d="M150 196 V70 H240 V196" fill="none" stroke="#fff" strokeWidth="1.4" />
      <rect x="153" y="73" width="84" height="123" fill={AMBER} fillOpacity=".16" />
      <path d="M153 73 L120 84 V206 L153 196" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M0 196 H390" stroke="#fff" strokeWidth="1.4" />
      <motion.path d="M20 150 H130 L140 132 L150 168 L160 120 L170 150 H230 L240 138 L250 160 L258 150 H370" fill="none" stroke={GREEN} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={reduce ? undefined : { duration: 2.4, repeat: Infinity, repeatDelay: 0.6, ease: 'easeInOut' }} />
    </svg>
  );
};

// ---------------------------------------------------------------- the booking ticket

export const TicketSheet = ({ open, onClose, onSee, doctor, when, place, number, fee }: {
  open: boolean; onClose: () => void; onSee: () => void; doctor: string; when: string; place: string; number: number | string; fee: string;
}) => {
  const i = useT();
  const reduce = useReducedMotion();
  return (
    <Sheet open={open} onClose={onClose} title={i.t('art.booked')} closeLabel={i.t('md.close')}>
      <motion.div className="art-ticket" initial={reduce ? false : { y: 40, opacity: 0, rotate: -2 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ ...SHEET, delay: 0.15 }}>
        <div className="art-ticket-top">
          <small dir="auto">{doctor}</small>
          <b dir="auto">{when}</b>
          <small dir="auto">{place}</small>
        </div>
        <div className="art-ticket-cut" aria-hidden="true"><span /><i /><span /></div>
        <div className="art-ticket-bottom">
          <div><small>{i.t('art.number')}</small><b className="art-tnum" dir="ltr">#{number}</b></div>
          <div className="art-end"><small>{i.t('art.fee')}</small><span className="art-tnum">{fee}</span></div>
        </div>
        <motion.div className="art-stamp" initial={reduce ? false : { scale: 2.2, opacity: 0, rotate: -30 }} animate={{ scale: 1, opacity: 1, rotate: -12 }} transition={{ type: 'spring', stiffness: 420, damping: 18, delay: reduce ? 0 : 0.7 }}>{i.t('art.stamp')}</motion.div>
      </motion.div>
      <p className="art-ticket-note">{i.t('art.ticketNote')}</p>
      <motion.button whileTap={{ scale: 0.97 }} transition={SPRING} className="md-save" onClick={onSee}>{i.t('art.seeTurn')}</motion.button>
    </Sheet>
  );
};

// ---------------------------------------------------------------- Health: your vitals are a constellation

/** Star spots on a 390×260 sky, taken in order by the vitals the patient logs. */
const STAR_SPOTS: [number, number][] = [[104, 104], [270, 84], [200, 186], [326, 170], [60, 190], [170, 60]];
const keyTap = (run: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } };

export interface SkyStar { kind: string; name: string; value?: string; unit: string }

/** One star per vital, lit when there is a reading. Tap a star to log that vital. */
export const HealthSky = ({ stars, onPick, label }: { stars: SkyStar[]; onPick: (kind: string) => void; label: string }) => {
  const ink = useInk();
  const reduce = useReducedMotion();
  const pts = stars.slice(0, STAR_SPOTS.length).map((s, n) => ({ ...s, x: STAR_SPOTS[n]![0], y: STAR_SPOTS[n]![1] }));
  return (
    <svg viewBox="0 0 390 260" className="art-sky" preserveAspectRatio="xMidYMid slice" role="group" aria-label={label}>
      <rect width="390" height="260" fill="#000" />
      {[[30, 30], [140, 130], [240, 24], [360, 90], [50, 240], [300, 230], [190, 120], [350, 30]].map(([x, y], i) => (
        <motion.circle key={i} cx={x} cy={y} r=".9" fill="#fff" animate={reduce ? undefined : { opacity: [0.15, 0.7, 0.15] }} transition={{ duration: 3 + (i % 3), repeat: Infinity, delay: i * 0.5 }} />
      ))}
      <Moon />
      {pts.length > 1 && pts.map((a, n) => {
        if (pts.length === 2 && n === 1) return null;
        const b = pts[(n + 1) % pts.length]!;
        const both = !!a.value && !!b.value;
        return <motion.path key={a.kind} {...(both ? ink(0.2 + n * 0.15, 0.8) : {})} d={`M${a.x} ${a.y} L${b.x} ${b.y}`} stroke="#fff" strokeOpacity={both ? 0.8 : 0.18} strokeWidth={both ? 1.2 : 1} strokeDasharray={both ? undefined : '2 5'} />;
      })}
      {pts.map(({ kind, name, value, unit, x, y }) => {
        const on = !!value;
        const r = on ? 7 : 4;
        return (
          <g key={kind} className="art-hit" role="button" tabIndex={0} aria-label={on ? `${name}: ${value} ${unit}` : name} onClick={() => onPick(kind)} onKeyDown={keyTap(() => onPick(kind))}>
            <circle cx={x} cy={y} r="22" fill="transparent" />
            {on && <motion.circle cx={x} cy={y} r="9" fill="#fff" fillOpacity=".12" animate={reduce ? undefined : { r: [9, 13, 9] }} transition={{ duration: 3, repeat: Infinity }} />}
            <path d={`M${x} ${y - r} L${x + 1.4} ${y - 1.4} L${x + r} ${y} L${x + 1.4} ${y + 1.4} L${x} ${y + r} L${x - 1.4} ${y + 1.4} L${x - r} ${y} L${x - 1.4} ${y - 1.4} Z`} fill="#fff" fillOpacity={on ? 1 : 0.35} />
            <text x={x} y={y + 24} textAnchor="middle" fontSize="11" fontWeight="600" fill="#fff" fillOpacity={on ? 0.9 : 0.45}>{on ? `${value} ${unit}` : name}</text>
          </g>
        );
      })}
    </svg>
  );
};

// ---------------------------------------------------------------- Medicines: a string of fanous lanterns

const Lantern = ({ x, on, i }: { x: number; on: boolean; i: number }) => {
  const reduce = useReducedMotion();
  const sway = on && !reduce;
  return (
    <motion.g style={{ originX: `${x}px`, originY: '0px' }} animate={sway ? { rotate: [-3, 3, -3] } : { rotate: 0 }} transition={sway ? { duration: 3.2 + i * 0.4, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}>
      <path d={`M${x} 22 V36`} stroke="#fff" strokeOpacity=".6" />
      <g transform={`translate(${x} 36)`}>
        <path d="M-6 0 L6 0 L9 8 L-9 8 Z" fill="none" stroke="#fff" strokeWidth="1.3" strokeLinejoin="round" />
        <motion.path d="M-9 8 L-13 22 L-9 36 L9 36 L13 22 L9 8 Z" stroke="#fff" strokeWidth="1.3" strokeLinejoin="round" initial={false} animate={{ fill: on ? AMBER : 'rgba(255,159,10,0)' }} transition={{ duration: reduce ? 0 : 0.5 }} />
        <path d="M0 8 V36 M-13 22 H13" stroke={on ? '#000' : '#fff'} strokeOpacity={on ? 0.35 : 0.4} strokeWidth="1" />
        <path d="M-6 36 L6 36 L3 42 L-3 42 Z" fill="none" stroke="#fff" strokeWidth="1.3" strokeLinejoin="round" />
      </g>
    </motion.g>
  );
};

export interface LanternDose { key: string; name: string; time: string; taken: boolean }

/** Today's doses as lanterns: each one lights up when its dose is taken. Tap a name to mark it. */
export const Lanterns = ({ doses, onTap, onAdd, max = 6 }: { doses: LanternDose[]; onTap: (key: string) => void; onAdd: () => void; max?: number }) => {
  const i = useT();
  const shown = doses.slice(0, max);
  const list: { key: string; taken?: boolean }[] = shown.length ? shown : [{ key: 'g1' }, { key: 'g2' }, { key: 'g3' }];
  const step = 300 / list.length;
  const done = doses.filter((d) => d.taken).length;
  return (
    <div className="art-lanterns">
      <div className="art-lan-head">
        <span>{doses.length ? i.t('art.lit', { n: done, total: doses.length }) : i.t('art.lightOne')}</span>
        {doses.length > 0 && done === doses.length && <span className="art-done">{i.t('art.allDone')}</span>}
      </div>
      <svg viewBox="0 0 390 96" className="art-lan-svg" aria-hidden="true">
        <path d="M20 20 Q195 34 370 20" fill="none" stroke="#fff" strokeOpacity=".5" />
        {list.map((d, n) => <Lantern key={d.key} x={45 + step / 2 + n * step} on={!!d.taken} i={n} />)}
      </svg>
      <div className="art-lan-row" style={{ gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` }}>
        {shown.length ? shown.map((d) => (
          <button key={d.key} onClick={() => onTap(d.key)} aria-pressed={d.taken} className="art-lan-btn">
            <b dir="auto">{d.name}</b>
            <small className={d.taken ? 'on' : ''}>{d.taken ? i.t('art.taken') : `${d.time} · ${i.t('art.take')}`}</small>
          </button>
        )) : <button onClick={onAdd} className="art-lan-add">{i.t('art.addMed')}</button>}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- Profile: your family sails together

/** You and up to three family members as feluccas; the dashed sail adds someone. */
export const Fleet = ({ me, family, onAdd, label, addLabel }: { me: string; family: { id: string; initials: string }[]; onAdd: () => void; label: string; addLabel: string }) => {
  const ink = useInk();
  const reduce = useReducedMotion();
  const boats = [{ id: 'me', initials: me, big: true }, ...family.slice(0, 3).map((f) => ({ ...f, big: false }))];
  const gap = 70;
  const start = 195 - ((boats.length + 1) * gap) / 2 + gap / 2;
  return (
    <svg viewBox="0 0 390 240" className="art-sky" preserveAspectRatio="xMidYMax slice" role="group" aria-label={label}>
      <rect width="390" height="240" fill="#000" />
      <Moon />
      <motion.path {...ink(0, 1)} d="M0 182 H390" stroke="#fff" strokeOpacity=".35" />
      {[198, 214, 230].map((y, i) => <motion.path key={y} d={wave(y, 2.2)} fill="none" stroke="#fff" strokeOpacity={0.45 - i * 0.1} strokeDasharray="14 10" animate={reduce ? undefined : { strokeDashoffset: [0, -48] }} transition={{ duration: 6 + i * 2, repeat: Infinity, ease: 'linear' }} />)}
      {boats.map((b, i) => {
        const x = start + i * gap;
        return (
          <motion.g key={b.id} initial={reduce ? false : { x: -120, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ ...SHEET, delay: reduce ? 0 : 0.2 + i * 0.12 }}>
            <motion.g animate={reduce ? undefined : { y: [0, -2.5, 0], rotate: [-1.5, 1.5, -1.5] }} transition={{ duration: 3 + i * 0.5, repeat: Infinity, ease: 'easeInOut' }} style={{ originX: `${x}px`, originY: '196px' }}>
              <g transform={`translate(${x} 196) scale(${b.big ? 1.25 : 1})`}>
                <path d="M-22 0 Q0 10 22 0 Z" fill="#fff" />
                <path d="M-3 0 V-56 L24 -6 Z" fill={b.big ? '#fff' : 'none'} stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
                <path d="M-3 -56 L-22 -32" stroke="#fff" strokeWidth="1.3" />
                <text x="8" y="-16" textAnchor="middle" fontSize="11" fontWeight="700" fill={b.big ? '#000' : '#fff'}>{b.initials}</text>
              </g>
            </motion.g>
          </motion.g>
        );
      })}
      <g transform={`translate(${start + boats.length * gap} 196)`} className="art-hit" role="button" tabIndex={0} aria-label={addLabel} onClick={onAdd} onKeyDown={keyTap(onAdd)}>
        <rect x="-26" y="-64" width="56" height="76" fill="transparent" />
        <path d="M-3 0 V-50 L22 -6 Z" fill="none" stroke="#fff" strokeOpacity=".5" strokeDasharray="3 4" strokeLinejoin="round" />
        <path d="M2 -20 H12 M7 -25 V-15" stroke="#fff" strokeOpacity=".8" strokeWidth="1.5" strokeLinecap="round" />
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------- Video: the skyline becomes a call

export const VideoArt = ({ height = 230 }: { height?: number }) => {
  const ink = useInk();
  const reduce = useReducedMotion();
  return (
    <svg viewBox="0 0 390 230" className="art-sky q-flip" preserveAspectRatio="xMidYMax slice" aria-hidden="true" style={{ height }}>
      <rect width="390" height="230" fill="#000" />
      <Moon />
      <motion.path {...ink(0, 1.2)} d="M40 196 V96 H130 V196 M85 96 V196 M40 146 H130" fill="none" stroke="#fff" strokeOpacity=".35" />
      <motion.path {...ink(0.2, 1)} d="M150 196 V176 Q150 168 158 168 H230 Q238 168 238 176 V196 M150 184 H238" fill="none" stroke="#fff" strokeOpacity=".5" />
      <motion.rect {...ink(0.3, 1.2)} x="250" y="58" width="88" height="150" rx="16" fill="none" stroke="#fff" strokeWidth="1.5" />
      <path d="M282 66 H306" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="294" cy="112" r="15" fill="none" stroke="#fff" strokeWidth="1.4" />
      <path d="M266 164 Q266 136 294 136 Q322 136 322 164" fill="none" stroke="#fff" strokeWidth="1.4" />
      <path d="M288 140 V152 Q288 158 294 158 Q300 158 300 152 V146" fill="none" stroke="#fff" strokeWidth="1.1" />
      <motion.circle cx="294" cy="112" r="15" fill="none" stroke={GREEN} strokeWidth="1.5" animate={reduce ? undefined : { r: [15, 22, 15], opacity: [0.9, 0, 0.9] }} transition={{ duration: 2, repeat: Infinity }} />
      <rect x="262" y="74" width="34" height="14" rx="7" fill={GREEN} />
      <text x="279" y="84" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#000" className="q-flip" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>LIVE</text>
      <circle cx="294" cy="190" r="8" fill="#FF3B30" />
      <path d="M0 196 H250 M338 196 H390" stroke="#fff" strokeWidth="1.4" />
    </svg>
  );
};
