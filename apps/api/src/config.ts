import { normalizePhone } from './auth/phone';

/**
 * Every setting the API reads, in one place. In production, missing secrets stop the server at
 * startup instead of failing later (or worse, running with a development default).
 */
export interface Config {
  isProd: boolean;
  port: number;
  logLevel: string;
  databaseUrl?: string;
  pgliteDir?: string;
  jwtSecret: string;
  otpPepper: string;
  accessTtlSec: number;
  refreshTtlDays: number;
  adminPhones: Set<string>;
  corsOrigins: string[];
  /** Extra origins the hosted web app may call (content-security policy), e.g. another map tiles host. */
  cspConnect: string[];
  tickMs: number;
  bookingDaysAhead: number;
  /** Requests per minute per IP across the API, and per 10 minutes on the login endpoints. */
  rateLimit: { global: number; auth: number };
  /** Health assistant: model answers one user may get per day (after that, the safety rules answer alone). */
  assistantPerDay: number;
  /** How long the public doctor list is shared before it is built again (ms; 0 = build it for every request). */
  clinicListMs: number;
  /** OTP limits: codes per phone per 10 minutes and per day, codes per IP per hour, guesses per code. */
  otp: { perPhone10m: number; perPhoneDay: number; perIpHour: number; maxAttempts: number; ttlSec: number };
  wa: {
    /** mock = log only; cloud = Meta's official API; openwa = trial-only unofficial gateway. */
    provider: 'mock' | 'cloud' | 'openwa';
    token?: string;
    phoneNumberId?: string;
    businessAccountId?: string;
    appSecret?: string;
    verifyToken?: string;
    template?: string;
    templateLang: string;
    authTemplate?: string;
    authTemplateLang: string;
    graphVersion: string;
    /**
     * Phones that may get messages from Meta's API. Outside production always set (OPENWA_ALLOW_TO plus
     * ADMIN_PHONES), so a laptop with a real token never messages the demo patients' made-up numbers.
     */
    allowTo?: Set<string>;
  };
  /** Trial only (WA_PROVIDER=openwa): a self-hosted OpenWA gateway. */
  openwa?: { url: string; apiKey: string; sessionId: string; webhookSecret?: string; minGapMs: number; allowTo?: Set<string> };
  sms: { provider: 'none' | 'console' | 'twilio'; twilioSid?: string; twilioToken?: string; twilioFrom?: string };
  fcmServiceAccount?: string;
  /** iOS Live Activity pushes (token-based .p8 key). All four must be set, or iOS lock-screen updates stay off. */
  apns?: { keyId: string; teamId: string; keyP8: string; bundleId: string; sandbox: boolean };
  serveWeb: boolean;
  /** App Store / Play review sign-in: this phone accepts this fixed code and no message is sent. */
  review?: { phone: string; code: string };
}

const DEV_SECRET = 'dev-only-secret-do-not-use-in-production-0123456789';

