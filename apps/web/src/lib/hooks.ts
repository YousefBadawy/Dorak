import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ClinicState, Command, FamilyMember, Profile } from '@dorak/core';
import type { Backend, SendResult } from './backend';

export const BackendContext = createContext<Backend | null>(null);

export const useBackend = (): Backend => {
  const b = useContext(BackendContext);
  if (!b) throw new Error('BackendContext missing');
  return b;
};

/** The live clinic state; re-renders on every change from any surface. */
export const useClinic = (): ClinicState | null => {
  const b = useBackend();
  return useSyncExternalStore(b.subscribe, b.get, b.get);
};

const noSub = () => () => {};
const noState = () => null;
/** Like useClinic, but returns null instead of failing when there is no clinic backend (public pages). */
export const useOptionalClinic = (): ClinicState | null => {
  const b = useContext(BackendContext);
  return useSyncExternalStore(b?.subscribe ?? noSub, b?.get ?? noState, b?.get ?? noState);
};

/** A clock that ticks so estimates and timers stay fresh. */
export const useNow = (everyMs = 10_000): number => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
};

/**
 * The signed-in patient's own profile and how to change it. In the offline demo it is a patient
 * in the clinic state changed by engine commands; with a server it comes from /api/me.
 */
export interface MeApi {
  me: Profile | null;
  update: (patch: Partial<Omit<Profile, 'id' | 'phone' | 'family' | 'papers' | 'visits'>>) => Promise<SendResult>;
  addFamily: (member: Omit<FamilyMember, 'id'>) => Promise<SendResult>;
  /** Account screens (sign out, delete) exist only with a server. */
  account?: { logout: () => Promise<void>; deleteAccount: () => Promise<SendResult> };
}
export const MeContext = createContext<MeApi | null>(null);
export const useMe = (): MeApi => {
  const m = useContext(MeContext);
  if (!m) throw new Error('MeContext missing');
  return m;
};

const ERRORS: Record<string, string> = {
  range_full: 'That time range just filled up. Please pick another one.',
  doctor_not_in: 'The doctor hasn’t arrived yet. Tap “I’m at the clinic” on the doctor app first.',
  nobody_checked_in: 'No one is checked in yet. Check patients in as they arrive.',
  no_pushes_left: 'Both push-backs are used for this visit.',
  already_last: 'Already last in line.',
  doctor_already_in: 'The doctor is already in.',
  cannot_cancel: 'This visit can’t be cancelled now.',
  forbidden: 'You don’t have access to do that.',
  network: 'No connection. Check your internet and try again.',
  unauthorized: 'Please sign in again.',
  day_closed: 'That day is over.',
  day_out_of_range: 'Bookings open up to two weeks ahead.',
  busy_try_again: 'The clinic is busy. Please try again.',
  invalid: 'Please check what you entered.',
  invalid_phone: 'Please enter a valid mobile number.',
  wrong_code: 'That code isn’t right. Please try again.',
  code_expired: 'That code has expired. Ask for a new one.',
  too_many_attempts: 'Too many tries. Ask for a new code.',
  too_many_codes: 'Too many codes requested. Please wait a few minutes.',
  rate_limited: 'Too many requests. Please wait a moment.',
  otp_unavailable: 'We can’t send codes right now. Please try again later.',
};
export const errorText = (code?: string) => (code ? ERRORS[code] ?? 'Something went wrong. Please try again.' : '');

/** Send a command and surface a friendly message when it fails. */
export const useCommand = () => {
  const b = useBackend();
  const [flash, setFlash] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 3200);
    return () => clearTimeout(t);
  }, [flash]);
  const send = async (cmd: Command, okText?: string): Promise<SendResult> => {
    const r = await b.send(cmd);
    if (!r.ok) setFlash({ text: errorText(r.error), tone: 'warn' });
    else if (okText) setFlash({ text: okText, tone: 'ok' });
    return r;
  };
  return { send, flash, setFlash };
};
