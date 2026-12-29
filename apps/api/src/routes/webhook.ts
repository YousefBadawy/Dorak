import type { FastifyInstance, FastifyBaseLogger } from 'fastify';
import { maskPhone } from '../auth/phone';
import { chatInbound } from '../chat';
import { HttpError, type AppCtx } from '../http';
import { parseOpenWaWebhook } from '../messaging/openwa';
import { accountOf, parseWebhook, verifySignature, type InboundMessage } from '../messaging/whatsapp';

/**
 * WhatsApp webhooks. Every delivery must be signed (HMAC-SHA256 of the raw body); unsigned or
 * wrongly signed calls are refused. Each message is routed to the clinic that owns the receiving
 * number: Meta's metadata.phone_number_id, or OpenWA's sessionId, → clinics.wa_phone_number_id.
 *
 *   /webhooks/whatsapp   Meta's Cloud API (the official one, X-Hub-Signature-256)
 *   /webhooks/openwa     the trial-only OpenWA gateway (X-OpenWA-Signature), when WA_PROVIDER=openwa
 */
export const webhookRoutes = async (app: FastifyInstance, ctx: AppCtx) => {
  const { config, repos } = ctx;

  const handle = async (m: InboundMessage, log: FastifyBaseLogger) => {
    if (m.id && !(await repos.webhooks.firstSeen(m.id))) return; // a retried delivery
    const clinic = await repos.clinics.byWaPhoneNumberId(m.phoneNumberId);
    if (!clinic) {
      log.warn(`[webhook] message from ${maskPhone(m.phone)} to unknown number ${m.phoneNumberId}`);
      return;
    }
    // Text-only channels send numbered menus; "1" picks the first option of the last one.
    const buttonId = m.buttonId ?? ctx.whatsapp.buttonFor?.(m.phone, m.text);
    await chatInbound(ctx, clinic, { phone: m.phone, name: m.name, text: m.text.slice(0, 2000), buttonId });
  };

  app.get('/webhooks/whatsapp', async (req, reply) => {
    const q = req.query as Record<string, string | undefined>;
    if (config.wa.verifyToken && q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === config.wa.verifyToken) {
      return reply.type('text/plain').send(q['hub.challenge'] ?? '');
    }
    return reply.code(403).send('forbidden');
  });

  app.post('/webhooks/whatsapp', { config: { rateLimit: false } }, async (req) => {
    const secret = config.wa.appSecret;
    if (!secret) {
      // Without a secret we can't trust the payload. Allowed only outside production.
      if (config.isProd) throw new HttpError('webhook_not_configured', 503);
    } else if (!verifySignature(req.rawBody, req.headers['x-hub-signature-256'] as string | undefined, secret)) {
      throw new HttpError('bad_signature', 401);
    }
    const account = accountOf(req.body, config.wa.phoneNumberId);
    if (account && (await repos.webhooks.addAccount(account))) {
      // now that we know our account, submit the templates Meta doesn't have yet; Admin has a button to try again
      void ctx.whatsapp.setup?.createTemplates().then(
        (t) => req.log.info(`[whatsapp] templates: ${t.map((x) => `${x.name} ${x.status}`).join(', ')}`),
        (err: Error) => req.log.warn(`[whatsapp] could not submit the templates: ${err.message}`),
      );
    }
    const messages = parseWebhook(req.body, () => req.log.warn('[webhook] a message without a phone number (WhatsApp username) was skipped'));
    for (const m of messages) await handle(m, req.log);
    return { ok: true };
  });

  app.post('/webhooks/openwa', { config: { rateLimit: false } }, async (req) => {
    if (config.wa.provider !== 'openwa') throw new HttpError('not_found', 404);
    const secret = config.openwa?.webhookSecret;
    if (!secret) {
      if (config.isProd) throw new HttpError('webhook_not_configured', 503);
    } else if (!verifySignature(req.rawBody, req.headers['x-openwa-signature'] as string | undefined, secret)) {
      throw new HttpError('bad_signature', 401);
    }
    const { messages, unresolved } = parseOpenWaWebhook(req.body);
    if (unresolved) {
      // WhatsApp hid the sender behind an @lid privacy id and OpenWA could not map it to a phone.
      req.log.warn('[webhook:openwa] a message from a hidden (@lid) sender was skipped; set RESOLVE_LID_TO_PHONE=true in OpenWA');
    }
    // With an allowlist, everyone else's chats (friends writing to a personal number) never reach the bot.
    const allowTo = config.openwa?.allowTo;
    for (const m of messages) {
      if (allowTo && !allowTo.has(m.phone)) continue;
      await handle(m, req.log);
    }
    return { ok: true };
  });
};
