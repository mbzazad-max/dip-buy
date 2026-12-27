/* Dip signs for the market gauges (owner, 24 Dec 2026): TOTAL, TOTAL2ES, USDT.D and USDT.D + USDC.D.
   A sign says "the crypto market is in a dip". It is never a buy sign, so its 3 levels are dip levels, not buy levels.
   Levels, as far apart as BTC's: the sign's close, then 8% and 16% deeper (under it, or over it for a gauge that rises in a dip).
   A level is reached by a daily close, before a 10% bounce and within 90 days of the sign.
   Sign, all three on one closed UTC day, the same checks as BTC's buy sign:
     TOTAL, TOTAL2ES (fall in a dip): lowest close in 7 days, RSI(7) under 45, close under the 20-day average.
     USDT.D, USDT.D + USDC.D (up: true, they rise in a dip): highest close in 7 days, RSI(7) over 55, close over the 20-day average.
   Separate dip: after a sign, a new dip starts only once a day has closed 8% back from the furthest close since that sign.
   What happened next, from closes only: a 10% bounce of the gauge within 90 days, the furthest close against the sign before
   that bounce, and BTC 30 days later. "Any day" is the same measure from every day, so a sign can be compared with no sign.
   The regime is BTC's, as on the coin pages.
   A stock index has its own, smaller steps, and trading days only (sessions: true): the averages, RSI and 7-day extreme count trading days,
   the 90 and 30 days are calendar days (30 days later is the last close by then), and no missing day is filled in. */
'use strict';
const DAY = 86400, RSI_MAX = 45, REARM = 0.08, BOUNCE = 0.10, WINDOW = 90, BTC_DAYS = 30, STEPS = [0, 0.08, 0.16], WARMUP = 229;
const dayOf = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/* rows: closed days [{ t, close }], oldest first. btc: Map day start -> BTC close. regimes: Map day start -> 'bull' | 'mixed' | 'bear'.
   tools: { sma, rsi } from reference/engine.js. from: first year with signs. */
