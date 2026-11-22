import type { MedReminder, Profile, VitalKind, VitalReading } from './types';

/**
 * Home-health helpers for the patient's own readings and medicines. A plain guide, never a diagnosis:
 * thresholds follow common home-monitoring guidance and every message points back to the doctor.
 * Pure: callers pass the clock and the local day key.
 */

export type VitalStatus = 'normal' | 'high' | 'low';

/** Flags clearly high or low home readings. */
export const vitalStatus = (r: VitalReading): VitalStatus => {
  switch (r.kind) {
    case 'bp': return r.value >= 140 || (r.value2 ?? 0) >= 90 ? 'high' : r.value < 90 || (r.value2 ?? 99) < 60 ? 'low' : 'normal';
    case 'pulse': return r.value > 100 ? 'high' : r.value < 50 ? 'low' : 'normal';
    case 'sugar': return r.value > 180 ? 'high' : r.value < 70 ? 'low' : 'normal';
    case 'temp': return r.value >= 37.8 ? 'high' : r.value < 35.5 ? 'low' : 'normal';
    case 'spo2': return r.value < 94 ? 'low' : 'normal';
    default: return 'normal';
  }
};

export const vitalText = (r: VitalReading) =>
  r.kind === 'bp' ? `${r.value}/${r.value2 ?? '–'}` : r.kind === 'temp' || r.kind === 'weight' ? r.value.toFixed(1) : String(r.value);

const DAY = 86_400_000;

/** The patient's own readings (not family members'), oldest first. */
export const ownReadings = (vitals: VitalReading[] = [], kind?: VitalKind) =>
  vitals.filter((r) => !r.forName && (!kind || r.kind === kind)).sort((a, b) => a.at - b.at);

/** "YYYY-MM-DD" for a date in the phone's local time. */
export const localDayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface DayDoses { day: string; expected: number; taken: number }

/** Doses expected and ticked per day for the last `days` days (today last; today's future doses not counted). */
export const doseHistory = (reminders: MedReminder[] = [], now: Date, days = 7): DayDoses[] => {
  const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return Array.from({ length: days }, (_, n) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (days - 1 - n));
    const day = localDayKey(d);
    let expected = 0;
    let taken = 0;
    for (const r of reminders) {
      if (!r.active || (r.from && day < r.from) || (r.until && day > r.until)) continue;
      for (const t of r.times) {
        if (n === days - 1 && t > nowHm) continue;
        expected++;
        if (r.taken.includes(`${day}T${t}`)) taken++;
      }
    }
    return { day, expected, taken };
  });
};

export const adherence = (hist: DayDoses[]) => {
  const expected = hist.reduce((s, x) => s + x.expected, 0);
  const taken = hist.reduce((s, x) => s + x.taken, 0);
  return { expected, taken, pct: expected ? Math.round((taken / expected) * 100) : null };
};

/** Latest own reading of each kind from the last 30 days. */
export const latestByKind = (vitals: VitalReading[] = [], now: number) => {
  const out = new Map<VitalKind, VitalReading>();
  for (const r of ownReadings(vitals)) if (now - r.at <= 30 * DAY) out.set(r.kind, r);
  return out;
};

export interface HealthScore {
  /** 0–100, or null when there is nothing to score yet. */
  score: number | null;
  /** Each part 0–100, or null when it doesn't apply. */
  parts: { meds: number | null; inRange: number | null; logging: number | null };
}

/**
 * A simple "how am I keeping up" score: medicines taken this week (40%), latest readings in the normal
 * range (40%) and days with a reading this week (20%). Missing parts are left out and the rest reweighted.
 */
export const healthScore = (p: Pick<Profile, 'vitals' | 'reminders'>, now: Date): HealthScore => {
  const meds = adherence(doseHistory(p.reminders, now)).pct;
  const latest = [...latestByKind(p.vitals, now.getTime()).values()];
  const inRange = latest.length ? Math.round((latest.filter((r) => vitalStatus(r) === 'normal').length / latest.length) * 100) : null;
  const week = ownReadings(p.vitals).filter((r) => now.getTime() - r.at <= 7 * DAY);
  const days = new Set(week.map((r) => localDayKey(new Date(r.at)))).size;
  const logging = (p.vitals ?? []).length ? Math.min(100, Math.round((days / 3) * 100)) : null;
  const weighted: [number | null, number][] = [[meds, 0.4], [inRange, 0.4], [logging, 0.2]];
  const used = weighted.filter((x): x is [number, number] => x[0] !== null);
  const total = used.reduce((s, [, w]) => s + w, 0);
  const score = total ? Math.round(used.reduce((s, [v, w]) => s + v * w, 0) / total) : null;
  return { score, parts: { meds, inRange, logging } };
};

