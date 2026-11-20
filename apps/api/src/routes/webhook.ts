import type { FastifyInstance } from 'fastify';
import { understand } from '../ai';
import { maskPhone } from '../auth/phone';
import { HttpError, type AppCtx } from '../http';
import { parseWebhook, verifySignature } from '../messaging/whatsapp';

/**
 * WhatsApp Cloud API webhook. Meta signs every POST with the app secret (X-Hub-Signature-256);
 * unsigned or wrongly signed calls are refused. Each message is routed to the clinic that owns
 * the receiving number (metadata.phone_number_id → clinics.wa_phone_number_id).
 */
export const webhookRoutes = async (app: FastifyInstance, ctx: AppCtx) => {
  const { config, repos, evenings } = ctx;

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
    for (const m of parseWebhook(req.body)) {
      if (m.id && !(await repos.webhooks.firstSeen(m.id))) continue; // Meta retried a delivery
      const clinic = await repos.clinics.byWaPhoneNumberId(m.phoneNumberId);
      if (!clinic) {
        req.log.warn(`[webhook] message from ${maskPhone(m.phone)} to unknown number ${m.phoneNumberId}`);
        continue;
      }
      const intent = m.buttonId ? undefined : await understand(m.text);
      const day = evenings.currentDay(clinic, ctx.now());
      await evenings.dispatch(
        clinic.clinic.id, day,
        { type: 'inbound', phone: m.phone, name: m.name, text: m.text.slice(0, 2000), buttonId: m.buttonId, intent },
        { kind: 'whatsapp' },
      );
    }
    return { ok: true };
  });
};
