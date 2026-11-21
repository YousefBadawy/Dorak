import type { ReactNode } from 'react';
import { REASONS, type Entry, type Reason } from '@dorak/core';

// ---------------------------------------------------------------- icons (stroke, 24 grid)

const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  pulse: 'M3 12h4l2-6 4 12 2-6h6',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9a8 8 0 0 1 16 0',
  bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
  chat: 'M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2-5.3A8.4 8.4 0 1 1 21 11.5Z',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z',
  check: 'M20 6 9 17l-5-5',
  x: 'M18 6 6 18M6 6l12 12',
  plus: 'M12 5v14M5 12h14',
  back: 'm15 18-6-6 6-6',
  right: 'M5 12h14M13 6l6 6-6 6',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2',
  pin: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Zm-8 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  nav: 'm3 11 19-9-9 19-2-8-8-2z',
  push: 'M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5',
  zap: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z',
  file: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
  pill: 'm10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7ZM8.5 8.5l7 7',
  flask: 'M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3M7 15h10',
  image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm4 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm12 4-5-5L5 21',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z',
  heart: 'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
  send: 'm22 2-7 20-4-9-9-4zM22 2 11 13',
  walk: 'M13 4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM9 22l2-7 3 3v6M7 12l3-4 4 2 3 3M10 8l-1 6',
  door: 'M3 21h18M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M14 12h.01',
  stetho: 'M5 3v6a5 5 0 0 0 10 0V3M10 14v2a5 5 0 0 0 10 0v-2M20 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  family: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM3 20a6 6 0 0 1 12 0M15 20a4.5 4.5 0 0 1 6-4.2',
  refresh: 'M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.35-4.35',
  down: 'm6 9 6 6 6-6',
  bone: 'M17 10c.7-.7 1.7-.7 2.5 0a1.8 1.8 0 0 0 0-2.5 1.8 1.8 0 0 0-2.5 0 1.8 1.8 0 0 0 0-2.5 1.8 1.8 0 0 0-2.5 0c-.7.8-.7 1.8 0 2.5L7.5 14.5c-.7-.7-1.8-.7-2.5 0a1.8 1.8 0 0 0 0 2.5 1.8 1.8 0 0 0 2.5 0 1.8 1.8 0 0 0 0 2.5 1.8 1.8 0 0 0 2.5 0c.7-.7.7-1.8 0-2.5Z',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
} as const;
export type IconName = keyof typeof PATHS;
/** Arrows that point "forward" or "back" mirror in right-to-left layouts. */
const DIRECTIONAL = new Set<IconName>(['right', 'back']);

export const Icon = ({ name, size = 20, color = 'currentColor', stroke = 2 }: { name: IconName; size?: number; color?: string; stroke?: number }) => (
  <svg aria-hidden="true" className={DIRECTIONAL.has(name) ? 'ic-dir' : undefined} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    <path d={PATHS[name]} />
  </svg>
);

// ---------------------------------------------------------------- brand

export const Logo = ({ light = false, size = 22 }: { light?: boolean; size?: number }) => (
  <span className="row" style={{ gap: 7 }} aria-label="dorak">
    <svg width={size * 1.2} height={size} viewBox="0 0 30 24" aria-hidden="true">
      <rect x="0" y="0" width="30" height="24" rx="8" fill={light ? '#19E3A6' : '#061A2E'} />
      <path d="M4 13h5l2-5 3 9 2-4h10" fill="none" stroke={light ? '#061A2E' : '#19E3A6'} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span className="display" style={{ fontWeight: 800, fontSize: size, color: light ? '#fff' : 'var(--ink)', letterSpacing: '-0.04em' }}>dorak</span>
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

export const Avatar = ({ name, size = 44, tone = 'blue' }: { name: string; size?: number; tone?: 'blue' | 'mint' | 'ink' | 'coral' | 'soft' }) => {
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
