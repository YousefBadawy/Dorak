import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { SHEET } from './motion';

/** iOS action sheet for one choice (red when destructive). Escape or a tap outside cancels; focus starts on Cancel. */
export const ActionSheet = ({ open, title, body, confirm, cancel, onConfirm, onClose, danger = true }: {
  open: boolean; title: string; body: string; confirm: string; cancel: string; onConfirm: () => void; onClose: () => void; danger?: boolean;
}) => {
  const cancelBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    cancelBtn.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="q-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="alertdialog" aria-modal="true" aria-label={title} className="q-action" onClick={(e) => e.stopPropagation()}
            initial={{ y: 300 }} animate={{ y: 0 }} exit={{ y: 300 }} transition={SHEET}>
            <div className="q-action-card">
              <div className="q-action-text"><b>{title}</b><span>{body}</span></div>
              <button className={`q-action-btn${danger ? ' q-danger' : ' q-action-blue'}`} onClick={onConfirm}>{confirm}</button>
            </div>
            <button ref={cancelBtn} className="q-action-cancel" onClick={onClose}>{cancel}</button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
