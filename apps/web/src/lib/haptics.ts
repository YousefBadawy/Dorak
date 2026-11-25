import { Capacitor } from '@capacitor/core';

/** light: toggles, slider grab · medium: you're next · success: checked in, your turn · warning: time to leave, doctor late. */
export type Haptic = 'light' | 'medium' | 'success' | 'warning';

const VIBRATE: Record<Haptic, number | number[]> = { light: 10, medium: 25, success: [30, 40, 60], warning: [60, 60, 60] };

/** Taptic Engine / Android vibrator in the apps; the Vibration API on the web where it exists. Never throws. */
export const haptic = (kind: Haptic) => {
  if (Capacitor.isNativePlatform()) {
    void import('@capacitor/haptics')
      .then(({ Haptics, ImpactStyle, NotificationType }) =>
        kind === 'light' ? Haptics.impact({ style: ImpactStyle.Light })
          : kind === 'medium' ? Haptics.impact({ style: ImpactStyle.Medium })
            : Haptics.notification({ type: kind === 'success' ? NotificationType.Success : NotificationType.Warning }))
      .catch(() => {});
    return;
  }
  try { navigator.vibrate?.(VIBRATE[kind]); } catch { /* not supported */ }
};
