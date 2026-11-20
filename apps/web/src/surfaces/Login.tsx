import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type Me } from '../lib/api';
import { errorText } from '../lib/hooks';
import { LEGAL_VERSION, REQUIRED_CONSENTS, useSession } from '../lib/session';
import { Ecg, Icon, Logo } from '../lib/ui';

/** Full-screen dark page used by sign-in, consent and other account screens. */
export const AuthShell = ({ children }: { children: ReactNode }) => (
  <div style={{ minHeight: '100vh', background: 'var(--ink)', color: '#fff', display: 'flex', justifyContent: 'center', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
    <div className="col" style={{ width: '100%', maxWidth: 420, padding: '36px 22px', gap: 18 }}>
      <Logo light />
      {children}
    </div>
  </div>
);

const Err = ({ text }: { text: string }) =>
  text ? <p role="alert" style={{ margin: 0, color: '#ffb4b4', fontSize: 13.5 }}>{text}</p> : null;

const lightInput = { background: 'rgba(255,255,255,0.08)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' } as const;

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
      <div className="display" style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.05 }}>
        Your turn,<br /><span style={{ color: 'var(--mint)' }}>on time.</span>
      </div>
      <Ecg opacity={0.6} />
      {step === 'phone' ? (
        <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <label className="field">
            <span style={{ color: 'rgba(255,255,255,0.8)' }}>Mobile number · رقم الموبايل</span>
            <input className="input num" style={lightInput} type="tel" inputMode="tel" autoComplete="tel" placeholder="010 0000 0000"
              value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
          </label>
          <Err text={error} />
          <button className="btn btn-mint btn-lg btn-block" disabled={busy || phone.replace(/\D/g, '').length < 8}>
            {busy ? 'Sending…' : 'Send me a code'} <Icon name="right" size={18} />
          </button>
          <p style={{ margin: 0, fontSize: 12.5, color: 'rgba(255,255,255,0.65)' }}>
            We’ll send a 6-digit code on WhatsApp (or SMS). By continuing you agree to the <a href="#terms" style={{ color: 'var(--mint)' }}>terms</a> and <a href="#privacy" style={{ color: 'var(--mint)' }}>privacy policy</a>.
          </p>
        </form>
      ) : (
        <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void verify(); }}>
          <p style={{ margin: 0, color: 'rgba(255,255,255,0.85)' }}>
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
            <button type="button" className="pill" style={{ alignSelf: 'flex-start', border: '1px dashed var(--mint)', background: 'transparent', color: 'var(--mint)' }}
              onClick={() => { setCode(devCode); void verify(devCode); }}>
              Development code: {devCode} (tap to use)
            </button>
          )}
          <Err text={error} />
          <button className="btn btn-mint btn-lg btn-block" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Sign in'}</button>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn btn-ghost-dark btn-sm" onClick={() => { setStep('phone'); setCode(''); setError(''); }}>Change number</button>
            <button type="button" className="btn btn-ghost-dark btn-sm" disabled={resendIn > 0 || busy} onClick={() => void send()}>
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
          <span style={{ color: 'rgba(255,255,255,0.8)' }}>Your full name · الاسم بالكامل</span>
          <input className="input" style={lightInput} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {box('terms', <>I agree to the <a href="#terms" style={{ color: 'var(--mint)' }}>terms of use</a>.</>)}
        {box('privacy', <>I have read the <a href="#privacy" style={{ color: 'var(--mint)' }}>privacy policy</a>.</>)}
        {box('health_data', <>I agree that dorak stores the health details I enter (allergies, conditions, visit reasons) and shares them only with the clinics I book.</>)}
        <label className="row" style={{ alignItems: 'flex-start', gap: 10, fontSize: 14 }}>
          <input type="checkbox" checked={updates} onChange={(e) => setUpdates(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1 }} />
          <span>Send my visit updates on WhatsApp too (optional).</span>
        </label>
        <Err text={error} />
        <button className="btn btn-mint btn-lg btn-block" disabled={!ok || busy}>{busy ? 'Saving…' : 'Continue'}</button>
      </form>
    </AuthShell>
  );
};
