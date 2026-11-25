import type { CSSProperties, ReactNode } from 'react';
import { Alarm as PhAlarm, ArrowRight as PhArrowRight, ArrowUpRight as PhArrowUpRight, ArrowUp as PhArrowUp, ArrowDown as PhArrowDown, ArrowsClockwise as PhArrowsClockwise, Baby as PhBaby, Bandaids as PhBandaids, Bell as PhBell, Bone as PhBone, Brain as PhBrain, CalendarCheck as PhCalendarCheck, CaretDown as PhCaretDown, CaretLeft as PhCaretLeft, ChartLineUp as PhChartLineUp, ChatCircle as PhChatCircle, Check as PhCheck, CheckCircle as PhCheckCircle, Clock as PhClock, ClockCounterClockwise as PhClockCounterClockwise, Coins as PhCoins, Door as PhDoor, Drop as PhDrop, Ear as PhEar, Eye as PhEye, FileText as PhFileText, FirstAid as PhFirstAid, Flask as PhFlask, ForkKnife as PhForkKnife, GearSix as PhGearSix, HandHeart as PhHandHeart, Heart as PhHeart, Heartbeat as PhHeartbeat, House as PhHouse, Image as PhImage, Lightning as PhLightning, LinkSimple as PhLinkSimple, MagnifyingGlass as PhMagnifyingGlass, MapPin as PhMapPin, Microphone as PhMicrophone, Moon as PhMoon, NavigationArrow as PhNavigationArrow, PaperPlaneRight as PhPaperPlaneRight, PersonSimpleWalk as PhPersonSimpleWalk, Phone as PhPhone, PhoneDisconnect as PhPhoneDisconnect, Pill as PhPill, Plus as PhPlus, Pulse as PhPulse, Scales as PhScales, ShieldCheck as PhShieldCheck, Sparkle as PhSparkle, Star as PhStar, Stethoscope as PhStethoscope, Sun as PhSun, SunHorizon as PhSunHorizon, Syringe as PhSyringe, Thermometer as PhThermometer, Timer as PhTimer, Tooth as PhTooth, Trash as PhTrash, User as PhUser, UsersThree as PhUsersThree, VideoCamera as PhVideoCamera, Virus as PhVirus, WarningCircle as PhWarningCircle, Wind as PhWind, X as PhX, type Icon as PhosphorIcon } from '@phosphor-icons/react';
import { REASONS, type Entry, type Reason } from '@dorak/core';

// ---------------------------------------------------------------- icons (Phosphor, one family everywhere)

const ICONS = {
  home: PhHouse,
  pulse: PhPulse,
  user: PhUser,
  bell: PhBell,
  chat: PhChatCircle,
  phone: PhPhone,
  check: PhCheck,
  x: PhX,
  plus: PhPlus,
  back: PhCaretLeft,
  right: PhArrowRight,
  arrowUpRight: PhArrowUpRight,
  arrowUp: PhArrowUp,
  arrowDown: PhArrowDown,
  clock: PhClock,
  pin: PhMapPin,
  nav: PhNavigationArrow,
  push: PhClockCounterClockwise,
  zap: PhLightning,
  file: PhFileText,
  pill: PhPill,
  flask: PhFlask,
  image: PhImage,
  settings: PhGearSix,
  shield: PhShieldCheck,
  heart: PhHeart,
  alert: PhWarningCircle,
  send: PhPaperPlaneRight,
  walk: PhPersonSimpleWalk,
  door: PhDoor,
  stetho: PhStethoscope,
  sparkle: PhSparkle,
  link: PhLinkSimple,
  family: PhUsersThree,
  refresh: PhArrowsClockwise,
  search: PhMagnifyingGlass,
  down: PhCaretDown,
  bone: PhBone,
  eye: PhEye,
  video: PhVideoCamera,
  thermo: PhThermometer,
  drop: PhDrop,
  scale: PhScales,
  heartbeat: PhHeartbeat,
  alarm: PhAlarm,
  bandaid: PhBandaids,
  calendar: PhCalendarCheck,
  firstaid: PhFirstAid,
  virus: PhVirus,
  wind: PhWind,
  food: PhForkKnife,
  tooth: PhTooth,
  ear: PhEar,
  brain: PhBrain,
  syringe: PhSyringe,
  baby: PhBaby,
  coins: PhCoins,
  chart: PhChartLineUp,
  timer: PhTimer,
  checkCircle: PhCheckCircle,
  sun: PhSun,
  moon: PhMoon,
  sunrise: PhSunHorizon,
  trash: PhTrash,
  star: PhStar,
  handHeart: PhHandHeart,
  mic: PhMicrophone,
  hangup: PhPhoneDisconnect,
} satisfies Record<string, PhosphorIcon>;
export type IconName = keyof typeof ICONS;
export type IconWeight = 'regular' | 'bold' | 'fill' | 'duotone';
/** Arrows that point "forward" or "back" mirror in right-to-left layouts. */
const DIRECTIONAL = new Set<IconName>(['right', 'back']);

