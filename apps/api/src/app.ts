import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { Server as IOServer } from 'socket.io';
import { existsSync } from 'node:fs';
import { z } from 'zod';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { viewFor, type ClinicState, type Role } from '@dorak/core';
import type { Config } from './config';
import type { Db } from './db/client';
import { makeRepos, type User } from './db/repos';
import { authService } from './auth/service';
import { eveningService } from './evenings';
import { clientIp, errorHandler, parse, roleAt, userFromToken, type AppCtx } from './http';
import { notifier } from './messaging/notify';
import type { Push } from './messaging/push';
import { liveSender, liveUpdates, type LiveSender } from './messaging/live';
import { doseAlerts } from './messaging/doseAlerts';
import { followUps } from './messaging/followUps';
import { nightReports } from './messaging/nightReports';
import type { Sms } from './messaging/sms';
import type { WhatsApp } from './messaging/whatsapp';
import { modelAssistant, type AskAssistant } from './assistant';
import { modelSize, type SizeVisit } from './ai';
import { rulebookStore } from './rulebook';
import { adminRoutes } from './routes/admin';
import { assistantRoutes } from './routes/assistant';
import { authRoutes } from './routes/auth';
import { clinicRoutes } from './routes/clinics';
import { devRoutes } from './routes/dev';
import { meRoutes } from './routes/me';
import { webhookRoutes } from './routes/webhook';

/** Origins of the native apps (Capacitor): Android serves from https://localhost, iOS from capacitor://localhost. */
const NATIVE_ORIGINS = ['capacitor://localhost', 'https://localhost'];

export interface AppDeps {
  config: Config;
  db: Db;
  whatsapp: WhatsApp;
  sms: Sms | null;
  push: Push | null;
  /** iPhone notifications through Apple (null: iPhones get WhatsApp instead). */
  iosPush?: Push | null;
  /** Lock-screen updates (APNs Live Activity / FCM data); null = off. */
  live?: LiveSender | null;
  /** The health assistant's model call; Claude by default (tests pass their own). */
  assistant?: AskAssistant;
  /** The visit-length guess; the model by default (tests pass their own). */
  sizeVisit?: SizeVisit;
  now?: () => number;
}

interface SocketData {
  user: User | null;
  role?: Role;
  room?: string;
}

