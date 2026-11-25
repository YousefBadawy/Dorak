import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, FileText, FlaskConical, Pill, ScanLine, Stethoscope } from 'lucide-react';
import type { Paper, Reason, VisitRecord } from '@dorak/core';
import { useT } from '../lib/i18n';
import { SHEET, SPRING } from './motion';

const PAPER_ICON = { prescription: Pill, lab: FlaskConical, imaging: ScanLine, report: FileText, other: FileText } as const;

/** Past visits (design DorakApp.jsx, Visits → Past): tap one for the wait, the time with the doctor, the note and that day's papers. */
export const VisitHistory = ({ visits, papers, reason }: { visits: VisitRecord[]; papers: Paper[]; reason: (r: Reason) => string }) => {
  const i = useT();
  const [open, setOpen] = useState<string | null>(visits[0]?.id ?? null);
  const loc = i.lang === 'ar' ? 'ar-EG-u-nu-latn' : i.lang;
  const date = (d: string) => new Date(`${d}T12:00:00`);
  return (
    <section className="vh" aria-labelledby="vh-title">
      <h2 id="vh-title" className="vh-title">{i.t('prof.history')}</h2>
      {!visits.length ? <p className="vh-empty">{i.t('vh.none')}</p> : (
        <div className="vh-list">
          {visits.map((v) => {
            const on = open === v.id;
            const docs = papers.filter((p) => p.date === v.date && p.forName === v.forName);
            return (
              <div key={v.id} className="vh-item">
                <button className="vh-row" onClick={() => setOpen(on ? null : v.id)} aria-expanded={on}>
                  <span className="vh-date">
                    <small>{new Intl.DateTimeFormat(loc, { month: 'short' }).format(date(v.date))}</small>
                    <b>{new Intl.DateTimeFormat(loc, { day: 'numeric' }).format(date(v.date))}</b>
                  </span>
                  <span className="vh-text">
                    <b dir="auto">{v.note || reason(v.reason)}</b>
                    <small dir="auto">{v.forName.split(' ')[0]} · {v.doctor}</small>
                  </span>
                  <motion.span animate={{ rotate: on ? 90 : 0 }} transition={SPRING} className="vh-chev"><ChevronRight size={16} className="q-flip" /></motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {on && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={SHEET} className="vh-more">
                      <div className="vh-stats">
                        <div><small>{i.t('vh.waited')}</small><b>{v.waitedMin !== undefined ? i.t('q.minN', { n: v.waitedMin }) : '–'}</b></div>
                        <div><small>{i.t('vh.withDoctor')}</small><b>{v.durationMin !== undefined ? i.t('q.minN', { n: v.durationMin }) : '–'}</b></div>
                      </div>
                      <p className="vh-line"><Stethoscope size={16} aria-hidden="true" /><span dir="auto">{reason(v.reason)}{v.note ? ` · ${v.note}` : ''}</span></p>
                      {docs.length > 0 && (
                        <div className="vh-papers">
                          {docs.map((p) => {
                            const I = PAPER_ICON[p.kind] ?? FileText;
                            return (
                              <div key={p.id} className="vh-paper">
                                <span className="vh-paper-ico"><I size={16} /></span>
                                <span className="vh-paper-t" dir="auto">{p.title}</span>
                                <small>{i.t(`q.paper.${p.kind}`)}</small>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
