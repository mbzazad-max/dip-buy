# Dip Buy

Daily dip plan for BTC and SOL, with ETH and BNB as watch only, at https://dashboards.mbzazad.workers.dev/dip-buy/ (owner-only, behind the home site's Cloudflare Access).

## Rules (`reference/engine.js`, checked against `SHA256SUMS` on every build)
- **Regime**, 1 point each: close above the 200-day SMA; that SMA higher than 30 days ago; BTC up for the year. 3 = bull (full amount), 2 = mixed (half), 0 or 1 = bear (signs are watch only).
- **Buy sign**, all on one closed UTC day: lowest close in 7 days, RSI(7) under 45, close under the 20-day SMA.
- **Buys:** 3 equal parts, at the sign's close, 8% under and 16% under. Sell all 10% above the average price, or 90 days after the first buy.
- A new dip counts as separate once a day has closed 8% above the lowest close since the last sign.

Results are past prices before fees, with rules chosen on much of the same data. Not financial advice.

### Per coin (`COINS` in `build/build.js`)
| Coin | Regime and sign from | Buys | Target | Time limit | On the page |
|---|---|---|---|---|---|
| BTC | BTC | 0, -8%, -16% | +10% | 90 days | Buy plan |
| SOL | BTC's regime, SOL's own sign | 0, -8%, -16% | +10% | 90 days | Buy plan, from March 2021 |
| ETH | BTC | 0, -6%, -12% | +12% | 90 days | Watch only |
| BNB | BTC | 0, -8%, -16% | +15% | 180 days | Watch only |

A separate dip needs an 8% recovery, on BTC's closes where the sign is BTC's. Watch-only coins show signs and a test record, never a buy sign or buy levels.

## Data
Market-Data `binance/BTCUSDT/1D`, with `tv/COINBASE_BTCUSD/1D` before 17 Aug 2017, and `binance/BTCUSDT/1H` for "BTC now" only. SOL, ETH and BNB use their own `binance/<coin>USDT` 1D and 1H.

- `node build/build.js <market-data dir> [--force]` writes `public/data.json` and `public/freshness.json`. It skips when no input changed, and a failure keeps the last good data.
- `node tests/render.js` (needs jsdom) must pass before a deploy.
- `node tests/parity.js <candles.csv> <data.json>` compares BTC in a build with the rules run on another copy of the candles.
- `node tests/study.js <market-data dir>` checks every coin's totals to 22 Dec 2026 against the study that picked the rules.

## Alert emails (`build/alerts.js`)
- One email per new dip sign on a closed day, all coins together. The workflow opens a GitHub issue that mentions the owner, and GitHub emails it.
- BTC and SOL in a bull or mixed market: "BUY SIGN" with the three buy prices. ETH, BNB and any coin in a bear market: "Watch only, not a buy".
- Later signs in the same dip send nothing, except the first one that counts as a buy after the market leaves bear.
- `history/alerts.json` holds the last day checked. Every day after it is checked, so a late build still reports its signs. No file: the next build only records the day.
- `node tests/alerts.js` checks the rules. Run the workflow with `test_email` for a test email.

## Builds
Market-Data import (its `dashboards.json`), the Refresh button (`/api/dip-buy/refresh`), a push to main, and 01:35 UTC daily.
Secrets: `MARKET_DATA_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
