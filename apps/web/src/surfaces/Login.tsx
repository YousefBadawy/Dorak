import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { api, ApiError, type Me } from '../lib/api';
import { errorText } from '../lib/hooks';
import { LEGAL_VERSION, REQUIRED_CONSENTS, useSession } from '../lib/session';
import { Icon, Logo, Render } from '../lib/ui';

const INTRO_KEY = 'dorak-intro-seen';
/** Who is signing in: decides the welcome steps and which app opens first. The account's real roles still decide access. */
export const ROLE_KEY = 'dorak-role-pick';
type RolePick = 'patient' | 'doctor' | 'desk';
const readRole = (): RolePick | null => {
  try { const v = localStorage.getItem(ROLE_KEY); return v === 'patient' || v === 'doctor' || v === 'desk' ? v : null; } catch { return null; }
};
const ROLE_NAME: Record<RolePick, string> = { patient: 'Patient', doctor: 'Doctor', desk: 'Secretary' };

const RoleCard = ({ img, title, sub, onPick }: { img: string; title: string; sub: string; onPick: () => void }) => (
  <button className="role-card tap" onClick={onPick}>
    <img src={img} alt="" />
    <span className="role-card-body"><b>{title}</b><small>{sub}</small></span>
    <span className="role-card-go" aria-hidden="true"><Icon name="right" size={18} /></span>
  </button>
);
const introSeen = () => { try { return localStorage.getItem(INTRO_KEY) === '1'; } catch { return false; } };

/** Full-screen light page used by sign-in, consent and other account screens. */
export const AuthShell = ({ children, logo = true, className = '' }: { children: ReactNode; logo?: boolean; className?: string }) => (
  <div className={`dk lt ap fx bk ${className}`} style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', paddingTop: 'var(--sat)', paddingBottom: 'var(--sab)' }}>
    <div className="col" style={{ width: '100%', maxWidth: 420, minHeight: '100vh', padding: '36px 22px', gap: 18, position: 'relative', overflow: 'hidden' }}>
      {logo && <Logo />}
      {children}
    </div>
  </div>
);

/* ---------------------------------------------------------------- opening animation
   "Dr." in the middle of the screen, the dot drops, "o" and "ak" slide in to spell Dorak,
   then the word glides into the sign-in wordmark. Plays once per app launch; tap to skip. */
let splashPlayed = false;
const reduceMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
type SplashPhase = 'in' | 'grow' | 'fly' | 'done';

