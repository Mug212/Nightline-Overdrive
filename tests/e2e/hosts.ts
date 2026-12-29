import type { Page } from '@playwright/test';

/** Stands in for the weather services. No test may reach the real ones. Returns every address the game asked for. */
export const mockHosts = async (page: Page, code = 61, tempC = 24): Promise<string[]> => {
  const asked: string[] = [];
  const answer = async (url: RegExp, body: unknown): Promise<void> => {
    await page.route(url, (r) => {
      asked.push(r.request().url());
      return r.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
    });
  };
  await answer(/^https:\/\/api\.bigdatacloud\.net\//, { latitude: 18.52, longitude: 73.86, city: 'Pune', countryCode: 'IN' });
  await answer(/^https:\/\/api\.open-meteo\.com\//, {
    utc_offset_seconds: 19800,
    current: { weather_code: code, temperature_2m: tempC, cloud_cover: 90, wind_speed_10m: 10, rain: 0, showers: 0, snowfall: 0 },
  });
  await answer(/^https:\/\/geocoding-api\.open-meteo\.com\//, { results: [{ name: 'Lonavala', country_code: 'IN', latitude: 18.75, longitude: 73.41, timezone: 'Asia/Kolkata' }] });
  return asked;
};
