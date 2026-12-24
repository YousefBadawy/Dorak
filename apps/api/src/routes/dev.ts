import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createDemoStates, createEvening } from '@dorak/core';
import { chatInbound } from '../chat';
import { normalizePhone } from '../auth/phone';
import { DEMO_CLINIC_ID, DEV_EVERYONE } from '../db/seed';
import { HttpError, parse, type AppCtx } from '../http';

/**
 * Development helpers. Registered only when NODE_ENV is not "production":
 * chat as a patient without a real WhatsApp number, sign in as the every-role account, and reset the demo evening.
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
    const r = await chatInbound(ctx, clinic, { phone, name: b.name, text: b.text, buttonId: b.buttonId });
    // Answered by another day's evening (a visit booked for later): the simulator shows tonight only, so it gets the replies here.
    const far = r.day === ctx.evenings.currentDay(clinic, ctx.now())
      ? undefined
      : [...(r.moved ? [] : [{ text: b.text, mine: true }]), ...r.notices.filter((n) => n.phone === phone && n.channel === 'whatsapp').map(({ text, buttons }) => ({ text, buttons }))];
    return { ok: r.ok, error: r.error, far };
  });

  /** One tap, no number and no code: the development account that can open every app (admin, desk, doctor, patient). */
  app.post('/dev/login', async (req) => {
    const { users, clinics } = ctx.repos;
    const user = await users.upsertByPhone(DEV_EVERYONE.phone, DEV_EVERYONE.name);
    if (!user.isAdmin) await users.setAdmin(user.id, true);
    if (await clinics.byId(DEMO_CLINIC_ID)) for (const role of ['secretary', 'doctor'] as const) await clinics.addStaff(DEMO_CLINIC_ID, user.id, role);
    return { ok: true, ...(await ctx.auth.devSession(user.id, req.headers['user-agent'])) };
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
