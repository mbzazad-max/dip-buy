/* The "touched" note: only for a level that price passed without the close, only while the dip or spike is open, and only a note. */
'use strict';
const assert = require('assert');
const { touched } = require('../build/touched');
const at = (day, h) => Date.parse(day + 'T00:00:00Z') / 1000 + h * 3600;
const L = [{ latest: 100, reached: '2026-12-22', next: 110 }, { latest: 108, reached: null, next: 119 }, { latest: 116, reached: null, next: 128 }];
const H = [{ t: at('2026-12-22', 5), high: 200, low: 1 }, { t: at('2026-12-25', 3), high: 109, low: 95 }, { t: at('2026-12-31', 2), high: 107, low: 91 }];
const o = { up: true, signDay: '2026-12-22', lastDay: '2026-12-30', open: true };
let r = touched(L, H, o);
assert.deepStrictEqual(r.map((l) => l.touched), [null, { day: '2026-12-25', value: 109 }, null], 'the sign day itself does not count, level 3 was not touched');
assert.deepStrictEqual(r.map((l) => l.next_touched), [null, null, null], 'an earlier day does not touch the next line');
r = touched(L, H.concat({ t: at('2026-12-31', 3), high: 120, low: 99 }), o);
assert.deepStrictEqual(r.map((l) => l.next_touched), [{ day: '2026-12-31', value: 120 }, null, null], 'only the sign line, not the levels that would follow it');
assert(touched(L, H, { ...o, open: false }).every((l) => !l.touched), 'a finished spike gets no note');
r = touched([{ latest: 100, reached: '2026-12-22', next: 92 }, { latest: 92, reached: null, next: 85 }], H, { ...o, up: false });
assert.deepStrictEqual([r[0].next_touched, r[1].touched], [{ day: '2026-12-31', value: 91 }, { day: '2026-12-31', value: 91 }], 'downwards, from the lows');
assert.deepStrictEqual(r.map(({ touched: a, next_touched: b, ...l }) => l), [{ latest: 100, reached: '2026-12-22', next: 92 }, { latest: 92, reached: null, next: 85 }], 'nothing else changes');
console.log('The touched note follows its rules.');
