import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronRight, Phone, Stethoscope } from 'lucide-react';
import { mentionsFever, SPECIALTIES, type SpecialtyId } from '@dorak/core';
import { ApiError } from '../lib/api';
import { errorText, type AssistantApi } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { Sheet } from './primitives';

interface Turn { role: 'user' | 'assistant'; text: string; urgent?: boolean; specialty?: SpecialtyId | null; /** written by the model (can be reported) */ ai?: boolean; reported?: boolean; /** fever: ask about its danger signs */ danger?: 'ask' | 'done' }

/** With a fever, any of these means the emergency room, not a booking. */
const DANGER = ['as.d1', 'as.d2', 'as.d3', 'as.d4', 'as.d5'] as const;

/**
 * The health assistant: the patient says what they feel and gets a short reply, a "call 123" card when it
 * could be an emergency, and a way to the right kind of doctor. A guide, never a diagnosis. The chat lives
 * only on this screen: nothing is stored, here or on the server. `action` says what the button under a
 * suggestion does (show doctors of that kind, or book the doctor already open).
 */
export const Assistant = ({ open, onClose, api, action }: {
  open: boolean; onClose: () => void; api: AssistantApi; action: (specialty: SpecialtyId) => { label: string; run: () => void };
}) => {
  const i = useT();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // children see the children's doctor; preset when the patient is under 16
  const [forChild, setForChild] = useState(!!api.child);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) end.current?.scrollIntoView({ block: 'end' }); }, [turns, busy, open]);

  const kind = (id: SpecialtyId) => {
    const sp = SPECIALTIES.find((s) => s.id === id);
    return sp ? (i.lang === 'ar' ? sp.ar : sp.en) : id;
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    const next: Turn[] = [...turns, { role: 'user', text }];
    setTurns(next);
    setDraft('');
    setBusy(true);
    setError('');
    try {
      // the chat alternates and ends with the patient, so an odd count from the end starts with the patient too
      const r = await api.ask(next.slice(-19).map((t) => ({ role: t.role, text: t.text })), i.lang);
      const specialty = !r.urgent && forChild ? 'pediatrics' : r.specialty;
      // no model answer (offline demo, or the server is on its rules alone): say what the safety rules found
      const reply = r.reply ?? (r.urgent ? i.t('as.rulesUrgent') : specialty ? i.t('as.rulesSpec', { spec: kind(specialty) }) : i.t('as.rulesNone'));
      const fever = !r.urgent && mentionsFever(text) && !turns.some((t) => t.danger);
      setTurns([...next, { role: 'assistant', text: reply, urgent: r.urgent, specialty, ai: r.reply !== null, ...(fever ? { danger: 'ask' as const } : {}) }]);
    } catch (err) {
      setTurns(turns);
      setDraft(text); // give the words back so nothing typed is lost
      setError(err instanceof ApiError && err.code !== 'network' ? errorText(err.code, i.lang) : i.t('as.error'));
    } finally {
      setBusy(false);
    }
  };

  /**
   * The patient's answer to the fever danger signs: any one of them → a hospital today. Calmly, without the
   * call-123 card: the text itself says when 123 is needed (very hard to wake).
   */
  const danger = (n: number, yes: boolean) => setTurns((list) => [
    ...list.map((t, k) => (k === n ? { ...t, danger: 'done' as const } : t)),
    ...(yes ? [{ role: 'assistant' as const, text: i.t('as.dangerER') }] : []),
  ]);

  const report = async (n: number) => {
    const r = await api.report!(turns[n - 1]?.text ?? '', turns[n]!.text);
    if (r.ok) setTurns((list) => list.map((t, k) => (k === n ? { ...t, reported: true } : t)));
    else setError(errorText(r.error, i.lang));
  };

  const agree = async () => {
    setBusy(true);
    setError('');
    const r = await api.consent!.give();
    setBusy(false);
    if (!r.ok) setError(errorText(r.error, i.lang));
  };

  return (
    <Sheet open={open} onClose={onClose} title={i.t('as.title')} closeLabel={i.t('md.close')}>
      {api.consent && !api.consent.given ? (
        <div className="as-gate">
          <h4>{i.t('as.gateT')}</h4>
          <ul>
            <li>{i.t('as.gate1')}</li>
            <li>{i.t('as.gate2')}</li>
            <li>{i.t('as.gate3')}</li>
          </ul>
          <a href="#privacy">{i.t('wl.privacy')}</a>
          {error && <p role="alert" className="as-error">{error}</p>}
          <button className="md-save" disabled={busy} onClick={() => void agree()}>{i.t('as.agree')}</button>
          <button className="as-plain" onClick={onClose}>{i.t('as.later')}</button>
        </div>
      ) : (
        <div className="as-chat">
          <div className="as-log" role="log" aria-live="polite">
            <p className="as-intro">{i.t('as.intro')}</p>
            {!api.consent && <p className="as-intro as-faint">{i.t('as.offline')}</p>}
            {turns.map((t, n) => (t.role === 'user' ? <p key={n} className="as-me" dir="auto">{t.text}</p> : (
              <div key={n} className="as-them">
                {t.urgent && (
                  <div className="as-urgent" role="alert">
                    <b>{i.t('as.urgentT')}</b>
                    <span>{i.t('as.urgentB')}</span>
                    <a href="tel:123" className="as-call"><Phone size={16} aria-hidden="true" />{i.t('as.call')}</a>
                  </div>
                )}
                <p className="as-bubble" dir="auto">{t.text}</p>
                {t.danger === 'ask' && (
                  <div className="as-danger" role="group" aria-label={i.t('as.dangerT')}>
                    <b>{i.t('as.dangerT')}</b>
                    <ul>{DANGER.map((k) => <li key={k}>{i.t(k)}</li>)}</ul>
                    <span className="as-danger-btns">
                      <button className="as-danger-yes" onClick={() => danger(n, true)}>{i.t('as.dangerYes')}</button>
                      <button className="as-plain" onClick={() => danger(n, false)}>{i.t('as.dangerNo')}</button>
                    </span>
                  </div>
                )}
                {!t.urgent && t.specialty && (() => {
                  const a = action(t.specialty);
                  return <button className="as-go" onClick={() => { a.run(); onClose(); }}>{a.label}</button>;
                })()}
                {t.ai && api.report && (t.reported ? <small className="as-faint">{i.t('as.reported')}</small>
                  : <button className="as-plain as-flag" onClick={() => void report(n)}>{i.t('as.report')}</button>)}
              </div>
            )))}
            {busy && <p className="as-bubble as-dots" role="status" aria-label={i.t('as.busy')}><span /><span /><span /></p>}
            <div ref={end} />
          </div>
          {error && <p role="alert" className="as-error">{error}</p>}
          <div className="as-who" role="group" aria-label={i.t('as.whoL')}>
            <button aria-pressed={!forChild} onClick={() => setForChild(false)}>{i.t('as.whoMe')}</button>
            <button aria-pressed={forChild} onClick={() => setForChild(true)}>{i.t('as.whoChild')}</button>
          </div>
          <form className="as-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} maxLength={600} dir="auto"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
              aria-label={i.t('as.ph')} placeholder={i.t('as.ph')} />
            <button type="submit" className="as-send" disabled={!draft.trim() || busy} aria-label={i.t('as.send')}><ArrowUp size={20} aria-hidden="true" /></button>
          </form>
          <div className="as-foot">
            <span>{i.t('as.note')}</span>
            {turns.length > 0 && <button className="as-plain" onClick={() => { setTurns([]); setError(''); }}>{i.t('as.new')}</button>}
          </div>
        </div>
      )}
    </Sheet>
  );
};

/** The way in: a card that opens the assistant. */
export const AskCard = ({ onOpen }: { onOpen: () => void }) => {
  const i = useT();
  return (
    <button className="as-card" onClick={onOpen}>
      <span className="as-card-ico" aria-hidden="true"><Stethoscope size={22} /></span>
      <span className="as-card-text"><b>{i.t('as.cardT')}</b><small>{i.t('as.cardS')}</small></span>
      <ChevronRight size={18} className="q-flip as-card-go" aria-hidden="true" />
    </button>
  );
};
