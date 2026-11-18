import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { ClinicState, Command } from '@dorak/core';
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

/** A clock that ticks so estimates and timers stay fresh. */
export const useNow = (everyMs = 10_000): number => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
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
