/* The dashboard's SOL, ETH and BNB results must match the study that picked their rules (candles to 22 Dec 2026).
   Usage: node tests/study.js <market-data dir>. Expected numbers: claude/dipbuy/coins/robust.txt, fit.txt and strength_robust.txt. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'dip-'));
execFileSync('node', [path.join(__dirname, '../build/build.js'), process.argv[2], '--now=' + Date.UTC(2026, 11, 23, 1) / 1000, '--out=' + out]);
const { coins } = JSON.parse(fs.readFileSync(path.join(out, 'data.json'), 'utf8'));
// every dip: trades, hits, sum; one at a time: trades, hits, sum
const WANT = { BTC: [66, 58, 211, 45, 38, 152], SOL: [52, 49, 220, 38, 34, 130], ETH: [62, 54, 254, 48, 38, 125], BNB: [62, 52, 301, 35, 28, 112] };
for (const [k, want] of Object.entries(WANT)) {
  const t = coins[k].years.find((y) => y.year === 'Total');
  assert.deepStrictEqual([t.buys, t.every_hit, Math.round(t.every_sum), t.single_buys, t.single_hit, Math.round(t.single_sum)], want, k);
}
console.log('Same as the study: ' + Object.keys(WANT).join(', ') + '.');