const list = (v?: string) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
const str = (v?: string) => (v && v.trim() ? v.trim() : undefined);

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const isProd = env.NODE_ENV === 'production';
  const problems: string[] = [];
  const secret = (name: string) => {
    const v = str(env[name]);
    if (v && v.length >= 32) return v;
    if (isProd) problems.push(`${name} must be set to a random string of at least 32 characters`);
    return DEV_SECRET;
  };
  const cfg: Config = {
    isProd,
    port: num(env.PORT, 8787),
    logLevel: env.LOG_LEVEL ?? 'info',
    databaseUrl: str(env.DATABASE_URL),
    pgliteDir: str(env.PGLITE_DIR),
    jwtSecret: secret('JWT_SECRET'),
    otpPepper: secret('OTP_PEPPER'),
    accessTtlSec: num(env.ACCESS_TTL_SEC, 15 * 60),
    refreshTtlDays: num(env.REFRESH_TTL_DAYS, 60),
    adminPhones: new Set(list(env.ADMIN_PHONES).map((p) => normalizePhone(p)).filter((p): p is string => Boolean(p))),
    // the server's own https address on Render / Railway, so the web app it serves may call it
    corsOrigins: [...list(env.CORS_ORIGINS), ...list(env.RENDER_EXTERNAL_URL), ...(env.RAILWAY_PUBLIC_DOMAIN ? [`https://${env.RAILWAY_PUBLIC_DOMAIN}`] : [])],
    cspConnect: list(env.CSP_CONNECT_SRC),
    tickMs: num(env.TICK_MS, 20_000),
    bookingDaysAhead: num(env.BOOKING_DAYS_AHEAD, 14),
    rateLimit: { global: num(env.RATE_LIMIT_PER_MIN, 300), auth: num(env.AUTH_RATE_LIMIT_PER_10MIN, 20) },
    assistantPerDay: num(env.ASSISTANT_PER_USER_DAY, 40),
    clinicListMs: num(env.CLINIC_LIST_CACHE_MS, 5000),
    otp: {
      perPhone10m: num(env.OTP_PER_PHONE_10MIN, 3),
      perPhoneDay: num(env.OTP_PER_PHONE_DAY, 10),
      perIpHour: num(env.OTP_PER_IP_HOUR, 30),
      maxAttempts: 5,
      ttlSec: 5 * 60,
    },
    wa: {
      provider: 'mock',
      token: str(env.WA_TOKEN),
      phoneNumberId: str(env.WA_PHONE_NUMBER_ID),
      businessAccountId: str(env.WA_BUSINESS_ACCOUNT_ID),
      appSecret: str(env.WA_APP_SECRET),
      verifyToken: str(env.WA_VERIFY_TOKEN),
      template: str(env.WA_TEMPLATE),
      templateLang: env.WA_TEMPLATE_LANG ?? 'en',
      authTemplate: str(env.WA_AUTH_TEMPLATE),
      authTemplateLang: env.WA_AUTH_TEMPLATE_LANG ?? 'en',
      graphVersion: env.WA_GRAPH_VERSION ?? 'v23.0',
    },
    sms: {
      provider: env.SMS_PROVIDER === 'twilio' ? 'twilio' : env.SMS_PROVIDER === 'console' || !isProd ? 'console' : 'none',
      twilioSid: str(env.TWILIO_ACCOUNT_SID),
      twilioToken: str(env.TWILIO_AUTH_TOKEN),
      twilioFrom: str(env.TWILIO_FROM),
    },
    fcmServiceAccount: str(env.FCM_SERVICE_ACCOUNT_JSON),
    apns: env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_KEY_P8 && env.APNS_BUNDLE_ID
      ? { keyId: env.APNS_KEY_ID, teamId: env.APNS_TEAM_ID, keyP8: env.APNS_KEY_P8, bundleId: env.APNS_BUNDLE_ID, sandbox: env.APNS_ENV !== 'production' }
      : undefined,
    serveWeb: env.SERVE_WEB !== 'false',
  };
  // WhatsApp provider: WA_PROVIDER wins; otherwise Meta's API when WA_TOKEN is set, else the log-only mock.
  const provider = str(env.WA_PROVIDER) ?? (cfg.wa.token ? 'cloud' : 'mock');
  // Who may get messages. Outside production always restricted (to OPENWA_ALLOW_TO plus ADMIN_PHONES),
  // so demo patients and typed test numbers never reach real people. In production it is optional:
  // set it to keep a trial to its patients.
  const listed = list(env.OPENWA_ALLOW_TO).map((p) => normalizePhone(p));
  if (listed.some((p) => !p)) problems.push('OPENWA_ALLOW_TO must be a comma-separated list of phone numbers');
  const allow = new Set(listed.filter((p): p is string => Boolean(p)));
  if (!isProd) cfg.adminPhones.forEach((p) => allow.add(p));
  const allowTo = !isProd || allow.size ? allow : undefined;
  if (provider === 'cloud') {
    cfg.wa.provider = 'cloud';
    cfg.wa.allowTo = allowTo;
    if (!cfg.wa.token) problems.push('WA_PROVIDER=cloud needs WA_TOKEN');
  } else if (provider === 'openwa') {
    cfg.wa.provider = 'openwa';
    const url = str(env.OPENWA_URL);
    const apiKey = str(env.OPENWA_API_KEY);
    const sessionId = str(env.OPENWA_SESSION_ID);
    const webhookSecret = str(env.OPENWA_WEBHOOK_SECRET);
    if (!url || !/^https?:\/\//.test(url)) problems.push('WA_PROVIDER=openwa needs OPENWA_URL (http://… or https://…)');
    if (!apiKey) problems.push('WA_PROVIDER=openwa needs OPENWA_API_KEY');
    if (!sessionId) problems.push('WA_PROVIDER=openwa needs OPENWA_SESSION_ID');
    if (webhookSecret && webhookSecret.length < 16) problems.push('OPENWA_WEBHOOK_SECRET must be at least 16 characters (OpenWA refuses shorter ones)');
    if (isProd) {
      if (!webhookSecret) problems.push('OPENWA_WEBHOOK_SECRET is required in production (webhook signatures)');
      if (env.ALLOW_UNOFFICIAL_WHATSAPP !== 'true') {
        problems.push('WA_PROVIDER=openwa is an unofficial gateway (ban risk); set ALLOW_UNOFFICIAL_WHATSAPP=true to run a trial with it');
      }
    }
    if (url && apiKey && sessionId) cfg.openwa = { url, apiKey, sessionId, webhookSecret, minGapMs: num(env.OPENWA_MIN_GAP_MS, 1500), allowTo };
  } else if (provider !== 'mock') {
    problems.push('WA_PROVIDER must be cloud, openwa or mock');
  }
  const reviewPhone = normalizePhone(env.REVIEW_PHONE);
  if (reviewPhone && /^\d{6}$/.test(env.REVIEW_CODE ?? '')) cfg.review = { phone: reviewPhone, code: env.REVIEW_CODE! };
  else if (str(env.REVIEW_PHONE)) problems.push('REVIEW_PHONE needs a valid phone and REVIEW_CODE exactly 6 digits');
  if (isProd) {
    if (!cfg.databaseUrl) problems.push('DATABASE_URL must point at PostgreSQL in production');
    if (cfg.wa.token && !cfg.wa.appSecret) problems.push('WA_APP_SECRET is required with WA_TOKEN (webhook signatures)');
    if (cfg.sms.provider === 'console') problems.push('SMS_PROVIDER=console is for development only');
    if (cfg.sms.provider === 'twilio' && !(cfg.sms.twilioSid && cfg.sms.twilioToken && cfg.sms.twilioFrom)) {
      problems.push('SMS_PROVIDER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM');
    }
    if (!cfg.corsOrigins.length) problems.push('CORS_ORIGINS must list the web origins allowed to call the API');
  }
  if (problems.length) throw new Error(`Invalid configuration:\n - ${problems.join('\n - ')}`);
  return cfg;
};
