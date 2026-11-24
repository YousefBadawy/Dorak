import type { ReactNode } from 'react';

/** The white sheet that rises over the map, with the iOS grabber. */
export const BottomSheet = ({ children }: { children: ReactNode }) => (
  <section className="q-sheet">
    <div className="q-grabber" aria-hidden="true" />
    {children}
  </section>
);
