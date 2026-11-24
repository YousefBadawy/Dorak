import { straightLineMinutes, type LatLng } from '@dorak/core';

export interface Route { path: LatLng[]; minutes: number }
/** Route and drive time between two points. Add OSRM / Mapbox / Google Directions here when there is a key. */
export interface RoutingProvider { route: (from: LatLng, to: LatLng) => Promise<Route> }

/** No network and no key: a straight line at city speed. Location never leaves the phone. */
const straightLine: RoutingProvider = { route: async (a, b) => ({ path: [a, b], minutes: straightLineMinutes(a, b) }) };

export const routing: RoutingProvider = straightLine;
