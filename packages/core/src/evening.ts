import type { Clinic, ClinicState, Doctor, Range, Reason, Settings } from './types';
import { REASONS } from './types';

const MIN = 60_000;

/** A clinic's opening hours on one weekday, in local clock time ("18:00"–"22:00"). */
export interface Session {
  weekday: number; // 0 = Sunday … 6 = Saturday
  start: string;
  end: string;
}

export interface ClinicConfig {
  clinic: Clinic;
  doctor: Doctor;
  settings: Settings;
  sessions: Session[];
  rangeMinutes: number; // size of each bookable time range, usually 60
}

export const defaultAverages = (): Record<Reason, number> =>
  Object.fromEntries((Object.keys(REASONS) as Reason[]).map((r) => [r, REASONS[r].defaultMin])) as Record<Reason, number>;

export const defaultSettings = (timeZone = 'Africa/Cairo', room = 'Room 1'): Settings => ({
  lateRuleMin: 10,
  checkAheadMin: 30,
  maxPushBacks: 2,
  bufferMinPerHour: 10,
  bufferPct: 0.1, // a fraction: 0.1 = 10% margin on estimates
  checkInBy: 'secretary',
  learnDurations: true,
  avgByReason: defaultAverages(),
  timeZone,
  room,
});

// ---------------------------------------------------------------- time zones (no dependencies)

const parts = (at: number, timeZone: string) => {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(at))) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number };
};

/** Minutes the zone is ahead of UTC at a moment. */
const offsetMin = (at: number, timeZone: string) => {
  const p = parts(at, timeZone);
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000) / MIN);
};

/** The local calendar day (YYYY-MM-DD) at a moment. */
export const dayKey = (at: number, timeZone: string): string => {
  const p = parts(at, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
};

/** Epoch ms of a local clock time on a local day; handles daylight saving. */
export const localTime = (day: string, hhmm: string, timeZone: string): number => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const [hh, mm] = hhmm.split(':').map(Number) as [number, number];
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const first = guess - offsetMin(guess, timeZone) * MIN;
  return guess - offsetMin(first, timeZone) * MIN;
};

export const addDays = (day: string, n: number): string => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

export const weekdayOf = (day: string): number => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

/** Split a day's opening hours into bookable ranges. A session may run past midnight. */
export const rangesFor = (cfg: Pick<ClinicConfig, 'sessions' | 'rangeMinutes' | 'settings'>, day: string): Range[] => {
  const tz = cfg.settings.timeZone;
  const step = Math.max(15, cfg.rangeMinutes) * MIN;
  const out: Range[] = [];
  const sessions = cfg.sessions.filter((s) => s.weekday === weekdayOf(day)).sort((a, b) => a.start.localeCompare(b.start));
  for (const s of sessions) {
    const start = localTime(day, s.start, tz);
    let end = localTime(day, s.end, tz);
    if (end <= start) end = localTime(addDays(day, 1), s.end, tz);
    for (let t = start; t < end; t += step) out.push({ id: `r${out.length + 1}`, label: '', start: t, end: Math.min(t + step, end) });
  }
  return out;
};

/** A fresh evening for one clinic on one day: no bookings yet. Pass a random salt on the server. */
export const createEvening = (cfg: ClinicConfig, day: string, salt?: string): ClinicState => ({
  version: 0,
  seq: 1,
  salt,
  clinic: { ...cfg.clinic },
  doctor: { ...cfg.doctor },
  settings: structuredClone(cfg.settings),
  ranges: rangesFor(cfg, day),
  doctorStatus: { status: 'not_arrived', lateMin: 0 },
  entries: {},
  order: [],
  nowId: null,
  nextToken: 1,
  seen: 0,
  patients: {},
  messages: [],
  alerts: [],
  convos: {},
  log: [],
});
