import type { LatLng } from '@dorak/core';

/** What the visit screen shows on its map. */
export interface MapScene { clinic?: LatLng; me?: LatLng; route?: LatLng[] }
export interface MapView { show: (scene: MapScene) => void; destroy: () => void }
/**
 * Draws the visit map. The only implementation is MapLibre with a free style; Mapbox takes the same
 * style URLs (set VITE_MAP_STYLE_URL plus its token), Google needs its own provider here.
 */
export interface MapProvider { mount: (el: HTMLElement) => Promise<MapView> }

/** OpenFreeMap "positron": light and quiet, close to Apple Maps. No key. */
const STYLE_URL = import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/positron';

const pin = (cls: string, text = '') => {
  const el = document.createElement('div');
  el.className = cls;
  el.textContent = text;
  el.setAttribute('aria-hidden', 'true');
  return el;
};

const maplibre: MapProvider = {
  mount: async (el) => {
    // loaded only when a visit map opens, so other screens don't pay for it
    const [{ Map, Marker, LngLatBounds, setWorkerUrl }, worker] = await Promise.all([
      import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css'),
    ]);
    // MapLibre looks for its worker file next to its own script; in a built app that script is a bundle and the
    // file is not there (the map stayed blank). Hand it the worker the build ships, as a .js file, which every
    // phone web view serves as a script.
    setWorkerUrl(worker.default);
    const map = new Map({ container: el, style: STYLE_URL, interactive: false, attributionControl: { compact: true } });
    const clinicPin = new Marker({ element: pin('q-pin', 'Dr'), anchor: 'bottom' });
    const mePin = new Marker({ element: pin('q-me') });
    let scene: MapScene = {};
    let ready = false; // isStyleLoaded() can flicker false while images load; 'load' fires once
    const draw = () => {
      if (!ready) return;
      const line = scene.route && scene.route.length > 1 ? scene.route : [];
      const data = { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: line.map((p) => [p.lng, p.lat]) } };
      const src = map.getSource('route');
      if (src && 'setData' in src && typeof src.setData === 'function') src.setData(data);
      else {
        map.addSource('route', { type: 'geojson', data });
        // a faint solid path under a black dashed one, like the reference
        map.addLayer({ id: 'route-under', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#000', 'line-width': 5, 'line-opacity': 0.12 } });
        map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round' },
          paint: { 'line-color': '#000', 'line-width': 4, 'line-dasharray': [1, 1.5] } });
      }
      const pts = [scene.clinic, scene.me].filter((p): p is LatLng => !!p);
      if (scene.clinic) clinicPin.setLngLat([scene.clinic.lng, scene.clinic.lat]).addTo(map); else clinicPin.remove();
      if (scene.me) mePin.setLngLat([scene.me.lng, scene.me.lat]).addTo(map); else mePin.remove();
      const [first] = pts;
      if (pts.length > 1) {
        const b = new LngLatBounds();
        pts.forEach((p) => b.extend([p.lng, p.lat]));
        // extra room at the bottom: the sheet overlaps the map there
        map.fitBounds(b, { padding: { top: 110, bottom: 90, left: 60, right: 60 }, maxZoom: 15, duration: 0 });
      } else if (first) map.jumpTo({ center: [first.lng, first.lat], zoom: 14 });
    };
    map.on('load', () => { ready = true; draw(); });
    return {
      show: (next) => { scene = next; draw(); },
      destroy: () => map.remove(),
    };
  },
};

export const mapProvider: MapProvider = maplibre;
