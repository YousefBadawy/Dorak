import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { X } from 'lucide-react';
import { SHEET, SPRING } from './motion';

/**
 * Bottom sheet (DorakApp.jsx): grabber, title, close; drag the top bar down or tap outside to close; Escape closes.
 * Only the top bar drags, so the content scrolls normally on a phone (a draggable sheet takes every vertical swipe).
 */
export const Sheet = ({ open, onClose, title, closeLabel, children }: { open: boolean; onClose: () => void; title: string; closeLabel: string; children: ReactNode }) => {
  const box = useRef<HTMLDivElement>(null);
  const drag = useDragControls();
  const close = useRef(onClose);
  close.current = onClose;
  // focus the sheet once when it opens; doing it again on a re-render would pull focus from a text field and close the keyboard
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', esc);
    box.current?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  // the on-screen keyboard covers the page on iPhone; keep the sheet (and its Save button) above it
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    const fit = () => setKb(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="pm-scrim" style={kb ? { paddingBottom: kb } : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="pm-sheet" onClick={(e) => e.stopPropagation()}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={SHEET}
            drag="y" dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, info) => { if (info.offset.y > 120) onClose(); }}>
            <div className="pm-sheet-head" onPointerDown={(e) => drag.start(e)} style={{ touchAction: 'none' }}>
              <div className="pm-grabber" />
              <div className="pm-sheet-bar">
                <h3>{title}</h3>
                <button onClick={onClose} aria-label={closeLabel} className="pm-close"><X size={16} /></button>
              </div>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/** A day's doses as a ring: green fills as doses are taken. */
export const Ring = ({ value, size = 34, today }: { value: number; size?: number; today?: boolean }) => {
  const r = (size - 5) / 2, c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={today ? '#3A3A3C' : '#E5E5EA'} strokeWidth="4" />
      <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#34C759" strokeWidth="4" strokeLinecap="round" strokeDasharray={c}
        initial={false} animate={{ strokeDashoffset: c * (1 - Math.max(0, Math.min(1, value))) }} transition={SPRING} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </svg>
  );
};

/** The medicine's form as a small drawing (tablet, capsule, inhaler, liquid, injection, drops). */
export const PillIcon = ({ form, color = '#0A84FF', size = 40 }: { form?: string; color?: string; size?: number }) => (
  <span className="pm-pill" style={{ width: size, height: size }} aria-hidden="true">
    <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24">
      {form === 'capsule' && <g transform="rotate(-40 12 12)"><rect x="3" y="8" width="18" height="8" rx="4" fill="#fff" stroke="#000" strokeWidth="1.4" /><path d="M12 8h5a4 4 0 0 1 0 8h-5z" fill={color} stroke="#000" strokeWidth="1.4" /></g>}
      {form === 'inhaler' && <><rect x="8" y="3" width="8" height="12" rx="2" fill={color} stroke="#000" strokeWidth="1.4" /><path d="M6 15h12v4a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" fill="#fff" stroke="#000" strokeWidth="1.4" /></>}
      {form === 'liquid' && <><path d="M9 3h6v3l2 3v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V9l2-3z" fill="#fff" stroke="#000" strokeWidth="1.4" /><path d="M7.7 13h8.6v7H7.7z" fill={color} /></>}
      {form === 'injection' && <g transform="rotate(45 12 12)"><rect x="9" y="5" width="6" height="11" rx="1" fill={color} stroke="#000" strokeWidth="1.4" /><path d="M12 16v5M10 3h4M12 3v2" stroke="#000" strokeWidth="1.4" strokeLinecap="round" /></g>}
      {form === 'drops' && <path d="M12 3c3 4 5 7 5 10a5 5 0 0 1-10 0c0-3 2-6 5-10z" fill={color} stroke="#000" strokeWidth="1.4" />}
      {(!form || form === 'tablet') && <><circle cx="12" cy="12" r="8" fill={color} stroke="#000" strokeWidth="1.4" /><path d="M6.5 12h11" stroke="#000" strokeWidth="1.4" /></>}
    </svg>
  </span>
);
