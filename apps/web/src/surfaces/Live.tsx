import { useEffect, useState } from 'react';
import { liveStatus } from '@dorak/core';
import { MapPin } from 'lucide-react';
import { apiUrl } from '../lib/api';
import { useOptionalClinic, useNow } from '../lib/hooks';
import { Logo } from '../lib/ui';
import { TONE } from '../ui/motion';

type Live = NonNullable<ReturnType<typeof liveStatus>>;

/**
 * The page a patient opens from the WhatsApp link: no app, no login, no other names.
 * Same look as the app's live turn: white sheet on grouped grey, one big number, one status colour.
 */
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
  const ahead = live?.ahead ?? null;
  const color = live?.status === 'with_doctor' ? TONE.ready : ahead !== null && ahead <= 1 ? TONE.soon : TONE.calm;

  return (
    <div className="dk lt ap fx q-live">
      <div className="q q-live-col">
        <Logo />
        {!live ? (
          <section className="q-live-card">
            <h1 className="q-title">This link has expired</h1>
            <p className="q-note">The visit is finished or the link is no longer active.</p>
          </section>
        ) : (
          <>
            <section className="q-live-card" aria-live="polite">
              <div className="q-sub">{live.clinic} · <span className="q-tnum">#{live.token}</span></div>
              {live.status === 'with_doctor' ? (
                <>
                  <div className="q-sub q-15 q-live-k">It’s your turn</div>
                  <div className="q-big" style={{ color }}>Now</div>
                  <p className="q-note">{live.doctor} is ready for you in <b>{live.room}</b>.</p>
                </>
              ) : live.status === 'done' ? (
                <>
                  <h1 className="q-title q-live-k">Visit complete</h1>
                  <p className="q-note">Feel better, {live.firstName}.</p>
                </>
              ) : (
                <>
                  <div className="q-top">
                    <div>
                      <div className="q-sub q-15 q-live-k">Ahead of {live.firstName}</div>
                      <div className="q-big" style={{ color }}>
                        <span className="q-tnum">{ahead ?? '–'}</span>
                        <span className="q-unit">{ahead === 1 ? 'patient' : 'patients'}</span>
                      </div>
                    </div>
                    {ahead !== null && <div className="q-badge"><b className="q-tnum">#{ahead + 1}</b><small>in line</small></div>}
                  </div>
                  {live.estimate && <p className="q-note">Estimated turn <b className="q-tnum">{live.estimate}</b></p>}
                  {live.leaveInMin !== null && live.status !== 'checked_in' && (
                    <p className="q-note"><b>{live.leaveInMin > 0 ? `Leave home in about ${live.leaveInMin} min` : 'Head to the clinic now'}</b></p>
                  )}
                  <p className="q-eta q-live-doc">
                    <span className={`live-dot${live.doctorStatus === 'in' ? '' : ' amber'}`} />
                    {live.doctorStatus === 'in' ? `${live.doctor} is in · the line is moving` : live.doctorStatus === 'late' ? `${live.doctor} is running ${live.lateMin} min late` : `${live.doctor} hasn’t arrived yet`}
                  </p>
                </>
              )}
            </section>
            <div className="q-group">
              <div className="q-row"><span className="q-row-ico" style={{ background: '#0A84FF' }}><MapPin size={16} /></span><span className="q-row-label">{live.address}</span></div>
            </div>
            <p className="q-hint">Updates every few seconds. Reply on WhatsApp to push back or cancel.</p>
          </>
        )}
      </div>
    </div>
  );
};
