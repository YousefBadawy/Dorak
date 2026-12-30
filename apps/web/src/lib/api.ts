import type { Analytics, BookingPreview, ClinicPulse, Command, FamilyMember, NightReport, Paper, Profile, Rehearsal, Session as ClinicSession, SpecialtyId, VisitRecord, VisitSize } from '@dorak/core';

/**
 * The API client: base URL, tokens and automatic refresh.
 * VITE_API_URL is the API's origin in production (e.g. https://api.dorak.app); empty means
 * "same origin" (the Vite dev server proxies /api to :8787).
 */
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
export const apiUrl = (path: string) => `${API_URL}${path}`;

export class ApiError extends Error {
  constructor(public code: string, public status: number, public body?: unknown) {
    super(code);
  }
}

export type StaffRole = 'owner' | 'secretary' | 'doctor';
export interface SessionUser {
  id: string;
  name: string;
  phone: string;
  isAdmin: boolean;
}
export interface Me {
  user: SessionUser;
  profile: Profile;
  roles: { clinicId: string; role: StaffRole }[];
  consents: { kind: string; version: string; granted: boolean; at: string }[];
}
export interface PublicClinic {
  id: string;
  name: string;
  area: string;
  address: string;
  deskPhone: string;
  lat?: number;
  lng?: number;
  doctor: { id: string; name: string; specialty: string; fee: number; rating: number; reviews: number; years: number; credentials: string; photo?: string };
  timeZone: string;
  rangeMinutes: number;
  sessions: ClinicSession[];
  currentDay: string;
  openDays: string[];
  /** Tonight's line (clinic list only; null before anyone has booked tonight). */
  live?: ClinicPulse | null;
  /** The doctor card's strip for the first open day with room: lengths only. */
  preview?: (BookingPreview & { day: string }) | null;
}
/** The doctor's numbers; ratings and the comparison are null until there are enough to share. */
export type ClinicAnalytics = Analytics & {
  ratings: { count: number; avg: number; /** how many gave 5, 4, 3, 2, 1 */ stars: number[] } | null;
  similar: Record<'you' | 'others', { waitMin: number | null; noShowPct: number | null }> | null;
};
export interface Booking {
  clinicId: string;
  day: string;
  entryId: string;
  liveCode: string;
  token: number;
  name: string;
  status: string;
  rangeStart: number | null;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

const KEY = 'dorak-session-v1';
const load = (): Tokens | null => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
};
let tokens: Tokens | null = load();
const listeners = new Set<() => void>();
const save = (t: Tokens | null) => {
  tokens = t;
  try {
    if (t) localStorage.setItem(KEY, JSON.stringify(t));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: keep the session in memory */
  }
  listeners.forEach((fn) => fn());
};

