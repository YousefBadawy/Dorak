import { lengthOf, type EveningFacts } from './analytics';
import { capacityMin } from './estimate';
import type { Entry, Range, Settings } from './types';

/**
 * Rehearsal: plays the next evening out many times, the way this doctor's past evenings really went (late starts,
 * visit lengths, no-shows, when patients turn up), and looks for the one change that saves patients the most waiting.
 * The same draw of luck is used for every change it tries, so a difference between two plans is the plan's.
 */

const MIN = 60_000;
const RUNS = 300;
/** Below this the past says too little about the next evening. */
export const REHEARSAL_NEEDS = { evenings: 5, visits: 20 };
const SAVES_MIN = 5; // a change that saves less isn't worth asking anyone for
const NOTICE = 60 * MIN; // a patient isn't asked to move to a time closer than this
const CHECKED = 5; // past evenings the rehearsal is tested on

export interface NextEvening { day: string; entries: Entry[]; ranges: Range[]; settings: Pick<Settings, 'bufferMinPerHour'> }

export interface Plan { waitMin: number; finish: number }
export type Change =
  | { kind: 'start'; lateMin: number }
  | { kind: 'move'; entryId: string; name: string; token: number; from: Range; to: Range };

export interface Rehearsal {
  day: string;
  /** Null until there is enough history to play the evening out. */
  plan: (Plan & { low: number; high: number }) | null;
  /** How far the history is, for a clinic that isn't there yet. */
  have: { evenings: number; visits: number };
  patients: number;
  change: (Change & { after: Plan }) | null;
  /** Patients asked to move who haven't answered. */
  asked: { name: string; to: Range }[];
  /** The rehearsal tried on past evenings, using only what was known before each one: minutes it says, minutes it was. */
  checks: { day: string; said: number; was: number }[];
  /** Its past answers were too far off to act on: it shows them and suggests nothing. */
  offTrack: boolean;
}

interface Habits { late: number[]; pace: number[]; early: number[]; missed: number; evenings: number }

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const booked = (e: Entry) => e.source !== 'walkin' && !e.urgent;

/** The line as the engine builds it: by time range, then by who booked first. */
const inLine = (entries: Entry[], ranges: Range[]) => {
  const at = (e: Entry) => ranges.find((r) => r.id === e.rangeId)?.start ?? 0;
  return [...entries].sort((a, b) => at(a) - at(b) || a.token - b.token);
};

/** When each visit would start if everything ran to plan: its range's start plus the visits before it there. */
const plannedStarts = (line: Entry[], ranges: Range[]) => {
  const used = new Map<string, number>();
  return line.map((e) => {
    const before = used.get(e.rangeId) ?? 0;
    used.set(e.rangeId, before + e.expectedMin * MIN);
    return (ranges.find((r) => r.id === e.rangeId)?.start ?? 0) + before;
  });
};

const habitsOf = (past: EveningFacts[]): Habits => {
  const h: Habits = { late: [], pace: [], early: [], missed: 0, evenings: 0 };
  let came = 0;
  let missed = 0;
  for (const ev of past) {
    const line = inLine(ev.entries.filter((e) => booked(e) && (e.status === 'done' || e.status === 'no_show')), ev.ranges);
    if (!line.some((e) => e.status === 'done')) continue;
    h.evenings++;
    if (ev.arrivedAt && ev.ranges[0]) h.late.push(clamp((ev.arrivedAt - ev.ranges[0].start) / MIN, -30, 120));
    const planned = plannedStarts(line, ev.ranges);
    line.forEach((e, k) => {
      if (e.status === 'no_show') return void missed++;
      came++;
      const took = lengthOf(e);
      if (took !== null) h.pace.push(clamp(took / Math.max(1, e.expectedMin), 0.2, 4));
      if (e.times.checkedIn) h.early.push(clamp((e.times.checkedIn - planned[k]!) / MIN, -120, 120));
    });
  }
  h.missed = came + missed ? missed / (came + missed) : 0;
  return h;
};

const enough = (h: Habits) => h.evenings >= REHEARSAL_NEEDS.evenings && h.pace.length >= REHEARSAL_NEEDS.visits && h.early.length > 0 && h.late.length > 0;

