import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { defaultSettings, REASONS, type Reason } from '@dorak/core';
import { normalizePhone } from '../auth/phone';
import { makeRepos } from '../db/repos';
import { HttpError, parse, requireAdmin, requireClinicManager, type AppCtx } from '../http';
import { RULEBOOK_LIMITS } from '../rulebook';
import { WhatsAppSetupError } from '../messaging/whatsapp';

const str = (max: number) => z.string().trim().max(max);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const phone = z.string().max(32).transform((v, ctx) => {
  const p = normalizePhone(v);
  if (!p) {
    ctx.addIssue({ code: 'custom', message: 'invalid_phone' });
    return z.NEVER;
  }
  return p;
});

const sessions = z.array(z.object({ weekday: z.number().int().min(0).max(6), start: hhmm, end: hhmm })).max(28);
const clinicFields = z
  .object({
    name: str(120).min(1), area: str(80), address: str(200), deskPhone: str(32),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .refine((c) => (c.lat === undefined) === (c.lng === undefined), { message: 'lat_and_lng_together' });
const doctorFields = z.object({
  name: str(120).min(1),
  specialty: str(80),
  fee: z.number().int().min(0).max(100_000),
  phone: str(32).default(''),
  rating: z.number().min(0).max(5).default(0),
  reviews: z.number().int().min(0).default(0),
  years: z.number().int().min(0).max(80).default(0),
  credentials: str(300).default(''),
  photo: z.union([z.literal(''), z.string().trim().max(500).regex(/^(https:\/\/[^\s]+|\/doctors\/[\w.-]+\.(jpe?g|png|webp))$/i)]).optional(),
});
const settingsFields = z
  .object({
    lateRuleMin: z.number().int().min(0).max(120),
    checkAheadMin: z.number().int().min(5).max(180),
    maxPushBacks: z.number().int().min(0).max(5),
    bufferMinPerHour: z.number().int().min(0).max(45),
    bufferPct: z.number().min(0).max(1),
    checkInBy: z.enum(['secretary', 'secretary_or_patient']),
    learnDurations: z.boolean(),
    avgByReason: z.record(z.enum(Object.keys(REASONS) as [Reason, ...Reason[]]), z.number().min(1).max(180)),
    timeZone: str(64),
    room: str(40),
    floor: str(40),
  })
  .partial();

const timeZoneOk = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const idParams = z.object({ id: z.string().min(1).max(64) });

// one rule per line; blank lines are dropped, and the whole book has to stay short enough for a quick WhatsApp label
const ruleList = z.array(str(RULEBOOK_LIMITS.ruleChars)).max(RULEBOOK_LIMITS.rules).transform((l) => l.filter(Boolean));
const rulebookBody = z.object({ shared: ruleList, health: ruleList, whatsapp: ruleList }).strict()
  .refine((b) => [...b.shared, ...b.health, ...b.whatsapp].join('').length <= RULEBOOK_LIMITS.totalChars, 'rulebook_too_long');
const staffBody = z.object({ phone, name: str(80).default(''), role: z.enum(['owner', 'secretary', 'doctor']) });

/** Meta's ID for a number is 14+ digits; a phone number pasted there would silently cut the clinic off WhatsApp. */
const notAPhone = (id?: string | null) => {
  if (id && /^\+?\d{8,13}$/.test(id.replace(/[\s()-]/g, ''))) throw new HttpError('phone_not_id');
};

/**
 * Setting up clinics. Admins (ADMIN_PHONES) create clinics and doctors; an admin or the clinic's
 * owner manages its schedule and staff. Staff are added by phone number: they sign in with the
 * same phone and get their role.
 */
export const adminRoutes = async (app: FastifyInstance, ctx: AppCtx) => {
  const { repos } = ctx;

  /** Health-assistant answers that patients reported, for review. */
  app.get('/api/admin/assistant-reports', async (req) => {
    await requireAdmin(ctx, req);
    return { ok: true, reports: await repos.assistantReports.recent() };
  });

  /** The rule book both assistants follow (see rulebook.ts): read, save, or go back to the starting rules. */
  app.get('/api/admin/rulebook', async (req) => {
    await requireAdmin(ctx, req);
    return { ok: true, ...(await ctx.rulebook.detail()) };
  });
  app.put('/api/admin/rulebook', async (req) => {
    const user = await requireAdmin(ctx, req);
    const { rulebook } = parse(z.object({ rulebook: rulebookBody }).strict(), req.body);
    await ctx.rulebook.save(rulebook, user.id);
    return { ok: true, ...(await ctx.rulebook.detail()) };
  });
  app.delete('/api/admin/rulebook', async (req) => {
    await requireAdmin(ctx, req);
    await ctx.rulebook.reset();
    return { ok: true, ...(await ctx.rulebook.detail()) };
  });

  /** What broke lately, and the week in numbers. */
  app.get('/api/admin/health', async (req) => {
    await requireAdmin(ctx, req);
    const [errors, week] = await Promise.all([repos.errors.recent(), repos.stats.week()]);
    return { ok: true, errors, week };
  });
  app.delete('/api/admin/errors', async (req) => {
    await requireAdmin(ctx, req);
    await repos.errors.clear();
    return { ok: true };
  });

  // ---- Meta's side of WhatsApp
  const meta = async <T>(fn: (s: NonNullable<typeof ctx.whatsapp.setup>) => Promise<T>): Promise<T> => {
    if (!ctx.whatsapp.setup) throw new HttpError('whatsapp_not_connected', 409);
    try {
      return await fn(ctx.whatsapp.setup);
    } catch (err) {
      if (err instanceof WhatsAppSetupError) throw new HttpError('whatsapp_setup', 502, { detail: err.message });
      throw err;
    }
  };
  app.get('/api/admin/whatsapp', async (req) => {
    await requireAdmin(ctx, req);
    return { ok: true, ...(await meta(async (s) => ({ numbers: await s.numbers(),
      // the numbers are useful even when Meta won't show the templates
      ...(await s.templates().then((templates) => ({ templates }), (err) => {
        if (!(err instanceof WhatsAppSetupError)) throw err;
        return { templates: [], problem: err.message };
      })),
    }))) };
  });
  app.post('/api/admin/whatsapp/templates', async (req) => {
    await requireAdmin(ctx, req);
    return { ok: true, templates: await meta((s) => s.createTemplates()) };
  });
  /** One tap: register the number with Meta, subscribe Dorak to its messages, and give it to this clinic. */
  app.post('/api/admin/clinics/:id/whatsapp', async (req) => {
    await requireAdmin(ctx, req);
    const { id } = parse(idParams, req.params);
    const { phoneNumberId } = parse(z.object({ phoneNumberId: z.string().regex(/^\d{5,32}$/) }), req.body);
    const all = await repos.clinics.list({ includeInactive: true });
    if (!all.some((c) => c.clinic.id === id)) throw new HttpError('clinic_not_found', 404);
    if (all.some((c) => c.waPhoneNumberId === phoneNumberId && c.clinic.id !== id)) throw new HttpError('number_in_use', 409);
    if (!(await meta((s) => s.connect(phoneNumberId)))) throw new HttpError('not_found', 404);
    await repos.clinics.update(id, { waPhoneNumberId: phoneNumberId });
    return { ok: true };
  });

  // ---- doctors asking to join
  app.get('/api/admin/join-requests', async (req) => {
    await requireAdmin(ctx, req);
    return { ok: true, requests: await repos.joins.pending() };
  });
  /**
   * Approve: makes the clinic and signs the doctor up as its owner and doctor. It starts with no opening hours, so
   * patients can't book until the doctor sets them.
   */
  app.post('/api/admin/join-requests/:id/:decision', async (req) => {
    await requireAdmin(ctx, req);
    const p = parse(z.object({ id: z.string().uuid(), decision: z.enum(['approve', 'reject']) }), req.params);
    await ctx.db.tx(async (q) => {
      const r = makeRepos(q);
      const j = await r.joins.decide(p.id, p.decision === 'approve' ? 'approved' : 'rejected');
      if (!j) throw new HttpError('already_decided', 409);
      if (p.decision === 'reject') return;
      const d = j.details;
      const clinicId = await r.clinics.create({
        clinic: { name: d.clinic, area: d.area, address: d.address, deskPhone: d.deskPhone },
        doctor: { name: d.doctor, specialty: d.specialty, fee: d.fee, phone: '', rating: 0, reviews: 0, years: 0, credentials: '' },
        settings: defaultSettings(), sessions: [], rangeMinutes: 60,
      });
      await r.clinics.addStaff(clinicId, j.userId, 'owner');
      await r.clinics.addStaff(clinicId, j.userId, 'doctor');
      await q.query('UPDATE doctors SET user_id = $2 WHERE clinic_id = $1', [clinicId, j.userId]);
      await r.joins.setClinic(j.id, clinicId);
    });
    return { ok: true };
  });

  /** Real visit lengths at one clinic: per reason, how close the estimates were, busiest hours, faster or slower. */
  app.get('/api/admin/clinics/:id/insights', async (req) => {
    const { id } = parse(idParams, req.params);
    await requireClinicManager(ctx, req, id);
    const c = await repos.clinics.byId(id);
    if (!c) throw new HttpError('clinic_not_found', 404);
    return { ok: true, ...(await repos.cases.insights(id, c.settings.timeZone)) };
  });

  app.get('/api/admin/clinics', async (req) => {
    await requireAdmin(ctx, req);
    return { ok: true, clinics: await repos.clinics.list({ includeInactive: true }) };
  });

  app.get('/api/admin/clinics/:id', async (req) => {
    const { id } = parse(idParams, req.params);
    await requireClinicManager(ctx, req, id);
    const c = await repos.clinics.byId(id);
    if (!c) throw new HttpError('clinic_not_found', 404);
    const staff = await repos.clinics.staff(id);
    return { ok: true, clinic: c, staff: staff.map((s) => ({ userId: s.user_id, role: s.role, name: s.name, phone: s.phone })) };
  });

  app.post('/api/admin/clinics', async (req) => {
    await requireAdmin(ctx, req);
    const b = parse(
      z.object({
        id: z.string().regex(/^[a-z0-9-]{3,40}$/).optional(),
        clinic: clinicFields,
        doctor: doctorFields,
        settings: settingsFields.optional(),
        sessions: sessions.default([]),
        rangeMinutes: z.number().int().min(15).max(240).default(60),
        waPhoneNumberId: str(64).nullable().optional(),
      }),
      req.body,
    );
    const base = defaultSettings(b.settings?.timeZone ?? 'Africa/Cairo');
    const settings = { ...base, ...b.settings, avgByReason: { ...base.avgByReason, ...b.settings?.avgByReason } };
    if (!timeZoneOk(settings.timeZone)) throw new HttpError('bad_time_zone');
    try {
      const id = await ctx.db.tx((q) =>
        makeRepos(q).clinics.create({ id: b.id, clinic: b.clinic, doctor: b.doctor, settings, sessions: b.sessions, rangeMinutes: b.rangeMinutes, waPhoneNumberId: b.waPhoneNumberId }),
      );
      return { ok: true, clinic: await repos.clinics.byId(id) };
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new HttpError('already_exists', 409);
      throw err;
    }
  });

  app.patch('/api/admin/clinics/:id', async (req) => {
    await requireAdmin(ctx, req);
    const { id } = parse(idParams, req.params);
    const b = parse(
      z.object({
        clinic: clinicFields.optional(),
        doctor: doctorFields.optional(),
        settings: settingsFields.optional(),
        waPhoneNumberId: str(64).nullable().optional(),
        active: z.boolean().optional(),
      }),
      req.body,
    );
    notAPhone(b.waPhoneNumberId);
    const cur = await repos.clinics.byId(id);
    if (!cur) throw new HttpError('clinic_not_found', 404);
    const settings = b.settings
      ? { ...cur.settings, ...b.settings, avgByReason: { ...cur.settings.avgByReason, ...b.settings.avgByReason } }
      : undefined;
    if (settings && !timeZoneOk(settings.timeZone)) throw new HttpError('bad_time_zone');
    await ctx.db.tx(async (q) => {
      const r = makeRepos(q);
      await r.clinics.update(id, { clinic: b.clinic, settings, waPhoneNumberId: b.waPhoneNumberId, active: b.active });
      if (b.doctor) await r.clinics.updateDoctor(id, b.doctor);
    });
    return { ok: true, clinic: await repos.clinics.byId(id) };
  });

  /**
   * Delete a clinic for good: its doctor, staff, hours, evenings and bookings. Patients keep their own visit
   * history. Refused while patients have upcoming visits there (cancel them, or hide the clinic instead).
   */
  app.delete('/api/admin/clinics/:id', async (req) => {
    await requireAdmin(ctx, req);
    const { id } = parse(idParams, req.params);
    const cur = await repos.clinics.byId(id);
    if (!cur) throw new HttpError('clinic_not_found', 404);
    if (await repos.bookings.upcomingAt(id, ctx.evenings.currentDay(cur, ctx.now()))) throw new HttpError('clinic_has_bookings', 409);
    await repos.clinics.remove(id);
    return { ok: true };
  });

  /** Opening hours. Future evenings with no bookings yet are rebuilt from the new hours. */
  app.put('/api/admin/clinics/:id/schedule', async (req) => {
    const { id } = parse(idParams, req.params);
    await requireClinicManager(ctx, req, id);
    const b = parse(z.object({ sessions, rangeMinutes: z.number().int().min(15).max(240).optional() }), req.body);
    const cur = await repos.clinics.byId(id);
    if (!cur) throw new HttpError('clinic_not_found', 404);
    await repos.clinics.update(id, { sessions: b.sessions, rangeMinutes: b.rangeMinutes });
    await repos.evenings.dropEmptyAfter(id, ctx.evenings.currentDay(cur, ctx.now()));
    return { ok: true, clinic: await repos.clinics.byId(id) };
  });

  app.post('/api/admin/clinics/:id/staff', async (req) => {
    const { id } = parse(idParams, req.params);
    const manager = await requireClinicManager(ctx, req, id);
    const b = parse(staffBody, req.body);
    // Only admins can make owners.
    if (b.role === 'owner' && !manager.isAdmin) throw new HttpError('forbidden', 403);
    if (!(await repos.clinics.byId(id))) throw new HttpError('clinic_not_found', 404);
    const user = await ctx.db.tx(async (q) => {
      const r = makeRepos(q);
      const u = await r.users.upsertByPhone(b.phone, b.name);
      await r.clinics.addStaff(id, u.id, b.role);
      if (b.role === 'doctor') await q.query('UPDATE doctors SET user_id = $2 WHERE clinic_id = $1', [id, u.id]);
      return u;
    });
    return { ok: true, staff: { userId: user.id, name: user.name, phone: user.phone, role: b.role } };
  });

  app.delete('/api/admin/clinics/:id/staff/:userId/:role', async (req) => {
    const p = parse(z.object({ id: z.string().min(1).max(64), userId: z.string().uuid(), role: z.enum(['owner', 'secretary', 'doctor']) }), req.params);
    const manager = await requireClinicManager(ctx, req, p.id);
    if (p.role === 'owner' && !manager.isAdmin) throw new HttpError('forbidden', 403);
    if (!(await repos.clinics.removeStaff(p.id, p.userId, p.role))) throw new HttpError('not_found', 404);
    return { ok: true };
  });
};
