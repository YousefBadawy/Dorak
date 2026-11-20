import { useEffect, useState } from 'react';
import { liveStatus } from '@dorak/core';
import { apiUrl } from '../lib/api';
import { useOptionalClinic, useNow } from '../lib/hooks';
import { Ecg, Icon, Logo } from '../lib/ui';

type Live = NonNullable<ReturnType<typeof liveStatus>>;

/** The page a patient opens from the WhatsApp link: no app, no login, no other names. */
export const LivePage = ({ code }: { code: string }) => {
  const s = useOptionalClinic();
  const now = useNow(10_000);
  const [remote, setRemote] = useState<Live | null>(null);
  const local = s ? liveStatus(s, code, now) : null;
  useEffect(() => {
    if (s) return;
    const load = () => fetch(apiUrl(`/api/live/${encodeURIComponent(code)}`)).then((r) => (r.ok ? r.json() : null)).then(setRemote).catch(() => setRemote(null));
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [s, code]);
  const live = local ?? remote;

  return (
    <div style={{ minHeight: '100vh', background: 'var(--ink)', color: '#fff', display: 'flex', justifyContent: 'center' }}>
      <div className="col" style={{ width: '100%', maxWidth: 460, padding: '28px 22px', gap: 18 }}>
        <Logo light />
        {!live ? (
          <p style={{ color: 'rgba(255,255,255,0.75)' }}>This link has expired or the visit is finished.</p>
        ) : (
          <>
            <div className="label" style={{ color: 'var(--mint)' }}>{live.clinic} · Token #{live.token}</div>
            {live.status === 'with_doctor' ? (
              <div className="display" style={{ fontSize: 46, fontWeight: 800, lineHeight: 1 }}>It’s your turn.<br /><span style={{ color: 'var(--mint)' }}>Go to {live.room}.</span></div>
            ) : live.status === 'done' ? (
              <div className="display" style={{ fontSize: 40, fontWeight: 800 }}>Visit complete. Feel better, {live.firstName}!</div>
            ) : (
              <>
                <div className="row" style={{ alignItems: 'flex-end', gap: 14 }}>
                  <span className="display num" style={{ fontSize: 120, fontWeight: 800, lineHeight: 0.8, color: 'var(--mint)' }}>{live.ahead ?? '–'}</span>
                  <span className="display" style={{ fontSize: 24, fontWeight: 700, paddingBottom: 10 }}>{live.ahead === 1 ? 'patient' : 'patients'} ahead<br />of {live.firstName}</span>
                </div>
                <div className="card" style={{ background: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.1)', padding: 16, color: '#fff' }}>
                  <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.7)' }}>Estimated turn</div>
                  <div className="display num" style={{ fontSize: 30, fontWeight: 800 }}>{live.estimate}</div>
                  {live.leaveInMin !== null && live.status !== 'checked_in' && (
                    <div className="row" style={{ marginTop: 8, color: 'var(--mint)', fontWeight: 700 }}><Icon name="nav" size={16} />{live.leaveInMin > 0 ? `Leave in about ${live.leaveInMin} min` : 'Head to the clinic now'}</div>
                  )}
                </div>
                <div className="row" style={{ gap: 8, fontWeight: 600 }}>
                  <span className={`live-dot${live.doctorStatus === 'in' ? '' : ' amber'}`} />
                  {live.doctorStatus === 'in' ? `${live.doctor} is in · line moving` : live.doctorStatus === 'late' ? `${live.doctor} is running ${live.lateMin} min late` : `${live.doctor} hasn’t arrived yet`}
                </div>
              </>
            )}
            <Ecg />
            <div className="row" style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}><Icon name="pin" size={16} />{live.address}</div>
            <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: 12 }}>Updates every few seconds. Reply on WhatsApp to push back or cancel.</p>
          </>
        )}
      </div>
    </div>
  );
};