/**
 * One icon family (Phosphor) at one optical size. `weight` picks the style: regular lines for
 * UI chrome, fill for active tabs and coloured tiles, duotone for illustrations. Colour flows
 * through `currentColor`, so CSS variables work.
 */
export const Icon = ({ name, size = 20, color = 'currentColor', stroke, weight }: { name: IconName; size?: number; color?: string; stroke?: number; weight?: IconWeight }) => {
  const P = ICONS[name];
  const w: IconWeight = weight ?? (stroke !== undefined && stroke >= 2.6 ? 'bold' : 'regular');
  return <P aria-hidden="true" className={DIRECTIONAL.has(name) ? 'ic-dir' : undefined} size={size} weight={w} color="currentColor" style={{ color, flexShrink: 0 }} />;
};

// ---------------------------------------------------------------- brand

/**
 * The Dorak wordmark: the period of "Dr." has moved in between D and r and grown into the "o",
 * the patient's place in line. Ink with a blue dot on light grounds; white with a lighter dot on dark.
 */
export const Logo = ({ light = false, size = 22 }: { light?: boolean; size?: number }) => (
  <span className={`drk-logo${light ? ' light' : ''}`} dir="ltr" style={{ fontSize: size }} role="img" aria-label="Dorak">
    <span aria-hidden="true">D</span><span className="drk-o" aria-hidden="true" /><span aria-hidden="true">rak</span>
  </span>
);

export const Ecg = ({ color = 'var(--mint)', opacity = 1 }: { color?: string; opacity?: number }) => (
  <svg className="ecg" viewBox="0 0 400 34" preserveAspectRatio="none" aria-hidden="true" style={{ opacity }}>
    <path stroke={color} d="M0 20h110l8-12 10 24 9-30 9 26 6-8h60l6-6 6 6h170" />
  </svg>
);

// ---------------------------------------------------------------- domain chips

export const ReasonChip = ({ reason, min }: { reason: Reason; min?: number }) => {
  const tone = reason === 'urgent' ? 'pill-coral' : reason === 'new' ? 'pill-blue' : reason === 'procedure' ? 'pill-amber' : 'pill-grey';
  return (
    <span className={`pill ${tone}`}>
      {REASONS[reason].label}
      {min !== undefined && <span className="num" style={{ opacity: 0.8 }}>· ~{Math.round(min)}m</span>}
    </span>
  );
};

const STATUS: Record<Entry['status'], [string, string]> = {
  booked: ['Not here yet', 'pill-grey'],
  coming: ['On the way', 'pill-blue'],
  here_claimed: ['Says arrived', 'pill-amber'],
  checked_in: ['Checked in', 'pill-mint'],
  with_doctor: ['With doctor', 'pill-ink'],
  done: ['Done', 'pill-grey'],
  no_show: ['No-show', 'pill-coral'],
  cancelled: ['Cancelled', 'pill-grey'],
};
export const StatusChip = ({ e }: { e: Entry }) => {
  const [text, tone] = e.lateMoves > 0 && (e.status === 'booked' || e.status === 'coming') ? ['Late · moved', 'pill-amber'] : STATUS[e.status];
  return <span className={`pill ${tone}`}>{text}</span>;
};

export const SourceChip = ({ source }: { source: Entry['source'] }) => {
  const map = { app: ['App', 'pill-blue'], whatsapp: ['WhatsApp', 'pill-wa'], walkin: ['Walk-in', 'pill-grey'], desk: ['Desk', 'pill-grey'] } as const;
  const [t, c] = map[source];
  return <span className={`pill ${c}`} style={{ fontSize: 11, padding: '3px 8px' }}>{t}</span>;
};

