import { liveContent, type ClinicState, type LiveContent } from '@dorak/core';
import type { LiveToken, Repos } from '../db/repos';
import type { Push } from './push';
import type { ApnsClient } from './apns';

export type LiveEvent = 'update' | 'end';
type Result = 'ok' | 'invalid';

/** Delivers lock-screen updates: APNs Live Activity pushes on iOS, FCM data messages on Android. */
export interface LiveSender {
  name: string;
  send: (to: Pick<LiveToken, 'token' | 'platform'>, content: LiveContent, event: LiveEvent, urgent: boolean) => Promise<Result>;
}

export interface LiveSent { token: string; platform: 'ios' | 'android'; event: LiveEvent; urgent: boolean; content: LiveContent }

/** Dev and tests: records and logs instead of sending. */
export const mockLive = (log: (line: string) => void = console.log, sent: LiveSent[] = []): LiveSender & { sent: LiveSent[] } => ({
  name: 'mock',
  sent,
  send: async (to, content, event, urgent) => {
    sent.push({ token: to.token, platform: to.platform, event, urgent, content });
    log(`[live:mock] ${to.platform} ${to.token.slice(0, 10)}… ${event} #${content.position} ${content.minutesLeft} min ${content.stage}${urgent ? ' (urgent)' : ''}`);
    return 'ok';
  },
});

/** The ActivityKit push payload (also used by tests to check the shape). */
export const apnsPayload = (content: LiveContent, event: LiveEvent, now: number) => {
  const secs = Math.floor(now / 1000);
  return {
    aps: {
      timestamp: secs,
      event,
      'content-state': content,
      // after this the system greys the activity out until the next update
      'stale-date': Math.floor(content.etaEpoch / 1000) + 15 * 60,
      ...(event === 'end' ? { 'dismissal-date': secs + 5 * 60 } : {}),
    },
  };
};

/** Live Activity updates on iPhone: apns-push-type liveactivity, topic <bundle>.push-type.liveactivity. */
export const apnsLive = (apns: ApnsClient): LiveSender => ({
  name: apns.sandbox ? 'apns-sandbox' : 'apns',
  send: (to, content, event, urgent) =>
    apns.post(to.token, { type: 'liveactivity', topic: `${apns.bundleId}.push-type.liveactivity`, priority: urgent ? 10 : 5 }, apnsPayload(content, event, apns.now())),
});

/** Android: a data-only FCM message the app's messaging service turns into the live notification. */
export const fcmLive = (push: Push): LiveSender => ({
  name: `fcm-data(${push.name})`,
  send: async (to, content, event, urgent) => {
    if (!push.sendData) return 'ok';
    return push.sendData(to.token, { type: 'queue_update', event, content: JSON.stringify(content) }, urgent);
  },
});

/** Routes each token to the sender for its platform; a platform without one is skipped quietly. */
export const liveSender = (by: { ios?: LiveSender | null; android?: LiveSender | null }): LiveSender => ({
  name: `ios:${by.ios?.name ?? 'off'} android:${by.android?.name ?? 'off'}`,
  send: async (to, content, event, urgent) => {
    const s = to.platform === 'ios' ? by.ios : by.android;
    return s ? s.send(to, content, event, urgent) : 'ok';
  },
});

/** At most one update per patient per 30 s, except stage changes (next / ready), which go out at once. */
export const MIN_GAP_MS = 30_000;

/**
 * Turns every saved evening into lock-screen updates for the patients who asked for one.
 * Ends the activity (and forgets the tokens) when the visit is done, cancelled or a no-show.
 */
export const liveUpdates = (deps: { repos: Repos; sender: LiveSender; now: () => number; log: (msg: string) => void }) => {
  const last = new Map<string, { at: number; stage: string; position: number; minutes: number; content: LiveContent }>();

  const deliver = async (t: LiveToken, content: LiveContent, event: LiveEvent, urgent: boolean) => {
    try {
      if ((await deps.sender.send(t, content, event, urgent)) === 'invalid') await deps.repos.live.drop(t.token);
    } catch (err) {
      deps.log(`live update failed: ${(err as Error).message}`);
    }
  };

  const onState = async (clinicId: string, day: string, state: ClinicState) => {
    const tokens = await deps.repos.live.forEvening(clinicId, day);
    const byEntry = new Map<string, LiveToken[]>();
    for (const t of tokens) byEntry.set(t.entryId, [...(byEntry.get(t.entryId) ?? []), t]);
    const at = deps.now();
    for (const [entryId, list] of byEntry) {
      const key = `${clinicId}:${day}:${entryId}`;
      const prev = last.get(key);
      const c = liveContent(state, entryId, at);
      if (!c) {
        const final = prev?.content;
        if (final) for (const t of list) await deliver(t, { ...final, updatedAt: at }, 'end', true);
        await deps.repos.live.dropEntry(clinicId, day, entryId);
        last.delete(key);
        continue;
      }
      const stageChanged = !prev || prev.stage !== c.stage;
      const moved = !prev || prev.position !== c.position || prev.minutes !== c.minutesLeft;
      if (!stageChanged && (!moved || at - prev.at < MIN_GAP_MS)) continue;
      last.set(key, { at, stage: c.stage, position: c.position, minutes: c.minutesLeft, content: c });
      for (const t of list) await deliver(t, c, 'update', stageChanged && !!prev);
    }
  };

  return {
    /** Called after every saved change; never throws into the command path. */
    onState: (clinicId: string, day: string, state: ClinicState) => {
      void onState(clinicId, day, state).catch((err: Error) => deps.log(`live updates failed: ${err.message}`));
    },
    /** A device that just registered gets the current numbers, without touching anyone's throttle. */
    welcome: async (clinicId: string, day: string, state: ClinicState, t: LiveToken) => {
      const c = liveContent(state, t.entryId, deps.now());
      if (c) await deliver(t, c, 'update', false);
    },
  };
};
export type LiveUpdates = ReturnType<typeof liveUpdates>;
