import { apply } from './engine';
import { expectedFor, startDelayMin, waitFor } from './estimate';
import type { ClinicState, Reason } from './types';

const MIN = 60_000;

/** One booking range as the doctor card shows it. */
export interface PreviewSlot {
  rangeId: string;
  start: number;
  end: number;
  full: boolean;
  /** When a booking made now in this range would be seen (epoch ms); null when full. */
  seenAt: number | null;
  /** Expected minutes of each patient who would be ahead in the waiting line, front first. */
  ahead: number[];
}

/**
 * What the doctor card needs to answer "if I book now, when am I seen?". Lengths only: never names,
 * reasons, tokens or phones, so it is safe to send to anyone.
 */
export interface BookingPreview {
  /** The visit in progress: minutes since it started and its expected length. */
  current: { startedMin: number; lengthMin: number } | null;
  /** Minutes until the doctor starts (not arrived yet, or late). */
  startDelayMin: number;
  /** Expected length of the new visit (learned per reason). */
  visitMin: number;
  room: string;
  slots: PreviewSlot[];
}

/**
 * Books a throwaway patient into each open range on a copy of the evening and asks the queue's own
 * estimate (waitFor, buffer included) when they would be seen. Never earlier than the range they picked.
 */
export const bookingPreview = (s: ClinicState, now: number, reason: Reason = 'new'): BookingPreview => {
  const cur = s.nowId ? s.entries[s.nowId] : undefined;
  const slots = s.ranges.filter((r) => r.end > now).map((r): PreviewSlot => {
    const res = apply(s, { type: 'book', name: '', phone: '', rangeId: r.id, reason, source: 'app' }, now);
    const id = res.ok ? res.entryId : undefined;
    const w = id ? waitFor(res.state, id, now) : null;
    if (!id || !w) return { rangeId: r.id, start: r.start, end: r.end, full: true, seenAt: null, ahead: [] };
    const before = res.state.order.slice(0, res.state.order.indexOf(id));
    return {
      rangeId: r.id, start: r.start, end: r.end, full: false,
      seenAt: Math.max(now + w.minutes * MIN, r.start),
      ahead: before.map((x) => Math.round(res.state.entries[x]?.expectedMin ?? 0)),
    };
  });
  return {
    current: cur ? { startedMin: cur.times.called ? Math.max(0, Math.floor((now - cur.times.called) / MIN)) : 0, lengthMin: Math.round(cur.expectedMin) } : null,
    startDelayMin: Math.round(startDelayMin(s, now)),
    visitMin: Math.round(expectedFor(s, reason)),
    room: s.settings.room,
    slots,
  };
};