export const Avatar = ({ name, size = 44, tone = 'blue', photo }: { name: string; size?: number; tone?: 'blue' | 'mint' | 'ink' | 'coral' | 'soft'; photo?: string }) => {
  if (photo) return <img src={photo} alt="" width={size} height={size} loading="lazy" style={{ width: size, height: size, borderRadius: 999, objectFit: 'cover', flexShrink: 0, background: 'var(--surface-3)' }} />;
  const initials = name.replace(/^Dr\.?\s+/, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const bg = { blue: 'var(--blue)', mint: 'var(--mint)', ink: 'var(--ink)', coral: 'var(--coral)', soft: 'var(--blue-soft)' }[tone];
  const fg = tone === 'mint' ? 'var(--on-fill, var(--ink))' : tone === 'soft' ? 'var(--blue-ink)' : '#fff';
  return (
    <span aria-hidden="true" className="display" style={{ width: size, height: size, borderRadius: 999, background: bg, color: fg, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: size * 0.36, flexShrink: 0 }}>
      {initials}
    </span>
  );
};

export const Toast = ({ flash }: { flash: { text: string; tone: 'ok' | 'warn' } | null }) =>
  flash ? (
    <div role="status" className={`toast ${flash.tone === 'ok' ? 'toast-ok' : 'toast-warn'}`}>
      <Icon name={flash.tone === 'ok' ? 'check' : 'alert'} size={18} />
      <span className="grow">{flash.text}</span>
    </div>
  ) : null;

/** A phone frame in the studio; full screen when opened on its own route. */
export const Device = ({ children, dark = false }: { children: ReactNode; dark?: boolean }) => (
  <div className={`device${dark ? ' dark' : ''}`}>
    <div className="device-notch" />
    <div className="device-screen">{children}</div>
  </div>
);

export const minutesAgo = (at: number, now: number) => {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  return `${Math.round(m / 60)}h`;
};

/**
 * A picture slot for licensed artwork shipped in apps/web/public/art/ (e.g. art/health.png).
 * Shows nothing until the file exists, so the layout never depends on it.
 */
/**
 * A 3D render from public/renders/ that melts into the page (multiply blend + soft radial mask).
 * `dark` flips it for night screens. Decorative only.
 */
export type RenderName = 'dna' | 'hourglass' | 'tokens' | 'cell' | 'bottle' | 'stethoscope';
export const Render = ({ name, className = '', dark = false, style }: { name: RenderName; className?: string; dark?: boolean; style?: CSSProperties }) => (
  <picture className="render-pic">
    <source srcSet={`${import.meta.env.BASE_URL}renders/${name}.webp`} type="image/webp" />
    <img src={`${import.meta.env.BASE_URL}renders/${name}.jpg`} alt="" aria-hidden="true" draggable={false}
      className={`render${dark ? ' render-dark' : ''} ${className}`} style={style}
      onError={(e) => { e.currentTarget.style.display = 'none'; }} />
  </picture>
);

/** A glowing silk ribbon: many thin strands that twist, with a soft blur behind (decoration only). */
export const SilkWave = ({ className }: { className?: string }) => {
  const strands = Array.from({ length: 16 }, (_, k) => {
    const t = k / 15;
    const a = 70 - t * 26, b = 30 + t * 62, c = 118 - t * 70, d = 40 + t * 18;
    return `M-20 ${a} C 90 ${b}, 170 ${c}, 260 ${70 - t * 10} S 360 ${d}, 400 ${30 + t * 8}`;
  });
  return (
    <svg className={`silk ${className ?? ''}`} viewBox="0 0 380 150" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="silk-g" x1="0" x2="1">
          <stop offset="0" stopColor="#5eead4" stopOpacity="0.2" />
          <stop offset="0.35" stopColor="#38bdf8" />
          <stop offset="0.65" stopColor="#818cf8" />
          <stop offset="1" stopColor="#3b82f6" stopOpacity="0.35" />
        </linearGradient>
        <filter id="silk-blur" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation="10" /></filter>
      </defs>
      <g className="silk-glow" filter="url(#silk-blur)" opacity="0.55">
        {strands.filter((_, k) => k % 3 === 0).map((dd, k) => <path key={k} d={dd} stroke="url(#silk-g)" strokeWidth="14" fill="none" />)}
      </g>
      <g className="silk-strands">
        {strands.map((dd, k) => <path key={k} d={dd} stroke="url(#silk-g)" strokeWidth="1.3" fill="none" opacity={0.35 + 0.6 * Math.sin((k / 15) * Math.PI)} />)}
      </g>
    </svg>
  );
};

export const Art = ({ name, className, alt = '' }: { name: string; className?: string; alt?: string }) => (
  // A licensed picture (art/<name>.png) wins; otherwise the bundled drawing (art/<name>.svg) is shown.
  <img src={`${import.meta.env.BASE_URL}art/${name}`} alt={alt} className={className} loading="lazy" onError={(e) => {
    const img = e.currentTarget;
    if (img.src.endsWith('.png')) img.src = img.src.replace(/\.png$/, '.svg');
    else img.style.display = 'none';
  }} />
);

/** A decorative heartbeat line: a faint trace with a glowing pulse running along it. Not a measurement. */
const ECG_PATH = 'M0 30 H50 L58 20 L66 42 L74 6 L82 40 L90 30 H190 L198 20 L206 42 L214 6 L222 40 L230 30 H330 L338 20 L346 42 L354 6 L362 40 L370 30 H470 L478 20 L486 42 L494 6 L502 40 L510 30 H600';
/** A decorative heartbeat line: a faint trace with a glowing pulse running along it. Not a measurement. */
export const HeartLine = ({ className = '' }: { className?: string }) => (
  <svg className={`heartline ${className}`} viewBox="0 0 600 50" preserveAspectRatio="none" aria-hidden="true">
    <path className="track" d={ECG_PATH} />
    <path className="pulse" d={ECG_PATH} />
  </svg>
);
