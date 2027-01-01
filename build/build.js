#!/usr/bin/env node
/* Dip Buy build: reads BTC, SOL, ETH and BNB candles, the S&P 500, gold, silver and the market gauges from Market-Data, runs the dip rules
   (reference/engine.js for coins, reference/regime.js for the cut signal, reference/gauges.js for gauges) and writes public/data.json + public/freshness.json.
   Usage: node build/build.js <market-data dir> [--stocks=<stock-data dir>] [--force] [--now=<unix s>] [--out=<dir>]
   - Days: Binance BTCUSDT 1D, with Coinbase BTCUSD 1D before Binance starts (17 Aug 2017). Closed days only.
   - The other coins start at their first Binance day. All read the regime from BTC. ETH and BNB also use BTC's buy sign.
   - "Price now" is the close of the newest closed 1H candle. It never changes the regime, the sign or the results.
   - Gauges: TradingView 1D history, then days made from closed 4H candles (a day is complete once its 20:00 UTC candle closed).
     They come from the owner's PC and can lag, so each gauge has its own last day and may be behind the coins.
     If they cannot be read, they keep their last good reading and the coins still update.
   - S&P 500: Market-Data tv/SP_SPX from Dec 2010, with stock-data's older days before it. Trading days only, and it can lag like the gauges.
     Its own regime and sign; if it cannot be read it keeps its last good reading.
   - Gold and silver: Market-Data tv/TVC_GOLD and tv/TVC_SILVER, daily only, so there is no "price now". Kept like the S&P 500 if they cannot be read.
   - If a coin input fails the build stops before writing, so the last good data stays. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { gauge } = require('../reference/gauges');
const { cut } = require('../reference/regime');
const { touched } = require('./touched');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const opt = (k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a && a.slice(k.length + 3); };
const MD = path.resolve(args.find((a) => !a.startsWith('--')) || 'md');
const OUT = path.resolve(opt('out') || path.join(ROOT, 'public'));
const STOCKDATA = path.resolve(opt('stocks') || 'stock-data');
const NOW = +(opt('now') || Math.floor(Date.now() / 1000));
const H = 3600, DAY = 24 * H;
const START = Date.UTC(2016, 0, 1) / 1000; // the plan starts in 2018; two earlier years fill the 200-day average (older Coinbase days have gaps)

// rules: what differs from BTC's (study: claude/Dip Buy ETH SOL BNB Study.md). typical: full years that were not bear years.
// market: the coin whose regime counts. watch: why the page shows and scores the signs but gives no buy plan. since: the day a watch-only coin's rules were set; signs from then on are the real test.
// Every coin also shows its spikes: the opposite of a dip, read from its own closes by the gauge rules turned upside down (owner, 28 Dec 2026: whatever the test said).
const COINS = [
  { coin: 'BTC', market: 'BTC', rules: {}, typical: [2019, 2020, 2021, 2023, 2024, 2025] },
  { coin: 'SOL', market: 'BTC', rules: { FROM: 2021 }, typical: [2023, 2024, 2025] },
  { coin: 'ETH', market: 'BTC', rules: { marketSign: true, STEPS: [0, 0.06, 0.12], REARM: 0.08, TARGET: 0.12 }, typical: [2019, 2020, 2021, 2023, 2024, 2025], since: '2026-12-23',
    watch: "Buying ETH on BTC's sign gained 36% of one full amount in the 2024 to 2026 test (22 trades), but lost 17% when bought one day later. That is too fragile to trust." },
  { coin: 'BNB', market: 'BTC', rules: { marketSign: true, TARGET: 0.15, MAX_DAYS: 180 }, typical: [2019, 2020, 2021, 2023, 2024, 2025], since: '2026-12-23',
    watch: "Buying BNB on BTC's sign gained 124% of one full amount in the 2024 to 2026 test (22 trades), but random days gained 83%. Much of it was BNB rising anyway." }
];
// stock indexes: the same plan on trading days, with their own regime and sign. BTC's steps and target are cut to the S&P 500's daily moves, which are
// about a third of BTC's (8, 16 and 10% become 3, 6 and 4%). Nothing else was tuned. study: fixed results to 24 Dec 2026 (claude/Dip Buy SP500 Study.md).
const STOCKS = [
  { id: 'SPX', name: 'S&P 500', feed: 'SP_SPX', old: 'SP_DLY_SPX', rules: { sessions: true, FROM: 2006, STEPS: [0, 0.03, 0.06], TARGET: 0.04 }, typical: [2006, 2007, 2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2021, 2023, 2024, 2025],
    spike: { steps: [0, 0.03, 0.06], rearm: 0.03, bounce: 0.04 },
    study: 'BTC\'s three checks, unchanged. On the S&P 500 their edge is small: the buys beat 69% of random-day buys in the same kind of market up to 2018, and 79% since. Bought one day late, that edge was gone. Much of the gain is the index rising over time.' }
];
// metals: each with its own regime and sign, watch only. Steps and target are BTC's cut to each one's daily moves (gold moves about a third of BTC, silver about 0.6).
// The bar for a buy plan was set before the test: ahead of random days in 2001-08, 2009-18 and 2019-26, and still a gain one day late. Neither passed.
// Fixed results to 30 Dec 2026 (claude/Dip Buy Gold Silver Study.md).
const METALS = [
  { id: 'GOLD', name: 'Gold', feed: 'TVC_GOLD', rules: { sessions: true, FROM: 2009, STEPS: [0, 0.03, 0.06], TARGET: 0.04 }, spike: { steps: [0, 0.03, 0.06], rearm: 0.03, bounce: 0.04 }, since: '2027-01-01',
    watch: 'Since 2019 these buys gained 7% of one full amount (46 trades), but random days in the same kind of market gained 21%. From 2009 to 2018 it was 17% against 26%. So the sign did not help.',
    study: 'BTC\'s three checks, unchanged, on gold\'s own closes. Gold moves about a third as much a day as BTC, so the steps are 3% and 6%, not 8% and 16%.' },
  { id: 'SILVER', name: 'Silver', feed: 'TVC_SILVER', rules: { sessions: true, FROM: 2009, STEPS: [0, 0.05, 0.10], TARGET: 0.06 }, spike: { steps: [0, 0.05, 0.10], rearm: 0.05, bounce: 0.06 }, since: '2027-01-01',
    watch: 'Since 2019 these buys gained 76% of one full amount (42 trades), against 40% from random days. But from 2009 to 2018 they gained only 7%, the same as random days, and lost 23% when bought one day later. That is too uneven to trust.',
    study: 'BTC\'s three checks, unchanged, on silver\'s own closes. Silver moves a bit over half as much a day as BTC, so the steps are 5% and 10%, not 8% and 16%.' }
];
// market gauges: a dip sign only, never a buy. up: rises when crypto dips. parts: added together. from: the first year whose signs have the 230 days of history they need.
// dip_study: how the gauge's own dips did as a signal to cut crypto, fixed results to 23 Dec 2026 (claude/Stablecoin Dips As A Crypto Cut Signal Study.md).
const GAUGES = [
  { id: 'TOTAL', name: 'TOTAL', what: 'the whole crypto market cap', parts: ['TOTAL'], from: 2018 },
  { id: 'TOTAL2ES', name: 'TOTAL2ES', what: 'the crypto market cap without BTC and stablecoins', parts: ['TOTAL2ES'], from: 2018 },
  { id: 'USDTD', name: 'USDT.D', what: "Tether's share of the crypto market cap", up: true, parts: ['USDT.D'], from: 2018, dip_study: { dips: 40, top10: 18, cut: -5.2, any: -5.1 } },
  { id: 'USDTUSDC', name: 'USDT.D + USDC.D', what: "Tether's and USDC's share of the crypto market cap", up: true, parts: ['USDT.D', 'USDC.D'], from: 2020, dip_study: { dips: 37, top10: 19, cut: -7.5, any: -6.7 } }
];
const TV = [...new Set(GAUGES.flatMap((g) => g.parts))];
const INPUTS = [{ id: 'tv/COINBASE_BTCUSD/1D', tf: '1D', period_s: DAY, frozen: true }].concat(...COINS.map(({ coin }) => [
  { id: `binance/${coin}USDT/1D`, tf: '1D', period_s: DAY, name: coin + ' daily candle', limit_h: 27 },
  { id: `binance/${coin}USDT/1H`, tf: '1H', period_s: H, name: coin + ' hourly price', limit_h: 3 }
]), ...STOCKS.map(({ id, name, feed, old }) => [
  { id: `stock/${id}/1D`, file: `${old}, 1D_all.csv`, tf: '1D', period_s: DAY, group: 'stocks' },
  { id: `tv/${feed}/1D`, tf: '1D', period_s: DAY, name: name + ' daily candle', limit_h: 108, group: 'stocks' }, // a long weekend is 100 hours
  { id: `tv/${feed}/1H`, tf: '1H', period_s: H, name: name + ' hourly price', limit_h: 108, group: 'stocks' }
]), ...METALS.map(({ name, feed }) => ({ id: `tv/${feed}/1D`, tf: '1D', period_s: DAY, name: name + ' daily candle', limit_h: 108, group: 'metals' })), ...TV.map((sym) => [
  { id: `tv/CRYPTOCAP_${sym}/1D`, tf: '1D', period_s: DAY, frozen: true, gauge: true },
  { id: `tv/CRYPTOCAP_${sym}/4H`, tf: '4H', period_s: 4 * H, name: sym + ' 4-hour candle', limit_h: 30, gauge: true },
  { id: `tv/CRYPTOCAP_${sym}/1H`, tf: '1H', period_s: H, name: sym + ' hourly value', limit_h: 30, gauge: true }
]));

function read(inp) {
  const [src, sym, tf] = inp.id.split('/');
  const rows = fs.readFileSync(inp.file ? path.join(STOCKDATA, inp.file) : path.join(MD, 'data', src, `${sym}_${tf}.csv`), 'utf8').trim().split('\n').slice(1).map((line) => {
    const p = line.split(',');
    const t = /^\d{4}-\d\d-\d\d/.test(p[0]) ? Date.parse(p[0].slice(0, 10) + 'T00:00:00Z') / 1000 : +p[0];
    return { t, open: +p[1], high: +p[2], low: +p[3], close: +p[4] };
  }).filter((r) => r.t + inp.period_s <= NOW).sort((a, b) => a.t - b.t);
  if (!rows.length) throw new Error(inp.id + ' has no closed candles');
  const bad = rows.find((r) => ![r.t, r.open, r.high, r.low, r.close].every((v) => Number.isFinite(v) && v > 0));
  if (bad) throw new Error(`${inp.id} has a bad candle at ${bad.t}`);
  return rows;
}

// the engine was written for a browser and reads the clock itself, so it gets a window and this build's time
function engine() {
  const code = fs.readFileSync(path.join(ROOT, 'reference/engine.js'), 'utf8');
  const Clock = class extends Date { static now() { return NOW * 1000; } };
  const window = {};
  new Function('window', 'Date', code)(window, Clock);
  return window.DIP;
}

// a gauge or spike reading, with the levels it passed only during a day (build/touched.js)
const passed = (g, hourly) => ({ ...g, levels: touched(g.levels, hourly, { up: g.up, signDay: g.now.dip_day, lastDay: g.now.day, open: g.dips[g.dips.length - 1].open }) });

// the market gauges, read against BTC's regime and closes
function readGauges(DIP, btc, rowsOf) {
  const gauges = {};
  const regimes = DIP.regimes(btc), btcClose = new Map(btc.map((r) => [r.t, r.close]));
  const days = (sym) => {
    const daily = rowsOf(`tv/CRYPTOCAP_${sym}/1D`).filter((r) => r.t >= START), end = daily[daily.length - 1].t;
    return daily.concat(rowsOf(`tv/CRYPTOCAP_${sym}/4H`).filter((r) => r.t % DAY === 20 * H && r.t - 20 * H > end).map((r) => ({ ...r, t: r.t - 20 * H })));
  };
  // parts are added on the days (or hours) that all of them have
  const add = (lists) => { const [first, ...rest] = lists.map((l) => new Map(l.map((r) => [r.t, r.close]))); return [...first].filter(([t]) => rest.every((m) => m.has(t))).map(([t, x]) => ({ t, close: rest.reduce((a, m) => a + m.get(t), x) })); };
  // two parts can peak at different minutes, so their sum is read at hourly closes only
  const hours = (parts) => (parts.length === 1 ? rowsOf(`tv/CRYPTOCAP_${parts[0]}/1H`) : add(parts.map((sym) => rowsOf(`tv/CRYPTOCAP_${sym}/1H`))).map((r) => ({ ...r, high: r.close, low: r.close })));
  for (const { id, name, what, up, parts, from, dip_study } of GAUGES) {
    // a day BTC has not closed yet cannot be read for its regime
    const rows = add(parts.map(days)).filter((r) => regimes.has(r.t) || r.t < btc[btc.length - 1].t), opts = { from, btc: btcClose, regimes, tools: DIP };
    const hourly = hours(parts), last = hourly[hourly.length - 1];
    const g = passed(gauge(rows, { ...opts, up }), hourly);
    // a stablecoin gauge has two readings: its spike (above) and its own dip, by the same rules the normal way up
    if (up) { const { chart, ...own } = passed(gauge(rows, opts), hourly); g.dip = { ...own, study: dip_study, signs: chart.filter((p) => p.sign).map((p) => p.day) }; }
    gauges[id] = { name, what, ...g, now: { ...g.now, value_now: last.close, value_t: last.t + H } };
  }
  return gauges;
}

// one coin or index run through the rules: what its page shows. price: { price_now, price_t }
function reading(E, h, typical, price, hourly) {
  const years = E.years(h, []), quiet = years.filter((y) => typical.includes(+y.year));
  const now = E.now(h, [])[0], dips = E.dips(h, []);
  return { rules: { rsi_max: E.RSI_MAX, target_pct: Math.round(E.TARGET * 100), max_days: E.MAX_DAYS, rearm_pct: Math.round(E.REARM * 100), steps_pct: E.STEPS.map((x) => Math.round(x * 100)), from: E.FROM },
    now: { ...now, ...price }, dips,
    levels: touched(E.levels(h, []), hourly, { signDay: now.dip_day, lastDay: now.day, open: dips[dips.length - 1].result === 'open' }), years, chart: E.chart(h, []),
    buy_average: quiet.reduce((a, y) => a + y.buys, 0) / quiet.length };
}

// the opposite of a dip on the same closes. Its "btc" column is the coin or index itself, 30 days later
function spikes(h, hourly, opts) {
  const { chart, ...s } = passed(gauge(h, { up: true, btc: new Map(h.map((r) => [r.t, r.close])), ...opts }), hourly);
  return { ...s, signs: chart.filter((p) => p.sign).map((p) => p.day) };
}

function readStocks(DIP, rowsOf) {
  const stocks = {};
  for (const { id, name, feed, rules, typical, study, spike } of STOCKS) {
    const daily = rowsOf(`tv/${feed}/1D`), h = rowsOf(`stock/${id}/1D`).filter((r) => r.t < daily[0].t).concat(daily), hourly = rowsOf(`tv/${feed}/1H`), last = hourly[hourly.length - 1], end = h[h.length - 1];
    // the last candle of a session is half an hour long: the one that starts 15:30 in New York, or on a short day the one that ends at the day's close
    const half = new Date(last.t * 1000).toLocaleTimeString('en-GB', { timeZone: 'America/New_York' }).startsWith('15:30') || (last.t - last.t % DAY === end.t && last.close === end.close);
    const E = DIP.make(rules);
    stocks[id] = { name, index: true, market: id, watch: null, sign_from: id, since: null, study, ...reading(E, h, typical, { price_now: last.close, price_t: last.t + (half ? H / 2 : H) }, hourly),
      spike: spikes(h, hourly, { from: rules.FROM, regimes: E.regimes(h), tools: DIP, sessions: true, ...spike }) };
  }
  return stocks;
}

// daily candles only. They also show a spike level that was passed during a day without the close
function readMetals(DIP, rowsOf) {
  return Object.fromEntries(METALS.map(({ id, name, feed, rules, watch, study, since, spike }) => {
    const h = rowsOf(`tv/${feed}/1D`), E = DIP.make(rules), r = reading(E, h, [], {}, h), full = r.years.filter((y) => y.year !== 'Total' && y.year !== r.now.day.slice(0, 4) && y.buys >= y.watch);
    return [id, { name, metal: true, source: feed.replace('_', ':'), market: id, watch, sign_from: id, since, study, ...r, buy_average: full.reduce((a, y) => a + y.buys, 0) / full.length,
      spike: spikes(h, h, { from: rules.FROM, regimes: E.regimes(h), tools: DIP, sessions: true, ...spike }) }];
  }));
}

function main() {
  let gaugeError = null; const groupError = {};
  const data = INPUTS.map((inp) => { try { return read(inp); } catch (e) { if (inp.gauge) gaugeError = e; else if (inp.group) groupError[inp.group] = e; else throw e; return null; } });
  const rowsOf = (id) => data[INPUTS.findIndex((inp) => inp.id === id)];
  const DIP = engine(), coins = {};
  const history = (coin) => {
    const daily = rowsOf(`binance/${coin}USDT/1D`);
    return coin === 'BTC' ? rowsOf('tv/COINBASE_BTCUSD/1D').filter((r) => r.t >= START && r.t < daily[0].t).concat(daily) : daily;
  };
  const btc = history('BTC');
  const regimes = DIP.regimes(btc);
  for (const { coin, market, rules, typical, watch, since } of COINS) {
    const h = history(coin), hourly = rowsOf(`binance/${coin}USDT/1H`), last = hourly[hourly.length - 1];
    coins[coin] = { market, watch: watch || null, sign_from: rules.marketSign ? market : coin, since: since || null,
      ...reading(DIP.make({ ...rules, market: market === coin ? null : btc }), h, typical, { price_now: last.close, price_t: last.t + H }, hourly) };
    coins[coin].spike = spikes(h, hourly, { from: coins[coin].rules.from, regimes, tools: DIP });
  }
  const signal = cut(btc, regimes, 2018);
  if (new Set(Object.values(coins).map((c) => c.now.day)).size > 1) throw new Error('The coins do not end on the same day');

  // a gauge problem must not hold back the coins and their alerts: the gauges keep their last good reading
  const file = path.join(OUT, 'data.json'), old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  let gauges;
  try { if (gaugeError) throw gaugeError; gauges = readGauges(DIP, btc, rowsOf); } catch (e) {
    if (!old || !old.gauges) throw e;
    console.log(`::warning::${e.message}. The market gauges keep their last good reading.`); gauges = old.gauges;
  }

  // the same for the stock indexes and for the metals, each on its own
  const kept = [];
  const group = (key, what, list, make) => { try { if (groupError[key]) throw groupError[key]; return make(DIP, rowsOf); } catch (e) {
    console.log(`::warning::${e.message}. ${what} keep their last good reading.`);
    kept.push(...list.map(({ id, name }) => ({ id, why: `${name}: ${e.message}` }))); return (old && old[key]) || {};
  } };
  const stocks = group('stocks', 'The stock indexes', STOCKS, readStocks), metals = group('metals', 'Gold and silver', METALS, readMetals);

  const rules = fs.readFileSync(path.join(ROOT, 'reference/engine.js')) + fs.readFileSync(path.join(ROOT, 'reference/gauges.js')) + fs.readFileSync(path.join(ROOT, 'reference/regime.js')) + fs.readFileSync(path.join(__dirname, 'touched.js')) + fs.readFileSync(__filename);
  const sig = crypto.createHash('sha1').update(rules + JSON.stringify({ coins, stocks, metals, cut: signal, gauges })).digest('hex');
  if (!args.includes('--force') && old && old.sig === sig) { console.log('No input changed. Nothing to do.'); return; }

  const all = INPUTS.map((inp, i) => {
    const rows = data[i];
    if (!rows) return { series: inp.id, tf: inp.tf, period_s: inp.period_s, built_from: null, last_close: null, rows: 0 };
    const end = rows[rows.length - 1].t;
    return { series: inp.id, tf: inp.tf, period_s: inp.period_s, built_from: end, last_close: end + inp.period_s, ...(inp.frozen ? { frozen: true } : { rows: rows.length }) };
  });
  // Market-Data's check looks up every entry of `series` in Market-Data, so files from another repo are listed apart, under `other_sources`.
  // `kept` tells the same check that a page is on its last good reading, even when Market-Data itself is current
  const series = all.filter((_, i) => !INPUTS[i].file);
  const other_sources = INPUTS.flatMap((inp, i) => (inp.file ? [{ id: inp.id, repo: 'mbzazad-max/stock-data', file: inp.file, use: 'only the days before Market-Data starts', last_close: all[i].last_close }] : []));
  const checks = INPUTS.map((inp, i) => ({ name: inp.name, age_h: all[i].last_close == null ? null : +((NOW - all[i].last_close) / H).toFixed(2), limit_h: inp.limit_h })).filter((c) => c.name);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ sig, generated: NOW, coins, stocks, metals, cut: signal, gauges }));
  fs.writeFileSync(path.join(OUT, 'freshness.json'), JSON.stringify({ generated: new Date(NOW * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC', checked_at: NOW, checks, series, other_sources, ...(kept.length ? { kept } : {}) }, null, 1));
  for (const [k, { now, dips }] of Object.entries({ ...coins, ...stocks, ...metals })) console.log(`Built ${k}: ${now.day} close ${now.close}, ${now.regime} (${now.points} of 3), sign ${now.sign ? 'yes' : 'no'}, ${dips.length} dips.`);
  console.log(`Built the cut signal: ${signal.on ? 'on' : 'off'} since ${signal.since}.`);
  for (const g of Object.values(gauges)) console.log(`Built ${g.name}: ${g.now.day} ${g.now.value}, sign ${g.now.sign ? 'yes' : 'no'} (${g.now.checks_met} of 3), ${g.dips.length} dips.` + (g.dip ? ` Its own dip: sign ${g.dip.now.sign ? 'yes' : 'no'} (${g.dip.now.checks_met} of 3), ${g.dip.dips.length} dips.` : ''));
}

try { main(); } catch (e) { console.log('::error::' + e.message + '. Nothing changed; the last good data stays.'); process.exit(1); }
