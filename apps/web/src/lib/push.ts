import { Capacitor } from '@capacitor/core';
import { api } from './api';

/**
 * Ask for notification permission in the native app and send the device token to the API.
 *
 * Android: Capacitor's plugin returns an FCM token, which the API sends through Firebase.
 * iOS: it returns Apple's own (APNs) token, which the API sends straight to Apple with the .p8 key
 * (APNS_* settings). Anyone without a token gets their updates on WhatsApp.
 *
 * Off unless VITE_PUSH=on, because Android crashes on register() without google-services.json.
 */
let fcm: string | null = null;
/** The Android FCM token once registered; the live queue notification uses it for background updates. */
export const fcmToken = () => fcm;

export const registerPush = async () => {
  if (!Capacitor.isNativePlatform() || import.meta.env.VITE_PUSH !== 'on') return;
  const platform = Capacitor.getPlatform();
  if (platform !== 'android' && platform !== 'ios') return;
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt') perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') return;
    if (platform === 'android') await PushNotifications.createChannel({ id: 'queue', name: 'Your turn', importance: 5, visibility: 1 }).catch(() => {});
    await PushNotifications.removeAllListeners();
    await PushNotifications.addListener('registration', (t) => {
      if (platform === 'android') fcm = t.value;
      void api.registerPush(t.value, platform).catch(() => {});
    });
    await PushNotifications.register();
  } catch (err) {
    console.warn('push registration failed', err);
  }
};
