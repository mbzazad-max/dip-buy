/* Dip Buy rules, worked out on closed UTC days. The numbers below are BTC's; window.DIP.make(options) gives the same rules
   with another coin's RSI limit, buy steps, target, time limit and first year, and can read the regime from another coin's candles (market).
   With marketSign the buy sign and the separate dips are that market's too; only the trades use the coin's own prices.
   Buy sign: lowest close in 7 days, RSI(7) under 45 (Wilder), close under the 20-day average.
   Regime, one point each: close above the 200-day average; that average higher than 30 days ago; close above last year's last close.
   3 = bull (full amount), 2 = mixed (half amount), 0 or 1 = bear (watch only).
   Buys: the sign's close, 8% and 16% under it, in equal parts. Sell all 10% above the average price paid, or at the close 90 days
   after the first buy. On a day that fills a level, the target counts only if the close reaches it. No fees.
   Separate dip: after a sign, a new dip starts only once a day has closed 8% above the lowest close since that sign.
   A stock index (sessions: true) has no candle on weekends and holidays. Its averages, RSI and 7-day low count trading days,
   and the time limit still counts calendar days: the first close at least that long after the first buy. */
window.DIP = (() => {
 const make = ({ STEPS = [0, 0.08, 0.16], TARGET = 0.10, MAX_DAYS = 90, RSI_MAX = 45, FROM = 2018, REARM = STEPS[1], market: MARKET = null, marketSign = false, sessions = false } = {}) => {
  const DAY = 86400; // REARM: a new dip needs a recovery as large as the first step down, unless set
  const SIZE = { bull: 1, mixed: 0.5, bear: 0 };
  const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
  const sma = (xs, n) => { let s = 0; return xs.map((v, i) => { s += v; if (i >= n) s -= xs[i - n]; return i >= n - 1 ? s / n : null; }); };

  // saved history first, then the live days over it; the day still running is kept apart
  function join(history, live) {
    const m = new Map(), now = Date.now() / 1000;
    for (const r of history.concat(live || [])) { const t = +r.t; m.set(t, { t, o: +r.open, h: +r.high, l: +r.low, c: +r.close }); }
    const all = [...m.values()].sort((a, b) => a.t - b.t), days = all.filter((r) => r.t + DAY <= now), running = all.find((r) => r.t + DAY > now);
    for (let i = 1; i < days.length; i++) if (sessions ? days[i].t - days[i - 1].t > 5 * DAY : days[i].t - days[i - 1].t !== DAY) throw new Error('A day is missing after ' + day(days[i - 1].t));
    return { days, running: running ? running.c : null };
  }
  function rsi(xs, n) {
    const v = xs.map(() => null); let up = 0, dn = 0;
    for (let i = 1; i < xs.length; i++) {
      const d = xs[i] - xs[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
      if (i <= n) { up += u / n; dn += w / n; } else { up = (up * (n - 1) + u) / n; dn = (dn * (n - 1) + w) / n; }
      if (i >= n) v[i] = dn ? 100 - 100 / (1 + up / dn) : 100;
    }
    return { v, up, dn };
  }
  // one 3-part trade opened at the close of day i
  function trade(X, i, size) {
    const part = size / STEPS.length, prices = STEPS.map((s) => X[i].c * (1 - s)), fills = [i];
    let qty = part / prices[0], cost = part, result = 'open', ret = null, j;
    for (j = i + 1; j < X.length; j++) {
      let filled = false;
      while (fills.length < prices.length && X[j].l <= prices[fills.length]) {
        const px = Math.min(X[j].o, prices[fills.length]); qty += part / px; cost += part; fills.push(j); filled = true;
      }
      if ((filled ? X[j].c : X[j].h) >= (cost / qty) * (1 + TARGET)) { result = 'target'; ret = TARGET * cost; break; }
      if (X[j].t - X[i].t >= MAX_DAYS * DAY) { result = 'time'; break; }
    }
    const end = Math.min(j, X.length - 1), avg = cost / qty;
    return { i, end, prices, fills, avg, target: avg * (1 + TARGET), result, ret: 100 * (ret == null ? (X[end].c / avg - 1) * cost : ret) };
  }
  function study(X, isMarket) {
    const market = isMarket ? null : MARKET;
    const c = X.map((r) => r.c), n = X.length, m20 = sma(c, 20), m200 = sma(c, 200), R = rsi(c, 7), yr = X.map((r) => new Date(r.t * 1000).getUTCFullYear());
    const yearEnd = {}; yr.forEach((y, i) => { yearEnd[y] = c[i]; });
    const low6 = (i) => Math.min(...c.slice(i - 6, i));
    const points = (i) => [c[i] > m200[i], m200[i] > m200[i - 30], c[i] > yearEnd[yr[i] - 1]];
    // with a market, its points on the same day count instead of the coin's own
    const M = market && study(join(market, []).days, true), at = M && new Map(M.X.map((r, k) => [r.t, k]));
    const score = (i) => { if (!M) return points(i).filter(Boolean).length; const k = at.get(X[i].t); if (k == null) throw new Error('The market has no candle for ' + day(X[i].t)); return M.score(k); }, regime = (i) => ['bear', 'bear', 'mixed', 'bull'][score(i)];
    const checks = (i) => M && marketSign ? M.checks(at.get(X[i].t)) : [c[i] <= low6(i), R.v[i] < RSI_MAX, c[i] < m20[i]];
    const signs = [], dips = [], single = []; let armed = true, low = null, busy = -1;
    // from the first day with a 200-day average and its value 30 days earlier
    for (let i = Math.max(yr.indexOf(FROM - 1), 229); i < n; i++) {
      if (M && marketSign) break;
      const sign = checks(i).every(Boolean);
      if (!armed) { low = Math.min(low, c[i]); if (c[i] >= low * (1 + REARM)) armed = true; }
      if (armed && sign) { armed = false; low = c[i]; if (yr[i] >= FROM) dips.push(i); }
      if (sign && yr[i] >= FROM) signs.push(i);
    }
    if (M && marketSign) {
      const own = new Map(X.map((r, k) => [r.t, k])), here = (list) => list.map((k) => own.get(M.X[k].t)).filter((i) => i >= 229);
      signs.push(...here(M.signs)); dips.push(...here(M.dips)); ({ armed, low } = M);
    }
    // one trade at a time: the first sign day after the last trade closed
    for (const i of signs) if (i > busy && SIZE[regime(i)]) { const T = trade(X, i, SIZE[regime(i)]); single.push(T); busy = T.end; }
    return { X, c, n, m20, m200, R, yr, yearEnd, low6, points, score, regime, checks, signs, dips, single, armed, low, M };
  }
  // highest close on the next day that would give the sign
  function nextSign(S) {
    if (marketSign && S.M) return nextSign(S.M); // a price of the market, not of the coin
    const { c, n, R } = S, last = c[n - 1], s19 = c.slice(n - 19).reduce((a, v) => a + v, 0), lo = Math.min(...c.slice(n - 6));
    const ok = (p) => { const d = p - last, up = (R.up * 6 + Math.max(d, 0)) / 7, dn = (R.dn * 6 + Math.max(-d, 0)) / 7;
      return p <= lo && p < (s19 + p) / 20 && (dn ? 100 - 100 / (1 + up / dn) : 100) < RSI_MAX; };
    let a = last * 0.3, b = last * 1.5; if (!ok(a)) return null;
    for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; }
    return a;
  }
  // most money tied up on one day, in full amounts
  const tied = (S, T) => { const u = new Array(S.n).fill(0); T.forEach((t) => { for (let k = t.i; k <= t.end; k++) u[k] += SIZE[S.regime(t.i)]; }); return Math.max(0, ...u); };

  const dipRows = (S) => S.dips.map((i) => {
    const g = S.regime(i), T = trade(S.X, i, SIZE[g] || 1), f = (k) => (T.fills[k] == null ? null : day(S.X[T.fills[k]].t));
    // a bear sign is worked out at the full amount, only to show what buying it would have done
    return { day: day(S.X[i].t), year: S.yr[i], regime: g, points: S.score(i), size: SIZE[g], buy1: T.prices[0], buy2: T.prices[1], buy3: T.prices[2], filled1: f(0), filled2: f(1), filled3: f(2),
      parts: T.fills.length, average: T.avg, target: T.target, result: T.result, end: T.result === 'open' ? null : day(S.X[T.end].t), days: (S.X[T.end].t - S.X[i].t) / DAY, exit_by: day(S.X[i].t + MAX_DAYS * DAY), ret: T.ret,
      single: S.single.some((t) => t.i === i) };
  });

  return {
    TARGET, MAX_DAYS, REARM, STEPS, RSI_MAX, FROM,
    now(history, live) {
      const { days, running } = join(history, live), S = study(days), e = S.n - 1, nx = nextSign(S), D = dipRows(S), d = D[D.length - 1], P = S.points(e), K = S.checks(e);
      let f = e; while (f > 0 && S.regime(f - 1) === S.regime(e)) f--;
      return [{ day: day(days[e].t), close: S.c[e], price_now: running, regime: S.regime(e), points: S.score(e), regime_since: day(days[f].t), size: SIZE[S.regime(e)], sign: K.every(Boolean), checks_met: K.filter(Boolean).length,
        sma200: S.m200[e], sma200_30d_ago: S.m200[e - 30], last_year: S.yr[e] - 1, last_year_close: S.yearEnd[S.yr[e] - 1], ytd_pct: (S.c[e] / S.yearEnd[S.yr[e] - 1] - 1) * 100,
        low6: S.low6(e), rsi7: S.R.v[e], sma20: S.m20[e], p1: P[0], p2: P[1], p3: P[2], k1: K[0], k2: K[1], k3: K[2],
        last_sign: day(days[S.signs[S.signs.length - 1]].t), dip_day: d.day, dip_regime: d.regime, next_sign_below: nx, same_dip_until: S.armed ? null : S.low * (1 + REARM) }];
    },
    levels(history, live) {
      const S = study(join(history, live).days), D = dipRows(S), d = D[D.length - 1], nx = nextSign(S);
      return STEPS.map((s, k) => ({ buy: k + 1, below_pct: s * 100, latest: d['buy' + (k + 1)], reached: d['filled' + (k + 1)], next: nx == null || marketSign ? null : nx * (1 - s) }));
    },
    dips: (history, live) => dipRows(study(join(history, live).days)),
    years(history, live) {
      const S = study(join(history, live).days), D = dipRows(S), out = [];
      const sum = (a) => a.reduce((x, r) => x + r.ret, 0), hit = (a) => a.filter((r) => r.result === 'target').length, low = (a) => Math.min(0, ...a.map((r) => r.ret));
      const line = (year, d, s) => { const b = d.filter((r) => r.size), w = d.filter((r) => !r.size); return { year, dips: d.length, buys: b.length, watch: w.length, every_hit: hit(b), every_sum: sum(b), every_worst: low(b), single_buys: s.length, single_hit: hit(s), single_sum: sum(s), single_worst: low(s), watch_hit: hit(w), watch_sum: sum(w) }; };
      for (let y = FROM; y <= S.yr[S.n - 1]; y++) out.push(line(String(y), D.filter((r) => r.year === y), S.single.filter((t) => S.yr[t.i] === y)));
      return out.concat({ ...line('Total', D, S.single), every_tied: tied(S, S.dips.filter((i) => SIZE[S.regime(i)]).map((i) => trade(S.X, i, SIZE[S.regime(i)]))), single_tied: tied(S, S.single) });
    },
    // for the market gauges (reference/gauges.js): this market's regime on every day it can be read, and the same averages
    regimes(history) { const S = study(join(history, []).days), out = new Map(); for (let i = 229; i < S.n; i++) out.set(S.X[i].t, S.regime(i)); return out; },
    sma, rsi,
    chart(history, live) {
      const S = study(join(history, live).days), a = S.X.findIndex((r) => r.t > S.X[S.n - 1].t - 365 * DAY), sg = new Set(S.signs), out = [];
      for (let i = a; i < S.n; i++) out.push({ day: day(S.X[i].t), close: S.c[i], sma200: S.m200[i], regime: S.regime(i), sign: sg.has(i) });
      return out;
    }
  };
 };
 return { ...make(), make };
})();
