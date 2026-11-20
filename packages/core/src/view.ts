import type { ClinicState, Entry } from './types';
import { fmtWait, waitFor } from './estimate';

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
      own(e) ? e : { ...e, name: `Patient #${e.token}`, phone: '', note: '', patientId: '', liveCode: '' },
    ]),
  );
  const me = patientId ? state.patients[patientId] : undefined;
  return {
    ...state,
    salt: undefined,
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
