import type { ClinicState, Entry, Range, Reason } from './types';
import { REASONS } from './types';

const MIN = 60_000;

export const ACTIVE: Entry['status'][] = ['booked', 'coming', 'here_claimed', 'checked_in', 'with_doctor'];
export const isActive = (e: Entry) => ACTIVE.includes(e.status);
export const isHere = (e: Entry) => e.status === 'checked_in';

/** Expected visit length for a reason: learned average, else the default. */
export const expectedFor = (state: ClinicState, reason: Reason): number =>
  Math.round(state.settings.avgByReason[reason] ?? REASONS[reason].defaultMin);

/** How much a patient brings to the visit, judged from what they wrote: scales the learned average for the reason. */
export type VisitSize = 'quick' | 'usual' | 'long' | 'extra';
export const VISIT_SIZES: Record<VisitSize, number> = { quick: 0.7, usual: 1, long: 1.4, extra: 1.8 };

/** This visit's planned minutes: the doctor's learned average for the reason, scaled by its size. */
export const sizedMin = (state: ClinicState, reason: Reason, size: VisitSize): number =>
  Math.max(3, Math.round(expectedFor(state, reason) * VISIT_SIZES[size]));

/** Without a model: the more problems the note lists (the app sends "Fever, Cough · 2–3 days · …"), the longer the visit. */
export const sizeByRules = (note: string): VisitSize => {
  const n = (note.split('·')[0] ?? '').split(/[,،]/).filter((x) => x.trim()).length;
  return n >= 5 ? 'extra' : n >= 3 ? 'long' : 'usual';
};

/** Minutes the doctor still needs before the line starts moving. */
export const startDelayMin = (state: ClinicState, now: number): number => {
  const d = state.doctorStatus;
  if (d.status === 'in' || d.status === 'done') return 0;
  const first = state.ranges[0];
  const untilStart = first ? Math.max(0, (first.start - now) / MIN) : 0;
  return untilStart + d.lateMin;
};

/** Minutes left for whoever is with the doctor now. */
export const currentRemainingMin = (state: ClinicState, now: number): number => {
  if (!state.nowId) return 0;
  const cur = state.entries[state.nowId];
  if (!cur) return 0;
  const elapsed = cur.times.called ? (now - cur.times.called) / MIN : 0;
  return Math.max(2, cur.expectedMin - elapsed);
};

const round5 = (m: number) => Math.max(0, Math.round(m / 5) * 5);

export interface Wait {
  ahead: number; // patients before this one, including the one with the doctor
  minutes: number; // best guess, buffer included
  low: number;
  high: number;
  etaLow: number; // epoch ms
  etaHigh: number;
  leaveInMin: number | null; // null when we don't know travel time
}

/** Where an entry stands and when it is likely to be seen. */
/**
 * The one answer to "where am I in line", used by every screen: your number (token), the numbers ahead of you
 * (the patient with the doctor first, then the line), how many that is, and your place (ahead + 1; 0 once inside).
 */
export const queueSpot = (state: ClinicState, entryId: string): { token: number; aheadTokens: number[]; ahead: number; place: number } | null => {
  const e = state.entries[entryId];
  if (!e) return null;
  if (e.status === 'with_doctor') return { token: e.token, aheadTokens: [], ahead: 0, place: 0 };
  const idx = state.order.indexOf(entryId);
  const ids = [...(state.nowId && state.nowId !== entryId ? [state.nowId] : []), ...(idx < 0 ? [] : state.order.slice(0, idx))];
  const aheadTokens = ids.map((id) => state.entries[id]?.token).filter((t): t is number => t !== undefined);
  return { token: e.token, aheadTokens, ahead: aheadTokens.length, place: aheadTokens.length + 1 };
};

/** The booking's time range hasn't started yet (also once the patient has arrived): show the slot, never a wait counted toward it. */
export const slotAhead = (state: ClinicState, entryId: string, now: number): boolean => {
  const e = state.entries[entryId];
  const r = e && state.ranges.find((x) => x.id === e.rangeId);
  return !!e && !!r && isActive(e) && e.status !== 'with_doctor' && now < r.start;
};

