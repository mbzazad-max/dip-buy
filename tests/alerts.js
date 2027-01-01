/* The alert emails must follow their rules, on made-up days and on every sign of the last year in public/data.json. */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { alerts, find, findGauges, findSpikes } = require('../build/alerts');

// made-up coins: [day, regime] per sign, and the days that start a dip
const RULES = { target_pct: 10, max_days: 90, steps_pct: [0, 8, 16] };
const coin = (name, signs, dips, watch) => ({ watch: watch ? 'Not proven.' : null, sign_from: watch ? 'BTC' : name, rules: RULES, now: { day: '2030-01-31' },
  chart: signs.map(([day, regime]) => ({ day, regime, sign: true, close: 100 })), dips: dips.map((day) => ({ day })) });
const run = (coins, day) => alerts(coins, day && { day });
const shift = [['2030-01-05', 'bear'], ['2030-01-06', 'bear'], ['2030-01-08', 'mixed'], ['2030-01-09', 'mixed'], ['2030-01-20', 'bull']];
const two = { BTC: coin('BTC', shift, ['2030-01-05', '2030-01-20']), ETH: coin('ETH', shift, ['2030-01-05', '2030-01-20'], true) };

assert.deepStrictEqual(find(two, '2030-01-01').map((s) => [s.coin, s.day, s.buy, s.again]), [
  ['BTC', '2030-01-05', false, false], ['ETH', '2030-01-05', false, false], ['BTC', '2030-01-08', true, true], ['BTC', '2030-01-20', true, false], ['ETH', '2030-01-20', false, false]], 'one per dip, and one when a bear dip becomes a buy');
assert.deepStrictEqual(run(two, null), { list: [], state: { day: '2030-01-31', gauges: {} } }, 'the first run only records the day');
assert.deepStrictEqual(run(two, '2030-01-20').list, [], 'nothing is sent twice');
assert.strictEqual(run(two, '2030-02-03').state.day, '2030-02-03', 'older data must not move the state back');
const buy = run(two, '2030-01-19').list;
assert.strictEqual(buy.length, 1, 'all coins in one email');
assert.strictEqual(buy[0].title, 'BUY SIGN: BTC (watch only: ETH), 20 Jan 2030');
for (const t of ['$100.00', '$92.00', '$84.00', '33.3%', '$110.00', '20 Apr 2030', 'the full amount']) assert(buy[0].body.includes(t), 'buy email must show ' + t);
assert(buy[0].body.includes('ETH: watch only, not a buy'));
const bear = run({ BTC: coin('BTC', shift.slice(0, 1), ['2030-01-05']) }, '2030-01-01').list[0];
assert(/^Watch only, not a buy/.test(bear.title) && !/buy sign|\| Price/i.test(bear.title + bear.body), 'a bear sign must not read as a buy');

// gauges: their own day, one email with the coins, never a buy
const gauge = (name, up, days, day = '2030-01-31') => ({ name, up, now: { day, value: up ? 10 : 2e12, sign: false, in_dip: true }, dips: days.map((d) => ({ day: d, value: up ? 10 : 2e12, levels: up ? [10, 10.8, 11.6] : [2e12, 1.84e12, 1.68e12], regime: 'bear' })) });
const G = { TOTAL: gauge('TOTAL', false, ['2030-01-05', '2030-01-20']), USDTD: gauge('USDT.D', true, ['2030-01-20'], '2030-01-25') };
const first = alerts(two, { day: '2030-01-31' }, G);
assert.deepStrictEqual(first, { list: [], state: { day: '2030-01-31', gauges: { TOTAL: '2030-01-31', USDTD: '2030-01-25' } } }, 'the first run only records each gauge day');
assert.deepStrictEqual(alerts(two, first.state, G).list, [], 'no gauge dip is sent twice');
const late = alerts(two, { day: '2030-01-31', gauges: { TOTAL: '2030-01-10', USDTD: '2030-01-19' } }, G).list;
assert.strictEqual(late.length, 1);
assert.strictEqual(late[0].title, 'Crypto dip sign, not a buy: TOTAL dip, USDT.D spike, 20 Jan 2030');
assert(late[0].body.includes('$2.00T') && late[0].body.includes('10.00%') && late[0].body.includes('It moves opposite to BTC') && late[0].body.endsWith('#total'));
assert(!/USDT\.D\*\*[^\n]*new dip/.test(late[0].body) && late[0].body.includes('10.00%, 10.80%, 11.60%'), 'a high in USDT.D is a spike, with its 3 levels');
assert(!/BUY SIGN|\| Buy/.test(late[0].body), 'a gauge email must not read as a buy');
const both = alerts(two, { day: '2030-01-19', gauges: { TOTAL: '2030-01-19', USDTD: '2030-01-19' } }, G).list;
assert(both.length === 1 && both[0].title === 'BUY SIGN: BTC (watch only: ETH), 20 Jan 2030 + market gauges: TOTAL dip, USDT.D spike' && both[0].body.includes('### Market gauges'), 'coins and gauges share one email');

