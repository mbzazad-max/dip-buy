#!/usr/bin/env node
/* Dip Buy build: reads BTC candles from Market-Data, runs the dip plan rules (reference/engine.js, unchanged)
   and writes public/data.json + public/freshness.json.
   Usage: node build/build.js <market-data dir> [--force] [--now=<unix s>] [--out=<dir>]
   - Days: Binance BTCUSDT 1D, with Coinbase BTCUSD 1D before Binance starts (17 Aug 2017). Closed days only.
   - "BTC now" is the close of the newest closed 1H candle. It never changes the regime, the sign or the results.
   - If anything fails the build stops before writing, so the last good data stays. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const opt = (k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a && a.slice(k.length + 3); };
const MD = path.resolve(args.find((a) => !a.startsWith('--')) || 'md');
const OUT = path.resolve(opt('out') || path.join(ROOT, 'public'));
const NOW = +(opt('now') || Math.floor(Date.now() / 1000));
const H = 3600, DAY = 24 * H;
const START = Date.UTC(2016, 0, 1) / 1000; // the plan starts in 2018; two earlier years fill the 200-day average (older Coinbase days have gaps)

const INPUTS = [
  { id: 'tv/COINBASE_BTCUSD/1D', tf: '1D', period_s: DAY, frozen: true },
  { id: 'binance/BTCUSDT/1D', tf: '1D', period_s: DAY, name: 'BTC daily candle', limit_h: 27 },
  { id: 'binance/BTCUSDT/1H', tf: '1H', period_s: H, name: 'BTC hourly price', limit_h: 3 }
];

function read(inp) {
  const [src, sym, tf] = inp.id.split('/');
  const rows = fs.readFileSync(path.join(MD, 'data', src, `${sym}_${tf}.csv`), 'utf8').trim().split('\n').slice(1).map((line) => {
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

function main() {
  const [old, daily, hourly] = INPUTS.map(read);
  const history = old.filter((r) => r.t >= START && r.t < daily[0].t).concat(daily);
  const DIP = engine();
  const last = hourly[hourly.length - 1];
  const now = { ...DIP.now(history, [])[0], price_now: last.close, price_t: last.t + H };
  const years = DIP.years(history, []);
  // full years that were not bear years
  const typical = years.filter((y) => ['2019', '2020', '2021', '2023', '2024', '2025'].includes(y.year));
  const result = { now, levels: DIP.levels(history, []), dips: DIP.dips(history, []), years, chart: DIP.chart(history, []),
    buy_average: typical.reduce((a, y) => a + y.buys, 0) / typical.length };

  const rules = fs.readFileSync(path.join(ROOT, 'reference/engine.js')) + fs.readFileSync(__filename);
  const sig = crypto.createHash('sha1').update(rules + JSON.stringify([history, last])).digest('hex');
  const file = path.join(OUT, 'data.json');
  if (!args.includes('--force') && fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).sig === sig) { console.log('No input changed. Nothing to do.'); return; }

  const series = INPUTS.map((inp, i) => {
    const rows = [old, daily, hourly][i], end = rows[rows.length - 1].t;
    return { series: inp.id, tf: inp.tf, period_s: inp.period_s, built_from: end, last_close: end + inp.period_s, ...(inp.frozen ? { frozen: true } : { rows: rows.length }) };
  });
  const checks = INPUTS.map((inp, i) => ({ name: inp.name, age_h: +((NOW - series[i].last_close) / H).toFixed(2), limit_h: inp.limit_h })).filter((c) => c.name);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ sig, generated: NOW, ...result }));
  fs.writeFileSync(path.join(OUT, 'freshness.json'), JSON.stringify({ generated: new Date(NOW * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC', checked_at: NOW, checks, series }, null, 1));
  console.log(`Built: ${now.day} close ${now.close}, ${now.regime} (${now.points} of 3), sign ${now.sign ? 'yes' : 'no'}, ${result.dips.length} dips.`);
}

try { main(); } catch (e) { console.log('::error::' + e.message + '. Nothing changed; the last good data stays.'); process.exit(1); }
