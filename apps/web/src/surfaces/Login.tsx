import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { api, ApiError, type Me } from '../lib/api';
import { errorText } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { LEGAL_VERSION, REQUIRED_CONSENTS, useSession } from '../lib/session';
import { Logo } from '../lib/ui';
import { OnboardScreen, StaffScreen, WelcomeScreen } from '../ui/Welcome';

const INTRO_KEY = 'dorak-intro-seen';
/** Who is signing in: decides which app opens first. The account's real roles still decide access. */
export const ROLE_KEY = 'dorak-role-pick';
type RolePick = 'patient' | 'doctor' | 'desk';

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const introSeen = () => store.get(INTRO_KEY) === '1';

/** Full-screen light page used by sign-in, consent and other account screens. */
export const AuthShell = ({ children, logo = true, className = '' }: { children: ReactNode; logo?: boolean; className?: string }) => {
  const i = useT();
  return (
    <div className={`dk lt ap fx bk ${className}`} dir={i.dir} lang={i.lang} style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', paddingTop: 'var(--sat)', paddingBottom: 'var(--sab)' }}>
      <div className="col" style={{ width: '100%', maxWidth: 420, minHeight: '100vh', padding: '28px 22px', gap: 18, position: 'relative' }}>
        {logo && <Logo />}
        {children}
      </div>
    </div>
  );
};

const Err = ({ text }: { text: string }) => (text ? <p role="alert" className="wl-err">{text}</p> : null);

type Screen = 'welcome' | 'onboard' | 'staff' | 'phone';

/**
 * Signed out: "Who's signing in?" → a patient sees the 3-step onboarding once (first launch only), then
 * phone + code; clinic staff pick doctor or secretary, then phone + code. Creates the account on first sign-in.
 */
export const Login = () => {
  const { reload } = useSession();
  const [screen, setScreen] = useState<Screen>('welcome');
  const [role, setRoleState] = useState<RolePick | null>(() => {
    const v = store.get(ROLE_KEY);
    return v === 'patient' || v === 'doctor' || v === 'desk' ? v : null;
  });
  const setRole = (r: RolePick) => {
    store.set(ROLE_KEY, r);
    store.set('dorak-mode', null); // a fresh pick beats the app that was open last time
    setRoleState(r);
  };
  const patient = () => {
    setRole('patient');
    setScreen(introSeen() ? 'phone' : 'onboard');
  };
  const onboarded = () => {
    store.set(INTRO_KEY, '1');
    setScreen('phone');
  };

  // Development only: one tap opens the account with every role. Its consents are recorded for it, so no form comes up.
  const devEveryRole = async () => {
    await api.devLogin();
    await api.consent(REQUIRED_CONSENTS.map((kind) => ({ kind, version: LEGAL_VERSION, granted: true })));
    store.set('dorak-mode', null); // open on the list of apps
    store.set(ROLE_KEY, null);
    await reload();
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {screen === 'welcome' && <WelcomeScreen key="welcome" onPatient={patient} onStaff={() => setScreen('staff')} />}
      {screen === 'onboard' && <OnboardScreen key="onboard" onDone={onboarded} />}
      {screen === 'staff' && <StaffScreen key="staff" onBack={() => setScreen('welcome')} onPick={(r) => { setRole(r); setScreen('phone'); }} />}
      {screen === 'phone' && (
        <motion.div key="phone" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <PhoneSignIn staff={role !== null && role !== 'patient'} onBack={() => setScreen(role === 'patient' || !role ? 'welcome' : 'staff')} onDone={reload} onDev={import.meta.env.DEV ? devEveryRole : undefined} />
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/** Phone number, then the 6-digit code sent on WhatsApp (or SMS). */
const PhoneSignIn = ({ staff, onBack, onDone, onDev }: { staff: boolean; onBack: () => void; onDone: () => Promise<void>; /** Development only: sign in with no number. */ onDev?: () => Promise<void> }) => {
  const i = useT();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [normalized, setNormalized] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | undefined>();
  const [channel, setChannel] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await api.requestCode(phone);
      setNormalized(r.phone);
      setChannel(r.channel);
      setDevCode(r.devCode);
      setStep('code');
      setResendIn(45);
      setTimeout(() => codeRef.current?.focus(), 50);
    } catch (err) {
      setError(errorText(err instanceof ApiError ? err.code : 'network', i.lang));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value = code) => {
    if (value.length !== 6) return;
    setBusy(true);
    setError('');
    try {
      await api.verifyCode(normalized, value);
      await onDone();
    } catch (err) {
      setError(errorText(err instanceof ApiError ? err.code : 'network', i.lang));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const via = channel === 'sms' ? i.t('wl.viaSms') : i.t('wl.viaWa');
  return (
    <AuthShell logo={false}>
      <div className="wl-signin-top">
        <Logo size={22} />
        <button className="wl-back dark" onClick={step === 'code' ? () => { setStep('phone'); setCode(''); setError(''); } : onBack}>
          <ArrowRight size={18} className="wl-back-ico" aria-hidden="true" />{i.t('wl.back')}
        </button>
      </div>
      <h1 className="wl-signin-title">{step === 'phone' ? i.t('wl.phoneTitle') : i.t('wl.codeTitle')}</h1>
      {step === 'phone' ? (
        <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <p className="wl-signin-sub">{staff ? i.t('wl.staffPhone') : i.t('wl.phoneSub')}</p>
          <label className="bk-phonefield" dir="ltr">
            <span className="cc" aria-hidden="true">+20</span>
            <input className="num" type="tel" inputMode="tel" autoComplete="tel" placeholder="010 0000 0000" aria-label={i.t('wl.phoneLabel')}
              value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
          </label>
          <Err text={error} />
          <button className="btn btn-ink btn-lg btn-block bk-ink-btn" disabled={busy || phone.replace(/\D/g, '').length < 8}>
            {busy ? i.t('wl.sending') : i.t('wl.send')}
          </button>
          {onDev && (
            <button type="button" className="wl-devcode" onClick={() => void onDev().catch((err) => setError(`Dev sign-in failed: ${String(err)}`))}>
              Dev sign-in: Dr. Mona, every role, no number
            </button>
          )}
          <p className="wl-signin-fine">
            {i.t('wl.agree1')} <a href="#terms">{i.t('wl.terms')}</a> {i.t('wl.and')} <a href="#privacy">{i.t('wl.privacy')}</a>.
          </p>
        </form>
      ) : (
        <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void verify(); }}>
          <p className="wl-signin-sub">{i.t('wl.codeSub', { via })} <span className="num" dir="ltr">{normalized}</span></p>
          <input ref={codeRef} className="input num wl-code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label={i.t('wl.codeLabel')}
            value={code} onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(v);
              if (v.length === 6) void verify(v);
            }} />
          {devCode && (
            <button type="button" className="wl-devcode" onClick={() => { setCode(devCode); void verify(devCode); }}>
              {i.t('wl.devCode', { code: devCode })}
            </button>
          )}
          <Err text={error} />
          <button className="btn btn-ink btn-lg btn-block" disabled={busy || code.length !== 6}>{busy ? i.t('wl.checking') : i.t('wl.signIn')}</button>
          <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'center' }} disabled={resendIn > 0 || busy} onClick={() => void send()}>
            {resendIn > 0 ? i.t('wl.resendIn', { n: resendIn }) : i.t('wl.resend')}
          </button>
        </form>
      )}
    </AuthShell>
  );
};