export const waitFor = (state: ClinicState, entryId: string, now: number, travelMin = 15): Wait | null => {
  const e = state.entries[entryId];
  if (!e) return null;
  if (e.status === 'with_doctor') return { ahead: 0, minutes: 0, low: 0, high: 0, etaLow: now, etaHigh: now, leaveInMin: 0 };
  const idx = state.order.indexOf(entryId);
  if (idx < 0) return null;
  const before = state.order.slice(0, idx).map((id) => state.entries[id]).filter((x): x is Entry => Boolean(x));
  const ahead = queueSpot(state, entryId)!.ahead;
  // the margin and the spread are for the visits ahead; the time until the doctor starts is known, not guessed
  const start = startDelayMin(state, now);
  const line = (currentRemainingMin(state, now) + before.reduce((sum, b) => sum + b.expectedMin, 0)) * (1 + state.settings.bufferPct);
  const minutes = start + line;
  const low = round5(start + line * 0.85);
  // Long visits rarely all come together, so their extra minutes add up as a root of squares, not a plain sum.
  const now_ = state.nowId ? state.entries[state.nowId] : undefined;
  const extra = [...(now_ ? [now_] : []), ...before].reduce((sum, b) => {
    const p80 = state.settings.highByReason?.[b.reason];
    return p80 ? sum + (Math.max(0, p80 / state.settings.avgByReason[b.reason] - 1) * b.expectedMin) ** 2 : sum;
  }, 0);
  const high = Math.max(low + 5, round5(start + Math.max(line * 1.15, line + Math.sqrt(extra))));
  return {
    ahead,
    minutes: Math.round(minutes),
    low,
    high,
    etaLow: now + low * MIN,
    etaHigh: now + high * MIN,
    leaveInMin: Math.max(0, Math.round(low - travelMin)),
  };
};

/** Minutes of a range already promised to patients. */
/** …including a spot held for a patient who was offered it, so one spot never goes to two people. */
export const usedMin = (state: ClinicState, rangeId: string): number =>
  Object.values(state.entries)
    .filter((e) => (e.rangeId === rangeId || e.offer?.rangeId === rangeId) && isActive(e))
    .reduce((s, e) => s + e.expectedMin, 0);

/** Bookable minutes in a range: its length minus the protected buffer. */
export const capacityMin = (state: { settings: Pick<ClinicState['settings'], 'bufferMinPerHour'> }, r: Range): number => {
  const hours = (r.end - r.start) / (60 * MIN);
  return Math.max(0, hours * 60 - hours * state.settings.bufferMinPerHour);
};

export interface RangeAvailability {
  range: Range;
  usedMin: number;
  capacityMin: number;
  freeMin: number;
  spotsLeft: number; // visits of the asked length that still fit, so one such booking takes exactly one
  canFit: boolean;
  estTurn: number; // epoch ms: when a new booking here would roughly be seen
}

export const availability = (state: ClinicState, reason: Reason, now: number): RangeAvailability[] => {
  const need = expectedFor(state, reason);
  return state.ranges.map((r) => {
    const used = usedMin(state, r.id);
    const cap = capacityMin(state, r);
    const free = Math.max(0, cap - used);
    const start = Math.max(r.start, now);
    return {
      range: r,
      usedMin: used,
      capacityMin: cap,
      freeMin: free,
      spotsLeft: Math.floor(free / need),
      canFit: free >= need && r.end > now,
      estTurn: start + used * MIN * (1 + state.settings.bufferPct),
    };
  });
};

export const fmtClock = (ms: number, timeZone = 'Africa/Cairo'): string =>
  new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone });

export const fmtRange = (r: Range, timeZone = 'Africa/Cairo'): string => {
  const h = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', timeZone }).replace(' ', ' ');
  return `${h(r.start).replace(/ (AM|PM)/, '')} – ${h(r.end)}`;
};

export const fmtWait = (w: Wait, timeZone = 'Africa/Cairo'): string =>
  w.ahead === 0 ? 'Now' : `${fmtClock(w.etaLow, timeZone)} – ${fmtClock(w.etaHigh, timeZone)}`;
