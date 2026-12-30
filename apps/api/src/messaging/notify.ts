import type { ClinicState, Notice } from '@dorak/core';
import type { Db } from '../db/client';
import { makeRepos, type ClinicRecord } from '../db/repos';
import type { Push } from './push';
import type { WhatsApp } from './whatsapp';

/**
 * Deliver the engine's notices. App bookings get a push notification when the person has the
 * app installed; everything else, and any push that can't be delivered, goes by WhatsApp from
 * the clinic's own number. Every attempt is written to delivery_log.
 */
export const notifier = (deps: { db: Db; whatsapp: WhatsApp; push: Push | null; iosPush?: Push | null; log: (msg: string) => void }) => {
  const repos = makeRepos(deps.db);

  const lastInbound = (state: ClinicState, phone: string) =>
    [...state.messages].reverse().find((m) => m.phone === phone && m.direction === 'in' && m.channel === 'whatsapp')?.at;

  const viaPush = async (clinic: ClinicRecord, n: Pick<Notice, 'phone' | 'text' | 'entryId'>): Promise<boolean> => {
    let delivered = false;
    for (const { token, platform } of await repos.push.forPhone(n.phone)) {
      // Android tokens are FCM's; iPhone tokens are Apple's own (sent with the .p8 key)
      const sender = platform === 'ios' ? deps.iosPush : deps.push;
      if (!sender) continue;
      try {
        const r = await sender.send(token, {
          title: clinic.clinic.name,
          body: n.text,
          data: { clinicId: clinic.clinic.id, ...(n.entryId ? { entryId: n.entryId } : {}) },
        });
        if (r === 'invalid') await repos.push.drop(token);
        else delivered = true;
      } catch (err) {
        deps.log(`[push] failed: ${(err as Error).message}`);
      }
    }
    return delivered;
  };

  const one = async (clinic: ClinicRecord, n: Notice, state?: ClinicState) => {
    const base = { clinicId: clinic.clinic.id, phone: n.phone, text: n.text };
    if (n.channel === 'app' && (await viaPush(clinic, n))) {
      await repos.logs.delivery({ ...base, channel: 'push', status: 'sent' });
      return;
    }
    try {
      await deps.whatsapp.send(n, { lastInboundAt: state && lastInbound(state, n.phone), from: clinic.waPhoneNumberId });
      await repos.logs.delivery({ ...base, channel: 'whatsapp', status: 'sent' });
    } catch (err) {
      deps.log(`[whatsapp] send failed: ${(err as Error).message}`);
      await repos.logs.delivery({ ...base, channel: 'whatsapp', status: 'failed', error: (err as Error).message.slice(0, 500) });
    }
  };

  const pending = new Set<Promise<void>>();
  return {
    /** An app notification and nothing else: false when this phone has no app to get it. */
    pushOnly: async (clinic: ClinicRecord, phone: string, text: string) => {
      const sent = await viaPush(clinic, { phone, text });
      if (sent) await repos.logs.delivery({ clinicId: clinic.clinic.id, phone, text, channel: 'push', status: 'sent' });
      return sent;
    },
    /** One notice outside any evening: the app if they have it, otherwise WhatsApp. */
    send: (clinic: ClinicRecord, n: Notice) => one(clinic, n),
    /** Fire and forget: delivery never blocks or fails the command that caused it. */
    deliver: (clinic: ClinicRecord, _day: string, notices: Notice[], state: ClinicState) => {
      const p = (async () => {
        for (const n of notices) {
          if (!n.phone) continue;
          await one(clinic, n, state).catch((err: Error) => deps.log(`[notify] ${err.message}`));
        }
      })();
      pending.add(p);
      void p.finally(() => pending.delete(p));
    },
    /** Resolves when every delivery started so far has finished (shutdown and tests). */
    idle: async () => {
      while (pending.size) await Promise.all([...pending]);
    },
  };
};
export type Notifier = ReturnType<typeof notifier>;
