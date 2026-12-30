import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { addDays, analyse, bookingPreview, clinicPulse, createEvening, dayKey, liveStatus, nightReport, rangesFor, rehearse, sizedMin, specialtyOf, viewFor, type Command, type MedReminder, type VitalKind } from '@dorak/core';
import { aiAgreed } from './assistant';
import { randomBytes } from 'node:crypto';
import { isUuid } from '../db/repos';
import type { ClinicRecord } from '../db/repos';
import { authorize, commandSchema } from '../commands';
import { HttpError, optionalUser, parse, requireUser, roleAt, staffRoles, type AppCtx } from '../http';

const clinicParams = z.object({ id: z.string().min(1).max(64) });
const eveningParams = z.object({ id: z.string().min(1).max(64), day: z.union([z.literal('current'), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]) });

/** What anyone may see about a clinic (no staff phone numbers). */
export const publicClinic = (c: ClinicRecord, currentDay: string, daysAhead: number) => {
  const { phone: _phone, deposit: _deposit, ...doctor } = c.doctor;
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
    ...(c.clinic.lat !== undefined && c.clinic.lng !== undefined ? { lat: c.clinic.lat, lng: c.clinic.lng } : {}),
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

  /** The doctor card's strip for the first open day that still has room (lengths only, see bookingPreview). */
  const previewFor = async (c: ClinicRecord, openDays: string[], now: number) => {
    for (const day of openDays) {
      // an evening that doesn't exist yet is previewed in memory; reading never creates one
      const state = (await repos.evenings.get(c.clinic.id, day))?.state ?? createEvening(c, day, '');
      const p = bookingPreview(state, now);
      if (p.slots.some((x) => !x.full)) return { day, ...p };
    }
    return null;
  };

  const buildList = async (now: number) => {
    const list = await repos.clinics.list();
    const clinics = await Promise.all(list.map(async (c) => {
      const day = evenings.currentDay(c, now);
      // Tonight's line, if the evening exists yet (reading never creates one).
      const row = await repos.evenings.get(c.clinic.id, day);
      const pub = publicClinic(c, day, ctx.config.bookingDaysAhead);
      return { ...pub, live: row ? clinicPulse(row.state, now) : null, preview: await previewFor(c, pub.openDays, now) };
    }));
    return { ok: true, clinics };
  };

  // The doctor list is the same for everyone and costly to build (it reads every clinic's evenings), and every
  // open Home screen asks for it every 30 seconds. So it is built at most once per `clinicListMs` and shared;
  // without this, 100 clinics took 0.9 s per request and a few dozen open apps kept the server busy.
  let listed: { at: number; body: ReturnType<typeof buildList> } | null = null;
  app.get('/api/clinics', async () => {
    const now = ctx.now();
    if (!listed || now - listed.at >= ctx.config.clinicListMs) {
      const body = buildList(now);
      listed = { at: now, body };
      body.catch(() => { if (listed?.body === body) listed = null; }); // a failed build is not kept
    }
    return listed.body;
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
    let cmd = auth.cmd;
    // a patient who agreed to the AI: it judges from their note how long the visit will take, and the line plans for that
    if (cmd.type === 'book' && cmd.source === 'app' && cmd.note?.trim() && cmd.reason !== 'urgent' && (await aiAgreed(ctx, user.id))) {
      const size = await ctx.sizeVisit(cmd.note, cmd.reason, state.doctor.specialty);
      if (size) cmd = { ...cmd, expectedMin: sizedMin(state, cmd.reason, size) };
    }
    const r = await evenings.dispatch(p.id, day, cmd, { kind: role === 'desk' && user.isAdmin ? 'admin' : role, userId: user.id });
    return { ok: r.ok, error: r.error, entryId: r.entryId, version: r.state.version, day };
  });

  /** The doctor (or the desk) of this clinic, or an admin. */
  const requireClinician = async (req: Parameters<typeof requireUser>[1], clinicId: string) => {
    const user = await requireUser(ctx, req);
    const role = await roleAt(repos, user, clinicId);
    if (role !== 'doctor' && role !== 'desk') throw new HttpError('forbidden', 403);
    return { user, role };
  };

  const planBody = z.object({
    entryId: z.string().min(1).max(64),
    day: z.union([z.literal('current'), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).optional(),
    days: z.number().int().min(1).max(90),
    items: z.array(z.object({
      name: z.string().trim().max(80).optional(),
      dose: z.string().trim().max(60).optional(),
      vital: z.enum(['bp', 'pulse', 'temp', 'sugar', 'weight', 'spo2']).optional(),
      times: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).min(1).max(6),
    }).refine((x) => !!x.vital || !!x.name, 'name_or_vital')).min(1).max(12),
  }).strict();
  const VITAL_EN: Record<VitalKind, string> = { bp: 'Blood pressure', pulse: 'Heart rate', temp: 'Temperature', sugar: 'Blood sugar', weight: 'Weight', spo2: 'Oxygen' };

  /** A doctor sends a home plan (medicines and daily measurements) to the patient being seen. */
  app.post('/api/clinics/:id/plan', async (req) => {
    const { id } = parse(clinicParams, req.params);
    await requireClinician(req, id);
    const body = parse(planBody, req.body);
    const day = await resolveDay(id, body.day ?? 'current');
    const state = await evenings.get(id, day, { allowPast: true });
    const e = state.entries[body.entryId];
    if (!e) throw new HttpError('entry_not_found', 404);
    if (!isUuid(e.patientId)) throw new HttpError('patient_not_on_app', 400);
    const profile = await repos.profiles.load(e.patientId, 0);
    if (!profile) throw new HttpError('patient_not_found', 404);
    const today = dayKey(ctx.now(), state.settings.timeZone);
    const forName = profile.name === e.name ? undefined : e.name;
    for (const it of body.items) {
      await repos.medicines.create(e.patientId, {
        name: it.vital ? VITAL_EN[it.vital] : it.name!,
        dose: it.dose ?? '',
        times: [...new Set(it.times)].sort(),
        forName,
        vital: it.vital,
        by: state.doctor.name,
        byClinic: id,
        from: today,
        until: addDays(today, body.days - 1),
        sentAt: ctx.now(),
      });
    }
    return { ok: true, added: body.items.length };
  });

  /** The doctor asks a patient to come back in so many days (0 takes it back). They get one reminder near the day. */
  app.post('/api/clinics/:id/followup', async (req) => {
    const { id } = parse(clinicParams, req.params);
    await requireClinician(req, id);
    const { entryId, inDays } = parse(z.object({ entryId: z.string().min(1).max(64), inDays: z.number().int().min(0).max(365) }).strict(), req.body);
    const day = await resolveDay(id, 'current');
    const state = await evenings.get(id, day);
    const e = state.entries[entryId];
    if (!e) throw new HttpError('entry_not_found', 404);
    if (!isUuid(e.patientId)) throw new HttpError('patient_not_on_app', 400);
    const due = inDays ? addDays(day, inDays) : null;
    if (due) await repos.followups.set({ clinicId: id, userId: e.patientId, name: e.name, setDay: day, due });
    else await repos.followups.remove(id, e.patientId, e.name);
    return { ok: true, due };
  });

  /** Patients on a home plan from this clinic: what they track, their latest readings, and doses taken this week. */
  app.get('/api/clinics/:id/followups', async (req) => {
    const { id } = parse(clinicParams, req.params);
    await requireClinician(req, id);
    const c = await repos.clinics.byId(id);
    const tz = c?.settings.timeZone ?? 'Africa/Cairo';
    const now = ctx.now();
    const today = dayKey(now, tz);
    const hm = (at: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(at);
    const nowHm = hm(now);
    const rows = await repos.profiles.withPlansFrom(id);
    const patients = rows.flatMap((row) => {
      const plan = (row.reminders ?? []).filter((r) => r.byClinic === id);
      const people = [...new Set(plan.map((r) => r.forName ?? ''))];
      return people.map((who) => {
        const items = plan.filter((r) => (r.forName ?? '') === who);
        let expected = 0;
        let taken = 0;
        for (const r of items) {
          const sentHm = r.sentAt ? hm(r.sentAt) : '00:00';
          for (let d = 6; d >= 0; d--) {
            const day = addDays(today, -d);
            if ((r.from && day < r.from) || (r.until && day > r.until)) continue;
            for (const t of r.times) {
              if (day === today && t > nowHm) continue;
              if (day === r.from && t < sentHm) continue; // before the plan existed
              expected++;
              if (r.taken.includes(`${day}T${t}`)) taken++;
            }
          }
        }
        const kinds = [...new Set(items.flatMap((r) => (r.vital ? [r.vital] : [])))];
        const readings = Object.fromEntries(kinds.map((k) => [k,
          (row.vitals ?? []).filter((v) => v.kind === k && (v.forName ?? '') === who).slice(-7).map((v) => ({ value: v.value, value2: v.value2, at: v.at }))]));
        return {
          patientId: row.id,
          name: who || row.name,
          items: items.map((r) => ({ id: r.id, name: r.name, dose: r.dose, vital: r.vital, times: r.times, until: r.until })),
          readings,
          adherence: { taken, expected },
          active: items.some((r) => !r.until || r.until >= today),
        };
      });
    });
    const due = (await repos.followups.list(id, addDays(today, -30), addDays(today, 365)))
      .map((f) => ({ patientId: f.userId, name: f.name, due: f.due, reminded: f.reminded, booked: f.booked }));
    return { ok: true, patients, due };
  });

  /** Comparing needs this many other clinics, each with this many visits, so an average never gives one clinic away. */
  const SIMILAR = { clinics: 5, visits: 20 };
  const MIN_RATINGS = 3; // fewer would tell the doctor who gave them

  /** The clinic, for its own doctor only: not the desk, not an admin. */
  const requireDoctor = async (req: FastifyRequest, id: string) => {
    const user = await requireUser(ctx, req);
    if (!(await staffRoles(repos, user.id, id)).includes('doctor')) throw new HttpError('forbidden', 403);
    const c = await repos.clinics.byId(id);
    if (!c) throw new HttpError('clinic_not_found', 404);
    return c;
  };

  /** The doctor's own Google review link; an empty one takes it away. Only Google's hosts, since every patient is sent there. */
  const GOOGLE = /^https:\/\/(g\.page|maps\.app\.goo\.gl|goo\.gl|share\.google|(www\.|search\.|maps\.)?google\.com(\.eg)?)\/\S+$/i;
  app.put('/api/clinics/:id/review-link', async (req) => {
    const { id } = parse(clinicParams, req.params);
    await requireDoctor(req, id);
    const { url } = parse(z.object({ url: z.string().trim().max(300) }).strict(), req.body);
    if (url && !GOOGLE.test(url)) throw new HttpError('not_google_link', 400);
    await repos.clinics.setReviewUrl(id, url || null);
    return { ok: true, url };
  });

  /** Deposits for patients who keep missing visits: the doctor's choice, off until they turn it on. */
  app.put('/api/clinics/:id/deposit', async (req) => {
    const { id } = parse(clinicParams, req.params);
    await requireDoctor(req, id);
    const { deposit } = parse(z.object({
      deposit: z.object({ amount: z.number().int().min(1).max(100_000), payTo: z.string().trim().min(3).max(80).regex(/^[^\r\n]+$/) }).strict().nullable(),
    }).strict(), req.body);
    const fee = (await repos.clinics.byId(id))?.doctor.fee ?? 0;
    if (deposit && deposit.amount > fee) throw new HttpError('deposit_over_fee', 400); // it comes off the fee
    await repos.clinics.setDeposit(id, deposit);
    return { ok: true, deposit };
  });

  /** The last finished evening of the past week, for its doctor alone (it says the income). */
  app.get('/api/clinics/:id/report', async (req) => {
    const { id } = parse(clinicParams, req.params);
    const c = await requireDoctor(req, id);
    const now = ctx.now();
    const today = evenings.currentDay(c, now);
    const facts = await repos.evenings.facts(id, addDays(today, -6), today);
    const reports = facts.reverse().flatMap((ev) => nightReport(ev, { now, timeZone: c.settings.timeZone }) ?? []);
    return { ok: true, report: reports[0] ?? null };
  });

  /** The doctor's own numbers. Income is theirs alone: not the desk's, and not an admin's. */
  app.get('/api/clinics/:id/analytics', async (req) => {
    const { id } = parse(clinicParams, req.params);
    const { days } = parse(z.object({ days: z.enum(['7', '30', '90']).default('30') }), req.query);
    const c = await requireDoctor(req, id);
    const now = ctx.now();
    const to = evenings.currentDay(c, now);
    const from = addDays(to, 1 - Number(days));
    const kind = specialtyOf(c.doctor.specialty).id;
    const peers = (await repos.clinics.list()).filter((x) => specialtyOf(x.doctor.specialty).id === kind).map((x) => x.clinic.id);
    const [facts, stars, rows] = await Promise.all([
      repos.evenings.facts(id, from, to), repos.evenings.stars(id, from, to), repos.evenings.compare([...new Set([...peers, id])], from, to),
    ]);
    const rated = stars.reduce((n, s) => n + s.n, 0);
    const ratings = rated >= MIN_RATINGS
      ? { count: rated, avg: Math.round((stars.reduce((n, s) => n + s.rating * s.n, 0) / rated) * 10) / 10, stars: [5, 4, 3, 2, 1].map((r) => stars.find((s) => s.rating === r)?.n ?? 0) }
      : null;
    const side = (list: typeof rows, min: number) => {
      const waits = list.flatMap((r) => (r.wait === null ? [] : [r.wait]));
      const missed = list.flatMap((r) => (r.seen + r.missed ? [(r.missed / (r.seen + r.missed)) * 100] : []));
      const mean = (xs: number[]) => (xs.length < min ? null : Math.round(xs.reduce((a, b) => a + b, 0) / xs.length));
      return { waitMin: mean(waits), noShowPct: mean(missed) };
    };
    const others = rows.filter((r) => r.clinic_id !== id && r.seen >= SIMILAR.visits);
    const similar = others.length >= SIMILAR.clinics ? { you: side(rows.filter((r) => r.clinic_id === id), 1), others: side(others, SIMILAR.clinics) } : null;
    return { ok: true, ...analyse(facts, { now, timeZone: c.settings.timeZone, rating: ratings?.avg ?? null }), ratings, similar };
  });

  /** The next evening with bookings that hasn't started, played out from this doctor's own past ones. Theirs alone, like the numbers. */
  app.get('/api/clinics/:id/rehearsal', async (req) => {
    const { id } = parse(clinicParams, req.params);
    const c = await requireDoctor(req, id);
    const now = ctx.now();
    const today = evenings.currentDay(c, now);
    for (let i = 0; i <= ctx.config.bookingDaysAhead; i++) {
      const day = addDays(today, i);
      const s = (await repos.evenings.get(id, day))?.state;
      if (!s || !s.order.length || !s.ranges[0] || s.ranges[0].start <= now || s.doctorStatus.status === 'in') continue;
      const past = await repos.evenings.facts(id, addDays(today, -90), addDays(today, -1));
      return { ok: true, rehearsal: rehearse(past, { day, entries: Object.values(s.entries), ranges: s.ranges, settings: s.settings }, now) };
    }
    return { ok: true, rehearsal: null };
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
