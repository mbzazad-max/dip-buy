# Dip Buy

BTC daily dip plan at https://dashboards.mbzazad.workers.dev/dip-buy/ (owner-only, behind the home site's Cloudflare Access).

## Rules (`reference/engine.js`, the same file as the "BTC dip plan" artifact, checked against `SHA256SUMS` on every build)
- **Regime**, 1 point each: close above the 200-day SMA; that SMA higher than 30 days ago; BTC up for the year. 3 = bull (full amount), 2 = mixed (half), 0 or 1 = bear (signs are watch only).
- **Buy sign**, all on one closed UTC day: lowest close in 7 days, RSI(7) under 45, close under the 20-day SMA.
- **Buys:** 3 equal parts, at the sign's close, 8% under and 16% under. Sell all 10% above the average price, or 90 days after the first buy.
- A new dip counts as separate once a day has closed 8% above the lowest close since the last sign.

Results are past prices before fees, with rules chosen on much of the same data. Not financial advice.

## Data
Market-Data `binance/BTCUSDT/1D`, with `tv/COINBASE_BTCUSD/1D` before 17 Aug 2017, and `binance/BTCUSDT/1H` for "BTC now" only.

- `node build/build.js <market-data dir> [--force]` writes `public/data.json` and `public/freshness.json`. It skips when no input changed, and a failure keeps the last good data.
- `node tests/render.js` (needs jsdom) must pass before a deploy.
- `node tests/parity.js <candles.csv> <data.json>` compares a build with the rules run on another copy of the candles.

## Builds
Market-Data import (its `dashboards.json`), the Refresh button (`/api/dip-buy/refresh`), a push to main, and 01:35 UTC daily.
Secrets: `MARKET_DATA_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
