import { MessageCircle, Phone } from 'lucide-react';
import { motion } from 'framer-motion';
import { SPRING } from './motion';

/** Who you're seeing, with call and message buttons. */
export const DoctorRow = ({ name, specialty, room, photo, phone, callLabel, messageLabel, onMessage }: {
  name: string; specialty: string; room: string; photo?: string; phone: string; callLabel: string; messageLabel: string; onMessage: () => void;
}) => {
  const initials = name.replace(/^Dr\.?\s+/, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="q-doc">
      {photo ? <img className="q-doc-face" src={photo} alt="" /> : <span className="q-doc-face" aria-hidden="true">{initials}</span>}
      <span className="q-doc-text">
        <b dir="auto">{name}</b>
        <span className="q-sub" dir="auto">{specialty}</span>
        <span className="q-doc-room" dir="auto">{room}</span>
      </span>
      {phone && (
        <motion.a whileTap={{ scale: 0.94 }} transition={SPRING} className="q-round" href={`tel:${phone}`} aria-label={callLabel}>
          <Phone size={18} aria-hidden="true" />
        </motion.a>
      )}
      <motion.button whileTap={{ scale: 0.94 }} transition={SPRING} className="q-round" onClick={onMessage} aria-label={messageLabel}>
        <MessageCircle size={18} aria-hidden="true" />
      </motion.button>
    </div>
  );
};
