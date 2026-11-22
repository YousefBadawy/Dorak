import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type Me } from '../lib/api';
import { errorText } from '../lib/hooks';
import { LEGAL_VERSION, REQUIRED_CONSENTS, useSession } from '../lib/session';
import { Icon, Logo } from '../lib/ui';
import { SilkWave } from '../lib/ui';
import { DnaHelix } from '../lib/viz';

/** Full-screen light page used by sign-in, consent and other account screens. */
export const AuthShell = ({ children }: { children: ReactNode }) => (
  <div className="dk lt ap" style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', paddingTop: 'var(--sat)', paddingBottom: 'var(--sab)' }}>
    <div className="col" style={{ width: '100%', maxWidth: 420, padding: '36px 22px', gap: 18, position: 'relative', overflow: 'hidden' }}>
      <Logo />
      {children}
    </div>
  </div>
);

const Err = ({ text }: { text: string }) =>
  text ? <p role="alert" style={{ margin: 0, color: '#ffb4b4', fontSize: 13.5 }}>{text}</p> : null;

const lightInput = {} as const;

/** Phone number, then the 6-digit code. Creates the account on first sign-in. */
export const Login = () => {
  const { reload } = useSession();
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
      setError(errorText(err instanceof ApiError ? err.code : 'network'));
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
      await reload();
    } catch (err) {
      setError(errorText(err instanceof ApiError ? err.code : 'network'));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <DnaHelix className="login-dna" height={340} />
      <h1 className="login-hero">
        <span className="soft">Book once.</span>
        <span>Wait at home,</span>
        <span>not in line.</span>
      </h1>
      <SilkWave className="login-silk" />
      <p className="login-lede">
        Book your doctor, watch your turn live, and keep your medicines and readings in one place.
        <span dir="rtl" lang="ar">احجز، وتابع دورك من البيت.</span>
      </p>
      {step === 'phone' ? (
        <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <label className="field">
            <span style={{ color: 'var(--muted)' }}>Mobile number · رقم الموبايل</span>
            <input className="input num" style={lightInput} type="tel" inputMode="tel" autoComplete="tel" placeholder="010 0000 0000"
              value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
          </label>
          <Err text={error} />
          <div className="cta-pair">
            <button className="btn btn-ink btn-lg grow" disabled={busy || phone.replace(/\D/g, '').length < 8}>
              {busy ? 'Sending…' : 'Send me a code'}
            </button>
            <button className="cta-arrow" aria-label="Send me a code" tabIndex={-1} disabled={busy || phone.replace(/\D/g, '').length < 8}><Icon name="arrowUpRight" size={20} weight="bold" /></button>
          </div>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
            We’ll send a 6-digit code on WhatsApp (or SMS). By continuing you agree to the <a href="#terms" style={{ color: 'var(--mint-ink)' }}>terms</a> and <a href="#privacy" style={{ color: 'var(--mint-ink)' }}>privacy policy</a>.
          </p>
        </form>
      ) : (
        <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void verify(); }}>
          <p style={{ margin: 0, color: 'var(--muted)' }}>
            Enter the code we sent {channel === 'sms' ? 'by SMS' : channel === 'whatsapp' ? 'on WhatsApp' : ''} to <span className="num">{normalized}</span>.
          </p>
          <input ref={codeRef} className="input num" style={{ ...lightInput, fontSize: 28, letterSpacing: '0.4em', textAlign: 'center' }}
            inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label="6-digit code"
            value={code} onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(v);
              if (v.length === 6) void verify(v);
            }} />
          {devCode && (
            <button type="button" className="pill" style={{ alignSelf: 'flex-start', border: '1px dashed var(--mint)', background: 'transparent', color: 'var(--mint-ink)' }}
              onClick={() => { setCode(devCode); void verify(devCode); }}>
              Development code: {devCode} (tap to use)
            </button>
          )}
          <Err text={error} />
          <button className="btn btn-ink btn-lg btn-block" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Sign in'}</button>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setStep('phone'); setCode(''); setError(''); }}>Change number</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={resendIn > 0 || busy} onClick={() => void send()}>
              {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  );
};

/** First sign-in: the name the clinic will see, and the agreements the law and stores require. */
export const Onboarding = ({ me }: { me: Me }) => {
  const { reload } = useSession();
  const [name, setName] = useState(me.user.name);
  const [agree, setAgree] = useState({ terms: false, privacy: false, health_data: false });
  const [updates, setUpdates] = useState(true);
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
      setError(errorText(err instanceof ApiError ? err.code : 'network'));
    } finally {
      setBusy(false);
    }
  };

  const box = (key: keyof typeof agree, label: ReactNode) => (
    <label className="row" style={{ alignItems: 'flex-start', gap: 10, fontSize: 14 }}>
      <input type="checkbox" checked={agree[key]} onChange={(e) => setAgree({ ...agree, [key]: e.target.checked })} style={{ width: 20, height: 20, marginTop: 1 }} />
      <span>{label}</span>
    </label>
  );

  return (
    <AuthShell>
      <div className="display" style={{ fontSize: 26, fontWeight: 800 }}>Welcome to dorak</div>
      <form className="col" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className="field">
          <span style={{ color: 'var(--muted)' }}>Your full name · الاسم بالكامل</span>
          <input className="input" style={lightInput} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {box('terms', <>I agree to the <a href="#terms" style={{ color: 'var(--mint-ink)' }}>terms of use</a>.</>)}
        {box('privacy', <>I have read the <a href="#privacy" style={{ color: 'var(--mint-ink)' }}>privacy policy</a>.</>)}
        {box('health_data', <>I agree that dorak stores the health details I enter (allergies, conditions, visit reasons) and shares them only with the clinics I book.</>)}
        <label className="row" style={{ alignItems: 'flex-start', gap: 10, fontSize: 14 }}>
          <input type="checkbox" checked={updates} onChange={(e) => setUpdates(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1 }} />
          <span>Send my visit updates on WhatsApp too (optional).</span>
        </label>
        <Err text={error} />
        <button className="btn btn-ink btn-lg btn-block" disabled={!ok || busy}>{busy ? 'Saving…' : 'Continue'}</button>
      </form>
    </AuthShell>
  );
};
