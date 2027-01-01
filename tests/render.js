/* The page must draw every section from the new data, without errors or empty values. Needs jsdom. */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');
const PUB = path.join(__dirname, '../public');
const file = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const { coins, stocks, metals, gauges, cut } = JSON.parse(file('data.json'));
// Market-Data's Check dashboards looks up every series, so only its own names may be listed there
assert.deepStrictEqual(JSON.parse(file('freshness.json')).series.filter((s) => !/^(binance|tv)\//.test(s.series)), [], 'a file from another repo goes under other_sources');

const notes = (...lists) => lists.flat().reduce((n, l) => n + !!l.touched + !!l.next_touched, 0);

(async () => {
  const errors = [], vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  const html = file('index.html').replace('<script src="cloud.js"></script>', () => '<script>' + file('cloud.js') + '</script>');
  const dom = new JSDOM(html, { url: 'https://example.test/dip-buy/', runScripts: 'dangerously', virtualConsole: vc, beforeParse(w) {
    w.fetch = async (u) => (/^(data|freshness)\.json$/.test(u) ? { ok: true, status: 200, json: async () => JSON.parse(file(u)) } : { ok: false, status: 503, json: async () => ({}) });
  } });
  await new Promise((r) => setTimeout(r, 300));
  const doc = dom.window.document, $ = (q) => doc.querySelector(q);
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual([...doc.querySelectorAll('#coins button')].map((b) => b.dataset.id), ['BTC', 'SOL', 'ETH', 'BNB']);
  assert.deepStrictEqual([...doc.querySelectorAll('#stocks button')].map((b) => b.dataset.id), ['SPX']);
  assert.deepStrictEqual([...doc.querySelectorAll('#metals button')].map((b) => b.dataset.id), ['GOLD', 'SILVER']);
  assert(!$('#cfresh').hidden, 'freshness strip');
  const sig = $('#cut').textContent;
  assert(sig.startsWith('Cut signal: ' + (coins.BTC.now.regime === 'bear' ? 'on' : 'off')) && !/NaN|undefined|null|Infinity|Invalid Date/.test(sig), 'the cut signal follows the BTC regime');
  assert.strictEqual(doc.querySelectorAll('#cuts tbody tr').length, cut.outs.length, 'every cut is listed');
  for (const [coin, D] of Object.entries({ ...coins, ...stocks, ...metals })) {
    $(`.coins [data-id=${coin}]`).click();
    assert.strictEqual($('#cut').hidden, !!(D.index || D.metal), coin + ': the crypto cut signal is not shown on a stock index or metal');
    const text = doc.querySelector('.wrap').textContent;
    for (const id of ['now', 'regime', 'sign', 'chart', 'dips', 'years', 'rules']) assert($('#' + id), coin + ': missing section ' + id);
    assert(!/NaN|undefined|null|Infinity|Invalid Date/.test(text), coin + ': a value did not work out');
    const dp = D.now.close < 1000 ? 2 : 0;
    assert($('#now').textContent.includes((D.name || coin) + ' closed at ' + (D.index ? '' : '$') + D.now.close.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })), coin + ': last close');
    if (D.watch || D.now.regime === 'bear') assert(/watch only/i.test($('#now').textContent), coin + ': must say watch only');
    assert($('#sign h2').textContent.includes(D.sign_from === coin ? 'one daily close' : 'one ' + D.sign_from + ' daily close'), coin + ': whose sign it is');
    if (D.index) assert(!/\$|BTC(?!'s)|UTC|SPX(?<!SP:SPX)/.test($('#app').textContent), coin + ': points, not dollars, and no crypto wording');
    if (D.metal) assert(D.watch && !/UTC|crypto|GOLD(?<!TVC:GOLD)|SILVER(?<!TVC:SILVER)| now"/.test($('#app').textContent), coin + ': no crypto wording and no live price');
    assert.strictEqual(doc.querySelectorAll('#levels tbody tr').length, 3, coin + ': 3 levels');
    assert.strictEqual(/buy/i.test($('#levels h2').textContent), !D.watch, coin + ': buy levels only with a buy plan');
    if (D.watch) assert(!/buy sign/i.test($('#app').textContent), coin + ': a watch-only coin must not show a buy sign');
    assert.strictEqual(doc.querySelectorAll('#price svg path').length, 2 + D.chart.filter((p) => p.sign).length + (D.spike ? D.spike.signs.length : 0), coin + ': one mark per sign');
    assert.strictEqual(doc.querySelectorAll('#years tbody tr').length, D.years.length);
    $('#more').click();
    assert.strictEqual(doc.querySelectorAll('#diprows tr').length, D.dips.length, coin + ': every dip');
    assert(D.spike, coin + ': every coin and stock index shows its spikes');
    {
      const S = D.spike, usd = (v) => (D.index ? '' : '$') + v.toLocaleString('en-US', { minimumFractionDigits: v < 1000 ? 2 : 0, maximumFractionDigits: v < 1000 ? 2 : 0 });
      assert.deepStrictEqual([...doc.querySelectorAll('#spikelevels tbody tr')].map((r) => r.children[1].textContent), S.levels.map((l) => usd(l.latest)), coin + ': 3 spike levels');
      assert(S.levels.every((l, k) => !k || l.latest > S.levels[k - 1].latest) && /not a proven time to sell/i.test($('#spikelevels').textContent) && (!D.watch || /not proven/i.test($('#now').textContent)), coin + ': levels go up, and the page says what the test found');
      const on = S.now.sign || S.now.in_dip;
      if (!D.watch) assert(/Spike: (new sign on|still in the spike of) /.test($('#now').textContent) === on && $('#now').textContent.includes('Spike: none now') === !on, coin + ': the headline says if a spike is running');
      if (on && !D.now.sign) assert(/spike/i.test($(`.coins [data-id=${coin}]`).textContent), coin + ': so does its button');
      $('#spikemore').click();
      assert.strictEqual(doc.querySelectorAll('#spikerows tr').length, S.dips.length, coin + ': every spike');
      assert.strictEqual(doc.querySelectorAll('#diprows tr').length, D.dips.length, coin + ': the two lists are separate');
    }
    assert.strictEqual(doc.querySelectorAll('#app .passed').length, notes(D.levels, D.spike.levels), coin + ': one note per touched level');
    assert.deepStrictEqual(errors, []);
    console.log(coin + ' renders: ' + D.dips.length + ' dips, ' + D.years.length + ' yearly lines.');
  }
  assert.deepStrictEqual([...doc.querySelectorAll('#gauges button')].map((b) => b.dataset.id), ['TOTAL', 'TOTAL2ES', 'USDTD', 'USDTUSDC']);
  for (const [id, D] of Object.entries(gauges)) {
    $(`#gauges [data-id=${id}]`).click();
    const text = doc.querySelector('.wrap').textContent, now = $('#now').textContent;
    for (const s of ['now', 'sign', 'four', 'chart', 'years', 'dips', 'rules']) assert($('#' + s), D.name + ': missing section ' + s);
    assert(!$('#regime') && doc.querySelectorAll('#levels tbody tr').length === 3, D.name + ': 3 dip levels');
    assert(D.levels.every((l, k) => !k || (D.up ? l.latest > D.levels[k - 1].latest : l.latest < D.levels[k - 1].latest)), D.name + ': levels go deeper into the dip');
    assert(!/NaN|undefined|null|Infinity|Invalid Date/.test(text), D.name + ': a value did not work out');
    assert(!/buy/i.test($('#app').textContent.replace($('#rules').textContent, '').replace(/not where to buy/g, '')), D.name + ': a gauge must not talk about buying');
    assert(now.includes(D.up ? 'when crypto dips, it spikes up' : 'It falls when crypto dips'), D.name + ': which way a dip goes');
    assert((D.up ? /^(Spike sign: |Still in the spike|No spike sign)/ : /^(Dip sign: |Still in the dip|No dip sign)/).test(now) && /^(Dip|Spike) sign: /.test(now) === D.now.sign, D.name + ': headline');
    assert.strictEqual(doc.querySelectorAll('#four tbody tr').length, 4);
    // the spike sections keep their own word; the gauge's own dip has its own sections
    if (D.up) for (const s of ['levels', 'sign', 'years', 'dips']) assert(!/dip/i.test($('#' + s + ' h2').textContent), D.name + ': a spike, not a dip');
    assert.strictEqual(doc.querySelectorAll('#price svg path').length, 2 + D.chart.filter((p) => p.sign).length + (D.dip ? D.dip.signs.length : 0), D.name + ': one mark per sign');
    assert.strictEqual(doc.querySelectorAll('#years tbody tr').length, D.years.length + 1);
    $('#more').click();
    assert.strictEqual(doc.querySelectorAll('#diprows tr').length, D.dips.length, D.name + ': every dip');
    assert.strictEqual(!!D.dip, !!D.up, D.name + ': its own dip');
    assert(/^(Yes|No)/.test($('#sign .list li').textContent), D.name + ': the checks say Yes or No');
    if (D.dip) {
      const O = D.dip, cells = [...doc.querySelectorAll('#diplevels tbody tr')].map((r) => r.children[1].textContent);
      assert.deepStrictEqual(cells, O.levels.map((l) => l.latest.toFixed(2) + '%'), D.name + ': 3 levels of its own dip');
      assert(O.levels.every((l, k) => !k || l.latest < O.levels[k - 1].latest) && /not a dip in crypto/.test($('#diplevels').textContent) && $('#falsealarms'), D.name + ': its own dip goes down');
      $('#ownmore').click();
      assert.strictEqual(doc.querySelectorAll('#ownrows tr').length, O.dips.length, D.name + ': every dip of its own');
      assert.strictEqual(doc.querySelectorAll('#diprows tr').length, D.dips.length, D.name + ': the two lists are separate');
    }
    assert.strictEqual(doc.querySelectorAll('#app .passed').length, notes(D.levels, D.dip ? D.dip.levels : []), D.name + ': one note per touched level');
    assert.deepStrictEqual(errors, []);
    console.log(D.name + ' renders: ' + D.dips.length + ' dips.');
  }
  dom.window.close();
})().catch((e) => { console.log('::error::' + e.message); process.exit(1); });