export type InsightId =
  | 'bpVeryHigh' | 'bpHigh' | 'bpLow' | 'spo2VeryLow' | 'spo2Low' | 'sugarLow' | 'sugarHigh'
  | 'pulseHigh' | 'pulseLow' | 'fever' | 'medsLow' | 'medsGood' | 'logAgain' | 'allNormal' | 'start';
export interface Insight { id: InsightId; tone: 'alert' | 'watch' | 'good' | 'tip'; kind?: VitalKind; vars?: Record<string, string | number> }

const RANK: Record<Insight['tone'], number> = { alert: 0, watch: 1, tip: 2, good: 3 };

/** Plain observations from the patient's own data, most urgent first (at most 4). */
export const insightsFor = (p: Pick<Profile, 'vitals' | 'reminders'>, now: Date): Insight[] => {
  const t = now.getTime();
  const out: Insight[] = [];
  const latest = latestByKind(p.vitals, t);
  const bp = ownReadings(p.vitals, 'bp').filter((r) => t - r.at <= 30 * DAY);
  const lastBp = bp[bp.length - 1];
  if (lastBp && (lastBp.value >= 180 || (lastBp.value2 ?? 0) >= 120)) {
    out.push({ id: 'bpVeryHigh', tone: 'alert', kind: 'bp', vars: { v: vitalText(lastBp) } });
  } else if (bp.length >= 3) {
    const last3 = bp.slice(-3);
    const sys = Math.round(last3.reduce((s, r) => s + r.value, 0) / 3);
    const dia = Math.round(last3.reduce((s, r) => s + (r.value2 ?? 0), 0) / 3);
    if (sys >= 135 || dia >= 85) out.push({ id: 'bpHigh', tone: 'watch', kind: 'bp', vars: { v: `${sys}/${dia}` } });
  }
  if (lastBp && vitalStatus(lastBp) === 'low') out.push({ id: 'bpLow', tone: 'watch', kind: 'bp', vars: { v: vitalText(lastBp) } });
  const spo2 = latest.get('spo2');
  if (spo2 && spo2.value < 90) out.push({ id: 'spo2VeryLow', tone: 'alert', kind: 'spo2', vars: { v: spo2.value } });
  else if (spo2 && spo2.value < 94) out.push({ id: 'spo2Low', tone: 'watch', kind: 'spo2', vars: { v: spo2.value } });
  const sugar = latest.get('sugar');
  if (sugar && sugar.value < 70) out.push({ id: 'sugarLow', tone: 'alert', kind: 'sugar', vars: { v: sugar.value } });
  else if (sugar && sugar.value > 250) out.push({ id: 'sugarHigh', tone: 'watch', kind: 'sugar', vars: { v: sugar.value } });
  const pulse = latest.get('pulse');
  if (pulse && pulse.value > 100) out.push({ id: 'pulseHigh', tone: 'watch', kind: 'pulse', vars: { v: pulse.value } });
  else if (pulse && pulse.value < 50) out.push({ id: 'pulseLow', tone: 'watch', kind: 'pulse', vars: { v: pulse.value } });
  const temp = latest.get('temp');
  if (temp && temp.value >= 38) out.push({ id: 'fever', tone: 'watch', kind: 'temp', vars: { v: temp.value.toFixed(1) } });

  const a = adherence(doseHistory(p.reminders, now));
  if (a.pct !== null && a.expected >= 5 && a.pct < 70) out.push({ id: 'medsLow', tone: 'watch', vars: { n: a.pct } });
  else if (a.pct !== null && a.expected >= 5 && a.pct >= 90) out.push({ id: 'medsGood', tone: 'good', vars: { n: a.pct } });

  const own = ownReadings(p.vitals);
  const newest = own[own.length - 1];
  if (newest && t - newest.at > 7 * DAY) out.push({ id: 'logAgain', tone: 'tip', vars: { d: Math.floor((t - newest.at) / DAY) } });
  if (!own.length && !(p.reminders ?? []).length) out.push({ id: 'start', tone: 'tip' });
  if (latest.size >= 2 && [...latest.values()].every((r) => vitalStatus(r) === 'normal') && !out.some((x) => x.tone === 'alert' || x.tone === 'watch')) {
    out.push({ id: 'allNormal', tone: 'good' });
  }
  return out.sort((x, y) => RANK[x.tone] - RANK[y.tone]).slice(0, 4);
};

/** Own readings of one kind from the last `days` days (for trend charts). */
export const trend = (vitals: VitalReading[] = [], kind: VitalKind, now: number, days: number) =>
  ownReadings(vitals, kind).filter((r) => now - r.at <= days * DAY);
