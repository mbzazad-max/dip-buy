/* BTC on the dashboard must give the same regime, sign, levels, dips and results as the rules run on their own.
   Usage: node tests/parity.js <candles.csv> <data.json>   (candles.csv: t,open,high,low,close, as saved with the "BTC dip plan" artifact)
   Compares every dip, trade and yearly total; values that depend on the live price or on days after the file ends are left out. */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const window = {};
new Function('window', fs.readFileSync(path.join(__dirname, '../reference/engine.js'), 'utf8'))(window);
const rows = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').slice(1).map((l) => { const p = l.split(','); return { t: +p[0], open: +p[1], high: +p[2], low: +p[3], close: +p[4] }; });
const D = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')).coins.BTC;
const DIP = window.DIP, plain = (x) => JSON.parse(JSON.stringify(x));
const { price_now, price_t, ...now } = D.now, { price_now: _, ...want } = DIP.now(rows, [])[0];
assert.deepStrictEqual(now, plain(want), 'today');
for (const k of ['levels', 'dips', 'years', 'chart']) assert.deepStrictEqual(D[k], plain(DIP[k](rows, [])), k);
console.log(`Same: today, ${D.levels.length} levels, ${D.dips.length} dips, ${D.years.length} yearly lines, ${D.chart.length} chart days.`);
