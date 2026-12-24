import { io, type Socket } from 'socket.io-client';
import { apply, bookingPreview, classify, clinicPulse, createDemoStates, dayKey, demoEveningOver, type Button, type ClinicState, type Command } from '@dorak/core';
import { api, ApiError, API_URL, type Booking, type PublicClinic } from './api';

export type SendResult = { ok: boolean; error?: string; entryId?: string; /** chat simulator only: replies from another day's evening */ far?: { text: string; buttons?: Button[]; mine?: boolean }[] };

export interface Backend {
  kind: 'local' | 'remote';
  get: () => ClinicState | null;
  subscribe: (fn: () => void) => () => void;
  send: (cmd: Command) => Promise<SendResult>;
  /** A patient's WhatsApp message (simulator in dev and demo; Meta's webhook in production). */
  whatsapp: (phone: string, text: string, buttonId?: string) => Promise<SendResult>;
  reset: () => Promise<void>;
  /** Live link to the server: 'connecting' before the first update, 'offline' while the socket is down. */
  connection?: () => Connection;
  /** Which clinic-day this is (remote only, once the server has answered). */
  where?: () => { clinicId: string; day: string } | null;
  /** Offline demo only: the demo clinics to choose from (what the server's clinic list gives the real app). */
  directory?: {
    clinics: () => Promise<{ clinics: PublicClinic[] }>;
    bookings: () => Promise<{ bookings: Booking[] }>;
    /** The clinic the demo patient chose, or null while they are on the doctor list. */
    picked: () => string | null;
    pick: (id: string | null) => void;
  };
}
export type Connection = 'live' | 'connecting' | 'offline';

// ---------------------------------------------------------------- in-browser clinics (demo)
// The same engine as the server, run in the page: the demo clinics, one of them open at a time.
// Tabs stay in sync over BroadcastChannel.

const KEY = 'dorak-demo-v2';
/** In the offline demo the "signed-in" patient is Laila from the demo evening. */
export const DEMO_PATIENT = 'p-laila';

interface Demo { open: string; picked: string | null; clinics: Record<string, ClinicState> }

const freshDemo = (now: number): Demo => {
  const all = createDemoStates(now);
  return { open: all[0]!.clinic.id, picked: null, clinics: Object.fromEntries(all.map((s) => [s.clinic.id, s])) };
};

const loadSaved = (): Demo | null => {
  try {
    const raw = localStorage.getItem(KEY);
    const d = raw ? (JSON.parse(raw) as Demo) : null;
    return d && d.clinics?.[d.open] ? d : null;
  } catch {
    return null;
  }
};

/** A demo clinic as the clinic list shows it (the server builds the same shape for real clinics). */
const publicOf = (s: ClinicState, now: number): PublicClinic => {
  const day = dayKey(now, s.settings.timeZone);
  const { phone: _phone, ...doctor } = s.doctor;
  const preview = bookingPreview(s, now);
  return {
    ...s.clinic, doctor, timeZone: s.settings.timeZone, rangeMinutes: 60, sessions: [], currentDay: day, openDays: [day],
    live: clinicPulse(s, now), preview: preview.slots.some((x) => !x.full) ? { day, ...preview } : null,
  };
};

export const localBackend = (): Backend => {
  let all: Demo = loadSaved() ?? freshDemo(Date.now());
  const state = () => all.clinics[all.open]!;
  const subs = new Set<() => void>();
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(KEY);
  } catch {
    channel = null;
  }
  const emit = () => subs.forEach((fn) => fn());
  /** Keep, share with other tabs, and redraw. */
  const publish = (next: Demo) => {
    all = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
      /* private mode: keep it in memory */
    }
    channel?.postMessage({ open: all.open, state: state() });
    emit();
  };
  const commit = (next: ClinicState) => publish({ ...all, clinics: { ...all.clinics, [next.clinic.id]: next } });
  if (channel) {
    channel.onmessage = (ev: MessageEvent<{ open: string; state: ClinicState }>) => {
      const { open, state: theirs } = ev.data ?? {};
      if (!theirs?.clinic) return;
      const mine = all.clinics[theirs.clinic.id];
      const newer = !mine || theirs.version > mine.version;
      if (!newer && open === all.open) return;
      all = { ...all, open: all.clinics[open] || open === theirs.clinic.id ? open : all.open, clinics: newer ? { ...all.clinics, [theirs.clinic.id]: theirs } : all.clinics };
      emit();
    };
  }
  /** The patient's own record follows them from one demo clinic to the next (the server keeps it once, per user). */
  const withMe = (s: ClinicState, from: ClinicState): ClinicState => {
    const me = from.patients[DEMO_PATIENT];
    return me ? { ...s, patients: { ...s.patients, [DEMO_PATIENT]: me } } : s;
  };
  const restart = (now: number) => {
    const stale = Object.values(all.clinics).filter((s) => demoEveningOver(s, DEMO_PATIENT, now));
    if (!stale.length) return;
    const made = createDemoStates(now);
    const clinics = { ...all.clinics };
    for (const old of stale) {
      const next = made.find((d) => d.clinic.id === old.clinic.id);
      if (next) clinics[old.clinic.id] = { ...withMe(next, old), version: old.version + 1 };
    }
    publish({ ...all, clinics });
  };
  restart(Date.now());
  const run = async (cmd: Command): Promise<SendResult> => {
    const r = apply(state(), cmd, Date.now());
    const quietTick = cmd.type === 'tick' && r.notices.length === 0;
    if (r.state !== state() && !quietTick) commit(r.state);
    return { ok: r.ok, error: r.error, entryId: r.entryId };
  };
  setInterval(() => {
    restart(Date.now());
    void run({ type: 'tick' });
  }, 5000);
  return {
    kind: 'local',
    get: state,
    subscribe: (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    send: run,
    whatsapp: (phone, text, buttonId) =>
      run({ type: 'inbound', phone, text, buttonId, intent: buttonId ? undefined : classify(text) }),
    reset: async () => {
      const demo = createDemoStates(Date.now()).find((d) => d.clinic.id === all.open);
      if (demo) commit({ ...demo, version: state().version + 1 });
    },
    directory: {
      clinics: async () => ({ clinics: Object.values(all.clinics).map((s) => publicOf(s, Date.now())) }),
      bookings: async () => ({
        bookings: Object.values(all.clinics).flatMap((s) => Object.values(s.entries).filter((e) => e.patientId === DEMO_PATIENT).map((e): Booking => ({
          clinicId: s.clinic.id, day: dayKey(Date.now(), s.settings.timeZone), entryId: e.id, liveCode: e.liveCode, token: e.token, name: e.name, status: e.status,
          rangeStart: s.ranges.find((r) => r.id === e.rangeId)?.start ?? null,
        }))),
      }),
      picked: () => all.picked,
      pick: (id) => {
        const next = id ? all.clinics[id] : undefined;
        if (id && !next) return;
        publish({
          open: id ?? all.open, picked: id,
          clinics: next && id !== all.open ? { ...all.clinics, [next.clinic.id]: { ...withMe(next, state()), version: next.version + 1 } } : all.clinics,
        });
      },
    },
  };
};

