import { useEffect, useRef } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { liveContent, type ClinicState, type Entry, type LiveContent } from '@dorak/core';
import { api } from './api';
import { useBackend } from './hooks';
import { fcmToken } from './push';

/** The app's own native plugin (ios/App/App/DorakLiveActivityPlugin.swift, android/.../DorakLiveActivityPlugin.java). */
interface DorakLiveActivity {
  isAvailable: () => Promise<{ available: boolean; platform: string }>;
  start: (o: { entryId: string; state: LiveContent }) => Promise<{ started: boolean }>;
  update: (o: { entryId: string; state: LiveContent; alert?: boolean }) => Promise<void>;
  end: (o: { entryId?: string; state?: LiveContent; dismissAfterSeconds?: number }) => Promise<void>;
  setEnabled: (o: { enabled: boolean }) => Promise<void>;
  addListener: (e: 'liveToken', fn: (t: { token: string; entryId: string }) => void) => Promise<PluginListenerHandle>;
}
const Live = registerPlugin<DorakLiveActivity>('DorakLiveActivity');

const KEY = 'dorak-lockscreen';
/** Only the phone apps can show the turn outside the app. */
export const lockScreenSupported = () => Capacitor.isNativePlatform();
/** "Show my turn on the lock screen": on unless the patient turned it off. */
export const lockScreenOn = () => {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
};
export const setLockScreen = (on: boolean) => {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode: the default stays */ }
  if (lockScreenSupported()) void Live.setEnabled({ enabled: on }).catch(() => {});
};

const register = (token: string, platform: 'ios' | 'android', where: { clinicId: string; day: string }, entryId: string) =>
  api.request('POST', '/api/me/live-activity-tokens', { token, platform, ...where, entryId }).catch(() => {});

/**
 * Mirrors the visit on the lock screen / Dynamic Island (iOS) or as a live notification (Android) while
 * the visit screen is open, and hands the device token to the API so pushes keep it current after the
 * app closes. Ends it when the visit is done, cancelled or a no-show.
 */
export const useLiveActivity = (s: ClinicState, entry: Entry, now: number, on: boolean) => {
  const backend = useBackend();
  const started = useRef(false);
  const stage = useRef<string | null>(null);
  const content = liveContent(s, entry.id, now);
  const key = content ? `${content.position}:${content.minutesLeft}:${content.stage}:${content.step}:${content.room}` : 'over';
  const where = backend.where?.() ?? null;
  const place = where ? `${where.clinicId}/${where.day}` : '';

  // iOS gives the activity its own push token (and may rotate it)
  useEffect(() => {
    if (!lockScreenSupported() || !on || !where || Capacitor.getPlatform() !== 'ios') return;
    let handle: PluginListenerHandle | undefined;
    void Live.addListener('liveToken', (t) => { if (t.entryId === entry.id) void register(t.token, 'ios', where, entry.id); }).then((h) => { handle = h; });
    return () => void handle?.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.id, place, on]);

  useEffect(() => {
    if (!lockScreenSupported() || !where) return;
    void (async () => {
      if (!on || !content) {
        if (started.current) await Live.end({ entryId: entry.id, dismissAfterSeconds: content ? 0 : 300 });
        started.current = false;
        return;
      }
      if (!started.current) {
        started.current = (await Live.start({ entryId: entry.id, state: content })).started;
        const fcm = fcmToken();
        if (started.current && Capacitor.getPlatform() === 'android' && fcm) await register(fcm, 'android', where, entry.id);
      } else {
        await Live.update({ entryId: entry.id, state: content, alert: stage.current !== null && stage.current !== content.stage });
      }
      stage.current = content.stage;
    })().catch(() => { /* no plugin (old build) or no permission: the app screen still works */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, place, on]);
};
