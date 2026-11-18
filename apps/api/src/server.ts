import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { Server as IOServer } from 'socket.io';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { apply, liveStatus, viewFor, type ClinicState, type Command, type Role } from '@dorak/core';
import { openStore } from './store';
import { cloudTransport, mockTransport, parseWebhook, type Transport } from './whatsapp';
import { understand } from './ai';

// Load apps/api/.env when present (Node 22+).
const envFile = resolve(fileURLToPath(new URL('.', import.meta.url)), '../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
const env = process.env;
const PORT = Number(env.PORT ?? 8787);
const here = fileURLToPath(new URL('.', import.meta.url));
const store = openStore(env.DB_FILE ?? resolve(here, '../data/dorak.db'));
const CLINIC_ID = 'c-zamalek';

const transport: Transport =
  env.WA_TOKEN && env.WA_PHONE_NUMBER_ID
    ? cloudTransport({ token: env.WA_TOKEN, phoneNumberId: env.WA_PHONE_NUMBER_ID, template: env.WA_TEMPLATE, templateLang: env.WA_TEMPLATE_LANG })
    : mockTransport;

let state: ClinicState = store.load(CLINIC_ID);

// ---------------------------------------------------------------- roles
// Staff sign in with a shared clinic token (one per role). Patients act on their own bookings.

const DESK_TOKEN = env.DESK_TOKEN ?? '';
const DOCTOR_TOKEN = env.DOCTOR_TOKEN ?? '';
const roleFromToken = (token?: string): Role => {
  if (!DESK_TOKEN && !DOCTOR_TOKEN) return 'desk'; // dev mode: everything open
  if (token && token === DESK_TOKEN) return 'desk';
  if (token && token === DOCTOR_TOKEN) return 'doctor';
  return 'patient';
};

const DOCTOR_CMDS: Command['type'][] = ['doctorArrived', 'doctorLate', 'callNext', 'finishVisit', 'callDesk', 'tick'];
const PATIENT_CMDS: Command['type'][] = ['book', 'cancel', 'claimHere', 'coming', 'pushBack', 'updateProfile', 'addFamily', 'tick'];

const allowed = (role: Role, cmd: Command, patientId?: string): boolean => {
  if (role === 'desk') return true;
  if (role === 'doctor') return DOCTOR_CMDS.includes(cmd.type);
  if (!PATIENT_CMDS.includes(cmd.type) || !patientId) return false;
  // a patient may only touch their own bookings and profile
  if ('entryId' in cmd) return state.entries[cmd.entryId]?.patientId === patientId;
  if ('patientId' in cmd) return cmd.patientId === patientId;
  return true;
};

// ---------------------------------------------------------------- core loop

const lastInbound = (phone: string) =>
  [...state.messages].reverse().find((m) => m.phone === phone && m.direction === 'in')?.at;

const dispatch = async (cmd: Command, actor: string) => {
  const result = apply(state, cmd, Date.now());
  if (cmd.type !== 'tick') store.logCommand(CLINIC_ID, actor, cmd, result.ok, result.error);
  const quietTick = cmd.type === 'tick' && result.notices.length === 0;
  if (result.state !== state && !quietTick) {
    state = result.state;
    store.save(state);
    broadcast();
  }
  for (const n of result.notices) {
    transport.send(n, lastInbound(n.phone)).then(
      () => store.logDelivery(n.phone, n.channel, n.text, 'sent'),
      (err: Error) => {
        console.error('[whatsapp] send failed:', err.message);
        store.logDelivery(n.phone, n.channel, n.text, 'failed', err.message);
      },
    );
  }
  return result;
};

// ---------------------------------------------------------------- http

const app = Fastify({ logger: { level: env.LOG_LEVEL ?? 'info' } });
await app.register(cors, { origin: true });

const io = new IOServer(app.server, { cors: { origin: true } });
type SocketMeta = { role: Role; patientId?: string };
const broadcast = () => {
  for (const socket of io.sockets.sockets.values()) {
    const meta = socket.data as SocketMeta;
    socket.emit('state', viewFor(state, meta.role, meta.patientId));
  }
};
io.on('connection', (socket) => {
  const auth = socket.handshake.auth as { token?: string; patientId?: string };
  socket.data = { role: roleFromToken(auth.token), patientId: auth.patientId } satisfies SocketMeta;
  socket.emit('state', viewFor(state, (socket.data as SocketMeta).role, auth.patientId));
});

const bearer = (h?: string) => h?.replace(/^Bearer\s+/i, '');

app.get('/api/health', async () => ({ ok: true, version: state.version, whatsapp: transport.name }));

app.get('/api/state', async (req) => {
  const role = roleFromToken(bearer(req.headers.authorization));
  const patientId = (req.query as { patientId?: string }).patientId;
  return viewFor(state, role, patientId);
});

app.post('/api/commands', async (req, reply) => {
  const role = roleFromToken(bearer(req.headers.authorization));
  const { command, patientId } = req.body as { command: Command; patientId?: string };
  if (!command?.type) return reply.code(400).send({ ok: false, error: 'bad_command' });
  if (command.type === 'inbound') return reply.code(400).send({ ok: false, error: 'use_webhook' });
  if (!allowed(role, command, patientId)) return reply.code(403).send({ ok: false, error: 'forbidden' });
  const r = await dispatch(command, role);
  return { ok: r.ok, error: r.error, entryId: r.entryId, version: state.version };
});

app.get('/api/live/:code', async (req, reply) => {
  const live = liveStatus(state, (req.params as { code: string }).code, Date.now());
  return live ?? reply.code(404).send({ ok: false, error: 'not_found' });
});

// WhatsApp Cloud API webhook (Meta calls this)
app.get('/webhooks/whatsapp', async (req, reply) => {
  const q = req.query as Record<string, string>;
  if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === env.WA_VERIFY_TOKEN) return reply.send(q['hub.challenge']);
  return reply.code(403).send('forbidden');
});
app.post('/webhooks/whatsapp', async (req) => {
  for (const m of parseWebhook(req.body)) {
    const intent = m.buttonId ? undefined : await understand(m.text);
    await dispatch({ type: 'inbound', phone: m.phone, name: m.name, text: m.text, buttonId: m.buttonId, intent }, 'whatsapp');
  }
  return { ok: true };
});

// Development helpers: chat as a patient without a real WhatsApp number, and reset the evening.
if (transport.name === 'mock') {
  app.post('/dev/whatsapp/inbound', async (req) => {
    const m = req.body as { phone: string; text: string; buttonId?: string; name?: string };
    const intent = m.buttonId ? undefined : await understand(m.text ?? '');
    const r = await dispatch({ type: 'inbound', phone: m.phone, name: m.name, text: m.text ?? '', buttonId: m.buttonId, intent }, 'whatsapp');
    return { ok: r.ok };
  });
  app.post('/dev/reset', async () => {
    state = store.reset();
    broadcast();
    return { ok: true };
  });
}

// Serve the built web app when present (npm run build).
const webDist = resolve(here, '../../web/dist');
if (existsSync(webDist)) await app.register(fastifyStatic, { root: webDist });

// Timed rules (30-minute checks, "you're next" heads-up) run on a short tick.
setInterval(() => void dispatch({ type: 'tick' }, 'system'), Number(env.TICK_MS ?? 20_000));

await app.listen({ port: PORT, host: '0.0.0.0' });
console.log(`Dorak API on :${PORT} · WhatsApp: ${transport.name} · AI intents: ${env.ANTHROPIC_API_KEY ? 'on' : 'rules only'}`);
