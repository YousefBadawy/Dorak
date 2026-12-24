import { motion, useReducedMotion } from 'framer-motion';
import { SceneClinic, SceneVideo, SKY, type DayTime } from './DorakScenes';

/** Dorak · top of Home (design HomeTop.jsx): "See your doctor" and the video visit, each with its scene. */
const Arrow = () => (
  <svg viewBox="0 0 16 16" className="ht-arrow" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

export const SeeDoctorCard = ({ open, nextFree, room, doctor, onBook, t, time = 'night' }: {
  open: boolean; nextFree: string | null; /** Left out when the patient has not picked a doctor yet. */ room?: string; doctor?: string; onBook: () => void; time?: DayTime;
  t: { open: string; closed: string; title: string; nextFree: string; book: string; signOpen: string; signClosed: string };
}) => {
  const reduce = useReducedMotion();
  // the sign over the door has room for the number only ("Room 2" → "2")
  const short = room?.replace(/^\D+/, '') || room;
  return (
    <section className="ht-card">
      <div className="ht-doc-art" style={{ background: SKY[time].top }}>
        {/* the street sits low; the sky above it holds the text */}
        <div className="ht-doc-street"><SceneClinic open={open} room={short} openLabel={t.signOpen} closedLabel={t.signClosed} time={time} /></div>
        <div className="ht-doc-fade" style={{ background: `linear-gradient(to bottom, ${SKY[time].top}, transparent)` }} />
        <div className="ht-doc-text">
          <span className="ht-chip">
            <motion.span className="ht-dot" style={{ background: open ? '#34C759' : '#8E8E93' }} animate={open && !reduce ? { opacity: [1, 0.35, 1] } : undefined} transition={{ duration: 1.6, repeat: Infinity }} />
            {open ? t.open : t.closed}
          </span>
          <h2 className="ht-doc-title">{t.title}</h2>
          {nextFree && <div className="ht-doc-next">{t.nextFree} <b className="num">{nextFree}</b></div>}
        </div>
      </div>
      <div className="ht-doc-foot">
        {doctor && <span className="ht-doc-who" dir="auto">{doctor} · {room}</span>}
        <motion.button whileTap={{ scale: 0.96 }} className="ht-book" style={{ marginInlineStart: 'auto' }} disabled={!open} onClick={onBook}>{t.book} <Arrow /></motion.button>
      </div>
    </section>
  );
};

export const VideoCard = ({ onStart, t }: { onStart: () => void; t: { chip: string; title: string; sub: string; go: string } }) => (
  <section className="ht-card">
    <div className="ht-video-art">
      <SceneVideo />
      <span className="ht-chip ht-chip-top">
        <svg viewBox="0 0 16 16" className="ht-cam" aria-hidden="true"><rect x="1" y="4" width="10" height="8" rx="2" fill="currentColor" /><path d="M11 7l4-2v6l-4-2z" fill="currentColor" /></svg>{t.chip}
      </span>
    </div>
    <div className="ht-video-body">
      <h3 className="ht-video-title">{t.title}</h3>
      <p className="ht-video-sub">{t.sub}</p>
      <motion.button whileTap={{ scale: 0.97 }} className="ht-start" onClick={onStart}>{t.go} <Arrow /></motion.button>
    </div>
  </section>
);
