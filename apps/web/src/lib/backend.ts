import { io, type Socket } from 'socket.io-client';
import { apply, classify, createDemoState, type ClinicState, type Command } from '@dorak/core';

export type SendResult = { ok: boolean; error?: string; entryId?: string };

export interface Backend {
  kind: 'local' | 'remote';
  get: () => ClinicState | null;
  subscribe: (fn: () => void) => () => void;
  send: (cmd: Command) => Promise<SendResult>;
  /** A patient's WhatsApp message (simulator in dev and demo; Meta's webhook in production). */
  whatsapp: (phone: string, text: string, buttonId?: string) => Promise<SendResult>;
  reset: () => Promise<void>;
}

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

// ---------------------------------------------------------------- server (pilot / production)

export const remoteBackend = (opts: { url?: string; token?: string; patientId?: string } = {}): Backend => {
  let state: ClinicState | null = null;
  const subs = new Set<() => void>();
  const base = opts.url ?? '';
  const socket: Socket = io(base || undefined, { auth: { token: opts.token, patientId: opts.patientId } });
  socket.on('state', (s: ClinicState) => {
    state = s;
    subs.forEach((fn) => fn());
  });
  const post = async (path: string, body: unknown): Promise<SendResult> => {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
      body: JSON.stringify(body),
    });
    return (await res.json().catch(() => ({ ok: false, error: `http_${res.status}` }))) as SendResult;
  };
  return {
    kind: 'remote',
    get: () => state,
    subscribe: (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    send: (command) => post('/api/commands', { command, patientId: opts.patientId }),
    whatsapp: (phone, text, buttonId) => post('/dev/whatsapp/inbound', { phone, text, buttonId }),
    reset: async () => {
      await post('/dev/reset', {});
    },
  };
};


export const createBackend = (): Backend =>
  __DEMO__ || import.meta.env.VITE_BACKEND === 'local'
    ? localBackend()
    : remoteBackend({ url: import.meta.env.VITE_API_URL, token: import.meta.env.VITE_STAFF_TOKEN });
