#!/usr/bin/env node
/* Alert emails (owner, 23 Dec 2026): one email when a closed day starts a new dip on any coin or market gauge, all together.
   Usage: node build/alerts.js <out.json> [--test]   Reads public/data.json, so an email always matches the page.
   - BTC, SOL or the S&P 500 outside a bear market: a buy sign, with the three buy prices. Everything else is marked watch only, not a buy.
   - Later signs in the same dip send nothing, except the first that counts as a buy after the market leaves bear.
   - Gold and silver (owner, 1 Jan 2027): dips and spikes, always watch only. Each has its own last day, saved with the stock indexes.
   - Market gauges (owner, 24 Dec 2026): the first sign of each new dip, never a buy. The stablecoin gauges send two kinds:
     a spike (crypto is in a dip) and a dip of their own (g.dip, the gauge itself is falling).
   - Spikes of every coin and the S&P 500 (owner, 28 Dec 2026): the first sign of each new spike on a coin's own closes, never a sell signal.
   - The cut signal (owner, 24 Dec 2026): its own email when BTC's regime turns bear and when it leaves bear.
   - State (history/alerts.json): the last day checked, and one per gauge and per stock index, because those can arrive later than coins. Every day after it is checked, so a late build still reports its signs.
   The workflow opens a GitHub issue per email (build/send_alerts.sh) and GitHub emails it to the owner.
   --test: the newest coin spike, marked as a test. Reads and writes no state. */
'use strict';
const fs = require('fs');
const path = require('path');

