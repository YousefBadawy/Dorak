/** A point on the map. */
export interface LatLng { lat: number; lng: number }

/** Great-circle distance in km (haversine). */
export const distanceKm = (a: LatLng, b: LatLng): number => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/**
 * Drive time by straight line at an average city speed, rounded up, at least 1 minute.
 * shortcut: ignores real roads and traffic; swap in a directions service (OSRM, Mapbox, Google) for real routes.
 */
export const straightLineMinutes = (a: LatLng, b: LatLng, kmh = 25): number =>
  Math.max(1, Math.ceil((distanceKm(a, b) / kmh) * 60));
