import type { Button, Notice } from '@dorak/core';
import type { InboundMessage, WhatsApp } from './whatsapp';

/**
 * TRIAL ONLY: WhatsApp through a self-hosted OpenWA gateway (https://github.com/rmyndharis/OpenWA).
 *
 * OpenWA drives a normal WhatsApp account the way WhatsApp Web does. That is against WhatsApp's
 * terms and the number can be banned at any time, so it is meant for a short pilot on a spare SIM
 * while Meta verifies the business for the official Cloud API. Production refuses to start with it
 * unless ALLOW_UNOFFICIAL_WHATSAPP=true.
 *
 * WhatsApp Web has no reliable buttons, so choices go out as a numbered list ("1️⃣ On my way") and
 * the patient's "1", "١" or "1️⃣" is mapped back to the button id. The last menu per phone is kept
 * in memory (one API instance, as everywhere else); after a restart a bare number just reaches the
 * assistant as text.
 *
 * Each clinic's "WhatsApp number ID" holds its OpenWA session id; OPENWA_SESSION_ID is Dorak's own
 * session, used for login codes and clinics without one.
 */

const KEYCAPS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
const MAX_OPTIONS = KEYCAPS.length;
const MENU_TTL = 24 * 3_600_000;
const MAX_MENUS = 20_000;

const digits = (phone: string) => phone.replace(/[^\d]/g, '');
const chatIdFor = (phone: string) => `${digits(phone)}@c.us`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** "١", "1️⃣", " 1 ", "1." → 1; anything else → null. */
export const optionNumber = (text: string): number | null => {
  const t = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace('🔟', '10')
    .replace(/[️⃣]/g, '')
    .trim()
    .replace(/[.)\-]$/, '');
  return /^\d{1,2}$/.test(t) ? Number(t) : null;
};

export const menuText = (text: string, buttons: Button[]) =>
  `${text}\n\n${buttons.slice(0, MAX_OPTIONS).map((b, i) => `${KEYCAPS[i]} ${b.title}`).join('\n')}`;

export interface OpenWaEnv {
  url: string;
  apiKey: string;
  sessionId: string;
  /** Minimum gap between two sends, to look less like a bot to WhatsApp. */
  minGapMs?: number;
  /**
   * When set, only these phones (E.164) get messages; the rest are logged and dropped. Keeps a
   * trial to its patients, and keeps dev data (demo patients, typed test numbers) from messaging
   * real strangers from the linked account.
   */
  allowTo?: Set<string>;
  log?: (line: string) => void;
  fetch?: typeof fetch;
  now?: () => number;
}

export const openwaWhatsApp = (env: OpenWaEnv): WhatsApp => {
  const base = env.url.replace(/\/+$/, '');
  const doFetch = env.fetch ?? fetch;
  const now = env.now ?? Date.now;
  const gap = env.minGapMs ?? 1500;
  const menus = new Map<string, { buttons: Button[]; at: number }>();

  // One send at a time, spaced out: bursts are what WhatsApp's spam detection looks for.
  let chain: Promise<unknown> = Promise.resolve();
  let last = 0;
  const queued = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(async () => {
      const wait = last + gap - now();
      if (wait > 0) await sleep(wait);
      try {
        return await fn();
      } finally {
        last = now();
      }
    });
    chain = run.catch(() => undefined);
    return run;
  };

  const sendText = (session: string, phone: string, text: string) =>
    queued(async () => {
      const res = await doFetch(`${base}/api/sessions/${encodeURIComponent(session)}/messages/send-text`, {
        method: 'POST',
        headers: { 'X-API-Key': env.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: chatIdFor(phone), text }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`OpenWA ${res.status}: ${(await res.text()).slice(0, 300)}`);
    });

  const remember = (phone: string, buttons: Button[] | undefined) => {
    const key = digits(phone);
    menus.delete(key); // re-insert at the end, so the oldest menus are dropped first
    if (!buttons?.length) return;
    menus.set(key, { buttons: buttons.slice(0, MAX_OPTIONS), at: now() });
    if (menus.size > MAX_MENUS) menus.delete(menus.keys().next().value!);
  };

  const log = env.log ?? console.log;
  const allowed = (phone: string) => !env.allowTo || env.allowTo.has(`+${digits(phone)}`);

  return {
    name: 'openwa',
    send: async (n: Notice, { from }) => {
      const buttons = n.buttons ?? [];
      const text = buttons.length ? menuText(n.text, buttons) : n.text;
      if (!allowed(n.phone)) {
        log(`[whatsapp:openwa] not on OPENWA_ALLOW_TO, not sent → ${n.phone}: ${text.replace(/\n+/g, ' ')}`);
        return;
      }
      await sendText(from || env.sessionId, n.phone, text);
      remember(n.phone, buttons);
    },
    sendAuthCode: async (phone, code) => {
      if (!allowed(phone)) return false; // falls back to SMS (or the on-screen code in development)
      await sendText(env.sessionId, phone, `Your Dorak code is ${code}. It expires in 5 minutes. Do not share it.\nكود دورك: ${code}`);
      return true;
    },
    buttonFor: (phone, text) => {
      const menu = menus.get(digits(phone));
      if (!menu || now() - menu.at > MENU_TTL) return undefined;
      const k = optionNumber(text);
      if (k !== null) return menu.buttons[k - 1]?.id;
      // Typing the option itself ("On my way") counts too.
      const t = text.trim().toLowerCase();
      return menu.buttons.find((b) => b.title.trim().toLowerCase() === t)?.id;
    },
  };
};

// ---------------------------------------------------------------- webhook

const PHONE_JID = /^(\d{6,15})@(c\.us|s\.whatsapp\.net)$/;

/**
 * Pull the patient's message out of an OpenWA `message.received` delivery. Group, channel, status
 * and our own messages are dropped. A sender WhatsApp hides behind an `@lid` privacy id only counts
 * when OpenWA resolved its phone (RESOLVE_LID_TO_PHONE=true → senderPhone); otherwise `unresolved`.
 */
export const parseOpenWaWebhook = (body: any): { messages: InboundMessage[]; unresolved: number } => {
  const none = { messages: [], unresolved: 0 };
  if (body?.event !== 'message.received') return none;
  const d = body.data ?? {};
  if (d.fromMe || d.isGroup || (d.kind && d.kind !== 'individual')) return none;
  const text = typeof d.body === 'string' ? d.body : '';
  if (!text.trim() || (d.type && d.type !== 'text')) return none;
  const from = String(d.from ?? '');
  const jid = PHONE_JID.exec(from);
  const resolved = String(d.senderPhone ?? body.senderPhone ?? '').replace(/[^\d]/g, '');
  const phone = jid ? jid[1] : resolved.length >= 6 ? resolved : null;
  if (!phone) return { messages: [], unresolved: 1 };
  const sessionId = String(body.sessionId ?? '');
  const name = [d.pushName, d.notifyName, d.senderName].find((v) => typeof v === 'string' && v.trim());
  const raw = d.id ?? body.idempotencyKey;
  return {
    messages: [{ id: raw ? `openwa:${sessionId}:${String(raw)}` : '', phoneNumberId: sessionId, phone: `+${phone}`, name, text }],
    unresolved: 0,
  };
};
