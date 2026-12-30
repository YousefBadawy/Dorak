import type { FastifyInstance } from 'fastify';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { makeRepos } from '../db/repos';
import { doseOpen, MED_FORMS } from '@dorak/core';
import { PATIENT_TZ } from '../messaging/doseAlerts';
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
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
/** A medicine the patient adds or edits (home-plan items come only from a doctor, see clinics.ts). */
const medicine = z.object({
  name: str(80).min(1),
  dose: str(60),
  form: z.enum(MED_FORMS),
  times: z.array(hhmm).min(1).max(8).transform((t) => [...new Set(t)].sort()),
  forName: str(80).optional(),
  active: z.boolean(),
}).strict();
const medId = z.object({ id: z.string().trim().min(1).max(40) });
const doseSlot = z.object({ id: z.string().trim().min(1).max(40), slot: z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/) });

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

/** Papers' files: photos and PDFs, checked by their first bytes (the declared type is ignored). */
const MAX_FILE = 8 * 1024 * 1024;
const MAX_PER_USER = 200 * 1024 * 1024;
const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/octet-stream'];
export const sniff = (b: Buffer): string | null =>
  b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg'
    : b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'image/png'
      : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp'
        : b.toString('latin1', 0, 5) === '%PDF-' ? 'application/pdf'
          : null;
/** A link to one file that works without the sign-in header (an <img> or the phone's PDF viewer), for 5 minutes. */
const LINK_MS = 5 * 60_000;

/** CONSENT_KINDS: what the app asks for at sign-up (Law 151/2020 and both stores), and `ai_assistant` on first use of the health assistant. */
export const CONSENT_KINDS = ['terms', 'privacy', 'health_data', 'whatsapp_updates', 'push', 'ai_assistant'] as const;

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
    await repos.profiles.patch(user.id, clean);
    return { ok: true, profile: await repos.profiles.load(user.id) };
  });

  // ---- medicines and dose logs (each answer is the fresh profile, so the app can just show it)
  const fresh = async (userId: string) => ({ ok: true, profile: await repos.profiles.load(userId) });
  app.post('/api/me/medicines', async (req) => {
    const user = await requireUser(ctx, req);
    const m = parse(medicine, req.body);
    if ((await repos.medicines.list(user.id)).length >= 40) throw new HttpError('too_many_medicines');
    await repos.medicines.create(user.id, m);
    return fresh(user.id);
  });
  app.patch('/api/me/medicines/:id', async (req) => {
    const user = await requireUser(ctx, req);
    const { id } = parse(medId, req.params);
    const p = parse(medicine.partial().strict(), req.body);
    if (!(await repos.medicines.update(user.id, id, p))) throw new HttpError('medicine_not_found', 404);
    return fresh(user.id);
  });
  app.delete('/api/me/medicines/:id', async (req) => {
    const user = await requireUser(ctx, req);
    const { id } = parse(medId, req.params);
    if (!(await repos.medicines.remove(user.id, id))) throw new HttpError('medicine_not_found', 404);
    return fresh(user.id);
  });
  /** Log one dose: taken or skipped. DELETE undoes it. */
  app.put('/api/me/medicines/:id/doses/:slot', async (req) => {
    const user = await requireUser(ctx, req);
    const { id, slot } = parse(doseSlot, req.params);
    const { status } = parse(z.object({ status: z.enum(['taken', 'skipped']) }).strict(), req.body);
    // a dose is marked only once its time has come (undoing a mark is always allowed)
    if (!doseOpen(slot, ctx.now(), PATIENT_TZ)) throw new HttpError('dose_not_yet');
    if (!(await repos.medicines.log(user.id, id, slot, status))) throw new HttpError('medicine_not_found', 404);
    return fresh(user.id);
  });
  app.delete('/api/me/medicines/:id/doses/:slot', async (req) => {
    const user = await requireUser(ctx, req);
    const { id, slot } = parse(doseSlot, req.params);
    if (!(await repos.medicines.log(user.id, id, slot, null))) throw new HttpError('medicine_not_found', 404);
    return fresh(user.id);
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
  const fileMac = (id: string, exp: number) => createHmac('sha256', ctx.config.jwtSecret).update(`paper-file:${id}:${exp}`).digest('base64url');
  app.addContentTypeParser(FILE_TYPES, { parseAs: 'buffer', bodyLimit: MAX_FILE }, (_req, body, done) => done(null, body));
  app.put('/api/me/papers/:id/file', { bodyLimit: MAX_FILE, config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } }, async (req) => {
    const user = await requireUser(ctx, req);
    const { id } = parse(idParam, req.params);
    const body = req.body;
    if (!Buffer.isBuffer(body) || !body.length) throw new HttpError('file_required', 400);
    const mime = sniff(body);
    if (!mime) throw new HttpError('file_type', 400);
    if ((await repos.profiles.fileBytes(user.id)) + body.length > MAX_PER_USER) throw new HttpError('storage_full', 413);
    if (!(await repos.profiles.setPaperFile(user.id, id, mime, body))) throw new HttpError('not_found', 404);
    return { ok: true, file: mime === 'application/pdf' ? 'pdf' : 'image' };
  });
  app.get('/api/me/papers/:id/link', async (req) => {
    const user = await requireUser(ctx, req);
    const { id } = parse(idParam, req.params);
    const mine = (await repos.profiles.load(user.id, 0))?.papers.find((p) => p.id === id && p.file);
    if (!mine) throw new HttpError('not_found', 404);
    const exp = ctx.now() + LINK_MS;
    return { ok: true, url: `/api/files/${id}.${exp}.${fileMac(id, exp)}`, file: mine.file };
  });
  app.get('/api/files/:token', async (req, reply) => {
    const { token } = parse(z.object({ token: z.string().max(200) }), req.params);
    const [id = '', expText = '', sig = ''] = token.split('.');
    const exp = Number(expText);
    const want = Buffer.from(fileMac(id, exp));
    const given = Buffer.from(sig);
    if (!z.string().uuid().safeParse(id).success || !(exp > ctx.now()) || given.length !== want.length || !timingSafeEqual(given, want)) {
      throw new HttpError('not_found', 404);
    }
    const f = await repos.profiles.paperFile(id);
    if (!f) throw new HttpError('not_found', 404);
    return reply
      .header('cache-control', 'private, max-age=300')
      .header('content-disposition', `inline; filename="paper.${f.mime === 'application/pdf' ? 'pdf' : f.mime.split('/')[1]}"`)
      .type(f.mime)
      .send(f.data);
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

  // ---- a doctor asking to list their clinic (an admin approves it, see admin.ts)
  app.get('/api/me/join-request', async (req) => {
    const user = await requireUser(ctx, req);
    return { ok: true, status: (await repos.joins.latest(user.id))?.status ?? null };
  });
  app.post('/api/me/join-request', async (req) => {
    const user = await requireUser(ctx, req);
    const b = parse(z.object({
      doctor: str(120).min(2), specialty: str(80).min(2), syndicateId: str(40).min(2), fee: z.number().int().min(0).max(100_000),
      clinic: str(120).min(2), area: str(80).min(2), address: str(200).min(3), deskPhone: str(32).min(5),
    }).strict(), req.body);
    if (!(await repos.joins.add(user.id, b))) throw new HttpError('already_requested', 409);
    return { ok: true, status: 'pending' };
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
