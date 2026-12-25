/** Build-time configuration. Platform adapters arrive in Phase 6. */
export const CONFIG = {
  version: '0.2.0',
  storageKey: 'nightline.v1',
  bootWatchdogMs: 8000,
  rollingStartSeconds: 0.5,
  resumeCountSeconds: 0.55,
  weather: {
    /**
     * 'open_meteo_free' is for development and personal use only: Open-Meteo counts a site with ads
     * as commercial. A public build with ads must use 'custom_proxy' (see examples/weather-proxy).
     */
    provider: 'open_meteo_free' as 'open_meteo_free' | 'custom_proxy',
    proxyUrl: '',
    cacheMinutes: 15,
    timeoutMs: 4000,
  },
};
