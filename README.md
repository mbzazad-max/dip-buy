# Dip Buy

Daily dip plan and spikes for BTC, SOL and the S&P 500, dips and spikes for ETH, BNB, gold and silver (watch only), and dip signs for four market gauges, at https://dashboards.mbzazad.workers.dev/dip-buy/ (owner-only, behind the home site's Cloudflare Access).

## Rules (`reference/engine.js`, checked against `SHA256SUMS` on every build)
- **Regime**, 1 point each: close above the 200-day SMA; that SMA higher than 30 days ago; BTC up for the year. 3 = bull (full amount), 2 = mixed (half), 0 or 1 = bear (signs are watch only).
- **Buy sign**, all on one closed UTC day: lowest close in 7 days, RSI(7) under 45, close under the 20-day SMA.
- **Buys:** 3 equal parts, at the sign's close, 8% under and 16% under. Sell all 10% above the average price, or 90 days after the first buy.
- A new dip counts as separate once a day has closed 8% above the lowest close since the last sign.

Results are past prices before fees, with rules chosen on much of the same data. Not financial advice.

### Cut signal (`reference/regime.js`)
On while BTC's regime is bear, from the close that turns it bear to the close that takes it back to 2 or 3 points. Shown above every page with its record against always holding, 0.1% per switch, and emailed on every change. The stablecoin gauges' own dips were tested for this and did no better than any day, so their pages say not to cut on them alone (`dip_study` in `GAUGES`, fixed results to 23 Dec 2026).

### Per coin (`COINS` in `build/build.js`)
| Coin | Regime and sign from | Buys | Target | Time limit | On the page |
|---|---|---|---|---|---|
| BTC | BTC | 0, -8%, -16% | +10% | 90 days | Buy plan |
| SOL | BTC's regime, SOL's own sign | 0, -8%, -16% | +10% | 90 days | Buy plan, from March 2021 |
| ETH | BTC | 0, -6%, -12% | +12% | 90 days | Dips and spikes, watch only |
| BNB | BTC | 0, -8%, -16% | +15% | 180 days | Dips and spikes, watch only |

A separate dip needs an 8% recovery, on BTC's closes where the sign is BTC's. Watch-only coins show their signs, the 3 levels of the latest dip and a test record, never a buy sign.

**Spikes** (every coin, saved as `spike` in data.json): the opposite of a dip, read from the coin's own closes by `reference/gauges.js` with `up: true`. Highest close in 7 days, RSI(7) over 55, close over the 20-day SMA; levels at the sign's close, 8% and 16% over it; a new spike needs a close 8% under the highest close. Not tuned. After a spike the coin fell 10% within 90 days about as often as from any day, so the page and emails say it is not a proven time to sell.

### S&P 500 (`STOCKS` in `build/build.js`, `stocks` in data.json, `#spx`)
- Its own regime and sign, by BTC's rules on trading days (`sessions: true`). Buys at the sign, -3% and -6%, target +4%, 90 calendar days, a new dip after a 3% recovery. These are BTC's steps cut to its smaller daily moves, not tuned.
- Spikes by the same gauge rules as the coins, with levels 3% and 6% over the sign, a 3% move back to end one and a 4% fall as the test.
- The sign's edge over random days is small; the page says so. Study: `claude/Dip Buy SP500 Study.md` in the project files.
- Its close arrives hours after the coins' day, so `history/alerts.json` keeps its own last day under `stocks`. The crypto cut signal is hidden on its page.

### Gold and silver (`METALS` in `build/build.js`, `metals` in data.json, `#gold`, `#silver`)
- **Watch only.** Each has its own regime and sign, by BTC's rules on trading days. Levels at the sign, -3% and -6% for gold (test target +4%), -5% and -10% for silver (+6%), 90 calendar days; a new dip after a 3% or 5% recovery. These are BTC's steps cut to each metal's daily moves, not tuned.
- Spikes by the same gauge rules, with the same steps going up.
- The bar for a buy plan was set before the test: ahead of random days in 2001-08, 2009-18 and 2019-26, and still a gain one day late. Neither passed. Study: `claude/Dip Buy Gold Silver Study.md` in the project files.
- Daily candles only, so there is no "price now". A day closes at 17:00 New York. Their last checked day is kept under `stocks` in `history/alerts.json`.

