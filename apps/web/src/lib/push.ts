import { Capacitor } from '@capacitor/core';
import { api } from './api';

/**
 * Ask for notification permission in the native app and send the device token to the API.
 *
 * Android: Capacitor's plugin returns an FCM token, which the API's FCM adapter uses directly.
 * iOS: Capacitor's plugin returns an APNs token, which FCM can't use, so iOS is skipped until the
 * Firebase Messaging plugin is added (see docs/RELEASE.md). iPhone users still get every update
 * on WhatsApp, which the API falls back to when a person has no push token.
 *
 * Off unless VITE_PUSH=on, because Android crashes on register() without google-services.json.
 */
let fcm: string | null = null;
/** The Android FCM token once registered; the live queue notification uses it for background updates. */
export const fcmToken = () => fcm;

export const registerPush = async () => {
  if (!Capacitor.isNativePlatform() || import.meta.env.VITE_PUSH !== 'on') return;
  if (Capacitor.getPlatform() !== 'android') return;
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt') perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') return;
    await PushNotifications.createChannel({ id: 'queue', name: 'Your turn', importance: 5, visibility: 1 }).catch(() => {});
    await PushNotifications.removeAllListeners();
    await PushNotifications.addListener('registration', (t) => {
      fcm = t.value;
      void api.registerPush(t.value, 'android').catch(() => {});
    });
    await PushNotifications.register();
  } catch (err) {
    console.warn('push registration failed', err);
  }
};
