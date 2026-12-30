import { z } from 'zod';
import { REASONS, type ClinicState, type Command, type Reason, type Role } from '@dorak/core';
import { normalizePhone } from './auth/phone';

/** Validation for every command a client may send. 'inbound' only arrives through the webhook. */

const reason = z.enum(Object.keys(REASONS) as [Reason, ...Reason[]]);
const id = z.string().min(1).max(64);
const text = (max: number) => z.string().max(max);
const phone = z
  .string()
  .max(32)
  .transform((v, ctx) => {
    if (!v.trim()) return undefined;
    const p = normalizePhone(v);
    if (!p) {
      ctx.addIssue({ code: 'custom', message: 'invalid_phone' });
      return z.NEVER;
    }
    return p;
  });
const strList = z.array(text(80)).max(50);

const settingsPatch = z
  .object({
    lateRuleMin: z.number().int().min(0).max(120),
    checkAheadMin: z.number().int().min(5).max(180),
    maxPushBacks: z.number().int().min(0).max(5),
    bufferMinPerHour: z.number().int().min(0).max(45),
    bufferPct: z.number().min(0).max(1),
    checkInBy: z.enum(['secretary', 'secretary_or_patient']),
    learnDurations: z.boolean(),
    room: text(40),
  })
  .partial()
  .strict();

export const commandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('book'), patientId: id.optional(), name: text(80).optional(), phone: phone.optional(), forName: text(80).optional(),
    rangeId: id, reason, note: text(280).optional(), source: z.enum(['app', 'whatsapp', 'walkin', 'desk']),
    mode: z.enum(['clinic', 'video']).optional(),
  }),
  z.object({ type: z.literal('cancel'), entryId: id }),
  z.object({ type: z.literal('walkIn'), name: text(80).min(1), phone: phone.optional(), reason, note: text(280).optional() }),
  z.object({ type: z.literal('urgent'), name: text(80).min(1), phone: phone.optional(), note: text(280).optional() }),
  z.object({ type: z.literal('claimHere'), entryId: id, via: z.enum(['app', 'whatsapp']) }),
  z.object({ type: z.literal('checkIn'), entryId: id }),
  z.object({ type: z.literal('coming'), entryId: id }),
  z.object({ type: z.literal('pushBack'), entryId: id }),
  z.object({ type: z.literal('offerRange'), entryId: id, rangeId: id }),
  z.object({ type: z.literal('answerOffer'), entryId: id, take: z.boolean() }),
  z.object({ type: z.literal('wantEarlier'), entryId: id, on: z.boolean() }),
  z.object({ type: z.literal('depositSent'), entryId: id }),
  z.object({ type: z.literal('depositReceived'), entryId: id }),
  z.object({ type: z.literal('doctorArrived') }),
  z.object({ type: z.literal('doctorLate'), minutes: z.number().int().min(1).max(240) }),
  z.object({ type: z.literal('callNext'), by: z.enum(['desk', 'doctor']) }),
  z.object({ type: z.literal('finishVisit'), by: z.enum(['desk', 'doctor']) }),
  z.object({ type: z.literal('callDesk'), text: text(200).optional() }),
  z.object({ type: z.literal('resolveAlert'), alertId: id }),
  z.object({ type: z.literal('nudge'), entryId: id }),
  z.object({ type: z.literal('markNoShow'), entryId: id }),
  z.object({ type: z.literal('setPaid'), entryId: id, amount: z.number().int().min(0).max(100_000) }),
  z.object({ type: z.literal('setReason'), entryId: id, reason, expectedMin: z.number().int().min(1).max(180).optional(), note: text(280).optional() }),
  z.object({ type: z.literal('deskReply'), phone: z.string().min(1).max(32), text: text(1000).min(1) }),
  z.object({ type: z.literal('markRead'), phone: z.string().min(1).max(32) }),
  z.object({ type: z.literal('updateSettings'), patch: settingsPatch }),
  z.object({ type: z.literal('tick') }),
  // Profile commands are refused below (profiles live in the database: use /api/me); they
  // are listed so the error says where to go instead of "invalid".
  z.object({ type: z.literal('updateProfile'), patientId: id, patch: z.record(z.string(), z.unknown()) }),
  z.object({ type: z.literal('addFamily'), patientId: id, member: z.record(z.string(), z.unknown()) }),
  z.object({ type: z.literal('inbound') }).passthrough(),
  z.object({ type: z.literal('closeDay') }), // the server's own, refused below
]);

// Make sure the schema stays in step with the engine's Command union.
type Parsed = z.infer<typeof commandSchema>['type'];
const _sameTypes: Record<Command['type'], true> = {} as Record<Parsed, true>;
void _sameTypes;

const DOCTOR_CMDS: Command['type'][] = ['doctorArrived', 'doctorLate', 'callNext', 'finishVisit', 'callDesk', 'offerRange', 'tick'];
const PATIENT_CMDS: Command['type'][] = ['book', 'cancel', 'claimHere', 'coming', 'pushBack', 'answerOffer', 'wantEarlier', 'depositSent', 'tick'];

/**
 * Check a command against the caller's role and rewrite what a patient may not choose
 * (who the booking is for, the source, the check-in channel). Returns an error code or the
 * command to run.
 */
export const authorize = (
  cmd: Command,
  ctx: { role: Role; userId?: string; state: ClinicState },
): { error: string } | { cmd: Command } => {
  if (cmd.type === 'inbound') return { error: 'use_webhook' };
  if (cmd.type === 'closeDay') return { error: 'forbidden' };
  if (cmd.type === 'updateProfile' || cmd.type === 'addFamily') return { error: 'use_profile_api' };
  if (ctx.role === 'desk') return { cmd };
  if (ctx.role === 'doctor') return DOCTOR_CMDS.includes(cmd.type) ? { cmd } : { error: 'forbidden' };
  if (!ctx.userId || !PATIENT_CMDS.includes(cmd.type)) return { error: 'forbidden' };
  if (cmd.type === 'book') {
    return {
      cmd: { type: 'book', patientId: ctx.userId, forName: cmd.forName, rangeId: cmd.rangeId, reason: cmd.reason, note: cmd.note, source: 'app', mode: cmd.mode },
    };
  }
  if ('entryId' in cmd) {
    if (ctx.state.entries[cmd.entryId]?.patientId !== ctx.userId) return { error: 'forbidden' };
    if (cmd.type === 'claimHere') return { cmd: { ...cmd, via: 'app' } };
  }
  return { cmd };
};
