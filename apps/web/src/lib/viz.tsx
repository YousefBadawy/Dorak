import { useEffect, useId, useRef, useState, type RefObject } from 'react';

/**
 * Dorak's visual building blocks: score ring, self-drawing trend charts, the anatomical heart,
 * the rotating DNA, the insights orb and a segmented control. All SVG + CSS (light, no 3D engine),
 * and every animation stops under "reduce motion".
 */

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts up from 0 to `value` once, with an ease-out. */
export const useCountUp = (value: number, ms = 900) => {
  const [v, setV] = useState(reduced() ? value : 0);
  useEffect(() => {
    if (reduced()) { setV(value); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setV(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return v;
};

/** Segmented control (Live / Trends, Week / Month / Year). */
export const Segmented = <T extends string>({ options, value, onChange, label }: { options: [T, string][]; value: T; onChange: (v: T) => void; label: string }) => (
  <div className="seg" role="tablist" aria-label={label}>
    {options.map(([id, text]) => (
      <button key={id} role="tab" aria-selected={value === id} className={`seg-btn${value === id ? ' on' : ''}`} onClick={() => onChange(id)}>{text}</button>
    ))}
    <span className="seg-thumb" style={{ width: `calc((100% - 8px) / ${options.length})`, ['--i' as string]: Math.max(0, options.findIndex(([id]) => id === value)) }} aria-hidden="true" />
  </div>
);

/** A soft line through values; a gentle ghost wave when there are fewer than two. */
export const MiniWave = ({ values, className }: { values: number[]; className?: string }) => {
  const W = 120, H = 34;
  const vs = values.length >= 2 ? values : [3, 5, 4, 6, 4, 5, 3, 5];
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const pts = vs.map((v, n) => [(n / (vs.length - 1)) * W, H - 4 - ((v - lo) / span) * (H - 8)] as const);
  return (
    <svg className={`mini-wave${values.length >= 2 ? '' : ' ghost'} ${className ?? ''}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={smooth(pts)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

const smooth = (pts: readonly (readonly [number, number])[]) => pts.map(([x, y], n) => {
  if (n === 0) return `M${x.toFixed(1)} ${y.toFixed(1)}`;
  const [px, py] = pts[n - 1]!;
  const mx = (px + x) / 2;
  return `C${mx.toFixed(1)} ${py.toFixed(1)} ${mx.toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
}).join(' ');

/** Circular score that fills in and counts up. */
export const ScoreRing = ({ score, size = 112, stroke = 10 }: { score: number; size?: number; stroke?: number }) => {
  const id = useId().replace(/:/g, '');
  const v = useCountUp(score);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg className="score-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${score} / 100`}>
      <defs>
        <linearGradient id={`sr${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8fb0ff" /><stop offset="1" stopColor="#2457f5" /></linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(36,87,245,0.1)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#sr${id})`} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </svg>
  );
};

export interface TrendPoint { label: string; value: number | null }

/** Area chart with axis labels; the line draws itself and the latest value sits in a bubble. */
export const AreaTrend = ({ points, height = 170, min, max, unit = '', ariaLabel }: { points: TrendPoint[]; height?: number; min?: number; max?: number; unit?: string; ariaLabel: string }) => {
  const id = useId().replace(/:/g, '');
  const W = 320, H = height, L = 30, B = 22, T = 26;
  const known = points.map((p) => p.value).filter((v): v is number => v !== null);
  if (known.length === 0) return null;
  const lo = min ?? Math.floor(Math.min(...known) * 0.95);
  const hi = max ?? Math.ceil(Math.max(...known) * 1.05);
  const span = hi - lo || 1;
  const x = (n: number) => L + (points.length === 1 ? (W - L) / 2 : (n / (points.length - 1)) * (W - L - 8));
  const y = (v: number) => T + (1 - (v - lo) / span) * (H - T - B);
  const pts = points.flatMap((p, n) => (p.value === null ? [] : [[x(n), y(p.value)] as const]));
  const line = smooth(pts);
  const last = pts[pts.length - 1]!;
  const lastV = known[known.length - 1]!;
  const ticks = [hi, Math.round((hi + lo) / 2), lo];
  const every = Math.ceil(points.length / 7);
  return (
    <svg className="area-trend" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={ariaLabel}>
      <defs>
        <linearGradient id={`at${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2457f5" stopOpacity="0.22" /><stop offset="1" stopColor="#2457f5" stopOpacity="0" /></linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(12,22,51,0.07)" />
          <text x={0} y={y(t) + 4} fontSize="10.5" fill="#6b7896">{t}</text>
        </g>
      ))}
      {pts.length > 1 && <path className="at-area" d={`${line} L${last[0].toFixed(1)} ${H - B} L${pts[0]![0].toFixed(1)} ${H - B} Z`} fill={`url(#at${id})`} />}
      {pts.length > 1 && <path className="at-line" d={line} fill="none" stroke="#2457f5" strokeWidth="2.5" strokeLinecap="round" pathLength={1} />}
      {pts.map(([px, py], n) => <circle key={n} cx={px} cy={py} r={n === pts.length - 1 ? 5 : 3} fill="#fff" stroke="#2457f5" strokeWidth="2" className={n === pts.length - 1 ? 'at-last' : 'at-dot'} />)}
      <g className="at-bubble" transform={`translate(${Math.min(W - 26, Math.max(L + 26, last[0]))} ${Math.max(14, last[1] - 20)})`}>
        <rect x="-26" y="-13" width="52" height="24" rx="12" fill="#fff" stroke="rgba(36,87,245,0.18)" />
        <text y="4" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#0c1633">{lastV}{unit}</text>
      </g>
      {points.map((p, n) => (n % every === 0 || n === points.length - 1) && (
        <text key={n} x={x(n)} y={H - 4} textAnchor="middle" fontSize="10.5" fill="#6b7896">{p.label}</text>
      ))}
    </svg>
  );
};

/** Anatomical heart in translucent blue with a warm glowing core; beats and has slow orbit rings. */
export const AnatomyHeart = ({ size = 220, bpm = 72 }: { size?: number; bpm?: number }) => {
  const id = useId().replace(/:/g, '');
  const beat = `${Math.max(0.45, Math.min(1.5, 60 / Math.max(40, bpm)))}s`;
  return (
    <svg className="anat-heart" width={size} height={size} viewBox="0 0 240 240" aria-hidden="true" style={{ ['--beat' as string]: beat }}>
      <defs>
        <radialGradient id={`hb${id}`} cx="45%" cy="40%" r="70%">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="0.45" stopColor="#9fb7ff" stopOpacity="0.75" />
          <stop offset="1" stopColor="#2457f5" stopOpacity="0.9" />
        </radialGradient>
        <radialGradient id={`hc${id}`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ff5d8f" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="#ff8db0" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ff8db0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`hv${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c9d6ff" /><stop offset="1" stopColor="#3d6bff" /></linearGradient>
        <filter id={`hg${id}`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="10" /></filter>
      </defs>
      <ellipse className="anat-orbit o1" cx="120" cy="128" rx="112" ry="30" fill="none" stroke="#8fb0ff" strokeOpacity="0.55" />
      <ellipse className="anat-orbit o2" cx="120" cy="128" rx="96" ry="44" fill="none" stroke="#8fb0ff" strokeOpacity="0.35" />
      <ellipse cx="120" cy="140" rx="70" ry="64" fill="#2457f5" opacity="0.2" filter={`url(#hg${id})`} />
      {/* great vessels */}
      <path d="M104 70 C 100 42 116 26 138 30 C 160 34 168 52 160 74" fill="none" stroke={`url(#hv${id})`} strokeWidth="16" strokeLinecap="round" opacity="0.9" />
      <path d="M118 34 L 114 12 M134 30 L 136 8 M150 38 L 160 18" stroke={`url(#hv${id})`} strokeWidth="8" strokeLinecap="round" opacity="0.85" />
      <path d="M90 78 C 78 64 70 52 74 38" fill="none" stroke={`url(#hv${id})`} strokeWidth="12" strokeLinecap="round" opacity="0.8" />
      <g className="anat-beat">
        <path d="M120 214 C 76 190 44 156 48 116 C 52 80 82 66 106 76 C 116 80 120 86 124 92 C 132 80 150 68 172 74 C 200 82 206 118 194 148 C 182 176 152 198 120 214 Z"
          fill={`url(#hb${id})`} stroke="#ffffff" strokeOpacity="0.85" strokeWidth="1.5" />
        <ellipse className="anat-core" cx="122" cy="142" rx="46" ry="42" fill={`url(#hc${id})`} />
        <path d="M84 104 C 96 132 104 160 118 192" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="2" />
        <path d="M150 96 C 160 120 158 150 146 176" fill="none" stroke="#2f5bf0" strokeOpacity="0.55" strokeWidth="2" />
        <path d="M70 110 C 80 92 96 86 108 90" fill="none" stroke="#ffffff" strokeOpacity="0.8" strokeWidth="5" strokeLinecap="round" />
      </g>
      {[[40, 70], [204, 60], [214, 168], [30, 176], [120, 228]].map(([cx, cy], n) => (
        <circle key={n} className="anat-spark" style={{ animationDelay: `${n * 0.6}s` }} cx={cx} cy={cy} r={n % 2 ? 3 : 4.5} fill="#ffffff" stroke="#8fb0ff" />
      ))}
    </svg>
  );
};

/** DNA double helix that slowly rotates (beads move around the axis) and floats. */
export const DnaHelix = ({ height = 300, className }: { height?: number; className?: string }) => {
  const id = useId().replace(/:/g, '');
  const [phase, setPhase] = useState(0);
  const raf = useRef(0);
  useEffect(() => {
    if (reduced()) return;
    const t0 = performance.now();
    const tick = (t: number) => { setPhase(((t - t0) / 1000) * 0.9); raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, []);
  const n = 18;
  const rows = Array.from({ length: n }, (_, i) => {
    const a = i * 0.55 + phase;
    const y = 12 + i * ((height - 24) / (n - 1));
    return { y, x1: 60 + 40 * Math.sin(a), x2: 60 - 40 * Math.sin(a), z: Math.cos(a) };
  });
  return (
    <svg className={`dna ${className ?? ''}`} viewBox={`0 0 120 ${height}`} aria-hidden="true">
      <defs>
        <radialGradient id={`dg${id}`} cx="38%" cy="32%" r="75%"><stop offset="0" stopColor="#fff" /><stop offset="0.45" stopColor="#a9c0ff" /><stop offset="1" stopColor="#2457f5" /></radialGradient>
        <radialGradient id={`dl${id}`} cx="38%" cy="32%" r="75%"><stop offset="0" stopColor="#fff" stopOpacity="0.9" /><stop offset="1" stopColor="#8fb0ff" stopOpacity="0.6" /></radialGradient>
      </defs>
      {rows.map((r, i) => <line key={`l${i}`} x1={r.x1} x2={r.x2} y1={r.y} y2={r.y} stroke="#9db4ff" strokeOpacity={0.35 + 0.3 * (1 - Math.abs(r.z))} strokeWidth="3" strokeLinecap="round" />)}
      {rows.map((r, i) => {
        const front = r.z >= 0;
        const big = 5.5 + 3 * Math.abs(r.z), small = 4 + 1.5 * (1 - Math.abs(r.z));
        return (
          <g key={`b${i}`}>
            <circle cx={r.x2} cy={r.y} r={front ? small : big} fill={`url(#${front ? `dl${id}` : `dg${id}`})`} />
            <circle cx={r.x1} cy={r.y} r={front ? big : small} fill={`url(#${front ? `dg${id}` : `dl${id}`})`} />
          </g>
        );
      })}
    </svg>
  );
};

/** Glowing orb for insights; spins faster and shows "thinking" while `busy`. */
export const InsightOrb = ({ busy = false, size = 64 }: { busy?: boolean; size?: number }) => (
  <span className={`orb${busy ? ' busy' : ''}`} style={{ width: size, height: size }} aria-hidden="true">
    <span className="orb-ring r1" /><span className="orb-ring r2" />
    <span className="orb-core" />
  </span>
);

/**
 * Burst art: slowly turning sunburst rays, rings that pulse outwards and sparkles that twinkle.
 * Sits behind a hero moment (queue number, health score). `tone` picks the colour family.
 */
export const Burst = ({ tone = 'blue', className = '' }: { tone?: 'blue' | 'violet' | 'coral' | 'mint' | 'light'; className?: string }) => (
  <span className={`burst burst-${tone} ${className}`} aria-hidden="true">
    <span className="burst-rays" />
    <span className="burst-glow" />
    <span className="burst-ring" /><span className="burst-ring r2" /><span className="burst-ring r3" />
    {SPARKS.map(([x, y, s, d], n) => (
      <svg key={n} className={`burst-spark${n % 3 === 0 ? ' plus' : ''}`} viewBox="0 0 24 24" style={{ left: `${x}%`, top: `${y}%`, width: s, height: s, animationDelay: `${d}s` }}>
        {n % 3 === 0
          ? <path d="M12 3v18M3 12h18" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
          : <path d="M12 0 L14.6 9.4 24 12 14.6 14.6 12 24 9.4 14.6 0 12 9.4 9.4Z" fill="currentColor" />}
      </svg>
    ))}
  </span>
);
const SPARKS: [number, number, number, number][] = [[8, 18, 14, 0], [86, 12, 18, 0.7], [92, 70, 12, 1.3], [14, 78, 16, 0.4], [50, 4, 10, 1.8], [70, 88, 14, 1.1], [30, 40, 9, 2.2], [76, 40, 11, 0.9]];

/**
 * Tap bursts: pressing any button inside `root` throws a small ring of particles from the finger.
 * Pure DOM (no re-render), removed after the animation; off under reduce motion.
 */
export const useTapBurst = (root: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const el = root.current;
    if (!el || reduced()) return;
    const colors = ['#2563ff', '#7c5cff', '#ff5d8f', '#18c79a', '#ffb020'];
    const onDown = (e: PointerEvent) => {
      const target = (e.target as HTMLElement | null)?.closest('button, a, .tap');
      if (!target || (target as HTMLButtonElement).disabled) return;
      const box = document.createElement('span');
      box.className = 'tapburst';
      box.style.left = `${e.clientX}px`;
      box.style.top = `${e.clientY}px`;
      for (let n = 0; n < 10; n++) {
        const p = document.createElement('i');
        const a = (n / 10) * Math.PI * 2 + Math.random() * 0.4;
        const d = 26 + Math.random() * 22;
        p.style.setProperty('--dx', `${Math.cos(a) * d}px`);
        p.style.setProperty('--dy', `${Math.sin(a) * d}px`);
        p.style.background = colors[n % colors.length]!;
        box.appendChild(p);
      }
      document.body.appendChild(box);
      setTimeout(() => box.remove(), 650);
    };
    el.addEventListener('pointerdown', onDown);
    return () => el.removeEventListener('pointerdown', onDown);
  }, [root]);
};

/** Floating glass bubbles and plus signs for the page background. */
export const Floaters = () => (
  <div className="floaters" aria-hidden="true">
    {Array.from({ length: 7 }, (_, n) => <span key={n} className={`fl fl${n}${n % 3 === 2 ? ' plus' : ''}`} />)}
  </div>
);
