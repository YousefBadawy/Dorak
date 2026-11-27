import type { KeyboardEvent, ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * The shared drawing kit for Dorak's illustrated scenes (TurnArt, DorakScenes): one evening in Cairo,
 * navy night, warm window light, mashrabiya lattice. Pure drawing, no data.
 */
export const INK = { sky1: '#0D1626', sky2: '#1C2B42', far: '#1B2638', mid: '#121A28', near: '#090D15', wall: '#14141A', floor: '#0C0C10', warm: '#FFB547', cream: '#F4EFE6', blue: '#0A84FF', green: '#34C759', red: '#FF3B30' };
export const SOFT = { type: 'spring', stiffness: 200, damping: 28 } as const;

/** Mashrabiya lattice, sky, light falloff, water and a phone screen; ids are suffixed so scenes don't clash. */
export const Defs = ({ id }: { id: string }) => (
  <defs>
    <pattern id={`mash-${id}`} width="18" height="18" patternUnits="userSpaceOnUse">
      <path d="M9 1.5 L11.2 6.8 L16.5 9 L11.2 11.2 L9 16.5 L6.8 11.2 L1.5 9 L6.8 6.8 Z" fill="none" stroke="currentColor" strokeWidth=".9" />
      <path d="M0 0 L4 4 M18 0 L14 4 M0 18 L4 14 M18 18 L14 14" stroke="currentColor" strokeWidth=".9" />
      <circle cx="9" cy="9" r="1.3" fill="currentColor" />
    </pattern>
    <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={INK.sky1} /><stop offset="1" stopColor={INK.sky2} /></linearGradient>
    <linearGradient id={`fall-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={INK.warm} stopOpacity=".34" /><stop offset="1" stopColor={INK.warm} stopOpacity="0" /></linearGradient>
    <linearGradient id={`water-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#13203A" /><stop offset="1" stopColor="#070A12" /></linearGradient>
    <linearGradient id={`screen-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2B5C9E" /><stop offset="1" stopColor="#0E2747" /></linearGradient>
  </defs>
);

export const Stars = ({ pts }: { pts: [number, number, number?][] }) => {
  const reduce = useReducedMotion();
  return <>{pts.map(([x, y, r = 0.9], i) => <motion.circle key={i} cx={x} cy={y} r={r} fill="#fff" opacity={reduce ? 0.6 : undefined} animate={reduce ? undefined : { opacity: [0.2, 0.9, 0.2] }} transition={{ duration: 2.5 + (i % 4), repeat: Infinity, delay: i * 0.3 }} />)}</>;
};

export const Moon = ({ x, y, r = 10, bg }: { x: number; y: number; r?: number; bg: string }) => <g><circle cx={x} cy={y} r={r} fill={INK.cream} /><circle cx={x + r * 0.45} cy={y - r * 0.25} r={r * 0.92} fill={bg} /></g>;

/** A band of buildings with lit windows; deterministic so it doesn't flicker on re-render. */
export const Skyline = ({ y, h, fill, seed = 1, lights = 0.25, width = 390, tower }: { y: number; h: number; fill: string; seed?: number; lights?: number; width?: number; tower?: number }) => {
  const blocks: [number, number, number][] = [];
  let x = -10, k = seed;
  while (x < width + 10) { k = (k * 9301 + 49297) % 233280; const w = 18 + (k % 26); const bh = h * (0.45 + ((k >> 3) % 55) / 100); blocks.push([x, w, bh]); x += w + 2; }
  return (
    <g>
      {tower !== undefined && (<g fill={fill}><path d={`M${tower} ${y} L${tower + 4} ${y - h * 1.9} L${tower - 2} ${y - h * 1.95} Q${tower + 6} ${y - h * 2.25} ${tower + 14} ${y - h * 1.95} L${tower + 8} ${y - h * 1.9} L${tower + 12} ${y} Z`} /><rect x={tower + 5} y={y - h * 2.3} width="2" height={h * 0.15} /></g>)}
      {blocks.map(([bx, w, bh], i) => (
        <g key={i}>
          <rect x={bx} y={y - bh} width={w} height={bh + 2} fill={fill} />
          {Array.from({ length: Math.max(0, Math.floor(bh / 9) - 1) }, (_, r) => Array.from({ length: Math.floor((w - 4) / 6) }, (_, c) => ((i * 7 + r * 5 + c * 3 + seed) % 11) / 11 < lights &&
            <rect key={`${r}-${c}`} x={bx + 3 + c * 6} y={y - bh + 5 + r * 9} width="2.4" height="3.4" fill={INK.warm} fillOpacity={0.55 + ((r + c) % 3) * 0.15} />))}
        </g>
      ))}
    </g>
  );
};

export const Minaret = ({ x, y, s = 1, fill }: { x: number; y: number; s?: number; fill: string }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill}>
    <rect x="-5" y="-70" width="10" height="70" /><rect x="-7" y="-74" width="14" height="4" /><rect x="-4" y="-96" width="8" height="22" />
    <rect x="-6" y="-99" width="12" height="3" /><path d="M-3 -99 Q0 -112 3 -99 Z" /><rect x="-.6" y="-118" width="1.2" height="8" />
  </g>
);

export const Palm = ({ x, y, s = 1, fill }: { x: number; y: number; s?: number; fill: string }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill="none" stroke={fill} strokeLinecap="round">
    <path d="M0 0 Q4 -40 2 -78" strokeWidth="5" />
    {[[-30, -70], [-26, -92], [0, -100], [26, -92], [32, -72], [14, -60], [-14, -60]].map(([dx = 0, dy = 0], i) => <path key={i} d={`M2 -78 Q${dx / 2} ${-86 + (dy + 78) / 3} ${dx} ${dy}`} strokeWidth="3.5" />)}
  </g>
);

export const Lamp = ({ x, y, h = 70, on = true }: { x: number; y: number; h?: number; on?: boolean }) => (
  <g>
    <path d={`M${x} ${y} V${y - h} q0 -6 8 -6 h4`} fill="none" stroke="#4A5266" strokeWidth="2" />
    {on && <path d={`M${x + 12} ${y - h - 4} L${x - 8} ${y} H${x + 32} Z`} fill={INK.warm} fillOpacity=".07" />}
    <circle cx={x + 12} cy={y - h - 4} r="3" fill={on ? INK.warm : '#3A3A44'} />
  </g>
);

/** The scene canvas: 390 wide, never mirrored (its labels anchor from the left, also in Arabic). A scene
 *  with tappable parts passes `label` so screen readers reach them; the others are decoration. */
export const Svg = ({ children, h = 240, label }: { children: ReactNode; h?: number; label?: string }) => (
  <svg viewBox={`0 0 390 ${h}`} className="sc-svg" preserveAspectRatio="xMidYMid slice" {...(label ? { role: 'group', 'aria-label': label } : { 'aria-hidden': true })}>{children}</svg>
);

/** Enter or Space on an SVG "button". */
export const keyTap = (run: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } };
