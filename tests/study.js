/* The dashboard's SOL, ETH and BNB results must match the study that picked their rules (candles to 22 Dec 2026).
   Gold and silver: 2009 to 2025 (claude/dipbuy/metals/study.txt).
   With stock-data given, the S&P 500 too (candles to 24 Dec 2026, claude/dipbuy/sp500/study.txt).
   Usage: node tests/study.js <market-data dir> [<stock-data dir>]. Expected numbers: claude/dipbuy/coins/robust.txt, fit.txt and strength_robust.txt. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'dip-'));
execFileSync('node', [path.join(__dirname, '../build/build.js'), process.argv[2], ...(process.argv[3] ? ['--stocks=' + process.argv[3]] : []), '--now=' + Date.UTC(2026, 11, 23, 1) / 1000, '--out=' + out]);
const { coins, stocks, metals } = JSON.parse(fs.readFileSync(path.join(out, 'data.json'), 'utf8'));
// every dip: trades, hits, sum; one at a time: trades, hits, sum
const WANT = { BTC: [66, 58, 211, 45, 38, 152], SOL: [52, 49, 220, 38, 34, 130], ETH: [62, 54, 254, 48, 38, 125], BNB: [62, 52, 301, 35, 28, 112] };
for (const [k, want] of Object.entries(WANT)) {
  const t = coins[k].years.find((y) => y.year === 'Total');
  assert.deepStrictEqual([t.buys, t.every_hit, Math.round(t.every_sum), t.single_buys, t.single_hit, Math.round(t.single_sum)], want, k);
}
console.log('Same as the study: ' + Object.keys(WANT).join(', ') + '.');
// gold and silver (claude/dipbuy/metals/study.txt): 2009 to 2025 does not change with new candles
for (const [k, want] of Object.entries({ GOLD: [84, 55.2], SILVER: [73, 72.8] })) {
  const y = metals[k].years.filter((x) => +x.year <= 2025), sum = (f) => y.reduce((a, x) => a + x[f], 0);
  assert.deepStrictEqual([y.length, sum('buys'), +sum('every_sum').toFixed(1)], [17, ...want], k);
}
console.log('Gold and silver as in the study.');
if (process.argv[3]) {
  // the years up to 2025 do not change with new candles
  const y = stocks.SPX.years.filter((x) => +x.year <= 2025), sum = (k) => y.reduce((a, x) => a + x[k], 0);
  assert.deepStrictEqual([y.length, sum('buys'), +sum('every_sum').toFixed(1)], [20, 118, 117.8], 'S&P 500');
  console.log('S&P 500 as in the study.');
}
