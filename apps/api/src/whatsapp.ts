import type { Notice } from '@dorak/core';

/** Anything that can deliver a notice to a patient's phone. */
export type Transport = {
  name: string;
  send: (n: Notice, lastInboundAt: number | undefined) => Promise<void>;
};

/** Development: messages only appear in the in-app WhatsApp simulator. */
export const mockTransport: Transport = {
  name: 'mock',
  send: async (n) => {
    console.log(`[whatsapp:mock] → ${n.phone}: ${n.text}${n.buttons ? `  [${n.buttons.map((b) => b.title).join(' | ')}]` : ''}`);
  },
};

const DAY = 24 * 3_600_000;
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);
const digits = (phone: string) => phone.replace(/[^\d]/g, '');

/**
 * WhatsApp Cloud API (Meta). Inside the 24-hour window we send free-form text or interactive
 * buttons; outside it Meta requires a pre-approved template, so we send WA_TEMPLATE with the
 * notice text as its single body parameter.
 */
export const cloudTransport = (env: {
  token: string; phoneNumberId: string; template?: string; templateLang?: string; graphVersion?: string;
}): Transport => {
  const url = `https://graph.facebook.com/${env.graphVersion ?? 'v21.0'}/${env.phoneNumberId}/messages`;
  const post = async (body: unknown) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${await res.text()}`);
  };
  return {
    name: 'cloud',
    send: async (n, lastInboundAt) => {
      if (n.channel === 'app') return; // app users get push (see push.ts); WhatsApp is the fallback
      const to = digits(n.phone);
      const inWindow = lastInboundAt !== undefined && Date.now() - lastInboundAt < DAY;
      if (!inWindow) {
        if (!env.template) throw new Error('Outside the 24h window and no WA_TEMPLATE configured');
        await post({
          messaging_product: 'whatsapp', to, type: 'template',
          template: {
            name: env.template,
            language: { code: env.templateLang ?? 'en' },
            components: [{ type: 'body', parameters: [{ type: 'text', text: clip(n.text, 1000) }] }],
          },
        });
        return;
      }
      const buttons = n.buttons ?? [];
      if (!buttons.length) {
        await post({ messaging_product: 'whatsapp', to, type: 'text', text: { body: n.text } });
      } else if (buttons.length <= 3) {
        await post({
          messaging_product: 'whatsapp', to, type: 'interactive',
          interactive: {
            type: 'button',
            body: { text: clip(n.text, 1024) },
            action: { buttons: buttons.map((b) => ({ type: 'reply', reply: { id: b.id, title: clip(b.title, 20) } })) },
          },
        });
      } else {
        await post({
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
  };
};

export type InboundMessage = { phone: string; name?: string; text: string; buttonId?: string };

/** Pull the patient messages out of a Cloud API webhook payload. */
export const parseWebhook = (body: any): InboundMessage[] => {
  const out: InboundMessage[] = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      const names = new Map<string, string>((value?.contacts ?? []).map((c: any) => [c.wa_id, c.profile?.name]));
      for (const m of value?.messages ?? []) {
        const phone = `+${m.from}`;
        const name = names.get(m.from);
        if (m.type === 'text') out.push({ phone, name, text: m.text?.body ?? '' });
        else if (m.type === 'interactive') {
          const r = m.interactive?.button_reply ?? m.interactive?.list_reply;
          if (r) out.push({ phone, name, text: r.title ?? '', buttonId: r.id });
        } else if (m.type === 'button') out.push({ phone, name, text: m.button?.text ?? '', buttonId: m.button?.payload });
      }
    }
  }
  return out;
};
