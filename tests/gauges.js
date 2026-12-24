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
assert(Math.abs(first.btc - (1330 / 1300 - 1) * 100) < 1e-9, 'BTC 30 days later');
assert(!fall.now.in_dip || fall.dips[fall.dips.length - 1].day > day(309), 'the dip ends after an 8% rise');

// the mirror: a rising gauge signs on the same days when its closes are turned upside down
const rise = run(path1.map((x) => 200 - x), true);
assert(rise.dips.some((d) => d.day === day(300) && d.worst === 120), 'a rising gauge signs on the high');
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
console.log('Gauge dip rules hold in both directions.');
