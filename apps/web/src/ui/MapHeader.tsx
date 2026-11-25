import { useEffect, useRef, type ReactNode } from 'react';
import { mapProvider, type MapScene, type MapView } from '../lib/map';

/** The map behind the top of the screen. Without a clinic location it is a plain grey band. */
export const MapHeader = ({ scene, label, children, size = 'md' }: { scene: MapScene; label: string; children?: ReactNode; size?: 'sm' | 'md' | 'lg' }) => {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<MapView | null>(null);
  const latest = useRef(scene);
  latest.current = scene;
  const hasMap = !!scene.clinic;

  useEffect(() => {
    if (!hasMap || !box.current) return;
    let gone = false;
    mapProvider.mount(box.current)
      .then((v) => {
        if (gone) return v.destroy();
        view.current = v;
        v.show(latest.current);
      })
      .catch(() => { /* no WebGL or offline: the grey band stays */ });
    return () => {
      gone = true;
      view.current?.destroy();
      view.current = null;
    };
  }, [hasMap]);

  useEffect(() => view.current?.show(scene), [scene]);

  return (
    <div className={`q-map q-map-${size}${hasMap ? '' : ' q-map-empty'}`}>
      {hasMap && <div ref={box} className="q-map-canvas" role="img" aria-label={label} />}
      {children}
    </div>
  );
};
