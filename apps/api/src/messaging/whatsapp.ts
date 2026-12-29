import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Notice } from '@dorak/core';

/**
 * WhatsApp delivery. Every clinic has its own WhatsApp number (clinics.wa_phone_number_id);
 * Dorak's own number (WA_PHONE_NUMBER_ID) sends login codes and is the fallback sender.
 */
export interface WhatsApp {
  /** openwa is the trial-only unofficial gateway (messaging/openwa.ts). */
  name: 'mock' | 'cloud' | 'openwa';
  /** Send a clinic notice. `from` is the clinic's phone_number_id (or OpenWA session id). */
  send: (n: Notice, opts: { lastInboundAt?: number; from?: string | null }) => Promise<void>;
  /** Send a login code with the approved authentication template. False when not configured. */
  sendAuthCode: (phone: string, code: string) => Promise<boolean>;
  /** Text-only channels: map a typed reply ("1", "١") to the button it picks from the last menu. */
  buttonFor?: (phone: string, text: string) => string | undefined;
  /** Setting up Meta's side from the admin console (cloud only). */
  setup?: WhatsAppSetup;
}

export interface WaNumber { id: string; phone: string; name: string; connected: boolean }
export interface WaTemplate { name: string; status: string }
export interface WhatsAppSetup {
  /** Every number in our WhatsApp Business account(s). */
  numbers: () => Promise<WaNumber[]>;
  /** Register the number for the Cloud API and send its messages to our webhook. False: not one of our numbers. */
  connect: (id: string) => Promise<boolean>;
  /** The two templates Dorak sends, with Meta's review status ("MISSING" when never submitted). */
  templates: () => Promise<WaTemplate[]>;
  /** Submit the missing ones for review. */
  createTemplates: () => Promise<WaTemplate[]>;
}
/** Meta refused or could not be asked; the message is Meta's own, for the admin. */
export class WhatsAppSetupError extends Error {}

/** Development: messages only appear in the server log and the in-app simulator. */
export const mockWhatsApp = (log: (line: string) => void = console.log): WhatsApp => ({
  name: 'mock',
  send: async (n) => {
    log(`[whatsapp:mock] → ${n.phone}: ${n.text}${n.buttons ? `  [${n.buttons.map((b) => b.title).join(' | ')}]` : ''}`);
  },
  sendAuthCode: async () => false,
});

const DAY = 24 * 3_600_000;
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);
const digits = (phone: string) => phone.replace(/[^\d]/g, '');

/**
 * WhatsApp Cloud API (Meta). Inside the 24-hour window we send free-form text or interactive
 * buttons; outside it Meta requires a pre-approved template, so we send WA_TEMPLATE with the
 * notice text as its single body parameter.
 */