// a stablecoin gauge's own dip: its own words, on its own or next to the other signs
const own = { ...G.USDTD, dips: [], dip: { now: { sign: true, in_dip: true }, dips: [{ day: '2030-01-22', value: 9, levels: [9, 8.28, 7.56], regime: 'bear' }] } }, seen = { TOTAL: '2030-01-10', USDTD: '2030-01-19' };
const fell = alerts(two, { day: '2030-01-31', gauges: seen }, { USDTD: own }), mix = alerts(two, { day: '2030-01-31', gauges: seen }, { TOTAL: G.TOTAL, USDTD: own }).list;
assert.strictEqual(fell.list[0].title, 'Stablecoin dip sign, not a buy: USDT.D dip, 22 Jan 2030');
for (const t of ['9.00%, 8.28%, 7.56%', 'itself falling, not a dip in crypto', 'a new dip sign', 'Its own dip: new dip sign']) assert(fell.list[0].body.includes(t), 'own dip email must say ' + t);
assert(!/crypto is in a dip|spike sign\. /.test(fell.list[0].body.split('| Gauge')[0]), 'an own dip must not say crypto is in a dip');
assert.deepStrictEqual(alerts(two, fell.state, { USDTD: own }).list, [], 'no own dip is sent twice');
assert(mix.length === 1 && mix[0].title === 'Market gauge signs, not a buy: TOTAL dip, USDT.D dip, 20 Jan 2030 to 22 Jan 2030', 'both kinds share one email');

// a coin's spike: its own words, never a sell signal, never twice
const spiky = { ...two, ETH: { ...two.ETH, spike: { rules: { bounce_pct: 10, window: 90 }, years: [{ bounced: 13, counted: 20 }], any: { bounced: 66, counted: 100 }, dips: [{ day: '2030-01-20', value: 200, regime: 'bull', levels: [200, 216, 232] }, { day: '2030-01-25', value: 220, regime: 'bull', levels: [220, 237.6, 255.2] }] } } };
const high = run(spiky, '2030-01-24').list;
assert(high.length === 1 && high[0].title === 'Spike sign, not a sell signal: ETH, 25 Jan 2030' && high[0].body.endsWith('#eth'));
for (const t of ['$220.00, $237.60, $255.20', '65% of the time, against 66% from any day']) assert(high[0].body.includes(t), 'spike email must say ' + t);
assert.deepStrictEqual(run(spiky, '2030-01-25').list, [], 'no spike is sent twice');
assert.strictEqual(run(spiky, '2030-01-19').list[0].title, 'BUY SIGN: BTC (watch only: ETH), 20 Jan 2030 to 25 Jan 2030 + spike: ETH', 'dips and spikes share one email');
assert(run(spiky, '2030-01-19').list[0].body.includes('The 3 dip levels: $100.00, $92.00, $84.00'), 'a watch-only dip shows its levels');

