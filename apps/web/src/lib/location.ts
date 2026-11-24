import { useEffect, useState } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import type { LatLng } from '@dorak/core';

type Pref = 'ask' | 'on' | 'off';
const KEY = 'dorak-location';
const read = (): Pref => {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'on' || v === 'off' ? v : 'ask';
  } catch {
    return 'ask';
  }
};

/**
 * The phone's position while the visit screen is open. Nothing is asked until the patient taps
 * "Show my location"; a "no" (here or from the system) is remembered and the screen works without it.
 * The position stays in memory on the phone: it is never sent to the server.
 * Capacitor's plugin uses the native permission flow on phones and navigator.geolocation on the web.
 */
export const useMyLocation = () => {
  const [pref, setPref] = useState<Pref>(read);
  const [at, setAt] = useState<LatLng | null>(null);
  const save = (p: Pref) => {
    try { localStorage.setItem(KEY, p); } catch { /* storage blocked */ }
    setPref(p);
  };
  useEffect(() => {
    if (pref !== 'on') return;
    let id: string | undefined;
    let gone = false;
    Geolocation.watchPosition({ enableHighAccuracy: false, maximumAge: 60_000, timeout: 30_000 }, (pos, err) => {
      if (pos) setAt({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      else if (err && /denied|permission/i.test(String((err as { message?: string }).message ?? err))) save('off');
    })
      .then((w) => { if (gone) void Geolocation.clearWatch({ id: w }); else id = w; })
      .catch(() => save('off'));
    return () => {
      gone = true;
      if (id) void Geolocation.clearWatch({ id });
    };
  }, [pref]);
  return { at: pref === 'on' ? at : null, pref, allow: () => save('on'), skip: () => save('off') };
};