export const cloudWhatsApp = (env: {
  token: string; phoneNumberId?: string; template?: string; templateLang?: string;
  authTemplate?: string; authTemplateLang?: string; graphVersion?: string;
  /** Our WhatsApp Business account id; without it, the accounts the token was given are used. */
  businessAccountId?: string;
  /** Accounts learned from Meta's webhooks, for a token that doesn't name any. */
  knownAccounts?: () => Promise<string[]>;
  /** Makes each number's two-step PIN, so it never has to be stored or typed. */
  pinSecret?: string;
  /** Only these phones get messages (see config: always set outside production). */
  allowTo?: Set<string>; log?: (line: string) => void;
}): WhatsApp => {
  const allowed = (phone: string) => !env.allowTo || env.allowTo.has(`+${digits(phone)}`);
  const log = env.log ?? console.log;
  const post = async (from: string, body: unknown) => {
    const res = await fetch(`https://graph.facebook.com/${env.graphVersion ?? 'v23.0'}/${from}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${(await res.text()).slice(0, 300)}`);
  };
  return {
    name: 'cloud',
    setup: cloudSetup(env),
    send: async (n, { lastInboundAt, from }) => {
      if (!allowed(n.phone)) {
        log(`[whatsapp:cloud] not an allowed test number (OPENWA_ALLOW_TO, ADMIN_PHONES), not sent → ${n.phone}`);
        return;
      }
      const sender = from ?? env.phoneNumberId;
      if (!sender) throw new Error('No WhatsApp number for this clinic');
      const to = digits(n.phone);
      const inWindow = lastInboundAt !== undefined && Date.now() - lastInboundAt < DAY;
      if (!inWindow) {
        if (!env.template) throw new Error('Outside the 24h window and no WA_TEMPLATE configured');
        await post(sender, {
          messaging_product: 'whatsapp', to, type: 'template',
          template: {
            name: env.template,
            language: { code: env.templateLang ?? 'en' },
            // Meta refuses line breaks, tabs and runs of spaces inside a template's parameter
            components: [{ type: 'body', parameters: [{ type: 'text', text: clip(n.text.replace(/\s+/g, ' '), 1000) }] }],
          },
        });
        return;
      }
      const buttons = n.buttons ?? [];
      if (!buttons.length) {
        await post(sender, { messaging_product: 'whatsapp', to, type: 'text', text: { body: n.text } });
      } else if (buttons.length <= 3) {
        await post(sender, {
          messaging_product: 'whatsapp', to, type: 'interactive',
          interactive: {
            type: 'button',
            body: { text: clip(n.text, 1024) },
            action: { buttons: buttons.map((b) => ({ type: 'reply', reply: { id: b.id, title: clip(b.title, 20) } })) },
          },
        });
      } else {
        await post(sender, {
          messaging_product: 'whatsapp', to, type: 'interactive',
          interactive: {
            type: 'list',
            body: { text: clip(n.text, 1024) },
            action: {
              button: 'Choose',
              sections: [{ title: 'Options', rows: buttons.slice(0, 10).map((b) => ({ id: b.id, title: clip(b.title, 24) })) }],
            },
          },
        });
      }
    },
    sendAuthCode: async (phone, code) => {
      if (!env.authTemplate || !env.phoneNumberId || !allowed(phone)) return false; // falls back to SMS or the on-screen code
      // Authentication template with a "copy code" button: the code goes in the body and the button.
      await post(env.phoneNumberId, {
        messaging_product: 'whatsapp', to: digits(phone), type: 'template',
        template: {
          name: env.authTemplate,
          language: { code: env.authTemplateLang ?? 'en' },
          components: [
            { type: 'body', parameters: [{ type: 'text', text: code }] },
            { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
          ],
        },
      });
      return true;
    },
  };
};

// ---------------------------------------------------------------- setup

const cloudSetup = (env: Parameters<typeof cloudWhatsApp>[0]): WhatsAppSetup => {
  const graph = async <T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`https://graph.facebook.com/${env.graphVersion ?? 'v23.0'}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${env.token}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => { throw new WhatsAppSetupError('Meta could not be reached. Try again.'); });
    const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; error_user_msg?: string } };
    if (!res.ok) throw new WhatsAppSetupError(data.error?.error_user_msg ?? data.error?.message ?? `Meta answered ${res.status}`);
    return data;
  };

  const accounts = async (): Promise<string[]> => {
    if (env.businessAccountId) return [env.businessAccountId];
    const { data } = await graph<{ data: { granular_scopes?: { scope: string; target_ids?: string[] }[] } }>('GET', `debug_token?input_token=${encodeURIComponent(env.token)}`);
    const ids = data.granular_scopes?.find((s) => s.scope === 'whatsapp_business_management')?.target_ids;
    if (ids?.length) return ids;
    const known = (await env.knownAccounts?.()) ?? [];
    if (!known.length) throw new WhatsAppSetupError('Dorak does not know your WhatsApp account yet. Send any WhatsApp message to Dorak’s number, then refresh this page.');
    return known;
  };

  type MetaNumber = { id: string; display_phone_number: string; verified_name?: string; status?: string };
  const toNumber = (n: MetaNumber): WaNumber => ({
    id: n.id, phone: n.display_phone_number, name: n.verified_name ?? '', connected: n.status === 'CONNECTED' || n.id === env.phoneNumberId,
  });
  const numbersIn = async (account: string) =>
    (await graph<{ data: MetaNumber[] }>('GET', `${account}/phone_numbers?fields=id,display_phone_number,verified_name,status&limit=100`))
      .data.map((n) => ({ account, ...toNumber(n) }));
  const allNumbers = async () => (await Promise.all((await accounts()).map(numbersIn))).flat();

  const pinFor = (id: string) =>
    String(createHmac('sha256', env.pinSecret ?? env.token).update(`wa-pin:${id}`).digest().readUInt32BE(0) % 1_000_000).padStart(6, '0');

  const login = env.authTemplate ?? 'dorak_login', update = env.template ?? 'dorak_update';
  const wanted = [
    {
      name: login, language: env.authTemplateLang ?? 'en', category: 'AUTHENTICATION',
      components: [
        { type: 'BODY', add_security_recommendation: true },
        { type: 'FOOTER', code_expiration_minutes: 5 },
        { type: 'BUTTONS', buttons: [{ type: 'OTP', otp_type: 'COPY_CODE', text: 'Copy code' }] },
      ],
    },
    {
      name: update, language: env.templateLang ?? 'en', category: 'UTILITY',
      components: [{
        type: 'BODY', text: 'Update about your clinic visit: {{1}} Reply here if you need help.',
        example: { body_text: [['Your turn is in about 30 minutes. Will you make it?']] },
      }],
    },
  ];
  const statuses = async (account: string) => {
    const { data } = await graph<{ data: { name: string; status: string; language: string }[] }>('GET', `${account}/message_templates?fields=name,status,language&limit=200`);
    return wanted.map((w) => ({ name: w.name, status: data.find((t) => t.name === w.name && t.language === w.language)?.status ?? 'MISSING' }));
  };
  // Login codes go out from Dorak's own number, so its account is the one whose templates count.
  const mainAccount = async () => {
    const ids = await accounts();
    if (ids.length === 1) return ids[0]!;
    return (await allNumbers()).find((n) => n.id === env.phoneNumberId)?.account ?? ids[0]!;
  };

  return {
    numbers: async () => {
      try {
        return (await allNumbers()).map(({ account: _a, ...n }) => n);
      } catch (err) {
        if (!env.phoneNumberId) throw err;
        const n = await graph<MetaNumber>('GET', `${env.phoneNumberId}?fields=id,display_phone_number,verified_name,status`);
        return [toNumber(n)];
      }
    },
    connect: async (id) => {
      if (id === env.phoneNumberId) return true; // Dorak's own number is already registered and subscribed
      const n = (await allNumbers()).find((x) => x.id === id);
      if (!n) return false;
      if (!n.connected) await graph('POST', `${id}/register`, { messaging_product: 'whatsapp', pin: pinFor(id) });
      await graph('POST', `${n.account}/subscribed_apps`);
      return true;
    },
    templates: async () => statuses(await mainAccount()),
    createTemplates: async () => {
      const account = await mainAccount();
      for (const t of await statuses(account)) {
        if (t.status === 'MISSING') await graph('POST', `${account}/message_templates`, wanted.find((w) => w.name === t.name));
      }
      return statuses(account);
    },
  };
};

// ---------------------------------------------------------------- webhook

/** Check Meta's X-Hub-Signature-256 header (HMAC-SHA256 of the raw body with the app secret). */
export const verifySignature = (raw: Buffer | undefined, header: string | undefined, appSecret: string): boolean => {
  if (!raw || !header?.startsWith('sha256=')) return false;
  const given = Buffer.from(header.slice(7), 'hex');
  const expected = createHmac('sha256', appSecret).update(raw).digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
};

/** The WhatsApp Business account that owns our own number, when this delivery is about that number. */
export const accountOf = (body: any, phoneNumberId?: string): string | undefined =>
  phoneNumberId
    ? (body?.entry ?? []).find((e: any) => /^\d{5,32}$/.test(String(e?.id)) && e.changes?.some((c: any) => String(c?.value?.metadata?.phone_number_id) === phoneNumberId))?.id
    : undefined;

export type InboundMessage = { id: string; phoneNumberId: string; phone: string; name?: string; text: string; buttonId?: string };

/**
 * Pull the patient messages out of a Cloud API webhook payload. A message without a phone number (someone who
 * hides theirs behind a WhatsApp username; Meta then sends a business-scoped user ID instead) is skipped and
 * counted in `onHidden`: bookings, reminders and sign-in all go by phone number.
 */
export const parseWebhook = (body: any, onHidden?: () => void): InboundMessage[] => {
  const out: InboundMessage[] = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      const phoneNumberId = String(value?.metadata?.phone_number_id ?? '');
      const names = new Map<string, string>((value?.contacts ?? []).map((c: any) => [c.wa_id, c.profile?.name]));
      for (const m of value?.messages ?? []) {
        if (!/^\d{6,15}$/.test(String(m?.from ?? ''))) {
          onHidden?.();
          continue;
        }
        const base = { id: String(m.id ?? ''), phoneNumberId, phone: `+${m.from}`, name: names.get(m.from) };
        if (m.type === 'text') out.push({ ...base, text: m.text?.body ?? '' });
        else if (m.type === 'interactive') {
          const r = m.interactive?.button_reply ?? m.interactive?.list_reply;
          if (r) out.push({ ...base, text: r.title ?? '', buttonId: r.id });
        } else if (m.type === 'button') out.push({ ...base, text: m.button?.text ?? '', buttonId: m.button?.payload });
      }
    }
  }
  return out;
};
