import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

/** iOS inset grouped list. Rows are separated by a hairline that starts after the icon. */
export const GroupedList = ({ children }: { children: ReactNode }) => <div className="q-group">{children}</div>;

/** One row: a coloured square icon, the label, and either a trailing control or a chevron button. */
export const GroupedRow = ({ icon, color, label, detail, trailing, onClick, disabled, danger }: {
  icon?: ReactNode; color?: string; label: string; detail?: string; trailing?: ReactNode; onClick?: () => void; disabled?: boolean; danger?: boolean;
}) => {
  const body = (
    <>
      {icon && <span className="q-row-ico" style={{ background: color }} aria-hidden="true">{icon}</span>}
      <span className={`q-row-label${danger ? ' q-danger' : ''}`}>{label}</span>
      {detail && <span className="q-row-detail">{detail}</span>}
      {trailing ?? (onClick && !danger ? <ChevronRight size={16} className="q-row-chev q-flip" aria-hidden="true" /> : null)}
    </>
  );
  return onClick
    ? <button className={`q-row${danger ? ' q-row-center' : ''}`} onClick={onClick} disabled={disabled}>{body}</button>
    : <div className="q-row">{body}</div>;
};
