/* The cut signal (reference/regime.js) on made-up days, and against the BTC page in public/data.json. */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { cut } = require('../reference/regime');
const window = {};
new Function('window', fs.readFileSync(path.join(__dirname, '../reference/engine.js'), 'utf8'))(window);
const tools = window.DIP, DAY = 86400, T0 = Date.UTC(2019, 0, 1) / 1000;

// two years: a steady rise, then a long fall from September of the second year
const closes = [...Array(610).fill(0).map((_, i) => 100 + i * 0.2), ...Array(110).fill(0).map((_, i) => 222 - i * 1.2)];
const rowsOf = (cs) => cs.map((close, i) => ({ t: T0 + i * DAY, open: close, high: close, low: close, close }));
const run = (cs) => { const rows = rowsOf(cs); return cut(rows, tools.regimes(rows), 2020); };
const S = run(closes);
assert(S.on && S.flips.length === 1 && S.outs.length === 1 && S.outs[0].end === null && S.since === S.outs[0].start, 'one fall is one cut, still on');
assert(S.all.out > S.all.hold && S.all.out_fall > S.all.hold_fall && S.all.switches === 1, 'being out of a long fall helps');

// growth again by hand: hold to the close that turned it on, then earn nothing from the day after it, less one 0.1% switch
const at = closes.findIndex((_, i) => new Date((T0 + i * DAY) * 1000).toISOString().slice(0, 10) === S.since);
assert(Math.abs(S.all.out - closes[at] / closes[364] * (1 - 0.001)) < 1e-9, 'the position changes after the close, not before it');

// the edge: a close there turns the signal off, a little lower does not. The same the other way, and across a new year
for (const cs of [closes, closes.slice(0, 640), closes.concat(Array(11).fill(90))]) {
  const a = run(cs);
  assert(!run([...cs, a.edge * (1 + 1e-9)]).on && run([...cs, a.edge * (1 - 1e-6)]).on, 'the close that changes the signal');
}

const { coins, cut: live } = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/data.json'), 'utf8')), B = coins.BTC;
assert.deepStrictEqual([live.on, live.day, live.close], [B.now.regime === 'bear', B.now.day, B.now.close], 'the signal is the BTC page regime');
const chart = B.chart.filter((p, i) => i && (p.regime === 'bear') !== (B.chart[i - 1].regime === 'bear')).map((p) => [p.day, p.regime === 'bear']);
assert.deepStrictEqual(live.flips.filter((f) => f.day > B.chart[0].day).map((f) => [f.day, f.on]), chart, 'every change of the last year');
console.log(`The cut signal follows the BTC regime: ${live.on ? 'on' : 'off'} since ${live.since}, ${live.outs.length} cuts since ${live.from}.`);
