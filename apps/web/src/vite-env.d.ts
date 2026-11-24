/// <reference types="vite/client" />
declare const __DEMO__: boolean;
interface ImportMetaEnv {
  /** 'local' runs the clinic in the page (offline demo). */
  readonly VITE_BACKEND?: string;
  /** The API origin for production builds, e.g. https://api.dorak.app. Empty = same origin. */
  readonly VITE_API_URL?: string;
  /** 'on' registers for push notifications in the native apps (needs Firebase config in the shells). */
  readonly VITE_PUSH?: string;
  /** Map style for the visit map. Empty = OpenFreeMap positron (free, no key). A Mapbox style URL works too. */
  readonly VITE_MAP_STYLE_URL?: string;
}
