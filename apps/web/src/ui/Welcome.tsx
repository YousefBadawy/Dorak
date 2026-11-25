import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, ClipboardList, Stethoscope } from 'lucide-react';
import { useT, type Lang } from '../lib/i18n';

/**
 * First run (from design Welcome.jsx): splash ("Dr." becomes "Dorak"), welcome, and 3-step onboarding.
 * One idea throughout, no photos: the blue dot is YOU, moving through the line.
 */
const SPRING = { type: 'spring', stiffness: 380, damping: 32 } as const;
const SOFT = { type: 'spring', stiffness: 200, damping: 26 } as const;
const BLUE = '#0A84FF', GREEN = '#34C759';

/** Runs `fn` every `ms` unless the person asked for less motion. */
const useEvery = (ms: number, fn: () => void, deps: unknown[] = []) => {
  const still = useReducedMotion();
  useEffect(() => {
    if (still) return;
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still, ms, ...deps]);
};

// ---------------------------------------------------------------- the wordmark, with the "Dr." → "Dorak" move

/** The Dorak wordmark. `play` runs the move: the period of "Dr." slides between D and r and grows into the o. */
export const Wordmark = ({ play = true, size = 64, dark = false }: { play?: boolean; size?: number; dark?: boolean }) => {
  const still = useReducedMotion();
  const [stage, setStage] = useState(play && !still ? 0 : 2); // 0 "Dr."  1 dot moves in  2 "Dorak"
  useEffect(() => {
    if (!play || still) return;
    const a = setTimeout(() => setStage(1), 700), b = setTimeout(() => setStage(2), 1250);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [play, still]);
  const dot = size * 0.5;
  return (
    <span className="wl-mark" style={{ fontSize: size, color: dark ? '#fff' : '#000' }} role="img" aria-label="Dorak" dir="ltr">
      <span aria-hidden="true">D</span>
      <motion.span layout transition={SOFT} className="wl-mark-dotwrap" style={{ order: stage === 0 ? 2 : 1 }} aria-hidden="true">
        <motion.span layout transition={SOFT} className="wl-mark-dot"
          initial={false}
          animate={{ width: stage === 0 ? size * 0.14 : dot, height: stage === 0 ? size * 0.14 : dot, marginLeft: stage === 0 ? size * 0.02 : size * 0.04, marginRight: size * 0.04 }} />
      </motion.span>
      <motion.span layout transition={SOFT} style={{ order: stage === 0 ? 1 : 2 }} aria-hidden="true">r</motion.span>
      <motion.span style={{ order: 3 }} initial={false} animate={{ opacity: stage === 2 ? 1 : 0, x: stage === 2 ? 0 : -size * 0.2 }} transition={SOFT} aria-hidden="true">ak</motion.span>
    </span>
  );
};

// ---------------------------------------------------------------- the live line: dots step forward, yours is blue

const LiveLine = ({ dark = true, count = 9, you = 3 }: { dark?: boolean; count?: number; you?: number }) => {
  const i = useT();
  const [ids, setIds] = useState(() => Array.from({ length: count }, (_, n) => n));
  const [n, setN] = useState(count);
  useEvery(2400, () => { setIds((a) => [...a.slice(1), n]); setN((x) => x + 1); }, [n]);
  const back = i.dir === 'rtl' ? 20 : -20;
  return (
    <div className="wl-line" aria-hidden="true">
      <span className={`wl-line-doc${dark ? '' : ' light'}`}><Stethoscope size={20} /></span>
      <div className="wl-line-dots">
        <AnimatePresence initial={false} mode="popLayout">
          {ids.map((id, k) => (
            <motion.span key={id} layout initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.2, opacity: 0, x: back }} transition={SPRING}
              className="wl-line-dot"
              style={{ width: k === you ? 18 : 12, height: k === you ? 18 : 12, background: k === you ? BLUE : dark ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.12)' }}>
              {k === you && <motion.span className="wl-ring" animate={{ scale: [1, 2], opacity: [0.7, 0] }} transition={{ duration: 1.6, repeat: Infinity }} />}
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- onboarding pictures (drawn, animated, no photos)

const PickPicture = () => {
  const i = useT();
  const [on, setOn] = useState(true);
  useEvery(1800, () => setOn((v) => !v));
  const rows = [['7–8', i.t('wl.full')], ['8–9', i.t('wl.left', { n: 2 })], ['9–10', i.t('wl.left', { n: 5 })]] as const;
  return (
    <div className="wl-pic">
      <div className="wl-pick">
        {rows.map(([r, note], k) => (
          <div key={r} className={`wl-pick-row${k === 1 && on ? ' on' : ''}`}>
            <span className="wl-tnum" dir="ltr">{r} {i.t('wl.pm')}</span>
            <span className={`wl-pick-note${k === 0 ? ' full' : ''}`}>{note}</span>
          </div>
        ))}
      </div>
      <motion.span className="wl-pick-dot" initial={false} animate={{ top: on ? 94 : -40, opacity: on ? 1 : 0, scale: on ? 1 : 0.6 }} transition={SPRING} />
    </div>
  );
};

const HomePicture = () => {
  const i = useT();
  const [m, setM] = useState(12);
  const still = useReducedMotion();
  useEvery(900, () => setM((v) => (v <= 1 ? 12 : v - 1)));
  return (
    <div className="wl-pic wl-home">
      <svg viewBox="0 0 320 260" aria-hidden="true" className="q-flip">
        <path d="M30 150 L95 95 L160 150 V230 H30 Z" fill="#fff" stroke="#000" strokeWidth="3" strokeLinejoin="round" />
        <rect x="80" y="180" width="30" height="50" rx="4" fill="#F2F2F7" />
        <motion.path d="M160 200 C210 200 220 120 270 120" fill="none" stroke="#000" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 10"
          animate={still ? undefined : { strokeDashoffset: [0, -24] }} transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }} />
        <rect x="255" y="70" width="40" height="50" rx="6" fill="#000" />
        <path d="M275 86 V104 M266 95 H284" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="95" cy="150" r="10" fill={BLUE} />
      </svg>
      <div className="wl-home-card">
        <div className="wl-home-k">{i.t('wl.leaveIn')}</div>
        <div className="wl-home-v">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={m} className="wl-inline" initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }} transition={SPRING}>{m}</motion.span>
          </AnimatePresence> {i.t('wl.min')}
        </div>
      </div>
    </div>
  );
};

const DoorPicture = () => {
  const i = useT();
  const [k, setK] = useState(0);
  useEvery(1100, () => setK((v) => (v + 1) % 5));
  const ahead = Math.max(0, 3 - k);
  const arrived = k >= 3;
  const back = i.dir === 'rtl' ? 20 : -20;
  return (
    <div className="wl-pic wl-door">
      <motion.span initial={false} animate={{ backgroundColor: arrived ? GREEN : '#000' }} transition={{ duration: 0.3 }} className="wl-door-room">
        <AnimatePresence mode="wait">
          {arrived
            ? <motion.span key="c" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={SPRING}><Check size={36} strokeWidth={3} /></motion.span>
            : <motion.span key="r" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="wl-door-label">4B</motion.span>}
        </AnimatePresence>
      </motion.span>
      <div className="wl-door-line">
        <AnimatePresence initial={false} mode="popLayout">
          {Array.from({ length: ahead }, (_, n) => k * 10 + n).map((id) => (
            <motion.span key={id} layout exit={{ scale: 0, opacity: 0, x: back }} transition={SPRING} className="wl-door-dot" />
          ))}
          {!arrived && <motion.span key="you" layout transition={SPRING} className="wl-door-you" />}
        </AnimatePresence>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- screens

/** The launch splash: white, the wordmark moves from "Dr." to "Dorak", then `onDone`. Tap to skip. */
export const LaunchSplash = ({ onDone }: { onDone: () => void }) => {
  const still = useReducedMotion();
  useEffect(() => { const t = setTimeout(onDone, still ? 500 : 2100); return () => clearTimeout(t); }, [onDone, still]);
  return (
    <motion.div className="wl-splash" onClick={onDone} initial={false} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} aria-hidden="true">
      <Wordmark size={72} />
    </motion.div>
  );
};

const LANGS: Lang[] = ['en', 'ar', 'fr'];

const LangPills = () => {
  const i = useT();
  return (
    <div className="wl-langs" role="group" aria-label={i.t('wl.language')}>
      {LANGS.map((l) => (
        <button key={l} onClick={() => i.setLang(l)} aria-pressed={i.lang === l} lang={l}>
          {i.lang === l && <motion.span layoutId="wl-lang" transition={SPRING} className="wl-lang-on" />}
          <span className="wl-lang-text">{l === 'ar' ? 'ع' : l}</span>
        </button>
      ))}
    </div>
  );
};

const BigChoice = ({ title, sub, light, onClick, icon }: { title: string; sub: string; light?: boolean; onClick: () => void; icon?: ReactNode }) => (
  <motion.button whileTap={{ scale: 0.97 }} transition={SPRING} onClick={onClick} className={`wl-choice${light ? ' light' : ''}`}>
    {icon && <span className="wl-choice-ico">{icon}</span>}
    <span className="wl-choice-text"><b>{title}</b><small>{sub}</small></span>
    <ArrowRight size={20} className="q-flip" aria-hidden="true" />
  </motion.button>
);

/** "Your turn, without the wait." Who's signing in: a patient, or someone who works at a clinic. */
export const WelcomeScreen = ({ onPatient, onStaff }: { onPatient: () => void; onStaff: () => void }) => {
  const i = useT();
  return (
    <motion.div className="wl-welcome" dir={i.dir} lang={i.lang} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="wl-top">
        <Wordmark play={false} size={26} dark />
        <LangPills />
      </div>
      <motion.h1 initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SOFT, delay: 0.1 }} className="wl-hero">
        {i.t('wl.hero1')}<br /><span className="wl-dim">{i.t('wl.hero2')}</span>
      </motion.h1>
      {i.lang !== 'ar' && (
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="wl-ar" lang="ar" dir="rtl">دورك… من غير طابور</motion.p>
      )}
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }} className="wl-linebox">
        <LiveLine />
        <div className="wl-cap">{i.t('wl.lineCap')}</div>
      </motion.div>
      <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SOFT, delay: 0.55 }} className="wl-actions">
        <BigChoice light title={i.t('wl.patient')} sub={i.t('wl.patientSub')} onClick={onPatient} />
        <BigChoice title={i.t('wl.staff')} sub={i.t('wl.staffSub')} onClick={onStaff} />
        <p className="wl-legal">{i.t('wl.agree1')} <a href="#terms">{i.t('wl.terms')}</a> {i.t('wl.and')} <a href="#privacy">{i.t('wl.privacy')}</a>.</p>
      </motion.div>
    </motion.div>
  );
};