// ---------------------------------------------------------------- server (production)

export interface RemoteOpts {
  clinicId: string;
  /** 'current' follows the clinic's current evening; or a YYYY-MM-DD day. */
  day?: string;
}

/**
 * One clinic evening on the server. Live updates come over Socket.IO (a room per clinic-day,
 * authenticated with the access token); commands go over HTTP.
 */
export const remoteBackend = (opts: RemoteOpts): Backend & { day: () => string | null; close: () => void } => {
  let state: ClinicState | null = null;
  let day: string | null = opts.day && opts.day !== 'current' ? opts.day : null;
  let connection: Connection = 'connecting';
  const subs = new Set<() => void>();
  const setConnection = (c: Connection) => {
    if (c === connection) return;
    connection = c;
    subs.forEach((fn) => fn());
  };
  const socket: Socket = io(API_URL || undefined, {
    auth: (cb) => void api.accessToken().then((token) => cb(token ? { token } : {})),
    transports: ['websocket', 'polling'],
  });
  let want = opts.day ?? 'current';
  const subscribe = () => socket.emit('subscribe', { clinicId: opts.clinicId, day: day ?? want }, (r?: { ok: boolean }) => {
    // a day the server no longer opens (it has passed, or is too far ahead): show the clinic's current evening
    // instead of waiting for ever for an answer that will not come
    if (r && !r.ok && !state && (day ?? want) !== 'current') {
      want = 'current';
      day = null;
      subscribe();
    }
  });
  socket.on('connect', subscribe);
  socket.on('disconnect', () => setConnection('offline'));
  socket.on('connect_error', (err) => {
    setConnection(state ? 'offline' : 'connecting');
    // An expired token: refresh it and reconnect.
    if (err.message === 'unauthorized') void api.accessToken().then(() => socket.connect());
  });
  socket.on('evening', (msg: { clinicId: string; day: string; state: ClinicState }) => {
    if (msg.clinicId !== opts.clinicId) return;
    day = msg.day;
    state = msg.state;
    connection = 'live';
    subs.forEach((fn) => fn());
  });
  const post = async (path: string, body: unknown): Promise<SendResult> => {
    try {
      return await api.request<SendResult>('POST', path, body);
    } catch (err) {
      return { ok: false, error: err instanceof ApiError ? err.code : 'network' };
    }
  };
  return {
    kind: 'remote',
    get: () => state,
    day: () => day,
    where: () => (day ? { clinicId: opts.clinicId, day } : null),
    connection: () => connection,
    subscribe: (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    send: (command) => post(`/api/clinics/${encodeURIComponent(opts.clinicId)}/evenings/${day ?? 'current'}/commands`, { command }),
    // Development only (the server has no /dev routes in production, and builds drop this code).
    whatsapp: (phone, text, buttonId) =>
      import.meta.env.DEV ? post('/dev/whatsapp/inbound', { phone, text, buttonId, clinicId: opts.clinicId }) : Promise.resolve({ ok: false, error: 'dev_only' }),
    reset: async () => {
      if (import.meta.env.DEV) await post('/dev/reset', { clinicId: opts.clinicId });
    },
    close: () => {
      socket.close();
      subs.clear();
    },
  };
};

/** Offline demo (`npm run dev:offline`, `npm run build:demo`): the clinic runs in the page. */
export const isLocalMode = __DEMO__ || import.meta.env.VITE_BACKEND === 'local';
