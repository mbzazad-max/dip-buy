/* Dip Buy on Cloudflare: "← Dashboards" link, Refresh button (asks GitHub to rebuild from the newest Market-Data)
   and a freshness strip that flags any input running late. */
(function () {
  'use strict';
  var slug = location.pathname.split('/')[1] || '';
  var API = slug ? '/api/' + slug + '/' : 'api/';
  var st = document.createElement('style');
  st.textContent = '.cl-bar{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;margin:0 0 14px}' +
    '.cl-bar a{color:var(--mute);text-decoration:none;font-size:14px}.cl-bar a:hover{text-decoration:underline}' +
    '#ghRefresh{font:600 14px Inter,system-ui,sans-serif;min-height:40px;padding:0 16px;border-radius:10px;border:1px solid var(--ink);background:transparent;color:var(--ink);cursor:pointer}' +
    '#ghRefresh:disabled{opacity:.5;cursor:progress}#ghRefresh:focus-visible{outline:2px solid var(--up);outline-offset:2px}' +
    '#runState{font-size:14px;color:var(--mute)}' +
    '#cfresh{font-size:13px;color:var(--mute);border:1px solid var(--line);border-left:3px solid var(--up);border-radius:10px;padding:8px 12px;margin:0 0 16px}' +
    '#cfresh.bad{border-left-color:var(--warn)}#cfresh summary{cursor:pointer}#cfresh table{margin-top:8px;font-size:13px;width:auto}#cfresh td{padding:3px 16px 3px 0;border:0;text-align:left}';
  document.head.appendChild(st);
  var wrap = document.querySelector('.wrap');
  var bar = document.createElement('div'); bar.className = 'cl-bar';
  var a = document.createElement('a'); a.href = '/'; a.textContent = '← Dashboards';
  var btn = document.createElement('button'); btn.type = 'button'; btn.id = 'ghRefresh'; btn.textContent = 'Refresh'; btn.hidden = true;
  btn.title = 'Rebuild the page from the newest data in Market-Data (no new data is fetched)';
  var pill = document.createElement('span'); pill.id = 'runState'; pill.setAttribute('role', 'status');
  bar.append(a, btn, pill);
  var strip = document.createElement('div'); strip.id = 'cfresh'; strip.hidden = true;
  if (wrap) { wrap.insertBefore(strip, wrap.firstChild); wrap.insertBefore(bar, wrap.firstChild); }
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); };
  function showFresh(F) {
    var now = Date.now() / 1000;
    var rows = (F.checks || F.series || []).filter(function (s) { return s.limit_h != null; }).map(function (s) {
      var age = s.age_h == null ? null : s.age_h + (now - F.checked_at) / 3600;
      return {name: s.name, age: age, late: age == null || age > s.limit_h};
    });
    var late = rows.filter(function (r) { return r.late; });
    strip.hidden = false; strip.className = late.length ? 'bad' : '';
    var age = function (h) { return h == null ? 'no data' : h < 1 ? Math.round(h * 60) + ' min old' : h < 48 ? h.toFixed(1) + ' h old' : (h / 24).toFixed(1) + ' days old'; };
    strip.innerHTML = '<details><summary>Built ' + esc(F.generated) + ' · ' + (late.length ? '<b>' + late.length + ' input' + (late.length > 1 ? 's' : '') + ' late</b>' : 'all inputs current') + '</summary><table>' +
      rows.map(function (r) { return '<tr' + (r.late ? ' style="font-weight:600"' : '') + '><td>' + esc(r.name) + '</td><td>' + esc(age(r.age)) + '</td></tr>'; }).join('') +
      '</table></details>';
  }
  fetch('freshness.json', {cache: 'no-store'}).then(function (r) { return r.ok ? r.json() : null; }).then(function (F) { if (F) showFresh(F); }).catch(function () {});
  var polling = null;
  function state(t) { pill.textContent = t; }
  function poll(startedAt) {
    clearTimeout(polling);
    fetch(API + 'status', {cache: 'no-store', redirect: 'manual', credentials: 'same-origin'}).then(function (r) { if (!r.ok) throw new Error('no access'); return r.json(); }).then(function (s) {
      btn.hidden = false;
      if (s.status && s.status !== 'completed' && s.status !== 'none') { state('Running…'); btn.disabled = true; polling = setTimeout(function () { poll(startedAt || Date.now()); }, 8000); return; }
      btn.disabled = false;
      if (!startedAt) return;
      if (s.conclusion === 'success') { state('Done'); setTimeout(function () { location.reload(); }, 1500); } else state('Refresh failed, last good data kept');
    }).catch(function () { btn.disabled = false; if (startedAt) state('Could not check progress'); else btn.hidden = true; });
  }
  btn.addEventListener('click', function () {
    btn.disabled = true; state('Starting…');
    fetch(API + 'refresh', {method: 'POST', redirect: 'manual', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: '{}'})
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); })
      .then(function () { state('Running…'); setTimeout(function () { poll(Date.now()); }, 5000); })
      .catch(function (e) { btn.disabled = false; state('Refresh not started: ' + e.message); });
  });
  poll(0);
})();