/** Three steps for a first-time patient. Skip and Get started both go on to sign-in. */
export const OnboardScreen = ({ onDone }: { onDone: () => void }) => {
  const i = useT();
  const [slide, setSlide] = useState(0);
  const slides = [
    { title: <>{i.t('wl.s1a')}<br />{i.t('wl.s1b')}</>, body: i.t('wl.s1'), pic: <PickPicture /> },
    { title: <>{i.t('wl.s2a')}<br />{i.t('wl.s2b')}</>, body: i.t('wl.s2'), pic: <HomePicture /> },
    { title: <>{i.t('wl.s3a')}<br />{i.t('wl.s3b')}</>, body: i.t('wl.s3'), pic: <DoorPicture /> },
  ];
  const s = slides[slide] ?? slides[0]!;
  const enter = i.dir === 'rtl' ? -40 : 40;
  return (
    <motion.div className="wl-onb" dir={i.dir} lang={i.lang} initial={{ x: i.dir === 'rtl' ? '-100%' : '100%' }} animate={{ x: 0 }} exit={{ opacity: 0 }} transition={SOFT}>
      <div className="wl-top">
        <Wordmark play={false} size={22} />
        <button onClick={onDone} className="wl-skip">{i.t('wl.skip')}</button>
      </div>
      <div className="wl-steps" role="img" aria-label={i.t('wl.step', { n: slide + 1 })}>
        {slides.map((_, k) => <motion.span key={k} initial={false} animate={{ width: k === slide ? 28 : 8, opacity: k === slide ? 1 : 0.2 }} transition={SPRING} />)}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={slide} initial={{ x: enter, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -enter, opacity: 0 }} transition={SOFT} className="wl-slide">
          <div className="wl-slide-pic">{s.pic}</div>
          <h1 className="wl-slide-title">{s.title}</h1>
          <p className="wl-slide-body">{s.body}</p>
        </motion.div>
      </AnimatePresence>
      <motion.button whileTap={{ scale: 0.97 }} transition={SPRING} onClick={() => (slide < 2 ? setSlide(slide + 1) : onDone())} className="wl-next">
        {slide < 2 ? i.t('wl.next') : i.t('wl.start')}<ArrowRight size={20} className="q-flip" aria-hidden="true" />
      </motion.button>
    </motion.div>
  );
};

/** "I work at a clinic": doctor or secretary, then the same phone sign-in. */
export const StaffScreen = ({ onPick, onBack }: { onPick: (role: 'doctor' | 'desk') => void; onBack: () => void }) => {
  const i = useT();
  return (
    <motion.div className="wl-welcome" dir={i.dir} lang={i.lang} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="wl-top">
        <Wordmark play={false} size={26} dark />
        <LangPills />
      </div>
      <button className="wl-back wl-back-row" onClick={onBack}><ArrowRight size={18} className="wl-back-ico" aria-hidden="true" />{i.t('wl.back')}</button>
      <h1 className="wl-hero wl-hero-sm">{i.t('wl.roleQ')}</h1>
      <div className="wl-actions">
        <BigChoice light icon={<Stethoscope size={20} />} title={i.t('wl.doctor')} sub={i.t('wl.doctorSub')} onClick={() => onPick('doctor')} />
        <BigChoice icon={<ClipboardList size={20} />} title={i.t('wl.desk')} sub={i.t('wl.deskSub')} onClick={() => onPick('desk')} />
        <p className="wl-legal">{i.t('wl.staffHint')}</p>
      </div>
    </motion.div>
  );
};
