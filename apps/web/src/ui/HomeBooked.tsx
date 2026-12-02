import type { ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { SlideToCheckIn } from './MyTurnDrag';
import { tap } from '../lib/feel';
import { useT } from '../lib/i18n';

/* Dorak · Home when you have a visit (design HomeBooked.jsx; its Tailwind classes are the vc-* rules in styles.css).
   One live card, like a trip in progress. It always answers one question: what do I do now?
   stage: 'away' (at home) · 'arrived' (near the clinic) · 'waiting' (told the desk / checked in) · 'now' (your turn) · 'inside'
   The line under the title is the queue: D is the doctor, the grey dots are the people ahead, the blue dot is you.
   When someone goes in, their dot slides into the D and the line moves up. Every value comes from the live evening. */

export type VisitStage = 'away' | 'arrived' | 'waiting' | 'now' | 'inside';
const SANS = { fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, "Noto Sans Arabic", system-ui, sans-serif' };
const BLUE = '#0A84FF', GREEN = '#34C759';

const Num = ({ v }: { v: number }) => (
  <span className="vc-num">
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={v} initial={{ y: '60%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-60%', opacity: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 38 }}>{v}</motion.span>
    </AnimatePresence>
  </span>
);
/** A translated sentence with an animated number where `{n}` is. */
const withNum = (text: string, n: number): ReactNode => {
  const [a = '', b = ''] = text.split('§');
  return <>{a}<Num v={n} />{b}</>;
};

/** `line`: the numbers of the people ahead, front first (only the nearest few are drawn). */
function Line({ line, you, stage }: { line: number[]; you: number; stage: VisitStage }) {
  const inside = stage === 'inside';
  return (
    <div className="vc-line" dir="ltr" aria-hidden="true">
      <span className="vc-d">D</span>
      <AnimatePresence initial={false} mode="popLayout">
        {line.slice(-5).map((t) => (
          <motion.span key={t} layout initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ x: -26, scale: 0.3, opacity: 0, transition: { duration: 0.45, ease: [0.5, 0, 0.75, 0] } }}
            transition={{ type: 'spring', stiffness: 300, damping: 26 }} className="vc-dot" />
        ))}
        {!inside && (
          <motion.span key="you" layout transition={{ type: 'spring', stiffness: 300, damping: 24 }} className="vc-you" style={{ background: stage === 'now' ? '#fff' : BLUE, color: stage === 'now' ? BLUE : '#fff' }}>
            {stage === 'now' && <motion.span className="vc-you-ring" animate={{ scale: [1, 1.8], opacity: [0.8, 0] }} transition={{ duration: 1.3, repeat: Infinity }} />}
            {String(you).padStart(2, '0')}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

export function VisitCard({ stage, when, mins, ahead, line, you, leaveIn, drive, seenAt, inFor = 0, doctor, room, claimed = false, canPush = true, slot, onCheckIn, onLate, onDirections, onGoIn }: {
  stage: VisitStage; when: string; mins: number; ahead: number; line: number[]; you: number; leaveIn: number; drive: number; seenAt: string; inFor?: number;
  doctor: string; room: string; claimed?: boolean; canPush?: boolean;
  /** The booked time range, while it hasn't started: shown instead of any wait or leave-home time. */
  slot?: string;
  onCheckIn?: () => void; onLate?: () => void; onDirections?: () => void; onGoIn?: () => void;
}) {
  const i = useT();
  const now = stage === 'now', inside = stage === 'inside';
  const big = inside ? { n: inFor, label: i.t('vc.withFor') } : { n: mins, label: i.t('vc.turnIn') };
  return (
    <motion.section layout initial={false} animate={{ backgroundColor: now ? BLUE : '#000000' }} transition={{ duration: 0.5 }} className="vc" style={SANS} aria-live="polite">
      <div className="vc-top">
        <span className="vc-who">
          <span className="vc-pulse"><motion.span style={{ background: inside ? GREEN : now ? '#fff' : BLUE }} animate={{ scale: [1, 2.6], opacity: [0.7, 0] }} transition={{ duration: 1.5, repeat: Infinity }} /><span style={{ background: inside ? GREEN : now ? '#fff' : BLUE }} /></span>
          <span className="ellipsis" dir="auto">{doctor} · {room}</span>
        </span>
        <span className="vc-when">{when}</span>
      </div>

      <div className="vc-head">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={now ? 'now' : 'n'} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.22 }}>
            {now ? (
              <div className="vc-now">{i.t('vc.yourTurn').split('\n').map((l, k) => <span key={k} style={{ display: 'block' }}>{l}</span>)}</div>
            ) : slot && !inside ? (<>
              <div className="vc-k">{i.t('vc.slot')}</div>
              <div className="vc-slot" dir="ltr">{slot}</div>
            </>) : (<>
              <div className="vc-k">{big.label}</div>
              <div className="vc-big"><span className="vc-big-n"><Num v={big.n} /></span><span className="vc-big-u">{i.t('vc.min')}</span></div>
            </>)}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="vc-mid">
        <Line line={now || inside ? [] : line} you={you} stage={stage} />
        <span className="vc-side">{inside ? i.t('vc.takeTime') : now ? i.t('vc.goIn') : ahead ? withNum(i.t('vc.ahead', { n: '§' }), ahead) : i.t('vc.next')}</span>
      </div>

      <div className="vc-rule" />

      {/* what to do now */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={`${stage}${claimed}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
          {stage === 'away' && (
            <div className="vc-row">
              <div style={{ minWidth: 0 }}>
                {slot ? <div className="vc-title">{i.t('q.tellLeave')}</div> : (<>
                  <div className="vc-title">{leaveIn > 0 ? withNum(i.t('vc.leaveIn', { n: '§' }), leaveIn) : i.t('vc.leaveNow')}</div>
                  <div className="vc-sub">{i.t('vc.driveSeen', { n: drive, t: seenAt })}</div>
                </>)}
              </div>
              <motion.button whileTap={{ scale: 0.95 }} onClick={() => { tap(); onDirections?.(); }} className="vc-btn">{i.t('vc.directions')}</motion.button>
            </div>
          )}
          {stage === 'arrived' && (<>
            <div className="vc-say">{i.t('vc.atClinic')}</div>
            <SlideToCheckIn dark hint={i.t('q.slide')} doneLabel={i.t('q.claimed')} onDone={onCheckIn} />
          </>)}
          {stage === 'waiting' && (
            <div className="vc-row">
              <div style={{ minWidth: 0 }}><div className="vc-title">{i.t('vc.seat')}</div><div className="vc-sub">{i.t(claimed ? 'q.claimed' : 'vc.buzz')}</div></div>
              <span className="vc-pill">{i.t(claimed ? 'vc.told' : 'vc.checked')}</span>
            </div>
          )}
          {now && <motion.button whileTap={{ scale: 0.97 }} onClick={() => { tap(); onGoIn?.(); }} className="vc-go">{i.t('vc.going', { room })}</motion.button>}
          {inside && <div className="vc-say" style={{ marginBottom: 0 }}>{i.t('vc.notes')}</div>}
        </motion.div>
      </AnimatePresence>

      {(stage === 'away' || stage === 'waiting') && canPush && <button onClick={onLate} className="vc-late">{i.t('vc.late')}</button>}
    </motion.section>
  );
}
