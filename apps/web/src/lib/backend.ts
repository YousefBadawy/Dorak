import { io, type Socket } from 'socket.io-client';
import { apply, classify, createDemoState, type ClinicState, type Command } from '@dorak/core';
import { api, ApiError, API_URL } from './api';

export type SendResult = { ok: boolean; error?: string; entryId?: string };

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
}
export type Connection = 'live' | 'connecting' | 'offline';

// ---------------------------------------------------------------- in-browser clinic (demo)
// The same engine as the server, run in the page. Tabs stay in sync over BroadcastChannel.

const KEY = 'dorak-demo-v1';

const loadSaved = (): ClinicState | null => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ClinicState) : null;
  } catch {
    return null;
  }
};

export const localBackend = (): Backend => {
  let state: ClinicState = loadSaved() ?? createDemoState(Date.now());
  const subs = new Set<() => void>();
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(KEY);
  } catch {
    channel = null;
  }
  const emit = () => subs.forEach((fn) => fn());
  const commit = (next: ClinicState) => {
    state = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* private mode: keep it in memory */
    }
    channel?.postMessage(state);
    emit();
  };
  if (channel) {
    channel.onmessage = (ev: MessageEvent<ClinicState>) => {
      if (ev.data?.version > state.version) {
        state = ev.data;
        emit();
      }
    };
  }
  const run = async (cmd: Command): Promise<SendResult> => {
    const r = apply(state, cmd, Date.now());
    const quietTick = cmd.type === 'tick' && r.notices.length === 0;
    if (r.state !== state && !quietTick) commit(r.state);
    return { ok: r.ok, error: r.error, entryId: r.entryId };
  };
  setInterval(() => void run({ type: 'tick' }), 5000);
  return {
    kind: 'local',
    get: () => state,
    subscribe: (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    send: run,
    whatsapp: (phone, text, buttonId) =>
      run({ type: 'inbound', phone, text, buttonId, intent: buttonId ? undefined : classify(text) }),
    reset: async () => commit({ ...createDemoState(Date.now()), version: state.version + 1 }),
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
  const subscribe = () => socket.emit('subscribe', { clinicId: opts.clinicId, day: day ?? opts.day ?? 'current' });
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