/** Build the whole API without listening, so tests can drive it with app.inject(). */
export const buildApp = async (deps: AppDeps) => {
  const { config, db } = deps;
  const now = deps.now ?? Date.now;
  const errors = makeRepos(db).errors;
  // Kept for the admin console. Never in the way: if it can't be saved, the log line still has it.
  const report = (e: Parameters<typeof errors.record>[0]) => void errors.record(e).catch(() => {});
  const log = (msg: string) => {
    app.log.warn(msg);
    report({ source: 'server', message: msg });
  };

  const app: FastifyInstance = Fastify({
    logger: { level: config.logLevel, redact: ['req.headers.authorization', 'req.body.code', 'req.body.refreshToken'] },
    // client addresses come from clientIp(): trusting X-Forwarded-For would let a caller pick a new address per request
    trustProxy: false,
    bodyLimit: 1024 * 1024,
  });

  // Keep the raw body: the WhatsApp webhook signature is computed over the exact bytes.
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (req, body: Buffer, done) => {
    req.rawBody = body;
    if (!body.length) return done(null, undefined);
    try {
      // PostgreSQL cannot store a NUL character in text: drop it here, once, for every body
      done(null, JSON.parse(body.toString('utf8'), (_k, v: unknown) => (typeof v === 'string' ? v.replaceAll('\0', '') : v)));
    } catch {
      const err = Object.assign(new Error('invalid_json'), { statusCode: 400, code: 'invalid_json' });
      done(err, undefined);
    }
  });

  const allowOrigin = (origin?: string) =>
    !origin || (!config.isProd && !config.corsOrigins.length) || config.corsOrigins.includes(origin) || NATIVE_ORIGINS.includes(origin);

  await app.register(helmet, {
    crossOriginEmbedderPolicy: false,
    // For the web app this server hosts. Besides its own API and live socket it needs the map (OpenFreeMap
    // tiles and fonts; MapLibre draws in a blob worker) and doctors' photos, which may be https links.
    contentSecurityPolicy: {
      directives: {
        'connect-src': ["'self'", 'https://tiles.openfreemap.org', ...config.cspConnect],
        'worker-src': ["'self'", 'blob:'],
        'img-src': ["'self'", 'data:', 'blob:', 'https:'],
      },
    },
  });
  // maxAge: the phone app is another origin, and without it asks permission before every single request
  await app.register(cors, { origin: (origin, cb) => cb(null, allowOrigin(origin)), credentials: false, maxAge: 86_400 });
  await app.register(rateLimit, { global: true, max: config.rateLimit.global, timeWindow: '1 minute', keyGenerator: (req) => clientIp(req, config.isProd) });
  app.setErrorHandler(errorHandler((err, place) => report({ source: 'server', message: err.message, stack: err.stack, place })));

  // ---- live updates: one Socket.IO room per clinic-day
  const io = new IOServer(app.server, {
    cors: { origin: (origin, cb) => cb(null, allowOrigin(origin)) },
    serveClient: false,
  });
  const room = (clinicId: string, day: string) => `ev:${clinicId}:${day}`;
  const broadcast = (clinicId: string, day: string, state: ClinicState) => {
    // signed-out watchers all see the same thing: built and encoded once, however many they are
    io.in(`${room(clinicId, day)}:anon`).emit('evening', { clinicId, day, role: 'patient', state: viewFor(state, 'patient') });
    void io.in(room(clinicId, day)).fetchSockets().then((sockets) => {
      for (const s of sockets) {
        const d = s.data as SocketData;
        s.emit('evening', { clinicId, day, role: d.role, state: viewFor(state, d.role ?? 'patient', d.user?.id) });
      }
    });
  };

  const notify = notifier({ db, whatsapp: deps.whatsapp, push: deps.push, iosPush: deps.iosPush, log });
  const live = liveUpdates({ repos: makeRepos(db), sender: deps.live ?? liveSender({}), now, log });
  const onChange = (clinicId: string, day: string, state: ClinicState) => {
    broadcast(clinicId, day, state);
    live.onState(clinicId, day, state);
  };
  const evenings = eveningService({ db, now, onChange, onNotices: notify.deliver, bookingDaysAhead: config.bookingDaysAhead });
  const repos = makeRepos(db);
  const ctx: AppCtx = {
    config, db, repos, evenings, now, notify, live, whatsapp: deps.whatsapp, assistant: deps.assistant ?? modelAssistant(log), sizeVisit: deps.sizeVisit ?? modelSize,
    rulebook: rulebookStore(repos, now),
    auth: authService({ db, config, whatsapp: deps.whatsapp, sms: deps.sms, log }),
  };

  io.use((socket, next) => {
    const token = (socket.handshake.auth as { token?: string } | undefined)?.token;
    userFromToken(ctx, token).then(
      (user) => {
        if (token && !user) return next(new Error('unauthorized'));
        (socket.data as SocketData) = { user };
        next();
      },
      () => next(new Error('server_error')),
    );
  });
  io.on('connection', (socket) => {
    const data = socket.data as SocketData;
    const subscribe = async (arg: { clinicId?: unknown; day?: unknown }) => {
      const clinicId = typeof arg?.clinicId === 'string' ? arg.clinicId : '';
      let day = typeof arg?.day === 'string' ? arg.day : 'current';
      const clinic = await ctx.repos.clinics.byId(clinicId);
      if (!clinic || !clinic.active) return { ok: false, error: 'clinic_not_found' };
      if (day === 'current') day = evenings.currentDay(clinic, now());
      const role = await roleAt(ctx.repos, data.user, clinicId);
      const state = await evenings.get(clinicId, day, { allowPast: role !== 'patient' });
      if (data.room) await socket.leave(data.room);
      data.role = role;
      data.room = data.user ? room(clinicId, day) : `${room(clinicId, day)}:anon`;
      await socket.join(data.room);
      socket.emit('evening', { clinicId, day, role, state: viewFor(state, role, data.user?.id) });
      return { ok: true, clinicId, day, role };
    };
    socket.on('subscribe', (arg, ack?: (r: unknown) => void) => {
      subscribe(arg).then(
        (r) => ack?.(r),
        (err: { code?: string }) => ack?.({ ok: false, error: err.code ?? 'server_error' }),
      );
    });
  });

  // ---- routes
  app.get('/api/health', async () => {
    await db.query('SELECT 1');
    return { ok: true, db: db.kind, whatsapp: deps.whatsapp.name, push: deps.push?.name ?? 'off', sms: deps.sms?.name ?? 'off' };
  });
  /** A crash in the app or web page. Open to all (it can happen before sign-in), so it is small and rate limited. */
  const crash = z.object({ message: z.string().min(1).max(500), stack: z.string().max(4000).default(''), place: z.string().max(120).default('') });
  app.post('/api/errors', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    report({ source: 'app', ...parse(crash, req.body) });
    return { ok: true };
  });
  await app.register(async (a) => authRoutes(a, ctx));
  await app.register(async (a) => meRoutes(a, ctx));
  await app.register(async (a) => assistantRoutes(a, ctx));
  await app.register(async (a) => clinicRoutes(a, ctx));
  await app.register(async (a) => adminRoutes(a, ctx));
  await app.register(async (a) => webhookRoutes(a, ctx));
  await app.register(async (a) => devRoutes(a, ctx));

  // Serve the built web app when present (npm run build), so one server can host everything.
  const webDist = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../web/dist');
  if (config.serveWeb && existsSync(webDist)) {
    await app.register(fastifyStatic, {
      root: webDist,
      // dist/ holds .br and .gz copies (scripts/precompress.mjs): sent to browsers that accept them
      preCompressed: true,
      // the build puts a content hash in every name under /assets, so those never change: keep them for a year
      setHeaders: (reply, path) => {
        if (/[\\/]assets[\\/]/.test(path)) void reply.header('cache-control', 'public, max-age=31536000, immutable');
      },
    });
  }

  app.addHook('onClose', async () => {
    io.close();
    await notify.idle();
  });

  /** Timed rules (30-minute check, "you're next") for every clinic's current evening. */
  const alerts = doseAlerts({ repos: ctx.repos, whatsapp: deps.whatsapp, now, log });
  const reports = nightReports({ repos, notify, now });
  const reminders = followUps({ repos, notify, now });
  const tick = async () => {
    for (const c of await ctx.repos.clinics.list()) {
      const day = evenings.currentDay(c, now());
      // yesterday's open visits are closed once (no-shows count, live screens end)
      for (const past of await ctx.repos.bookings.openBefore(c.clinic.id, day)) {
        await evenings.dispatch(c.clinic.id, past, { type: 'closeDay' }, { kind: 'system' }).catch((err: Error) => log(`[close] ${c.clinic.id} ${past}: ${err.message}`));
      }
      const days = await ctx.repos.evenings.daysWaiting(c.clinic.id, day);
      if (await ctx.repos.evenings.get(c.clinic.id, day)) days.push(day);
      for (const d of days) await evenings.dispatch(c.clinic.id, d, { type: 'tick' }, { kind: 'system' }).catch((err: Error) => log(`[tick] ${c.clinic.id}: ${err.message}`));
      await reminders(c).catch((err: Error) => log(`[follow-up] ${c.clinic.id}: ${err.message}`));
      await reports(c, day).catch((err: Error) => log(`[report] ${c.clinic.id}: ${err.message}`));
    }
    // medicine time: one WhatsApp alert per due dose
    await alerts().catch((err: Error) => log(`[dose alerts] ${err.message}`));
  };

  return { app, io, ctx, tick };
};
