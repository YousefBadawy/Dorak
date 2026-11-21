import { Capacitor } from '@capacitor/core';
import type { MedReminder } from '@dorak/core';

/**
 * Daily medicine reminders as local notifications on the phone (they ring with the app closed).
 * Web and the dev browser have no local notifications; the Health tab still shows today's doses.
 * Notification ids 7000-7999 belong to reminders, so rescheduling never touches other notices.
 */
const BASE = 7000;

export const remindersSupported = () => Capacitor.isNativePlatform();

export const scheduleReminders = async (list: MedReminder[], lang: 'en' | 'ar') => {
  if (!remindersSupported()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter((n) => n.id >= BASE && n.id < BASE + 1000);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
    const active = list.filter((r) => r.active);
    if (!active.length) return;
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') return;
    const notifications = active.flatMap((r, i) =>
      r.times.map((t, j) => {
        const [hour = 9, minute = 0] = t.split(':').map(Number);
        return {
          id: BASE + i * 10 + j,
          title: lang === 'ar' ? `ميعاد ${r.name}` : `Time for ${r.name}`,
          body: [r.dose, r.forName].filter(Boolean).join(' · ') || (lang === 'ar' ? 'افتح دورك وعلّم إنك خدته.' : 'Open Dorak to mark it taken.'),
          schedule: { on: { hour, minute }, allowWhileIdle: true },
        };
      }),
    );
    await LocalNotifications.schedule({ notifications });
  } catch {
    // A missing plugin or a refused permission must never break saving the reminder itself.
  }
};
