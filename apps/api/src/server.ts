import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createDemoState } from '@dorak/core';
import { buildApp } from './app';
import { loadConfig } from './config';
import { openDb } from './db/client';
import { makeRepos } from './db/repos';
import { DEMO_CLINIC_ID, seedDevClinic } from './db/seed';
import { fcmPush, mockPush } from './messaging/push';
import { consoleSms, twilioSms } from './messaging/sms';
import { cloudWhatsApp, mockWhatsApp } from './messaging/whatsapp';

// Load apps/api/.env when present (Node 22+).
const here = fileURLToPath(new URL('.', import.meta.url));
const envFile = resolve(here, '../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const config = loadConfig();
const db = await openDb({ url: config.databaseUrl, dir: config.databaseUrl ? undefined : (config.pgliteDir ?? resolve(here, '../data/pg')) });

const whatsapp = config.wa.token
  ? cloudWhatsApp({
      token: config.wa.token, phoneNumberId: config.wa.phoneNumberId, template: config.wa.template, templateLang: config.wa.templateLang,
      authTemplate: config.wa.authTemplate, authTemplateLang: config.wa.authTemplateLang, graphVersion: config.wa.graphVersion,
    })
  : mockWhatsApp();
const sms =
  config.sms.provider === 'twilio'
    ? twilioSms({ sid: config.sms.twilioSid!, token: config.sms.twilioToken!, from: config.sms.twilioFrom! })
    : config.sms.provider === 'console'
      ? consoleSms()
      : null;
const push = config.fcmServiceAccount ? fcmPush(config.fcmServiceAccount) : config.isProd ? null : mockPush();

const { app, ctx, tick } = await buildApp({ config, db, whatsapp, sms, push });

// Development: the demo clinic, opening on the demo evening.
if (!config.isProd && (await seedDevClinic(makeRepos(db)))) {
  const c = (await ctx.repos.clinics.byId(DEMO_CLINIC_ID))!;
  await ctx.evenings.replace(DEMO_CLINIC_ID, ctx.evenings.currentDay(c, Date.now()), () => ({ ...createDemoState(Date.now()), salt: `dev-${Date.now()}` }));
}

const timer = setInterval(() => void tick(), config.tickMs);
// Old login codes are useless after a day; keep the table small.
const purge = setInterval(() => void ctx.repos.auth.purgeOtps(new Date(Date.now() - 86_400_000)), 3_600_000);

const shutdown = async (signal: string) => {
  app.log.info(`${signal}: shutting down`);
  clearInterval(timer);
  clearInterval(purge);
  await app.close();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: config.port, host: '0.0.0.0' });
app.log.info(
  `Dorak API on :${config.port} · db: ${db.kind} · WhatsApp: ${whatsapp.name} · SMS: ${sms?.name ?? 'off'} · push: ${push?.name ?? 'off'} · AI intents: ${process.env.ANTHROPIC_API_KEY ? 'on' : 'rules only'}`,
);
