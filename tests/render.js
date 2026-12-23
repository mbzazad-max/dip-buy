/* The page must draw every section from the new data, without errors or empty values. Needs jsdom. */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');
const PUB = path.join(__dirname, '../public');
const file = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const D = JSON.parse(file('data.json'));

(async () => {
  const errors = [], vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  const html = file('index.html').replace('<script src="cloud.js"></script>', () => '<script>' + file('cloud.js') + '</script>');
  const dom = new JSDOM(html, { url: 'https://example.test/dip-buy/', runScripts: 'dangerously', virtualConsole: vc, beforeParse(w) {
    w.fetch = async (u) => (/^(data|freshness)\.json$/.test(u) ? { ok: true, status: 200, json: async () => JSON.parse(file(u)) } : { ok: false, status: 503, json: async () => ({}) });
  } });
  await new Promise((r) => setTimeout(r, 300));
  const doc = dom.window.document, $ = (q) => doc.querySelector(q), text = doc.querySelector('.wrap').textContent;
  assert.deepStrictEqual(errors, []);
  for (const id of ['now', 'regime', 'sign', 'levels', 'chart', 'dips', 'years', 'rules']) assert($('#' + id), 'missing section ' + id);
  assert(!/NaN|undefined|null|Infinity|Invalid Date/.test(text), 'a value did not work out');
  assert($('#now').textContent.includes('$' + Math.round(D.now.close).toLocaleString('en-US')), 'last close');
  if (D.now.regime === 'bear') assert(/watch only/.test($('#now').textContent), 'a bear market must say watch only');
  assert.strictEqual(doc.querySelectorAll('#levels tbody tr').length, 3);
  assert.strictEqual(doc.querySelectorAll('#price svg path').length, 2 + D.chart.filter((p) => p.sign).length, 'one mark per sign');
  assert.strictEqual(doc.querySelectorAll('#years tbody tr').length, D.years.length);
  $('#more').click();
  assert.strictEqual(doc.querySelectorAll('#diprows tr').length, D.dips.length, 'every dip');
  assert(!$('#cfresh').hidden, 'freshness strip');
  console.log('Page renders: ' + D.dips.length + ' dips, ' + D.years.length + ' yearly lines.');
  dom.window.close();
})().catch((e) => { console.log('::error::' + e.message); process.exit(1); });