### Market gauges (`reference/gauges.js`, `GAUGES` in `build/build.js`)
TOTAL, TOTAL2ES, USDT.D and USDT.D + USDC.D (`#total`, `#total2es`, `#usdtd`, `#usdtusdc`). They say "crypto is in a dip" and are never a buy sign: no buy levels.
- **Stablecoin gauges have two readings.** A spike (a high, crypto is in a dip) means money is moving into stablecoins. Their own dip (`dip` in data.json) uses the same rules the normal way up, with 3 levels going down. Both send emails. The two can overlap because each lasts until an 8% move back.
- **Levels:** 3 dip levels, as far apart as BTC's: the sign's close, then 8% and 16% deeper (over it for the two that rise). Reached on a daily close, before a 10% bounce and within 90 days.
- **Sign:** BTC's three checks on the gauge's own closes. USDT.D and USDT.D + USDC.D rise when crypto falls, so theirs are turned upside down: highest close in 7 days, RSI(7) over 55, close over the 20-day SMA.
- A new dip counts as separate once a day has closed 8% back from the furthest close since the last sign. The regime shown is BTC's.
- The record shows a 10% bounce within 90 days, the furthest close before it, and BTC 30 days later, next to the same numbers from any day. The bounce rates are about equal, so a sign marks a dip and does not predict its end.

### Touched note (`build/touched.js`)
A level or next-sign line that price passed during a day, without the close that counts, gets a line above its table, such as "The next sign's line ($50,000) was touched: price went up to $51,692 on 31 Dec. A sign needs the daily close there." It uses closed 1H candles (hourly closes for USDT.D + USDC.D). It is only a note: levels, signs, records and emails do not change. `node tests/touched.js` checks it.

## Data
Market-Data `binance/BTCUSDT/1D`, with `tv/COINBASE_BTCUSD/1D` before 17 Aug 2017, and `binance/BTCUSDT/1H` for "BTC now" only. SOL, ETH and BNB use their own `binance/<coin>USDT` 1D and 1H.

S&P 500: `tv/SP_SPX/1D` and `1H`, with the public repo stock-data's `SP_DLY_SPX, 1D_all.csv` before 2 Dec 2010. If either cannot be read, it keeps its last good reading and the coins still update. `freshness.json` lists the stock-data file under `other_sources`, because Market-Data's Check dashboards looks up everything in `series`, and a kept reading under `kept`, which that check flags.

Gold and silver: `tv/TVC_GOLD/1D` and `tv/TVC_SILVER/1D` (TradingView TVC:GOLD and TVC:SILVER from 2008, signs from 2009). The owner's PC uploads new days to Market-Data once a day, and its import starts this build. If either cannot be read, both keep their last good reading and the rest still updates.

Gauges: `tv/CRYPTOCAP_<gauge>/1D` (history), later days from closed 4H candles (20:00 UTC close), and 1H for "now" only. They are uploaded from the owner's PC, so they can lag the coins. If they cannot be read, they keep their last good reading and the coins still update. TOTAL2ES has 18 missing days (2020, 2022): each repeats the close before it and is never a sign.

- `node build/build.js <market-data dir> [--stocks=<stock-data dir>] [--force]` writes `public/data.json` and `public/freshness.json`. It skips when no input changed, and a failure keeps the last good data.
- `node tests/render.js` (needs jsdom) must pass before a deploy.
- `node tests/regime.js` checks the cut signal's changes, record and next edge.
- `node tests/gauges.js [market-data dir]` checks the gauge rules in both directions, and that BTC's own closes give exactly the BTC page's dips, checks, next sign and levels.
- `node tests/parity.js <candles.csv> <data.json>` compares BTC in a build with the rules run on another copy of the candles.
- `node tests/study.js <market-data dir> [<stock-data dir>]` checks every coin's totals to 22 Dec 2026 against the study that picked the rules.

## Alert emails (`build/alerts.js`)
- One email per new dip sign on a closed day, all coins together. The workflow opens a GitHub issue that mentions the owner, and GitHub emails it.
- BTC, SOL and the S&P 500 in a bull or mixed market: "BUY SIGN" with the three buy prices. ETH, BNB, gold, silver and any coin in a bear market: "Watch only, not a buy".
- Later signs in the same dip send nothing, except the first one that counts as a buy after the market leaves bear.
- Coin and S&P 500 spikes: the first sign of each new spike, "Spike sign, not a sell signal", in the same email as other signs.
- Market gauges: the first sign of each new dip on any of the four, in the same email as the coins when both are new. It reads "Crypto dip sign, not a buy". The stablecoin gauges email on a spike and on their own dip ("Stablecoin dip sign, not a buy").
- Cut signal: its own email, "CUT SIGNAL ON" or "CUT SIGNAL OFF", on each change.
- `history/alerts.json` holds the last day checked, for the coins and for each gauge (gauges can arrive later). Every day after it is checked, so a late build still reports its signs. No file: the next build only records the day.
- `node tests/alerts.js` checks the rules. Run the workflow with `test_email` for a test email.

## Builds
Market-Data import (its `dashboards.json`), the Refresh button (`/api/dip-buy/refresh`), a push to main, and 01:35 UTC daily.
Secrets: `MARKET_DATA_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