/** A repeatable random source: the same evening always rehearses the same way (mulberry32). */
const dice = (seedText: string) => {
  let a = 2166136261;
  for (const ch of seedText) a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

interface Luck { late: number; of: Map<string, { missed: boolean; pace: number; early: number }> }
const drawLuck = (h: Habits, entries: Entry[], seed: string): Luck[] => {
  const roll = dice(seed);
  const pick = (xs: number[]) => xs[Math.floor(roll() * xs.length)]!;
  return Array.from({ length: RUNS }, () => ({
    late: pick(h.late),
    of: new Map(entries.map((e) => [e.id, { missed: roll() < h.missed, pace: pick(h.pace), early: pick(h.early) }])),
  }));
};

const play = (entries: Entry[], ranges: Range[], luck: Luck[], onTime = false): Plan & { low: number; high: number } => {
  const line = inLine(entries, ranges);
  const planned = plannedStarts(line, ranges);
  const waits: number[] = [];
  const ends: number[] = [];
  for (const run of luck) {
    let now = ranges[0]!.start + (onTime ? Math.min(0, run.late) : run.late) * MIN;
    let waited = 0;
    const left = line.flatMap((e, k) => {
      const l = run.of.get(e.id)!;
      return l.missed ? [] : [{ here: planned[k]! + l.early * MIN, takes: e.expectedMin * l.pace * MIN }];
    });
    if (!left.length) continue;
    const n = left.length;
    while (left.length) {
      // the desk calls the first in line who is there; with nobody there the doctor waits for the next to arrive
      let k = left.findIndex((p) => p.here <= now);
      if (k < 0) {
        now = Math.min(...left.map((p) => p.here));
        k = left.findIndex((p) => p.here <= now);
      }
      const [p] = left.splice(k, 1);
      waited += (now - p!.here) / MIN;
      now += p!.takes;
    }
    waits.push(waited / n);
    ends.push(now);
  }
  if (!waits.length) return { waitMin: 0, low: 0, high: 0, finish: ranges[0]!.start };
  const sorted = [...waits].sort((a, b) => a - b);
  const at = (q: number) => Math.round(sorted[Math.floor(q * (sorted.length - 1))]!);
  return { waitMin: Math.round(mean(waits)), low: at(0.1), high: at(0.9), finish: Math.round(mean(ends) / MIN) * MIN };
};

/** What it would have said before past evenings, next to what happened. */
const check = (past: EveningFacts[]) => {
  const out: Rehearsal['checks'] = [];
  for (let k = past.length - 1; k >= 0 && out.length < CHECKED; k--) {
    const ev = past[k]!;
    const start = ev.ranges[0]?.start;
    if (start === undefined) continue;
    const known = ev.entries.filter((e) => booked(e) && e.times.booked < start && (e.status === 'done' || e.status === 'no_show'));
    const waits = known.flatMap((e) => (e.status === 'done' && e.times.checkedIn && e.times.called ? [(e.times.called - e.times.checkedIn) / MIN] : []));
    if (waits.length < 3) continue;
    const h = habitsOf(past.slice(0, k));
    if (!enough(h)) break; // and everything before it had even less to go on
    out.push({ day: ev.day, said: play(known, ev.ranges, drawLuck(h, known, ev.day)).waitMin, was: Math.round(mean(waits)) });
  }
  return out;
};

/** `past` is oldest first and ends before `next`. */
export const rehearse = (past: EveningFacts[], next: NextEvening, now: number): Rehearsal => {
  const h = habitsOf(past);
  const entries = next.entries.filter((e) => ['booked', 'coming', 'here_claimed', 'checked_in'].includes(e.status));
  const base = {
    day: next.day, have: { evenings: h.evenings, visits: h.pace.length }, patients: entries.length,
    asked: entries.flatMap((e) => {
      const to = e.offer && next.ranges.find((r) => r.id === e.offer!.rangeId);
      return to ? [{ name: e.name, to }] : [];
    }),
  };
  if (!enough(h) || !entries.length || !next.ranges.length) return { ...base, plan: null, change: null, checks: [], offTrack: false };

  const checks = check(past);
  const offTrack = checks.length >= 3 && mean(checks.map((c) => Math.abs(c.said - c.was))) > Math.max(10, mean(checks.map((c) => c.was)) * 0.5);

  const luck = drawLuck(h, entries, next.day);
  const plan = play(entries, next.ranges, luck);
  if (offTrack) return { ...base, plan, change: null, checks, offTrack };
  const tries: (Change & { after: Plan })[] = [];
  const late = Math.round(mean(h.late));
  if (late >= 5) tries.push({ kind: 'start', lateMin: late, after: play(entries, next.ranges, luck, true) });
  // one patient is asked at a time: what the others should do depends on the answer
  for (const e of base.asked.length ? [] : entries.filter((x) => x.status === 'booked' && !x.urgent && !x.asked.offer)) {
    const from = next.ranges.find((r) => r.id === e.rangeId);
    for (const to of from ? next.ranges : []) {
      const used = entries.reduce((n, x) => n + (x.rangeId === to.id ? x.expectedMin : 0), 0);
      if (to === from || to.start < now + NOTICE || capacityMin(next, to) - used < e.expectedMin) continue;
      const after = play(entries.map((x) => (x === e ? { ...x, rangeId: to.id } : x)), next.ranges, luck);
      tries.push({ kind: 'move', entryId: e.id, name: e.name, token: e.token, from: from!, to, after });
    }
  }
  const best = tries.sort((a, b) => a.after.waitMin - b.after.waitMin || a.after.finish - b.after.finish)[0];
  return { ...base, plan, change: best && plan.waitMin - best.after.waitMin >= SAVES_MIN ? best : null, checks, offTrack };
};