// the cut signal: one email per change, on its own, and never twice
const S = { from: 2018, flips: [{ day: '2030-01-10', on: true, close: 100, regime: 'bear' }, { day: '2030-01-30', on: false, close: 80, regime: 'mixed' }], outs: [{ start: '2030-01-10', close: 100, end: '2030-01-30', end_close: 80, move: -20 }], recent: { from: 2023, hold_fall: -65.4, out_fall: -37.3 } };
const cuts = (day) => alerts(two, { day, gauges: {} }, {}, S).list.map((x) => x.title).filter((t) => /^CUT/.test(t));
assert.deepStrictEqual(cuts('2030-01-09'), ['CUT SIGNAL ON: BTC turned bear, 10 Jan 2030', 'CUT SIGNAL OFF: BTC left bear, now mixed, 30 Jan 2030']);
assert.deepStrictEqual([cuts('2030-01-10').length, cuts('2030-01-30').length], [1, 0], 'no change is sent twice');
assert.deepStrictEqual(alerts(two, null, {}, S).list, [], 'the first run sends nothing');
assert(alerts(two, { day: '2030-01-29' }, {}, S).list[0].body.includes('moved -20% in between') && !/buy sign/i.test(alerts(two, { day: '2030-01-29' }, {}, S).list[0].body), 'the off email says what BTC did, and is not a buy sign');

