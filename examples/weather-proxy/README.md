# Weather proxy

Needed before the game goes public with ads. Open-Meteo's free service is for non-commercial use only.

1. Buy an Open-Meteo API plan and copy the key.
2. In this folder run `npx wrangler deploy worker.js --name nightline-weather --compatibility-date 2026-01-01`.
3. Run `npx wrangler secret put OPEN_METEO_KEY --name nightline-weather` and paste the key.
4. Set the variable `ALLOWED_ORIGIN` to your site, for example `https://nightline.example`.
5. In `src/config/config.ts` set `weather.provider` to `'custom_proxy'` and `weather.proxyUrl` to the address step 2 printed, without a slash at the end.

The proxy answers `/v1/forecast` and `/v1/search` and nothing else. It rounds positions to 0.1 degree, keeps an
answer for 15 minutes and never logs a position itself. `tests/unit/proxy.test.ts` checks which addresses it asks.

It has not been deployed or run against a paid key yet. Check city search first: Open-Meteo documents the forecast
host `customer-api.open-meteo.com` in full, but for city search only the rule "put `customer-` in front", which is
where `customer-geocoding-api.open-meteo.com` in `worker.js` comes from.
