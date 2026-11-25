import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { makeRepos } from '../db/repos';
import { HttpError, parse, requireUser, type AppCtx } from '../http';

const str = (max: number) => z.string().trim().max(max);
const list = z.array(str(80).min(1)).max(50);
const year = z.number().int().min(1900).max(2100);
const rid = z.string().trim().min(1).max(40);
const vital = z.object({
  id: rid,
  kind: z.enum(['bp', 'pulse', 'temp', 'sugar', 'weight', 'spo2']),
  value: z.number().min(0).max(1000),
  value2: z.number().min(0).max(400).optional(),
  at: z.number().int().min(0),
  forName: str(80).optional(),
}).strict();
const reminder = z.object({
  id: rid,
  name: str(80).min(1),
  dose: str(60),
  times: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).min(1).max(8),
  forName: str(80).optional(),
  taken: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).max(60),
  active: z.boolean(),
  vital: z.enum(['bp', 'pulse', 'temp', 'sugar', 'weight', 'spo2']).optional(),
  by: str(80).optional(),
  byClinic: str(64).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sentAt: z.number().int().min(0).optional(),
}).strict();

const profilePatch = z
  .object({
    name: str(80).min(1),
    birthYear: year.nullable(),
    sex: z.enum(['female', 'male']).nullable(),
    bloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).nullable(),
    allergies: list,
    conditions: list,
    medications: list,
    emergencyContact: str(120).nullable(),
    vitals: z.array(vital).max(300),
    reminders: z.array(reminder).max(30),
  })
  .partial()
  .strict();

const familyMember = z.object({
  name: str(80).min(1),
  relation: str(40),
  birthYear: year.optional(),
  allergies: list.optional(),
  conditions: list.optional(),
});

const paper = z.object({
  kind: z.enum(['prescription', 'lab', 'imaging', 'report', 'other']),
  title: str(200).min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  forName: str(80),
});

const idParam = z.object({ id: z.string().uuid() });

/** CONSENT_KINDS: what the app asks for at sign-up (Law 151/2020 and both stores). */
export const CONSENT_KINDS = ['terms', 'privacy', 'health_data', 'whatsapp_updates', 'push'] as const;

