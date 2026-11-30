import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, type Me } from './api';

/** The version of the terms/privacy text the user agrees to. Bump it when the text changes. */
export const LEGAL_VERSION = '2026-12';
export const REQUIRED_CONSENTS = ['terms', 'privacy', 'health_data'] as const;

type Status = 'loading' | 'signedOut' | 'signedIn' | 'offline';

interface SessionValue {
  status: Status;
  me: Me | null;
  reload: () => Promise<void>;
  logout: () => Promise<void>;
  setMe: (me: Me) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export const useSession = (): SessionValue => {
  const v = useContext(SessionContext);
  if (!v) throw new Error('SessionProvider missing');
  return v;
};

/** Holds the signed-in user (from /api/me) and follows sign-in and sign-out. */
export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [status, setStatus] = useState<Status>(api.signedIn() ? 'loading' : 'signedOut');
  const [me, setMe] = useState<Me | null>(null);

  const reload = useCallback(async () => {
    if (!api.signedIn()) {
      setMe(null);
      setStatus('signedOut');
      return;
    }
    try {
      const r = await api.me();
      setMe({ user: r.user, profile: r.profile, roles: r.roles, consents: r.consents });
      setStatus('signedIn');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        api.forget();
        setStatus('signedOut');
      } else {
        setStatus('offline');
      }
    }
  }, []);

  useEffect(() => {
    void reload();
    return api.onChange(() => {
      if (!api.signedIn()) {
        setMe(null);
        setStatus('signedOut');
      }
    });
  }, [reload]);

  const logout = useCallback(async () => {
    await api.logout();
    setMe(null);
    setStatus('signedOut');
  }, []);

  return <SessionContext.Provider value={{ status, me, reload, logout, setMe }}>{children}</SessionContext.Provider>;
};

export const needsConsent = (me: Me) =>
  REQUIRED_CONSENTS.some((k) => !me.consents.find((c) => c.kind === k && c.granted && c.version === LEGAL_VERSION));
