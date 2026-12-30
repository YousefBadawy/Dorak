import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { buildApp } from './app';
import { loadConfig } from './config';
import { openDb } from './db/client';
import { makeRepos } from './db/repos';
import { reviewPhoneHasPrivileges } from './auth/service';
import { seedDevClinics } from './db/seed';
import { fcmPush, mockPush } from './messaging/push';
import { apnsLive, fcmLive, liveSender, mockLive } from './messaging/live';
import { apnsClient, apnsPush } from './messaging/apns';
import { consoleSms, twilioSms } from './messaging/sms';
import { openwaWhatsApp } from './messaging/openwa';
import { cloudWhatsApp, mockWhatsApp } from './messaging/whatsapp';

// Load apps/api/.env when present (Node 22+).
const here = fileURLToPath(new URL('.', import.meta.url));
const envFile = resolve(here, '../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const config = loadConfig();
const db = await openDb({ url: config.databaseUrl, dir: config.databaseUrl ? undefined : (config.pgliteDir ?? resolve(here, '../data/pg')) });

const whatsapp =
  config.wa.provider === 'cloud' && config.wa.token
    ? cloudWhatsApp({
        token: config.wa.token, phoneNumberId: config.wa.phoneNumberId, template: config.wa.template, templateLang: config.wa.templateLang,
        authTemplate: config.wa.authTemplate, authTemplateLang: config.wa.authTemplateLang, graphVersion: config.wa.graphVersion,
        allowTo: config.wa.allowTo, businessAccountId: config.wa.businessAccountId, pinSecret: config.otpPepper,
        knownAccounts: () => makeRepos(db).webhooks.accounts(),
      })
    : config.wa.provider === 'openwa' && config.openwa
      ? openwaWhatsApp(config.openwa)
      : mockWhatsApp();
const sms =
  config.sms.provider === 'twilio'
    ? twilioSms({ sid: config.sms.twilioSid!, token: config.sms.twilioToken!, from: config.sms.twilioFrom! })
    : config.sms.provider === 'console'
      ? consoleSms()
      : null;
const push = config.fcmServiceAccount ? fcmPush(config.fcmServiceAccount) : config.isProd ? null : mockPush();
// iPhones: notifications and lock-screen updates go straight to Apple with the .p8 key
const apns = config.apns ? apnsClient(config.apns) : null;
const iosPush = apns ? apnsPush(apns) : config.isProd ? null : mockPush();

// lock-screen updates: real APNs / FCM when configured; in dev a logging mock stands in for each missing one
const devLive = config.isProd ? null : mockLive();
const live = liveSender({
  ios: apns ? apnsLive(apns) : devLive,
  android: config.fcmServiceAccount && push ? fcmLive(push) : devLive,
});
const { app, ctx, tick } = await buildApp({ config, db, whatsapp, sms, push, iosPush, live });

// Development: the demo clinics, each opening on its demo evening.
if (!config.isProd) {
  for (const demo of await seedDevClinics(makeRepos(db))) {
    const c = (await ctx.repos.clinics.byId(demo.clinic.id))!;
    await ctx.evenings.replace(demo.clinic.id, ctx.evenings.currentDay(c, Date.now()), () => ({ ...demo, salt: `dev-${Date.now()}` }));
  }
}

// A failed round (the database is restarting) is logged and the next one tries again; unhandled, it would end the process.
const timer = setInterval(() => void tick().catch((err: Error) => app.log.error(`[tick] ${err.message}`)), config.tickMs);
// Old login codes are useless after a day; keep the table small.
const purge = setInterval(() => void ctx.repos.auth.purgeOtps(new Date(Date.now() - 86_400_000)).catch((err: Error) => app.log.error(`[purge] ${err.message}`)), 3_600_000);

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
  `Dorak API on :${config.port} · db: ${db.kind} · WhatsApp: ${whatsapp.name} · SMS: ${sms?.name ?? 'off'} · push: ${push?.name ?? 'off'} (iPhone: ${iosPush?.name ?? 'off'}) · live: ${live.name} · AI: ${process.env.ANTHROPIC_API_KEY ? 'Claude (WhatsApp intents, health assistant)' : process.env.GROQ_API_KEY ? 'Groq (WhatsApp intents, health assistant)' : 'rules only'}`,
);
if (config.isProd && whatsapp.name === 'mock') {
  app.log.warn('WhatsApp is not configured: patient messages are only logged, not sent. Set WA_PROVIDER (see .env.example).');
}
if (config.isProd && config.review && (config.adminPhones.has(config.review.phone) || (await reviewPhoneHasPrivileges(db, config.review.phone)))) {
  app.log.warn('REVIEW_PHONE is an admin or clinic staff account: its fixed code works as a standing password. Fine to get started; before store review give reviewers a separate, plain patient number.');
}
if (whatsapp.name === 'openwa') {
  app.log.warn('WhatsApp goes through OpenWA, an unofficial gateway: trial use only, the number can be banned. Webhook: POST /webhooks/openwa');
}
