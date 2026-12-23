/* The alert emails must follow their rules, on made-up days and on every sign of the last year in public/data.json. */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { alerts, find } = require('../build/alerts');

// made-up coins: [day, regime] per sign, and the days that start a dip
const RULES = { target_pct: 10, max_days: 90, steps_pct: [0, 8, 16] };
const coin = (name, signs, dips, watch) => ({ watch: watch ? 'Not proven.' : null, sign_from: watch ? 'BTC' : name, rules: RULES, now: { day: '2030-01-31' },
  chart: signs.map(([day, regime]) => ({ day, regime, sign: true, close: 100 })), dips: dips.map((day) => ({ day })) });
const run = (coins, day) => alerts(coins, day && { day });
const shift = [['2030-01-05', 'bear'], ['2030-01-06', 'bear'], ['2030-01-08', 'mixed'], ['2030-01-09', 'mixed'], ['2030-01-20', 'bull']];
const two = { BTC: coin('BTC', shift, ['2030-01-05', '2030-01-20']), ETH: coin('ETH', shift, ['2030-01-05', '2030-01-20'], true) };

assert.deepStrictEqual(find(two, '2030-01-01').map((s) => [s.coin, s.day, s.buy, s.again]), [
  ['BTC', '2030-01-05', false, false], ['ETH', '2030-01-05', false, false], ['BTC', '2030-01-08', true, true], ['BTC', '2030-01-20', true, false], ['ETH', '2030-01-20', false, false]], 'one per dip, and one when a bear dip becomes a buy');
assert.deepStrictEqual(run(two, null), { list: [], state: { day: '2030-01-31' } }, 'the first run only records the day');
assert.deepStrictEqual(run(two, '2030-01-20').list, [], 'nothing is sent twice');
assert.strictEqual(run(two, '2030-02-03').state.day, '2030-02-03', 'older data must not move the state back');
const buy = run(two, '2030-01-19').list;
assert.strictEqual(buy.length, 1, 'all coins in one email');
assert.strictEqual(buy[0].title, 'BUY SIGN: BTC (watch only: ETH), 20 Jan 2030');
for (const t of ['$100.00', '$92.00', '$84.00', '33.3%', '$110.00', '20 Apr 2030', 'the full amount']) assert(buy[0].body.includes(t), 'buy email must show ' + t);
assert(buy[0].body.includes('ETH: watch only, not a buy'));
const bear = run({ BTC: coin('BTC', shift.slice(0, 1), ['2030-01-05']) }, '2030-01-01').list[0];
assert(/^Watch only, not a buy/.test(bear.title) && !/buy sign|\| Price/i.test(bear.title + bear.body), 'a bear sign must not read as a buy');

// real data, one day at a time and with days missed: each dip exactly once, a buy only with a plan and outside bear
const { coins } = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/data.json'), 'utf8'));
const days = coins.BTC.chart.map((p) => p.day), sent = [];
const upTo = (day) => Object.fromEntries(Object.entries(coins).map(([k, D]) => [k, { ...D, now: { day }, chart: D.chart.filter((p) => p.day <= day), dips: D.dips.filter((x) => x.day <= day) }]));
for (const step of [1, 5]) {
  let state = { day: days[0] }; sent.length = 0;
  for (let i = step; i < days.length + step; i += step) {
    const now = upTo(days[Math.min(i, days.length - 1)]), r = alerts(now, state);
    sent.push(...find(now, state.day)); assert(r.list.length <= 1); state = r.state;
  }
  for (const [k, D] of Object.entries(coins)) {
    assert.deepStrictEqual(sent.filter((s) => s.coin === k && !s.again).map((s) => s.day), D.dips.map((x) => x.day).filter((d) => d > days[0]), k + ': every dip once');
    for (const s of sent.filter((x) => x.coin === k)) assert.strictEqual(s.buy, !D.watch && s.regime !== 'bear', `${k} ${s.day}: buy or watch only`);
  }
}
console.log(`Alerts follow their rules: ${new Set(sent.map((s) => s.day)).size} days with an email in the last year, ${new Set(sent.filter((s) => s.buy).map((s) => s.day)).size} of them a buy sign.`);