const raw = async (method: string, path: string, body?: unknown, token?: string | null) => {
  const file = body instanceof Blob; // a paper's photo or PDF goes up as it is
  const res = await fetch(apiUrl(path), {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': file ? body.type || 'application/octet-stream' : 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : file ? body : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok) throw new ApiError(data.error ?? `http_${res.status}`, res.status, data);
  return data;
};

let crashes = 0;
let refreshing: Promise<boolean> | null = null;
/** Swap the refresh token for a new pair; one refresh at a time. False means signed out. */
const refresh = (): Promise<boolean> => {
  if (!tokens) return Promise.resolve(false);
  refreshing ??= (async () => {
    try {
      const r = (await raw('POST', '/api/auth/refresh', { refreshToken: tokens!.refreshToken })) as unknown as SessionResponse;
      save({ accessToken: r.accessToken, refreshToken: r.refreshToken, expiresAt: Date.now() + r.expiresIn * 1000 });
      return true;
    } catch (err) {
      // Network trouble keeps the session; a refused token ends it.
      if (err instanceof ApiError && err.status === 401) save(null);
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
};

interface SessionResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: SessionUser;
  roles: Me['roles'];
}

export const api = {
  signedIn: () => tokens !== null,
  onChange: (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },

  /** A fresh access token (refreshed a minute before it expires), or null when signed out. */
  accessToken: async (): Promise<string | null> => {
    if (!tokens) return null;
    if (tokens.expiresAt - Date.now() < 60_000) await refresh();
    return tokens?.accessToken ?? null;
  },

  /** Call the API as the signed-in user; retries once after refreshing an expired token. */
  request: async <T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<T> => {
    const token = await api.accessToken();
    try {
      return (await raw(method, path, body, token)) as T;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && token && (await refresh())) {
        return (await raw(method, path, body, tokens?.accessToken)) as T;
      }
      throw err;
    }
  },

  requestCode: (phone: string) =>
    raw('POST', '/api/auth/otp/request', { phone }) as Promise<{ phone: string; channel: string; expiresIn: number; devCode?: string }>,

  verifyCode: async (phone: string, code: string) => {
    const r = (await raw('POST', '/api/auth/otp/verify', { phone, code })) as unknown as SessionResponse;
    save({ accessToken: r.accessToken, refreshToken: r.refreshToken, expiresAt: Date.now() + r.expiresIn * 1000 });
    return r;
  },

  /** Development only: the account that can open every app, with no number and no code. The API has this route only outside production. */
  devLogin: async () => {
    if (!import.meta.env.DEV) return; // store builds drop the rest
    const r = (await raw('POST', '/dev/login', {})) as unknown as SessionResponse;
    save({ accessToken: r.accessToken, refreshToken: r.refreshToken, expiresAt: Date.now() + r.expiresIn * 1000 });
  },

  logout: async () => {
    const t = tokens;
    save(null);
    if (t) await raw('POST', '/api/auth/logout', { refreshToken: t.refreshToken }).catch(() => {});
  },

  /** Forget the session locally (after account deletion). */
  forget: () => save(null),

  // ---- convenience wrappers
  me: () => api.request<Me & { ok: boolean }>('GET', '/api/me'),
  updateMe: (patch: Partial<Pick<Profile, 'name' | 'birthYear' | 'sex' | 'bloodType' | 'allergies' | 'conditions' | 'medications' | 'emergencyContact'>>) =>
    api.request<{ profile: Profile }>('PATCH', '/api/me', patch),
  addFamily: (m: Omit<FamilyMember, 'id'>) => api.request<{ member: FamilyMember }>('POST', '/api/me/family', m),
  removeFamily: (id: string) => api.request('DELETE', `/api/me/family/${id}`),
  /** Medicines and dose logs; every answer is the fresh profile. */
  medicine: (op: import('./hooks').MedOp) => {
    const at = (id: string) => `/api/me/medicines/${encodeURIComponent(id)}`;
    if (op.type === 'add') return api.request<{ profile: Profile }>('POST', '/api/me/medicines', op.med);
    if (op.type === 'edit') return api.request<{ profile: Profile }>('PATCH', at(op.id), op.patch);
    if (op.type === 'remove') return api.request<{ profile: Profile }>('DELETE', at(op.id));
    const dose = `${at(op.id)}/doses/${encodeURIComponent(op.slot)}`;
    return op.status ? api.request<{ profile: Profile }>('PUT', dose, { status: op.status }) : api.request<{ profile: Profile }>('DELETE', dose);
  },
  addPaper: (p: Omit<Paper, 'id' | 'file'>) => api.request<{ paper: Paper }>('POST', '/api/me/papers', p),
  removePaper: (id: string) => api.request('DELETE', `/api/me/papers/${id}`),
  paperFile: (id: string, file: Blob) => api.request<{ file: 'image' | 'pdf' }>('PUT', `/api/me/papers/${id}/file`, file),
  /** A 5-minute link to a paper's file that needs no sign-in header (for an <img> or the phone's PDF viewer). */
  paperLink: async (id: string) => apiUrl((await api.request<{ url: string }>('GET', `/api/me/papers/${id}/link`)).url),
  visits: () => api.request<{ visits: VisitRecord[] }>('GET', '/api/me/visits'),
  bookings: () => api.request<{ bookings: Booking[] }>('GET', '/api/me/bookings'),
  consent: (consents: { kind: string; version: string; granted: boolean }[]) => api.request('POST', '/api/me/consents', { consents }),
  /** The health assistant: the chat so far in, a short reply (or null when only the safety rules answered) and what they found out. */
  assistant: (messages: { role: 'user' | 'assistant'; text: string }[], lang: string) =>
    api.request<{ reply: string | null; urgent: boolean; specialty: SpecialtyId | null }>('POST', '/api/me/assistant', { lang, messages }),
  /** While booking: the AI's size for the visit from the patient's note (`ai: false` = the rules answered). */
  visitSize: (note: string, reason: string, specialty: string) =>
    api.request<{ size: VisitSize; ai: boolean }>('POST', '/api/me/visit-size', { note, reason, specialty }),
  assistantReport: (question: string, answer: string) => api.request('POST', '/api/me/assistant/report', { question, answer }),
  deleteAccount: () => api.request('DELETE', '/api/me', { confirm: 'DELETE' }),
  registerPush: (token: string, platform: 'android' | 'ios' | 'web') => api.request('POST', '/api/me/push-tokens', { token, platform }),
  analytics: (clinicId: string, days: string) => api.request<ClinicAnalytics>('GET', `/api/clinics/${clinicId}/analytics?days=${days}`),
  report: (clinicId: string) => api.request<{ report: NightReport | null }>('GET', `/api/clinics/${clinicId}/report`),
  reviewLink: (clinicId: string, url: string) => api.request<{ url: string }>('PUT', `/api/clinics/${clinicId}/review-link`, { url }),
  deposit: (clinicId: string, deposit: { amount: number; payTo: string } | null) => api.request('PUT', `/api/clinics/${clinicId}/deposit`, { deposit }),
  rehearsal: (clinicId: string) => api.request<{ rehearsal: Rehearsal | null }>('GET', `/api/clinics/${clinicId}/rehearsal`),
  /** A command on an evening that isn't the one on screen. */
  command: (clinicId: string, day: string, command: Command) =>
    api.request<{ ok: boolean; error?: string }>('POST', `/api/clinics/${clinicId}/evenings/${day}/commands`, { command }),
  /** Tell the server the app crashed (seen in the admin console). At most five per start; never throws. */
  reportCrash: (err: unknown) => {
    if (import.meta.env.DEV || err instanceof ApiError || crashes >= 5) return;
    const e = err instanceof Error ? err : new Error(String(err));
    if (/fetch|network|load failed/i.test(e.message)) return; // no connection is not a crash
    crashes += 1;
    // the screen's name only: a live link's code stays out of it
    void raw('POST', '/api/errors', { message: (e.message || e.name).slice(0, 500), stack: (e.stack ?? '').slice(0, 4000), place: location.hash.split(/[/-]/)[0] }).catch(() => {});
  },
  clinics: () => raw('GET', '/api/clinics') as Promise<{ clinics: PublicClinic[] }>,
  clinic: (id: string) => raw('GET', `/api/clinics/${id}`) as Promise<{ clinic: PublicClinic }>,
};
