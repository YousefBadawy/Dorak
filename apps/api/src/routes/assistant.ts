import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prescribes, REASONS, sizeByRules, triageChat, type Reason } from '@dorak/core';
import { HttpError, parse, requireUser, type AppCtx } from '../http';

/** The consent a patient gives before their messages go to the AI provider (asked in the chat itself). */
export const AI_CONSENT = 'ai_assistant';

/** Has this patient agreed to their words going to the AI provider? */
export const aiAgreed = async (ctx: AppCtx, userId: string) =>
  (await ctx.repos.consents.current(userId)).some((c) => c.kind === AI_CONSENT && c.granted);

const turn = z.object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(1000) }).strict();
const body = z.object({
  lang: z.enum(['en', 'ar', 'fr']),
  // the app sends the chat so far each time; nothing of it is stored on the server
  messages: z.array(turn).min(1).max(20).refine((m) => m[0]?.role === 'user' && m[m.length - 1]?.role === 'user', 'must start and end with the patient'),
}).strict();

/**
 * The health assistant: a patient describes symptoms and gets a short reply, a warning when it could be
 * an emergency, and the kind of doctor to see. The safety rules decide `urgent` on every message; the
 * model (when configured and answering) writes the reply. Without it `reply` is null and the app shows
 * its own wording for the rules' result.
 */
export const assistantRoutes = async (app: FastifyInstance, ctx: AppCtx) => {
  // shortcut: model answers per user per day are counted in this process's memory, so a restart or a second
  // API server resets them; move the count to the database before running more than one server.
  const used = new Map<string, { day: string; n: number }>();
  const limited = { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } };

  app.post('/api/me/assistant', limited, async (req) => {
    const user = await requireUser(ctx, req);
    const b = parse(body, req.body);
    if (!(await aiAgreed(ctx, user.id))) throw new HttpError('consent_required', 403);

    const rules = triageChat(b.messages.filter((m) => m.role === 'user').map((m) => m.text));
    const day = new Date(ctx.now()).toISOString().slice(0, 10);
    const before = used.get(user.id);
    const n = before?.day === day ? before.n : 0;
    // past the day's allowance the patient still gets the safety rules, just not the model
    let answer = n < ctx.config.assistantPerDay ? await ctx.assistant(b.messages, b.lang, await ctx.rulebook.text('health')) : null;
    if (answer) used.set(user.id, { day, n: n + 1 });
    // the instructions tell the model never to prescribe; this makes sure: a reply that reads like one is thrown away
    if (answer && prescribes(answer.reply)) {
      req.log.warn('[assistant] reply dropped: it read like a prescription');
      answer = null;
    }
    return {
      ok: true,
      reply: answer?.reply ?? null,
      urgent: rules.urgent || (answer?.urgent ?? false),
      specialty: answer ? answer.specialty : rules.specialty,
      ai: !!answer,
    };
  });

  /**
   * While booking: how long the visit will likely take, from what the patient wrote. The app turns the size into
   * minutes with the doctor's learned average; the booking itself asks again (the same note is remembered).
   */
  app.post('/api/me/visit-size', limited, async (req) => {
    const user = await requireUser(ctx, req);
    const b = parse(z.object({
      note: z.string().trim().min(1).max(280),
      reason: z.enum(Object.keys(REASONS) as [Reason, ...Reason[]]),
      specialty: z.string().trim().max(80),
    }).strict(), req.body);
    if (!(await aiAgreed(ctx, user.id))) throw new HttpError('consent_required', 403);
    const size = await ctx.sizeVisit(b.note, b.reason, b.specialty);
    return { ok: true, size: size ?? sizeByRules(b.note), ai: !!size };
  });

  /** A patient flags an answer as wrong or offensive: that answer and the message it replied to are kept for review. */
  app.post('/api/me/assistant/report', limited, async (req) => {
    const user = await requireUser(ctx, req);
    const b = parse(z.object({ question: z.string().trim().min(1).max(1000), answer: z.string().trim().min(1).max(8000) }).strict(), req.body);
    await ctx.repos.assistantReports.add(user.id, b.question, b.answer);
    return { ok: true };
  });
};