/** First sign-in: the name the clinic will see, and the agreements the law and stores require. */
export const Onboarding = ({ me }: { me: Me }) => {
  const i = useT();
  const { reload } = useSession();
  const [name, setName] = useState(me.user.name);
  const [agree, setAgree] = useState({ terms: false, privacy: false, health_data: false });
  const [updates, setUpdates] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = name.trim().length >= 2 && REQUIRED_CONSENTS.every((k) => agree[k]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      if (name.trim() !== me.user.name) await api.updateMe({ name: name.trim() });
      await api.consent([
        ...REQUIRED_CONSENTS.map((kind) => ({ kind, version: LEGAL_VERSION, granted: true })),
        { kind: 'whatsapp_updates', version: LEGAL_VERSION, granted: updates },
      ]);
      await reload();
    } catch (err) {
      setError(errorText(err instanceof ApiError ? err.code : 'network', i.lang));
    } finally {
      setBusy(false);
    }
  };

  const box = (key: keyof typeof agree, label: ReactNode) => (
    <label className="wl-check">
      <input type="checkbox" checked={agree[key]} onChange={(e) => setAgree({ ...agree, [key]: e.target.checked })} />
      <span>{label}</span>
    </label>
  );

  return (
    <AuthShell>
      <h1 className="wl-signin-title">{i.t('wl.welcome')}</h1>
      <form className="col" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className="field">
          <span style={{ color: 'var(--muted)' }}>{i.t('wl.fullName')}</span>
          <input className="input" autoComplete="name" dir="auto" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {box('terms', <>{i.t('wl.cTerms')} <a href="#terms">{i.t('wl.terms')}</a>.</>)}
        {box('privacy', <>{i.t('wl.cPrivacy')} <a href="#privacy">{i.t('wl.privacy')}</a>.</>)}
        {box('health_data', i.t('wl.cHealth'))}
        <label className="wl-check">
          <input type="checkbox" checked={updates} onChange={(e) => setUpdates(e.target.checked)} />
          <span>{i.t('wl.cWhatsapp')}</span>
        </label>
        <Err text={error} />
        <button className="btn btn-ink btn-lg btn-block" disabled={!ok || busy}>{busy ? i.t('wl.saving') : i.t('wl.continue')}</button>
      </form>
    </AuthShell>
  );
};