function gauge(rows, { up = false, from, btc, regimes, tools, sessions = false, steps = STEPS, rearm = REARM, bounce = BOUNCE }) {
  // a day TradingView left out repeats the close before it, and can never be a sign
  const X = [];
  for (const r of rows) {
    if (X.length && !sessions) for (let t = X[X.length - 1].t + DAY; t < r.t; t += DAY) X.push({ t, close: X[X.length - 1].close, gap: true });
    X.push(r);
  }
  // s turns a rising gauge upside down, so "low" below always means deeper in a dip
  const s = up ? -1 : 1, c = X.map((r) => r.close), v = c.map((x) => s * x), n = X.length;
  if (n <= WARMUP) throw new Error('A gauge has too little history');
  const m20 = tools.sma(c, 20), m200 = tools.sma(c, 200), R = tools.rsi(c, 7), RV = tools.rsi(v, 7); // RV is 100 - R when upside down
  const low6 = (i) => Math.min(...v.slice(i - 6, i));
  const checks = (i) => [v[i] <= low6(i), RV.v[i] < RSI_MAX, v[i] < s * m20[i]];
  const back = (x, far) => (up ? x <= far * (1 - rearm) : x >= far * (1 + rearm)); // has it come back 8% from the furthest close?
  const levels = (x) => steps.map((p) => x * (1 - s * p));
  const deeper = (a, b) => (s * a < s * b ? a : b);

  const signs = new Set(), starts = []; let armed = true, far = null;
  for (let i = WARMUP; i < n; i++) {
    if (!armed) { far = deeper(far, c[i]); if (back(c[i], far)) armed = true; }
    if (X[i].gap || !checks(i).every(Boolean)) continue;
    if (armed) { armed = false; far = c[i]; starts.push(i); }
    signs.add(i);
  }

  // what happened after day i. against and bounce are % moves of the gauge itself
  function after(i) {
    let worst = c[i], bounced = null; const L = levels(c[i]), reached = [i, null, null];
    const until = X[i].t + WINDOW * DAY;
    for (let j = i + 1; j < n && X[j].t <= until; j++) {
      if (up ? c[j] <= c[i] * (1 - bounce) : c[j] >= c[i] * (1 + bounce)) { bounced = j; break; }
      worst = deeper(worst, c[j]);
      for (let k = 1; k < 3; k++) if (reached[k] == null && s * c[j] <= s * L[k]) reached[k] = j;
    }
    let later = X[i].t + BTC_DAYS * DAY; if (sessions && later <= X[n - 1].t) while (!btc.has(later)) later -= DAY;
    const b0 = btc.get(X[i].t), b1 = btc.get(later);
    return { levels: L, reached: reached.map((j) => (j == null ? null : dayOf(X[j].t))), full: until <= X[n - 1].t, worst, against: (worst / c[i] - 1) * 100, bounced, btc: b0 && b1 ? (b1 / b0 - 1) * 100 : null };
  }
  const year = (i) => new Date(X[i].t * 1000).getUTCFullYear(), regime = (i) => regimes.get(X[i].t) || null;
  // the bounce rate counts only days whose 90 days have passed, so quick bounces of recent days do not flatter it
  function summary(label, list) {
    const A = list.map(after), full = A.filter((a) => a.full), bear = list.filter((i) => regime(i) === 'bear').length;
    return { year: label, dips: list.length, buys: list.length - bear, watch: bear, counted: full.length, bounced: full.filter((a) => a.bounced != null).length, reached: [1, 2].map((k) => full.filter((a) => a.reached[k]).length),
      against: median(full.map((a) => a.against)), btc: median(A.map((a) => a.btc).filter((x) => x != null)) };
  }
  // highest close (lowest for a rising gauge) on the next day that would give the sign
  function nextSign() {
    const last = v[n - 1], s19 = v.slice(n - 19).reduce((a, x) => a + x, 0), lo = Math.min(...v.slice(n - 6));
    const ok = (p) => { const d = p - last, u = (RV.up * 6 + Math.max(d, 0)) / 7, w = (RV.dn * 6 + Math.max(-d, 0)) / 7;
      return p <= lo && p < (s19 + p) / 20 && (w ? 100 - 100 / (1 + u / w) : 100) < RSI_MAX; };
    let a = last - Math.abs(last) * 0.7, b = last + Math.abs(last) * 0.5; if (!ok(a)) return null;
    for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; }
    return s * a;
  }

  const e = n - 1, K = checks(e), kept = starts.filter((i) => year(i) >= from), all = X.map((_, i) => i).filter((i) => i >= WARMUP && year(i) >= from && !X[i].gap);
  if (!kept.length) throw new Error('A gauge has no dips');
  const dips = kept.map((i) => { const a = after(i);
    return { day: dayOf(X[i].t), year: year(i), regime: regime(i), value: c[i], levels: a.levels, reached: a.reached, worst: a.worst, against: a.against, bounced: a.bounced == null ? null : dayOf(X[a.bounced].t),
      days: a.bounced == null ? null : (X[a.bounced].t - X[i].t) / DAY, open: a.bounced == null && !a.full, until: dayOf(X[i].t + WINDOW * DAY), btc: a.btc }; });
  const signDays = [...signs], years = [], last = dips[dips.length - 1], nx = nextSign();
  for (let y = from; y <= year(e); y++) years.push(summary(String(y), kept.filter((i) => year(i) === y)));
  years.push(summary('Total', kept));
  return {
    up, rules: { rsi: up ? 100 - RSI_MAX : RSI_MAX, rearm_pct: rearm * 100, bounce_pct: bounce * 100, window: WINDOW, btc_days: BTC_DAYS, from },
    now: { day: dayOf(X[e].t), value: c[e], rsi7: R.v[e], sma20: m20[e], sma200: m200[e], edge6: s * low6(e), k1: K[0], k2: K[1], k3: K[2], checks_met: K.filter(Boolean).length,
      sign: signs.has(e), in_dip: !armed, over_at: armed ? null : far * (up ? 1 - rearm : 1 + rearm), next_sign: nx, last_sign: dayOf(X[signDays[signDays.length - 1]].t), dip_day: last.day, dip_regime: last.regime, regime: regime(e) },
    levels: steps.map((p, k) => ({ level: k + 1, step_pct: p * 100, latest: last.levels[k], reached: last.reached[k], next: nx == null ? null : levels(nx)[k] })),
    dips, years, any: summary('Any day', all),
    chart: X.filter((r) => r.t > X[e].t - 365 * DAY).map((r, k, a) => { const i = n - a.length + k; return { day: dayOf(r.t), close: c[i], sma200: m200[i], regime: regime(i), sign: signs.has(i) }; })
  };
}
module.exports = { gauge };