const SITE = 'https://dashboards.mbzazad.workers.dev/dip-buy/';
const DAY = 864e5;
const ms = (day) => Date.parse(day + 'T00:00:00Z');
const date = (t) => new Date(t).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const sydney = (t) => new Date(t).toLocaleString('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const usd = (v) => { const d = v < 1000 ? 2 : 0; return '$' + v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
const cash = (D, v) => (D.index ? usd(v).slice(1) : usd(v)); // the S&P 500 is in points
const called = (D, id) => D.name || id;
const closed = (s, D) => `${called(D, s.coin)} closed at **${cash(D, s.close)}** on ${date(ms(s.day))} (${D.index ? 'US market close' : D.metal ? 'New York close' : sydney(ms(s.day) + DAY) + ' Sydney'})`;
const pc = (v) => String(+v.toFixed(1)) + '%';

/* New signs after `since` (a day), oldest first: [{ coin, day, close, regime, buy, again }] */
function find(coins, since) {
  const out = [];
  for (const [coin, D] of Object.entries(coins)) {
    const starts = new Set(D.dips.map((x) => x.day));
    let bought = false; // has this dip already had a sign that counts as a buy?
    for (const p of D.chart) {
      if (!p.sign) continue;
      const fresh = starts.has(p.day), buy = !D.watch && p.regime !== 'bear';
      if (fresh) bought = false;
      if (p.day > since && (fresh || (buy && !bought))) out.push({ coin, day: p.day, close: p.close, regime: p.regime, buy, again: !fresh });
      if (buy) bought = true;
    }
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/* New spikes after `since`, on coins that show them: [{ coin, day, close, regime, levels }] */
function findSpikes(coins, since) {
  return Object.entries(coins).flatMap(([coin, D]) => (D.spike ? D.spike.dips : []).filter((x) => x.day > since).map((x) => ({ coin, day: x.day, close: x.value, regime: x.regime, levels: x.levels })))
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

const amount = (g, v) => (g.up ? v.toFixed(2) + '%' : v >= 1e12 ? '$' + (v / 1e12).toFixed(2) + 'T' : '$' + (v / 1e9).toFixed(1) + 'B');
/* New dips and spikes on the gauges after each one's own last day: [{ id, name, up, own, day, value, levels, regime }]. own: a stablecoin gauge's own dip. A gauge with no saved day only gets its day recorded. */
function findGauges(gauges, since) {
  const list = (id, g, dips, own) => dips.filter((x) => x.day > since[id]).map((x) => ({ id, name: g.name, up: !!g.up && !own, own, day: x.day, value: x.value, levels: x.levels, regime: x.regime }));
  return Object.entries(gauges).flatMap(([id, g]) => (since[id] ? list(id, g, g.dips, false).concat(g.dip ? list(id, g, g.dip.dips, true) : []) : []))
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}
function gaugeSection(found, gauges) {
  // a stablecoin gauge is at a high while crypto is in a dip, so its own word is spike
  const word = (g) => (g.up ? 'spike' : 'dip');
  const now = (n, w) => (n.sign ? `New ${w} sign` : n.in_dip ? `Still in a ${w}` : `No ${w} sign`);
  const standing = Object.values(gauges).map((g) => `| ${g.name} | ${amount(g, g.now.value)} on ${date(ms(g.now.day))} | ${now(g.now, word(g))}${g.dip ? '. Its own dip: ' + now(g.dip.now, 'dip').toLowerCase() : ''} |`);
  const crypto = found.some((s) => !s.own), own = found.some((s) => s.own);
  return `### Market gauges: ${[crypto && 'crypto is in a dip', own && 'stablecoin share is in a dip'].filter(Boolean).join(', ')}, not a buy sign\n\n` + found.map((s) => { const g = gauges[s.id];
    return `- **${s.name}** closed at **${amount(g, s.value)}** on ${date(ms(s.day))} (${sydney(ms(s.day) + DAY)} Sydney), a new ${word(s)} sign. ${s.own ? `This is ${s.name} itself falling, not a dip in crypto. It has not been a reliable time to cut crypto on its own.` : s.up ? 'It moves opposite to BTC, so this high means crypto is in a dip.' : 'It falls with crypto, so this low means crypto is in a dip.'} The 3 ${word(s)} levels: ${s.levels.map((v) => amount(g, v)).join(', ')}.`; }).join('\n') +
    `\n\nBTC's market regime was ${found[found.length - 1].regime}. These signs do not tell you the move is over.\n\n| Gauge | Last close | Now |\n|---|---|---|\n${standing.join('\n')}`;
}

function buySection(s, D) {
  const R = D.rules;
  const size = s.regime === 'bull' ? 100 : 50, n = R.steps_pct.length, prices = R.steps_pct.map((x) => s.close * (1 - x / 100));
  const target = (k) => (k + 1) / prices.slice(0, k + 1).reduce((a, p) => a + 1 / p, 0) * (1 + R.target_pct / 100); // from the average price paid
  const rows = prices.map((p, k) => `| ${k + 1}${k ? `, ${R.steps_pct[k]}% lower` : ', at the close'} | ${cash(D, p)} | ${pc(size / n)} | ${cash(D, target(k))} |`);
  return `### ${called(D, s.coin)}: buy sign, use ${size === 100 ? 'the full amount' : 'half the amount'} in ${n} parts\n\n` +
    `${closed(s, D)}. The market regime is ${s.regime}.` +
    (s.again ? ' This dip began as watch only in a bear market. The market has improved, so it now counts as a buy.' : '') +
    `\n\n| Buy | Price | Part of your full amount | Sell all at, if this is the last buy filled |\n|---|---|---|---|\n${rows.join('\n')}\n\n` +
    `Sell all ${R.target_pct}% above your average price, or at the ${D.index ? 'first close on or after' : 'close on'} ${date(ms(s.day) + R.max_days * DAY)}.`;
}
function watchSection(s, D) {
  return `### ${called(D, s.coin)}: watch only, not a buy\n\n${closed(s, D)}` +
    `${D.sign_from === s.coin ? '' : `, and ${D.sign_from} gave the dip sign`}. The market regime is ${s.regime}. ` +
    (D.watch ? `The 3 dip levels: ${D.rules.steps_pct.map((x) => usd(s.close * (1 - x / 100))).join(', ')}. ${D.watch}` : 'The plan does not buy in a bear market.');
}
function spikeSection(s, D) {
  const S = D.spike, t = S.years[S.years.length - 1], share = (y) => pc(Math.round(100 * y.bounced / y.counted));
  return `### ${called(D, s.coin)}: spike sign, not a sell signal\n\n${closed(s, D)}, its highest close in at least 7 ${D.index || D.metal ? 'trading ' : ''}days. The market regime is ${s.regime}. ` +
    `The 3 spike levels: ${s.levels.map((v) => cash(D, v)).join(', ')}. Past spikes fell ${S.rules.bounce_pct}% within ${S.rules.window} days ${share(t)} of the time, against ${share(S.any)} from any day, so this does not say the move is over.`;
}
const foot = (body, id) => `${body}\n\nThese are rules tested on past prices, not advice. Prices may have moved since the close.\n${SITE}#${id.toLowerCase()}`;
function email(signs, coins, dips = [], gauges = {}, spikes = []) {
  const names = (list) => [...new Set(list.map((s) => called(coins[s.coin], s.coin)))].join(', '), buys = signs.filter((s) => s.buy), watch = signs.filter((s) => !s.buy);
  const days = [...new Set(signs.concat(dips, spikes).map((s) => s.day))].sort(), when = days.length > 1 ? `${date(ms(days[0]))} to ${date(ms(days[days.length - 1]))}` : date(ms(days[0]));
  const names2 = [...new Set(dips.map((s) => `${s.name} ${s.up ? 'spike' : 'dip'}`))].join(', ');
  const up = spikes.map((s) => spikeSection(s, coins[s.coin]));
  if (!signs.length && spikes.length) return { title: `Spike sign, not a sell signal: ${names(spikes)}, ${when}` + (dips.length ? ` + market gauges: ${names2}` : ''), body: foot(up.concat(dips.length ? gaugeSection(dips, gauges) : []).join('\n\n'), spikes[0].coin) };
  if (!signs.length) return { title: `${dips.every((s) => s.own) ? 'Stablecoin dip sign' : dips.some((s) => s.own) ? 'Market gauge signs' : 'Crypto dip sign'}, not a buy: ${names2}, ${when}`, body: foot(gaugeSection(dips, gauges), dips[0].id) };
  const title = (buys.length ? `BUY SIGN: ${names(buys)}${watch.length ? ` (watch only: ${names(watch)})` : ''}, ${when}` : `Watch only, not a buy: dip sign on ${names(watch)}, ${when}`) + (spikes.length ? ` + spike: ${names(spikes)}` : '') + (dips.length ? ` + market gauges: ${names2}` : '');
  const body = buys.concat(watch).map((s) => (s.buy ? buySection(s, coins[s.coin]) : watchSection(s, coins[s.coin]))).concat(up, dips.length ? gaugeSection(dips, gauges) : []).join('\n\n');
  return { title, body: foot(body, signs.find((s) => s.buy === !!buys.length).coin) };
}

/* BTC turned bear, or left it. S: the cut signal from reference/regime.js */
function cutEmail(f, S) {
  const done = S.outs.filter((o) => o.end), good = done.filter((o) => o.move < 0).length, out = S.outs.find((o) => o.end === f.day);
  const when = `on ${date(ms(f.day))} (${sydney(ms(f.day) + DAY)} Sydney)`;
  return { title: `CUT SIGNAL ${f.on ? 'ON: BTC turned bear' : `OFF: BTC left bear, now ${f.regime}`}, ${date(ms(f.day))}`,
    body: `### ${f.on ? 'Cut signal on: BTC is in a bear market' : 'Cut signal off: BTC is no longer in a bear market'}\n\nBTC closed at **${usd(f.close)}** ${when}, and its market regime ${f.on ? 'turned bear' : `went from bear to ${f.regime}`}.` +
      (out ? ` The signal had been on since ${date(ms(out.start))}, at ${usd(out.close)}. BTC moved ${out.move > 0 ? '+' : ''}${pc(out.move)} in between.` : '') +
      `\n\nSince ${S.from}, being out of BTC while the signal was on paid off in ${good} of ${done.length} finished cuts. Those were the long falls, and the rest were false alarms. Since ${S.recent.from} BTC's worst fall was ${pc(-S.recent.out_fall)} this way, against ${pc(-S.recent.hold_fall)} when always held.` +
      `\n\nThese are rules tested on past prices, not advice. Prices may have moved since the close.\n${SITE}` };
}

/* st: { day, gauges: { id: day } } or null on the first run, which only records the day */
function alerts(coins, st, gauges = {}, signal = null, stocks = {}) {
  // a stock index has its own last day: its close is uploaded hours after the coins' day has been checked
  const known = (st && st.stocks) || {}, own = { ...known }; for (const [id, D] of Object.entries(stocks)) if (!(own[id] > D.now.day)) own[id] = D.now.day;
  const late = Object.entries(stocks).flatMap(([id, D]) => (known[id] ? find({ [id]: D }, known[id]) : []));
  const last = coins.BTC.now.day, signs = (st ? find(coins, st.day) : []).concat(late), spikes = (st ? findSpikes(coins, st.day) : []).concat(Object.entries(stocks).flatMap(([id, D]) => (known[id] ? findSpikes({ [id]: D }, known[id]) : []))), seen = (st && st.gauges) || {}, dips = findGauges(gauges, seen);
  const days = { ...seen }; for (const [id, g] of Object.entries(gauges)) if (!(days[id] > g.now.day)) days[id] = g.now.day;
  const cuts = st && signal ? signal.flips.filter((f) => f.day > st.day).map((f) => cutEmail(f, signal)) : [];
  return { list: cuts.concat(signs.length || dips.length || spikes.length ? [email(signs, { ...coins, ...stocks }, dips, gauges, spikes)] : []), state: { day: st && st.day > last ? st.day : last, gauges: days, ...(Object.keys(own).length ? { stocks: own } : {}) } };
}
function sample(coins, gauges = {}, signal = null) {
  const spike = findSpikes(coins, '').pop();
  if (spike) {
    const e = email([], coins, [], {}, findSpikes(coins, '').filter((s) => s.day === spike.day));
    return { title: 'TEST: ' + e.title, body: `**This is a test of the spike alert.** It repeats the signs of ${date(ms(spike.day))}, so nothing new has happened.\n\n${e.body}` };
  }
  if (signal) {
    const f = signal.flips[signal.flips.length - 1], e = cutEmail(f, signal);
    return { title: 'TEST: ' + e.title, body: `**This is a test of the cut signal alert.** It repeats the change of ${date(ms(f.day))}, so nothing new has happened.\n\n${e.body}` };
  }
  const zero = Object.fromEntries(Object.keys(gauges).map((id) => [id, '0'])), latest = findGauges(gauges, zero).pop();
  if (latest) {
    const e = email([], coins, findGauges(gauges, zero).filter((s) => s.day === latest.day), gauges);
    return { title: 'TEST: ' + e.title, body: `**This is a test of the market gauge alert.** It repeats the signs of ${date(ms(latest.day))}, so nothing new has happened.\n\n${e.body}` };
  }
  const all = find(coins, ''), pick = all.filter((s) => s.buy).pop() || all[all.length - 1], e = email(all.filter((s) => s.day === pick.day), coins);
  return { title: 'TEST: ' + e.title, body: `**This is a test of the Dip Buy alert.** It repeats the signs of ${date(ms(pick.day))}, so nothing new has happened.\n\n${e.body}` };
}

module.exports = { alerts, find, findGauges, findSpikes, email, sample };

if (require.main === module) {
  const root = path.resolve(__dirname, '..'), file = path.join(root, 'history/alerts.json');
  const { coins, stocks, metals, gauges, cut } = JSON.parse(fs.readFileSync(path.join(root, 'public/data.json'), 'utf8'));
  if (process.argv.includes('--test')) { fs.writeFileSync(process.argv[2], JSON.stringify([sample(coins, gauges, cut)])); return; }
  // a file that does not parse stops here rather than losing the state
  const { list, state } = alerts(coins, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null, gauges, cut, { ...stocks, ...metals });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state) + '\n');
  fs.writeFileSync(process.argv[2], JSON.stringify(list));
  console.log(`Alerts: ${list.length ? list.map((x) => x.title).join(' | ') : 'none'}. Checked to ${state.day}.`);
}