const useSplash = () => {
  const [phase, setPhase] = useState<SplashPhase>(() => (splashPlayed || reduceMotion() ? 'done' : 'in'));
  useEffect(() => {
    if (phase === 'done') return;
    splashPlayed = true;
    const t = [setTimeout(() => setPhase('grow'), 1300), setTimeout(() => setPhase('fly'), 3900), setTimeout(() => setPhase('done'), 4750)];
    return () => t.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return [phase, setPhase] as const;
};

/**
 * The word is laid out once as "Dorak". "Dr." is the same layout with "o" and "ak" hidden and "r" slid left
 * over the gap; growing only moves and fades those pieces (transform and opacity), so it stays smooth.
 */
const Splash = ({ phase, onSkip }: { phase: SplashPhase; onSkip: () => void }) => {
  const logo = useRef<HTMLSpanElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  const [fly, setFly] = useState<string | undefined>();
  const [m, setM] = useState<{ o: number; shift: number } | null>(null);
  useLayoutEffect(() => {
    const el = word.current;
    if (!el) return;
    const w = (sel: string) => (el.querySelector(sel) as HTMLElement).offsetWidth; // layout width, not the scaled one
    const o = w('.l-o'), ak = w('.l-ak'), dot = w('.l-dot');
    setM({ o, shift: (o + ak - dot) / 2 });
  }, []);
  useEffect(() => {
    if (phase !== 'fly' || !logo.current) return;
    const target = document.querySelector('.bk-wordmark .drk-logo');
    if (!target) return; // first launch: the welcome steps sit underneath, just fade
    const a = logo.current.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    setFly(`translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.height / a.height})`);
  }, [phase]);
  if (phase === 'done') return null;
  const vars = m ? ({ '--o': `${m.o}px`, '--shift': `${m.shift}px` } as CSSProperties) : { visibility: 'hidden' as const };
  return (
    <div className={`splash splash-${phase}`} onClick={onSkip} aria-hidden="true">
      <div className="splash-stack">
        <span ref={logo} className={`drk-logo splash-logo ${fly ? 'flying' : ''}`} style={fly ? { transform: fly } : undefined}>
          <span ref={word} className="sw" style={vars}>
            <span className="drk-dr l-d">D</span><span className="drk-ak l-o">o</span><span className="drk-dr l-r">r<span className="l-dot">.</span></span><span className="drk-ak l-ak">ak</span>
          </span>
        </span>
        <span className="splash-media">
          <video src="/video/intro-eye.mp4" autoPlay muted loop playsInline preload="auto" />
        </span>
      </div>
    </div>
  );
};

/** A big headline whose lines slide up one after another. Each item is one line. */
const Lines = ({ lines, className = 'bk-giant', style }: { lines: ReactNode[]; className?: string; style?: CSSProperties }) => (
  <h1 className={className} style={style}>
    {lines.map((l, n) => <span key={n} className="ln"><span style={{ animationDelay: `${150 + n * 120}ms` }}>{l}</span></span>)}
  </h1>
);
const Accent = ({ children }: { children: ReactNode }) => <em className="bk-serif">{children}</em>;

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
  const [intro, setIntro] = useState(introSeen() ? 2 : 0);
  const [role, setRoleState] = useState<RolePick | null>(readRole);
  const [clinicStep, setClinicStep] = useState(false);
  const setRole = (r: RolePick | null) => {
    try {
      if (r) localStorage.setItem(ROLE_KEY, r); else localStorage.removeItem(ROLE_KEY);
      // a fresh pick beats the app that was open last time
      localStorage.removeItem('dorak-mode');
    } catch { /* private mode */ }
    setRoleState(r);
    setClinicStep(false);
  };
  const codeRef = useRef<HTMLInputElement>(null);
  const [splash, setSplash] = useSplash();
  const splashCls = splash === 'done' ? '' : splash === 'fly' ? 'sp-hold-mark' : 'splashing sp-hold-mark';
  const skipSplash = () => setSplash('done');
  useEffect(() => {
    if (intro >= 2 || role !== 'patient' || splash !== 'done' || reduceMotion()) return;
    const t = setTimeout(() => {
      const n = intro + 1;
      setIntro(n);
      if (n >= 2) { try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* private mode */ } }
    }, 6000);
    return () => clearTimeout(t);
  }, [intro, splash, role]);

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

  if (!role) {
    return (
      <AuthShell logo={false} className={splashCls}>
        <Splash phase={splash} onSkip={skipSplash} />
        <div className="bk-wordmark"><Logo size={26} /></div>
        {!clinicStep ? (
          <>
            <Lines className="bk-giant role-title" lines={['Who’s', <Accent>signing in?</Accent>]} />
            <div className="role-list">
              <RoleCard img="/photos/role-patient.jpg" title="I’m a patient" sub="Book a visit and wait at home" onPick={() => setRole('patient')} />
              <RoleCard img="/photos/role-clinic.jpg" title="I work at a clinic" sub="Doctor or secretary" onPick={() => setClinicStep(true)} />
            </div>
          </>
        ) : (
          <>
            <button className="btn btn-ghost btn-sm role-back" onClick={() => setClinicStep(false)}><Icon name="back" size={16} />Back</button>
            <Lines className="bk-giant role-title" lines={['Your', <Accent>role?</Accent>]} />
            <div className="role-list">
              <RoleCard img="/photos/role-doctor.jpg" title="Doctor" sub="See your evening and call the next patient" onPick={() => setRole('doctor')} />
              <RoleCard img="/photos/role-desk.jpg" title="Secretary" sub="Run the desk, WhatsApp and check-ins" onPick={() => setRole('desk')} />
            </div>
          </>
        )}
      </AuthShell>
    );
  }

  if (intro < 2 && role === 'patient') {
    const next = () => { const n = intro + 1; setIntro(n); if (n >= 2) { try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* private mode */ } } };
    const skip = () => { setIntro(2); try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* private mode */ } };
    return (
      <AuthShell logo={false} className={splashCls}>
        <Splash phase={splash} onSkip={skipSplash} />
        <div className="bk-onb">
          <div className="row" style={{ justifyContent: 'space-between', position: 'relative', zIndex: 2 }}>
            <span className="bk-kicker num">0{intro + 1} / 03</span>
            <button className="bk-skip" onClick={skip}>Skip</button>
          </div>
          {intro === 1 && <Render name="hourglass" className="onb-hourglass" />}
          <div className="bk-onb-body" key={intro}>
            {intro === 0 ? (
              <Lines lines={['Your', 'turn.', <Accent>Not the</Accent>, <Accent>waiting</Accent>, <Accent>room.</Accent>]} />
            ) : (
              <>
                <Lines style={{ fontSize: 'clamp(44px, 13vw, 54px)' }} lines={['Wait', <>at <Accent>home.</Accent></>]} />
                <p className="bk-lede">We message you on WhatsApp 30 minutes before your turn. Leave when we say.</p>
              </>
            )}
          </div>
          <div className="row bk-onb-foot">
            <div className="bk-dots" aria-hidden="true">{[0, 1, 2].map((n) => <i key={`${n}-${intro}`} className={n === intro ? 'on' : n < intro ? 'done' : ''} />)}</div>
            <button className="bk-roundgo" onClick={next} aria-label="Next"><Icon name="right" size={22} weight="bold" /></button>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell logo={false} className={splashCls}>
      <Splash phase={splash} onSkip={skipSplash} />
      <div className="row bk-wordmark-row">
        <div className="bk-wordmark"><Logo size={26} /></div>
        <button className="role-chip" onClick={() => setRole(null)}>{ROLE_NAME[role]} · Change</button>
      </div>
      <Lines className="bk-giant bk-signin-title" lines={['Skip', 'the', <Accent>line.</Accent>]} />
      {role !== 'patient' && <p className="role-hint">Use the mobile number your clinic registered for you.</p>}
      {step === 'phone' ? (
        <form className="col" style={{ gap: 12, position: 'relative', zIndex: 2 }} onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <label className="bk-phonefield">
            <span className="cc" aria-hidden="true">🇪🇬 +20</span>
            <input className="num" type="tel" inputMode="tel" autoComplete="tel" placeholder="010 0000 0000" aria-label="Mobile number · رقم الموبايل"
              value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
          </label>
          <Err text={error} />
          <button className="btn btn-ink btn-lg btn-block bk-ink-btn" disabled={busy || phone.replace(/\D/g, '').length < 8}>
            {busy ? 'Sending…' : 'Send my code on WhatsApp'}
          </button>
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
      <div className="display" style={{ fontSize: 26, fontWeight: 800 }}>Welcome to Dorak</div>
      <form className="col" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className="field">
          <span style={{ color: 'var(--muted)' }}>Your full name · الاسم بالكامل</span>
          <input className="input" style={lightInput} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {box('terms', <>I agree to the <a href="#terms" style={{ color: 'var(--mint-ink)' }}>terms of use</a>.</>)}
        {box('privacy', <>I have read the <a href="#privacy" style={{ color: 'var(--mint-ink)' }}>privacy policy</a>.</>)}
        {box('health_data', <>I agree that Dorak stores the health details I enter (allergies, conditions, visit reasons) and shares them only with the clinics I book.</>)}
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
