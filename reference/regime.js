/* The cut signal (owner, 24 Dec 2026): BTC's market regime, read as when to be out of crypto.
   On from the daily close that turns the regime bear (0 or 1 of 3 points), off from the close that takes it back to 2 or 3 points.
   The points are the ones in reference/engine.js; nothing here changes them.
   Record: hold BTC on every day after a close that was not bear, hold cash otherwise, against always holding. 0.1% is taken off per switch. */
'use strict';
const DAY = 86400, FEE = 0.001;
const dayOf = (t) => new Date(t * 1000).toISOString().slice(0, 10), yearOf = (t) => new Date(t * 1000).getUTCFullYear();

/* rows: closed BTC days [{ t, close }], oldest first, none missing. regimes: Map day start -> 'bull' | 'mixed' | 'bear'. from: the first year of the record. */
function cut(rows, regimes, from) {
  const n = rows.length, e = n - 1, c = rows.map((r) => r.close), bear = rows.map((r) => regimes.get(r.t) === 'bear'), a = rows.findIndex((r) => yearOf(r.t) === from);
  if (a < 1 || !regimes.has(rows[a - 1].t)) throw new Error('The cut signal has too little history');
  // each stretch out of the market; `end` is the close that turned it off
  const outs = [], flips = [];
  for (let i = a; i < n; i++) {
    if (i === a ? bear[i] : bear[i] && !bear[i - 1]) outs.push({ i, start: dayOf(rows[i].t), close: c[i], end: null, end_close: null });
    else if (!bear[i] && bear[i - 1] && outs.length) Object.assign(outs[outs.length - 1], { end: dayOf(rows[i].t), end_close: c[i] });
    if (bear[i] !== bear[i - 1]) flips.push({ day: dayOf(rows[i].t), on: bear[i], close: c[i], regime: regimes.get(rows[i].t) });
  }
  for (const o of outs) { o.move = ((o.end_close || c[e]) / o.close - 1) * 100; delete o.i; }
  // growth and worst fall of both ways between two years
  function record(y0, y1) {
    const w = { hold: 1, out: 1 }, top = { hold: 1, out: 1 }, fall = { hold: 0, out: 0 }; let switches = 0;
    for (let i = a; i < n; i++) {
      const y = yearOf(rows[i].t); if (y < y0 || y > y1) continue;
      const r = c[i] / c[i - 1] - 1, change = i > 1 && bear[i - 1] !== bear[i - 2];
      if (change) switches++;
      w.hold *= 1 + r; w.out *= 1 + (bear[i - 1] ? 0 : r) - (change ? FEE : 0);
      for (const k of ['hold', 'out']) { top[k] = Math.max(top[k], w[k]); fall[k] = Math.min(fall[k], w[k] / top[k] - 1); }
    }
    return { hold: w.hold, out: w.out, hold_fall: fall.hold * 100, out_fall: fall.out * 100, switches };
  }
  // the next day's close at or above which the regime is not bear. Every point is easier at a higher close, so there is one edge
  function edge() {
    const y = yearOf(rows[e].t + DAY), last = [...rows].reverse().find((r) => yearOf(r.t) < y).close, s199 = c.slice(n - 199).reduce((x, v) => x + v, 0), then = c.slice(n - 229, n - 29).reduce((x, v) => x + v, 0) / 200;
    const ok = (p) => { const m = (s199 + p) / 200; return (p > m) + (m > then) + (p > last) >= 2; };
    let lo = c[e] * 0.01, hi = c[e] * 100; if (ok(lo) || !ok(hi)) return null;
    for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
    return hi;
  }
  const years = []; for (let y = from; y <= yearOf(rows[e].t); y++) years.push({ year: String(y), ...record(y, y) });
  return { on: bear[e], since: flips.length ? flips[flips.length - 1].day : dayOf(rows[a].t), day: dayOf(rows[e].t), close: c[e], regime: regimes.get(rows[e].t), edge: edge(), from, outs, flips, years, all: record(from, 9999), recent: { from: 2023, ...record(2023, 9999) } };
}
module.exports = { cut };
