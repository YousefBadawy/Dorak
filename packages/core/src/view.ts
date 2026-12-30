import type { ClinicState, Entry } from './types';
import { availability, fmtWait, startDelayMin, waitFor } from './estimate';

export type Role = 'desk' | 'doctor' | 'patient';

/**
 * What each role may see. Desk and doctor see the whole evening; a patient sees the line
 * (anonymised) plus only their own profile, entries and messages.
 */
export const viewFor = (state: ClinicState, role: Role, patientId?: string): ClinicState => {
  if (role === 'desk') return state;
  if (role === 'doctor') return { ...state, salt: undefined, messages: [], convos: {} };
  const own = (e: Entry) => e.patientId === patientId;
  const entries = Object.fromEntries(
    Object.entries(state.entries).map(([id, e]) => [
      id,
      own(e) ? e : { ...e, name: `Patient #${e.token}`, phone: '', note: '', patientId: '', liveCode: '', paid: undefined, deposit: undefined },
    ]),
  );
  const me = patientId ? state.patients[patientId] : undefined;
  return {
    ...state,
    salt: undefined,
    doctor: { ...state.doctor, deposit: undefined },
    entries,
    patients: me ? { [me.id]: me } : {},
    messages: me ? state.messages.filter((m) => m.phone === me.phone) : [],
    alerts: [],
    convos: {},
    log: [],
  };
};

/** Public live-link payload: no names, just one booking's place in line. */
export const liveStatus = (state: ClinicState, code: string, now: number) => {
  const e = Object.values(state.entries).find((x) => x.liveCode === code);
  if (!e) return null;
  const w = waitFor(state, e.id, now);
  return {
    token: e.token,
    firstName: e.name.split(' ')[0],
    status: e.status,
    ahead: w?.ahead ?? null,
    estimate: w ? fmtWait(w, state.settings.timeZone) : null,
    leaveInMin: w?.leaveInMin ?? null,
    doctor: state.doctor.name,
    clinic: state.clinic.name,
    address: state.clinic.address,
    doctorStatus: state.doctorStatus.status,
    lateMin: state.doctorStatus.lateMin,
    room: state.settings.room,
  };
};

/**
 * A clinic's evening at a glance, for the public clinic list: how long the line is right now and
 * the next range a new visit still fits in. No names or tokens.
 */
export const clinicPulse = (state: ClinicState, now: number) => {
  const inLine = state.order.length + (state.nowId ? 1 : 0);
  const queuedMin = state.order.reduce((m, id) => m + (state.entries[id]?.expectedMin ?? 0), 0);
  const waitMin = Math.round((startDelayMin(state, now) + queuedMin) * (1 + state.settings.bufferPct));
  const next = availability(state, 'followup', now).find((a) => a.canFit);
  const avg = state.settings.avgByReason;
  const avgVisitMin = Math.round((avg.new + avg.followup + avg.results + avg.procedure) / 4);
  const first = Math.min(...state.ranges.map((r) => r.start));
  return {
    inLine,
    waitMin,
    /** The evening hasn't started: when it opens (show this, not a wait counted toward it). */
    opensAt: now < first ? first : null,
    /** This doctor's average visit, learned per reason (minutes). */
    avgVisitMin,
    doctorStatus: state.doctorStatus.status,
    lateMin: state.doctorStatus.lateMin,
    next: next ? { start: next.range.start, end: next.range.end, spotsLeft: next.spotsLeft, estTurn: Math.max(next.estTurn, now) } : null,
  };
};
export type ClinicPulse = ReturnType<typeof clinicPulse>;
