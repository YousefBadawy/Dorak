import type { Entry, Range, Reason } from './types';
import { weekdayOf } from './evening';

const MIN = 60_000;

/** What one past (or running) evening recorded. */
export interface EveningFacts {
  day: string; // YYYY-MM-DD
  entries: Entry[];
  ranges: Range[];
  arrivedAt?: number;
}

export type PointId = 'start' | 'wait' | 'noshow' | 'length' | 'rating';
/** A strong or weak side of the clinic; `value` is minutes, percent or stars. */
export interface Point { id: PointId; tone: 'good' | 'weak'; value: number }
/** Average patients who took a bookable range, by weekday (0 = Sunday) and local start time. */
export interface Slot { weekday: number; time: string; avg: number }

export interface Analytics {
  /** False: too few evenings or visits to judge anything, so no points and no busy hours. */
  enough: boolean;
  seen: number;
  /** EGP the desk recorded, from how many visits, and seen visits with nothing recorded. */
  income: { collected: number; recorded: number; missing: number };
  days: { day: string; seen: number; collected: number }[];
  waitMin: number | null;
  startLateMin: number | null;
  noShowPct: number | null;
  reasons: { reason: Reason; seen: number; actualMin: number | null; plannedMin: number | null }[];
  slots: Slot[];
  points: Point[];
}

export const ENOUGH = { evenings: 3, visits: 10 };

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const rounded = (x: number | null) => (x === null ? null : Math.round(x));

/** At or under `good` is a strength, over `weak` a weakness, between them neither. */
const judge = (id: PointId, value: number | null, good: number, weak: number): Point[] =>
  value === null ? [] : value <= good ? [{ id, tone: 'good', value }] : value > weak ? [{ id, tone: 'weak', value }] : [];

/** Minutes with the doctor; a visit left open (over 90 min) or tapped through (under 2) says nothing about length. */
export const lengthOf = (e: Entry): number | null => {
  if (!e.times.called || !e.times.finished) return null;
  const m = (e.times.finished - e.times.called) / MIN;
  return m >= 2 && m <= 90 ? m : null;
};

/** The doctor's numbers, only from what the evenings really recorded. `rating` is the patients' average, when enough rated. */
export const analyse = (evenings: EveningFacts[], opts: { now: number; timeZone: string; rating: number | null }): Analytics => {
  const all = evenings.flatMap((e) => e.entries);
  const done = all.filter((e) => e.status === 'done');
  const paid = all.filter((e) => e.paid !== undefined && isPayable(e));
  const missed = all.filter((e) => e.status === 'no_show').length;
  const sum = (es: Entry[]) => es.reduce((n, e) => n + (e.paid ?? 0), 0);

  const waits = done.flatMap((e) => (e.times.checkedIn && e.times.called ? [(e.times.called - e.times.checkedIn) / MIN] : []));
  const starts = evenings.flatMap((e) => (e.arrivedAt && e.ranges[0] ? [Math.max(0, (e.arrivedAt - e.ranges[0].start) / MIN)] : []));

  const timed = done.flatMap((e) => {
    const actual = lengthOf(e);
    return actual === null ? [] : [{ reason: e.reason, actual, planned: e.expectedMin }];
  });
  const reasons = [...new Set(done.map((e) => e.reason))].map((reason) => {
    const t = timed.filter((x) => x.reason === reason);
    return {
      reason, seen: done.filter((e) => e.reason === reason).length,
      actualMin: rounded(avg(t.map((x) => x.actual))), plannedMin: rounded(avg(t.map((x) => x.planned))),
    };
  }).sort((a, b) => b.seen - a.seen);

  const worked = evenings.filter((e) => e.entries.some((x) => x.status === 'done')).length;
  const enough = worked >= ENOUGH.evenings && done.length >= ENOUGH.visits;

  // empty evenings count too: a quiet hour is one that was open and nobody took
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: opts.timeZone });
  const taken = new Map<string, number[]>();
  for (const ev of evenings) {
    for (const r of ev.ranges) {
      if (r.end > opts.now) continue;
      const key = `${weekdayOf(ev.day)} ${clock.format(r.start)}`;
      taken.set(key, [...(taken.get(key) ?? []), ev.entries.filter((e) => e.rangeId === r.id && e.status !== 'cancelled').length]);
    }
  }
  const slots = [...taken].map(([key, counts]) => {
    const [weekday, time] = key.split(' ') as [string, string];
    return { weekday: Number(weekday), time, avg: Math.round(avg(counts)! * 10) / 10 };
  });

  const waitMin = rounded(avg(waits));
  const startLateMin = rounded(avg(starts));
  const noShowPct = done.length + missed ? Math.round((missed / (done.length + missed)) * 100) : null;
  const planned = timed.reduce((n, x) => n + x.planned, 0);
  const overPct = planned ? Math.round((timed.reduce((n, x) => n + x.actual, 0) / planned - 1) * 100) : null;
  const points: Point[] = [
    ...judge('start', startLateMin, 5, 15),
    ...judge('wait', waitMin, 15, 30),
    ...judge('noshow', noShowPct, 5, 15),
    ...judge('length', overPct, 10, 20),
    ...(opts.rating === null ? [] : opts.rating >= 4.5 ? [{ id: 'rating', tone: 'good', value: opts.rating } as const] : opts.rating < 4 ? [{ id: 'rating', tone: 'weak', value: opts.rating } as const] : []),
  ];

  return {
    enough,
    seen: done.length,
    income: { collected: sum(paid), recorded: paid.length, missing: done.filter((e) => e.paid === undefined).length },
    days: evenings.map((e) => ({ day: e.day, seen: e.entries.filter((x) => x.status === 'done').length, collected: sum(e.entries.filter(isPayable)) }))
      .filter((d) => d.seen || d.collected).sort((a, b) => a.day.localeCompare(b.day)),
    waitMin, startLateMin, noShowPct, reasons,
    slots: enough ? slots : [],
    points: enough ? points : [],
  };
};

/** The patient came, so the desk can record what they paid. */
export const isPayable = (e: Entry) => e.status === 'checked_in' || e.status === 'with_doctor' || e.status === 'done';
