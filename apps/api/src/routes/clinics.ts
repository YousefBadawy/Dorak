import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { addDays, clinicPulse, liveStatus, rangesFor, viewFor, type Command } from '@dorak/core';
import type { ClinicRecord } from '../db/repos';
import { authorize, commandSchema } from '../commands';
import { HttpError, optionalUser, parse, requireUser, roleAt, type AppCtx } from '../http';

const clinicParams = z.object({ id: z.string().min(1).max(64) });
const eveningParams = z.object({ id: z.string().min(1).max(64), day: z.union([z.literal('current'), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]) });

/** What anyone may see about a clinic (no staff phone numbers). */
export const publicClinic = (c: ClinicRecord, currentDay: string, daysAhead: number) => {
  const { phone: _phone, ...doctor } = c.doctor;
  const days: string[] = [];
  for (let i = 0; i <= daysAhead; i++) {
    const d = addDays(currentDay, i);
    if (rangesFor(c, d).length) days.push(d);
  }
  return {
    id: c.clinic.id,
    name: c.clinic.name,
    area: c.clinic.area,
    address: c.clinic.address,
    deskPhone: c.clinic.deskPhone,
    doctor,
    timeZone: c.settings.timeZone,
    rangeMinutes: c.rangeMinutes,
    sessions: c.sessions,
    currentDay,
    openDays: days,
  };
};

export const clinicRoutes = async (app: FastifyInstance, ctx: AppCtx) => {
  const { repos, evenings } = ctx;

  app.get('/api/clinics', async () => {
    const list = await repos.clinics.list();
    const now = ctx.now();
    const clinics = await Promise.all(list.map(async (c) => {
      const day = evenings.currentDay(c, now);
      // Tonight's line, if the evening exists yet (reading never creates one).
      const row = await repos.evenings.get(c.clinic.id, day);
      return { ...publicClinic(c, day, ctx.config.bookingDaysAhead), live: row ? clinicPulse(row.state, now) : null };
    }));
    return { ok: true, clinics };
  });

  app.get('/api/clinics/:id', async (req) => {
    const { id } = parse(clinicParams, req.params);
    const c = await repos.clinics.byId(id);
    if (!c || !c.active) throw new HttpError('clinic_not_found', 404);
    return { ok: true, clinic: publicClinic(c, evenings.currentDay(c, ctx.now()), ctx.config.bookingDaysAhead) };
  });

  const resolveDay = async (clinicId: string, day: string) => {
    if (day !== 'current') return day;
    const c = await repos.clinics.byId(clinicId);
    if (!c || !c.active) throw new HttpError('clinic_not_found', 404);
    return evenings.currentDay(c, ctx.now());
  };

  /** One evening, as the caller's role may see it (patients see the line anonymised). */
  app.get('/api/clinics/:id/evenings/:day', async (req) => {
    const p = parse(eveningParams, req.params);
    const user = await optionalUser(ctx, req);
    const role = await roleAt(repos, user, p.id);
    const day = await resolveDay(p.id, p.day);
    const state = await evenings.get(p.id, day, { allowPast: role !== 'patient' });
    return { ok: true, day, role, state: viewFor(state, role, user?.id) };
  });

  /** Run a command on an evening. The caller's role decides what is allowed. */
  app.post('/api/clinics/:id/evenings/:day/commands', async (req) => {
    const p = parse(eveningParams, req.params);
    const user = await requireUser(ctx, req);
    const body = parse(z.object({ command: commandSchema }), req.body);
    const role = await roleAt(repos, user, p.id);
    const day = await resolveDay(p.id, p.day);
    const state = await evenings.get(p.id, day);
    const auth = authorize(body.command as Command, { role, userId: user.id, state });
    if ('error' in auth) throw new HttpError(auth.error, auth.error === 'forbidden' ? 403 : 400);
    const r = await evenings.dispatch(p.id, day, auth.cmd, { kind: role === 'desk' && user.isAdmin ? 'admin' : role, userId: user.id });
    return { ok: r.ok, error: r.error, entryId: r.entryId, version: r.state.version, day };
  });

  /** Public live link from the WhatsApp message: one booking's place in line, no names of others. */
  app.get('/api/live/:code', async (req) => {
    const { code } = parse(z.object({ code: z.string().min(4).max(40) }), req.params);
    const b = await repos.bookings.byLiveCode(code.toUpperCase());
    if (!b) throw new HttpError('not_found', 404);
    const row = await repos.evenings.get(b.clinicId, b.day);
    const live = row && liveStatus(row.state, b.liveCode, ctx.now());
    if (!live) throw new HttpError('not_found', 404);
    return { ...live, day: b.day };
  });
};