export const meRoutes = async (app: FastifyInstance, ctx: AppCtx) => {
  const { repos } = ctx;

  app.get('/api/me', async (req) => {
    const user = await requireUser(ctx, req);
    const [profile, roles, consents] = await Promise.all([
      repos.profiles.load(user.id),
      repos.clinics.rolesOf(user.id),
      repos.consents.current(user.id),
    ]);
    return {
      ok: true,
      user: { id: user.id, name: user.name, phone: user.phone, isAdmin: user.isAdmin },
      profile,
      roles: roles.map((r) => ({ clinicId: r.clinic_id, role: r.role })),
      consents,
    };
  });

  app.patch('/api/me', async (req) => {
    const user = await requireUser(ctx, req);
    const patch = parse(profilePatch, req.body);
    // nulls clear a field; the repository treats undefined as "clear" for present keys
    const clean = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v ?? undefined]));
    if (patch.reminders) {
      // Only a doctor can put an item on a home plan: keep the plan fields of items the server already
      // holds, and drop them from anything new the app sends (the patient still edits, ticks or removes).
      const before = new Map(((await repos.profiles.load(user.id, 0))?.reminders ?? []).map((r) => [r.id, r]));
      clean.reminders = patch.reminders.map((r) => {
        const { by: _b, byClinic: _c, from: _f, until: _u, sentAt: _s, ...own } = r;
        const old = before.get(r.id);
        return old?.byClinic ? { ...own, by: old.by, byClinic: old.byClinic, from: old.from, until: old.until, sentAt: old.sentAt, vital: old.vital } : own;
      });
    }
    await repos.profiles.patch(user.id, clean);
    return { ok: true, profile: await repos.profiles.load(user.id) };
  });

  /** Account deletion (required by Google Play and the App Store). Irreversible. */
  app.delete('/api/me', async (req) => {
    const user = await requireUser(ctx, req);
    parse(z.object({ confirm: z.literal('DELETE') }), req.body ?? {});
    await ctx.evenings.forgetPatient(user.id, user.phone);
    await ctx.db.tx((q) => makeRepos(q).users.scrub(user.id));
    return { ok: true };
  });

  // ---- family
  app.post('/api/me/family', async (req) => {
    const user = await requireUser(ctx, req);
    return { ok: true, member: await repos.profiles.addFamily(user.id, parse(familyMember, req.body)) };
  });
  app.put('/api/me/family/:id', async (req) => {
    const user = await requireUser(ctx, req);
    const { id } = parse(idParam, req.params);
    const member = await repos.profiles.updateFamily(user.id, id, parse(familyMember, req.body));
    if (!member) throw new HttpError('not_found', 404);
    return { ok: true, member };
  });
  app.delete('/api/me/family/:id', async (req) => {
    const user = await requireUser(ctx, req);
    const { id } = parse(idParam, req.params);
    if (!(await repos.profiles.removeFamily(user.id, id))) throw new HttpError('not_found', 404);
    return { ok: true };
  });

  // ---- papers (metadata; file storage is a later step)
  app.get('/api/me/papers', async (req) => {
    const user = await requireUser(ctx, req);
    return { ok: true, papers: (await repos.profiles.load(user.id))?.papers ?? [] };
  });
  app.post('/api/me/papers', async (req) => {
    const user = await requireUser(ctx, req);
    return { ok: true, paper: await repos.profiles.addPaper(user.id, parse(paper, req.body)) };
  });
  app.delete('/api/me/papers/:id', async (req) => {
    const user = await requireUser(ctx, req);
    const { id } = parse(idParam, req.params);
    if (!(await repos.profiles.removePaper(user.id, id))) throw new HttpError('not_found', 404);
    return { ok: true };
  });

  // ---- visits and bookings
  app.get('/api/me/visits', async (req) => {
    const user = await requireUser(ctx, req);
    return { ok: true, visits: await repos.profiles.visits(user.id) };
  });
  app.get('/api/me/bookings', async (req) => {
    const user = await requireUser(ctx, req);
    const { from } = parse(z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }), req.query);
    const since = from ?? new Date(ctx.now() - 86_400_000).toISOString().slice(0, 10);
    return { ok: true, bookings: await repos.bookings.forUser(user.id, since) };
  });

  // ---- push tokens
  app.post('/api/me/push-tokens', async (req) => {
    const user = await requireUser(ctx, req);
    const b = parse(z.object({ token: z.string().min(10).max(4096), platform: z.enum(['android', 'ios', 'web']) }), req.body);
    await repos.push.register(user.id, b.token, b.platform);
    return { ok: true };
  });
  app.delete('/api/me/push-tokens', async (req) => {
    const user = await requireUser(ctx, req);
    const b = parse(z.object({ token: z.string().min(10).max(4096) }), req.body);
    await repos.push.remove(user.id, b.token);
    return { ok: true };
  });

  // ---- rate a finished visit (1-5 stars), once the visit is in the patient's history
  app.post('/api/me/visit-rating', async (req) => {
    const user = await requireUser(ctx, req);
    const b = parse(z.object({
      clinicId: z.string().min(1).max(64), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), entryId: z.string().min(1).max(64), stars: z.number().int().min(1).max(5),
    }), req.body);
    if (!(await repos.profiles.rateVisit(user.id, b.clinicId, b.day, b.entryId, b.stars))) throw new HttpError('visit_not_found', 404);
    return { ok: true };
  });

  // ---- live activity tokens (lock screen / Dynamic Island / Android live notification)
  app.post('/api/me/live-activity-tokens', async (req) => {
    const user = await requireUser(ctx, req);
    const b = parse(z.object({
      token: z.string().min(10).max(4096), platform: z.enum(['ios', 'android']),
      clinicId: z.string().min(1).max(64), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), entryId: z.string().min(1).max(64),
    }), req.body);
    const state = await ctx.evenings.get(b.clinicId, b.day);
    if (state.entries[b.entryId]?.patientId !== user.id) throw new HttpError('forbidden', 403);
    await repos.live.register({ ...b, userId: user.id });
    await ctx.live.welcome(b.clinicId, b.day, state, { token: b.token, userId: user.id, entryId: b.entryId, platform: b.platform }); // current numbers at once
    return { ok: true };
  });
  app.delete('/api/me/live-activity-tokens', async (req) => {
    const user = await requireUser(ctx, req);
    const b = parse(z.object({ token: z.string().min(10).max(4096) }), req.body);
    await repos.live.remove(user.id, b.token);
    return { ok: true };
  });

  // ---- consents
  app.get('/api/me/consents', async (req) => {
    const user = await requireUser(ctx, req);
    return { ok: true, consents: await repos.consents.current(user.id) };
  });
  app.post('/api/me/consents', async (req) => {
    const user = await requireUser(ctx, req);
    const b = parse(
      z.object({
        consents: z.array(z.object({ kind: z.enum(CONSENT_KINDS), version: z.string().min(1).max(20), granted: z.boolean() })).min(1).max(10),
      }),
      req.body,
    );
    for (const c of b.consents) await repos.consents.record(user.id, c);
    return { ok: true, consents: await repos.consents.current(user.id) };
  });
};
