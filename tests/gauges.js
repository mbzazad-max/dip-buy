/* The gauge dip rules (reference/gauges.js) on made-up days: both directions, separate dips, a missing day and what happened next. */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { gauge } = require('../reference/gauges');
const window = {};
new Function('window', fs.readFileSync(path.join(__dirname, '../reference/engine.js'), 'utf8'))(window);
const tools = window.DIP, DAY = 86400, T0 = Date.UTC(2020, 0, 1) / 1000;

// 300 calm days, a 20% fall over 5 days, a full recovery, then calm again
const path1 = [...Array(300).fill(0).map((_, i) => 100 + (i % 2)), 96, 92, 88, 84, 80, 85, 90, 95, 100, ...Array(120).fill(0).map((_, i) => 100 + (i % 2))];
const run = (closes, up, skip) => gauge(closes.map((close, i) => ({ t: T0 + i * DAY, close })).filter((_, i) => i !== skip), { up, from: 2020, tools,
  btc: new Map(closes.map((_, i) => [T0 + i * DAY, 1000 + i])), regimes: new Map(closes.map((_, i) => [T0 + i * DAY, 'bear'])) });
const day = (i) => new Date((T0 + i * DAY) * 1000).toISOString().slice(0, 10);

const fall = run(path1, false), first = fall.dips.find((d) => d.day === day(300));
assert(first, 'the first low close of the fall starts a dip');
assert.strictEqual(fall.dips.filter((d) => d.day > day(299) && d.day < day(309)).length, 1, 'one fall is one dip');
assert.deepStrictEqual([first.worst, first.bounced, first.open], [80, null, false], 'lowest close after, and no 10% rise from 96');
assert.deepStrictEqual(first.levels.map((x) => +x.toFixed(2)), [96, 88.32, 80.64], 'levels at the sign, 8% and 16% under it');
assert.deepStrictEqual(first.reached, [day(300), day(302), day(304)], 'each level reached on the first close at or past it');
assert(Math.abs(first.btc - (1330 / 1300 - 1) * 100) < 1e-9, 'BTC 30 days later');
assert(!fall.now.in_dip || fall.dips[fall.dips.length - 1].day > day(309), 'the dip ends after an 8% rise');

// the mirror: a rising gauge signs on the same days when its closes are turned upside down
const rise = run(path1.map((x) => 200 - x), true);
assert(rise.dips.some((d) => d.day === day(300) && d.worst === 120 && +d.levels[1].toFixed(2) === 112.32 && d.reached[1] === day(303) && d.reached[2] === null), 'a rising gauge signs on the high');
assert.deepStrictEqual(rise.chart.filter((p) => p.sign).map((p) => p.day), fall.chart.filter((p) => p.sign).map((p) => p.day), 'same sign days both ways');

// a missing day repeats the close before it and is never a sign
const gap = run(path1, false, 302);
assert(!gap.chart.find((p) => p.day === day(302)).sign && gap.chart.find((p) => p.day === day(302)).close === 92);

// the next-sign value is the edge: a close there signs, a little less far does not
for (const [closes, up] of [[path1, false], [path1.map((x) => 200 - x), true]]) {
  const edge = run(closes, up).now.next_sign, out = up ? -1 : 1;
  assert(run([...closes, edge - out * 1e-6], up).now.sign && !run([...closes, edge + out * 0.01], up).now.sign, 'next sign value');
}

// real data: the sign days of the last year, checked again from the closes on the page
const { gauges } = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/data.json'), 'utf8'));
for (const g of Object.values(gauges)) g.chart.forEach((p, i, a) => {
  if (i < 19 || !p.sign) return;
  const s = g.up ? -1 : 1, c = a.slice(0, i + 1).map((x) => s * x.close);
  assert(c[i] <= Math.min(...c.slice(-7)) && c[i] < c.slice(-20).reduce((x, y) => x + y, 0) / 20, `${g.name} ${p.day}: a sign must be the 7-day extreme beyond the 20-day average`);
});
// a stablecoin gauge's own dip: the same check the normal way up, and never on a spike sign day
for (const g of Object.values(gauges)) if (g.dip) g.chart.forEach((p, i, a) => {
  if (i < 19 || !g.dip.signs.includes(p.day)) return;
  const c = a.slice(0, i + 1).map((x) => x.close);
  assert(!p.sign && c[i] <= Math.min(...c.slice(-7)) && c[i] < c.slice(-20).reduce((x, y) => x + y, 0) / 20, `${g.name} ${p.day}: its own dip sign must be the 7-day low under the 20-day average`);
});
console.log('Gauge dip rules hold in both directions.');

/* Same logic as BTC (owner, 24 Dec 2026): with Market-Data given, BTC's own closes go through the gauge rules and must give
   exactly what the BTC page shows. Upside down they must give the same sign days. Usage: node tests/gauges.js <market-data dir> */
if (process.argv[2]) {
  const read = (f) => fs.readFileSync(path.join(process.argv[2], 'data', f), 'utf8').trim().split('\n').slice(1).map((l) => { const p = l.split(','); return { t: /-/.test(p[0]) ? Date.parse(p[0].slice(0, 10) + 'T00:00:00Z') / 1000 : +p[0], open: +p[1], high: +p[2], low: +p[3], close: +p[4] }; });
  const live = read('binance/BTCUSDT_1D.csv').filter((r) => r.t + DAY <= Date.now() / 1000), START = Date.UTC(2016, 0, 1) / 1000;
  const rows = read('tv/COINBASE_BTCUSD_1D.csv').filter((r) => r.t >= START && r.t < live[0].t).concat(live);
  const btc = new Map(rows.map((r) => [r.t, r.close])), regimes = tools.regimes(rows), opts = { from: 2018, btc, regimes, tools };
  const B = tools.now(rows, [])[0], g = gauge(rows, opts), near = (a, b) => (a == null || b == null ? a === b : Math.abs(a - b) <= 1e-9 * Math.abs(b));
  const same = (a, b, what) => assert.deepStrictEqual(a, b, 'BTC through the gauge rules: ' + what);
  same(g.dips.map((d) => [d.day, d.regime]), tools.dips(rows, []).map((d) => [d.day, d.regime]), 'every dip and its regime');
  same(g.chart.filter((p) => p.sign).map((p) => p.day), tools.chart(rows, []).filter((p) => p.sign).map((p) => p.day), 'every sign day');
  same([g.now.sign, g.now.k1, g.now.k2, g.now.k3, g.now.last_sign], [B.sign, B.k1, B.k2, B.k3, B.last_sign], 'the three checks today');
  assert(near(g.now.rsi7, B.rsi7) && near(g.now.next_sign, B.next_sign_below) && near(g.now.over_at, B.same_dip_until), 'RSI, next sign and end of the dip');
  tools.levels(rows, []).forEach((l, k) => assert(near(g.levels[k].latest, l.latest) && near(g.levels[k].next, l.next), 'the 3 levels'));
  const top = 2 * Math.max(...rows.map((r) => r.close)), flipped = gauge(rows.map((r) => ({ t: r.t, close: top - r.close })), { ...opts, up: true });
  same(flipped.chart.filter((p) => p.sign).map((p) => p.day), g.chart.filter((p) => p.sign).map((p) => p.day), 'the same sign days upside down');
  console.log(`Same logic as BTC: ${g.dips.length} dips, the checks, next sign and 3 levels are identical.`);
}
