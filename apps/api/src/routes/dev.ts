import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createDemoStates, createEvening } from '@dorak/core';
import { understand } from '../ai';
import { normalizePhone } from '../auth/phone';
import { DEMO_CLINIC_ID } from '../db/seed';
import { HttpError, parse, type AppCtx } from '../http';

/**
 * Development helpers. Registered only when NODE_ENV is not "production":
 * chat as a patient without a real WhatsApp number, and reset the demo evening.
 */
export const devRoutes = async (app: FastifyInstance, ctx: AppCtx) => {
  if (ctx.config.isProd) return;

  const clinicOf = async (clinicId?: string) => {
    const c = await ctx.repos.clinics.byId(clinicId ?? DEMO_CLINIC_ID);
    if (!c) throw new HttpError('clinic_not_found', 404);
    return c;
  };

  app.post('/dev/whatsapp/inbound', async (req) => {
    const b = parse(
      z.object({ phone: z.string(), text: z.string().max(2000).default(''), buttonId: z.string().max(64).optional(), name: z.string().max(80).optional(), clinicId: z.string().optional() }),
      req.body,
    );
    const phone = normalizePhone(b.phone);
    if (!phone) throw new HttpError('invalid_phone');
    const clinic = await clinicOf(b.clinicId);
    const intent = b.buttonId ? undefined : await understand(b.text, await ctx.rulebook.text('whatsapp'));
    const day = ctx.evenings.currentDay(clinic, ctx.now());
    const r = await ctx.evenings.dispatch(
      clinic.clinic.id, day, { type: 'inbound', phone, name: b.name, text: b.text, buttonId: b.buttonId, intent }, { kind: 'whatsapp' },
    );
    return { ok: r.ok, error: r.error };
  });

  /** Reset the current evening: a demo clinic gets its demo evening, others an empty one. */
  app.post('/dev/reset', async (req) => {
    const b = parse(z.object({ clinicId: z.string().optional() }), req.body ?? {});
    const clinic = await clinicOf(b.clinicId);
    const day = ctx.evenings.currentDay(clinic, ctx.now());
    await ctx.evenings.replace(clinic.clinic.id, day, (cfg, old) => {
      const salt = old?.salt ?? `dev-${ctx.now()}`;
      const demo = createDemoStates(ctx.now()).find((d) => d.clinic.id === cfg.clinic.id);
      return demo ? { ...demo, salt } : createEvening(cfg, day, salt);
    });
    return { ok: true };
  });
};