// real data, one day at a time and with days missed: each dip exactly once, a buy only with a plan and outside bear
const { coins, stocks, metals, gauges } = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/data.json'), 'utf8'));
const days = coins.BTC.chart.map((p) => p.day), sent = [], spikes = [];
const upTo = (day) => Object.fromEntries(Object.entries(coins).map(([k, D]) => [k, { ...D, now: { day }, chart: D.chart.filter((p) => p.day <= day), dips: D.dips.filter((x) => x.day <= day), spike: D.spike && { ...D.spike, dips: D.spike.dips.filter((x) => x.day <= day) } }]));
for (const step of [1, 5]) {
  let state = { day: days[0] }; sent.length = spikes.length = 0;
  for (let i = step; i < days.length + step; i += step) {
    const now = upTo(days[Math.min(i, days.length - 1)]), r = alerts(now, state);
    sent.push(...find(now, state.day)); spikes.push(...findSpikes(now, state.day)); assert(r.list.length <= 1); state = r.state;
  }
  for (const [k, D] of Object.entries(coins)) {
    if (D.spike) assert.deepStrictEqual(spikes.filter((s) => s.coin === k).map((s) => s.day), D.spike.dips.map((x) => x.day).filter((d) => d > days[0]), k + ': every spike once');
    assert.deepStrictEqual(sent.filter((s) => s.coin === k && !s.again).map((s) => s.day), D.dips.map((x) => x.day).filter((d) => d > days[0]), k + ': every dip once');
    for (const s of sent.filter((x) => x.coin === k)) assert.strictEqual(s.buy, !D.watch && s.regime !== 'bear', `${k} ${s.day}: buy or watch only`);
  }
}
// a stock index: its own last day, so a close that arrives after the coins' day is still sent, in points, once
const spx = { ...coin('SPX', [['2030-01-18', 'bull']], ['2030-01-18']), name: 'S&P 500', index: true, now: { day: '2030-01-18' } };
const before = { day: '2030-01-31', gauges: {}, stocks: { SPX: '2030-01-17' } }, came = alerts(two, before, {}, null, { SPX: spx });
assert(came.list.length === 1 && came.list[0].title === 'BUY SIGN: S&P 500, 18 Jan 2030' && /closed at \*\*100\.00\*\*/.test(came.list[0].body) && !/\$|Sydney/.test(came.list[0].body) && came.list[0].body.endsWith('#spx'), 'a late stock close is sent, in points');
assert.deepStrictEqual([came.state.stocks, alerts(two, came.state, {}, null, { SPX: spx }).list], [{ SPX: '2030-01-18' }, []], 'and only once');
assert.deepStrictEqual(alerts(two, { day: '2030-01-31', gauges: {} }, {}, null, { SPX: spx }), { list: [], state: { day: '2030-01-31', gauges: {}, stocks: { SPX: '2030-01-18' } } }, 'the first run only records its day');
for (const [id, S] of Object.entries({ ...stocks, ...metals })) {
  const open = S.chart.map((p) => p.day), got = [], up = []; let st = { day: '9999', gauges: {}, stocks: { [id]: open[0] } };
  for (const d of open.slice(1)) { const cutTo = { ...S, now: { day: d }, chart: S.chart.filter((p) => p.day <= d), dips: S.dips.filter((x) => x.day <= d), spike: { ...S.spike, dips: S.spike.dips.filter((x) => x.day <= d) } }; up.push(...findSpikes({ [id]: cutTo }, st.stocks[id])); got.push(...find({ [id]: cutTo }, st.stocks[id])); st = alerts(coins, st, {}, null, { [id]: cutTo }).state; }
  assert.deepStrictEqual(got.filter((s) => !s.again).map((s) => s.day), S.dips.map((x) => x.day).filter((d) => d > open[0]), S.name + ': every dip once');
  assert.deepStrictEqual(up.map((s) => s.day), S.spike.dips.map((x) => x.day).filter((d) => d > open[0]), S.name + ': every spike once');
  console.log(`${S.name}: ${got.length} signs with an email in the last year, ${got.filter((s) => s.buy).length} of them a buy sign, and ${up.length} spikes.`);
  if (S.metal) { assert(!got.some((s) => s.buy), S.name + ': never a buy'); const m = alerts(two, { day: '2030-01-31', gauges: {}, stocks: { [id]: new Date(Date.parse(S.dips[S.dips.length - 1].day) - 864e5).toISOString().slice(0, 10) } }, {}, null, { [id]: S }).list[0]; assert(/^Watch only, not a buy/.test(m.title) && m.title.includes(S.name) && /New York close/.test(m.body) && !/Sydney|gave the dip sign|undefined|NaN/.test(m.body) && m.body.includes(S.watch), S.name + ': a watch-only email'); }
}
// real gauges, day by day over the last year: every dip once
let gs = { day: '9999', gauges: Object.fromEntries(Object.keys(gauges).map((id) => [id, days[0]])) }; const got = [];
for (const day of days.slice(1)) {
  const now = Object.fromEntries(Object.entries(gauges).filter(([, g]) => day <= g.now.day).map(([id, g]) => [id, { ...g, now: { ...g.now, day }, dips: g.dips.filter((x) => x.day <= day), dip: g.dip && { ...g.dip, dips: g.dip.dips.filter((x) => x.day <= day) } }]));
  got.push(...findGauges(now, gs.gauges)); gs = alerts(coins, gs, now).state;
}
for (const [id, g] of Object.entries(gauges)) for (const [x, own] of [[g, false], [g.dip, true]]) if (x) assert.deepStrictEqual(got.filter((s) => s.id === id && s.own === own).map((s) => s.day), x.dips.map((d) => d.day).filter((d) => d > days[0]), g.name + ': every ' + (own ? 'dip of its own' : 'sign') + ' once');
const coinDays = new Set(sent.map((s) => s.day)), gaugeDays = new Set(got.map((s) => s.day));
console.log(`Gauges: ${got.length} signs (${got.filter((s) => s.own).length} own dips) on ${gaugeDays.size} days in the last year, ${[...gaugeDays].filter((d) => !coinDays.has(d)).length} of those days without a coin email.`);
console.log(`Alerts follow their rules: ${new Set(sent.map((s) => s.day)).size} days with an email in the last year, ${new Set(sent.filter((s) => s.buy).map((s) => s.day)).size} of them a buy sign.`);
console.log(`Spikes: ${spikes.length} signs on ${new Set(spikes.map((s) => s.day)).size} days in the last year.`);
