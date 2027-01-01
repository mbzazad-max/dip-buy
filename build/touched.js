/* Levels the price passed during the day without the close that counts (owner, 1 Jan 2027). Only a note on the page:
   it never changes a level, a sign, the record or an email. Read from closed 1H candles, so it is up to an hour behind.
   touched: the furthest price since the sign, on a level that is not reached. Only while that dip or spike is still open.
   next_touched: the furthest price since the last daily close, when it is past the next sign's line. */
'use strict';
const DAY = 86400;
const start = (day) => Date.parse(day + 'T00:00:00Z') / 1000;

// hourly: [{ t, high, low }]. up: levels go up. The furthest price from a day's close on, as { day, value }
function furthest(hourly, day, up) {
  const rows = hourly.filter((r) => r.t >= start(day) + DAY); if (!rows.length) return null;
  const r = rows.reduce((a, x) => ((up ? x.high > a.high : x.low < a.low) ? x : a));
  return { day: new Date(r.t * 1000).toISOString().slice(0, 10), value: up ? r.high : r.low };
}
// levels: [{ latest, reached, next }]. signDay: the latest dip or spike. lastDay: the last closed day. open: it can still reach levels
function touched(levels, hourly, { up = false, signDay, lastDay, open }) {
  const past = (far, line) => (far && line != null && (up ? far.value >= line : far.value <= line) ? far : null);
  const since = open ? furthest(hourly, signDay, up) : null, today = furthest(hourly, lastDay, up);
  return levels.map((l, k) => ({ ...l, touched: l.reached ? null : past(since, l.latest), next_touched: k ? null : past(today, l.next) }));
}
module.exports = { touched };
