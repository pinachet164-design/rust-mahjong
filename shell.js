/* shell.js — общая оболочка страниц: масштаб страницы зафиксирован.
 * Ctrl/⌘+колесо, щипок (Safari gesture) и двухпальцевый щипок на Android не меняют зум.
 * Подключается первым на index.html, tanki.html и mahjong.html; обычные прокрутка и колесо работают как раньше. */
addEventListener('wheel', function (e) { if (e.ctrlKey || e.metaKey) e.preventDefault(); }, { passive: false });
['gesturestart', 'gesturechange', 'gestureend'].forEach(function (t) {
  addEventListener(t, function (e) { e.preventDefault(); }, { passive: false });
});
addEventListener('touchmove', function (e) { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

/* ===== Локальный API тестовой сборки =====
 * На тестовом сайте (?local=1) игра обращается к серверу на этом ПК: http://127.0.0.1:8701.
 * ?local=0 выключает локальный API и возвращает адрес Cloudflare.
 * Chrome 142+ требует для публичной https-страницы разрешение loopback-network на 127.0.0.1:
 * без него запросы падают с «Permission was denied ... loopback». Поэтому локальные запросы
 * ждут явного нажатия кнопки и идут с targetAddressSpace:'loopback' (обход смешанного контента). */
(function () {
  var isTest = location.hostname.indexOf('pinachet164') >= 0;
  var local = false;
  if (isTest) {
    try {
      var par = location.search.match(/[?&]local=([01])(?:&|$)/);
      if (par) { if (par[1] === '1') localStorage.setItem('tk-local', '1'); else localStorage.removeItem('tk-local'); }
      local = localStorage.getItem('tk-local') === '1';
    } catch (e) { /* localStorage недоступен */ }
  }
  window.TK_LOCAL_API = local ? 'http://127.0.0.1:8701' : '';
  if (!local || location.protocol !== 'https:') return;
  var BASE = window.TK_LOCAL_API;
  var origFetch = window.fetch.bind(window);
  var permState = 'checking', gate = null, waitList = [], btnBusy = false;
  var resolveReady, ready = new Promise(function (r) { resolveReady = r; });

  function withLoop(input, init) {
    var o = {};
    if (init) for (var k in init) o[k] = init[k];
    o.targetAddressSpace = 'loopback';
    return origFetch(input, o);
  }
  function isLocal(input) {
    var u = typeof input === 'string' ? input : (input && input.url) || '';
    return u === BASE || u.indexOf(BASE + '/') === 0;
  }
  function queryPerm() {
    if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve('granted');
    try {
      return navigator.permissions.query({ name: 'loopback-network' }).then(function (s) {
        permState = s.state;
        s.onchange = function () {
          permState = s.state;
          if (permState === 'granted') { hideGate(); unlock(); }
          else showGate(permState === 'denied' ? 'denied' : 'prompt');
        };
        return permState;
      }).catch(function () { return 'granted'; }); // браузер без Local Network Access
    } catch (e) { return Promise.resolve('granted'); }
  }
  function buildGate() {
    if (gate || !document.body) return;
    var d = document.createElement('div');
    d.id = 'tkl-gate';
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(8,14,24,.78);display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,Segoe UI,Arial,sans-serif';
    d.innerHTML = '<div style="max-width:480px;background:#141d2e;color:#e6edf9;border:1px solid rgba(160,200,255,.35);border-radius:14px;padding:20px;line-height:1.45;box-shadow:0 12px 40px rgba(0,0,0,.5)">'
      + '<h2 style="margin:0 0 10px;font-size:20px">Локальный сервер</h2>'
      + '<p id="tkl-gate-t" style="margin:0 0 14px;font-size:14px"></p>'
      + '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">'
      + '<button id="tkl-gate-b" type="button" style="padding:9px 16px;font-size:14px;border-radius:10px;background:#22406e;color:#e6edf9;border:1px solid rgba(160,200,255,.4);cursor:pointer">Разрешить доступ</button>'
      + '<a id="tkl-gate-o" style="padding:9px 0;font-size:13px;color:#a9bddd" href="' + location.pathname + '?local=0">Играть без локального сервера</a>'
      + '</div></div>';
    document.body.appendChild(d);
    gate = d;
    d.querySelector('#tkl-gate-b').onclick = ask;
  }
  function showGate(state) {
    if (!document.body) { addEventListener('DOMContentLoaded', function () { showGate(state); }); return; }
    buildGate();
    if (!gate) return;
    gate.style.display = 'flex';
    var t = gate.querySelector('#tkl-gate-t'), b = gate.querySelector('#tkl-gate-b');
    b.disabled = false;
    if (state === 'denied') {
      t.textContent = 'Доступ к локальному серверу запрещён в настройках сайта. Нажмите на значок слева от адреса → «Настройки сайта» → разрешите доступ к локальной сети (loopback), затем нажмите «Проверить снова».';
      b.textContent = 'Проверить снова';
    } else if (state === 'waiting') {
      t.textContent = 'Подтвердите доступ к локальному серверу в окне браузера: нажмите «Разрешить».';
      b.disabled = true; b.textContent = 'Ожидаем разрешение…';
    } else if (state === 'failed') {
      t.textContent = 'Не удалось подключиться к локальному серверу. Проверьте, что запущен start.bat и в настройках сайта разрешён доступ к локальной сети, затем нажмите «Проверить снова».';
      b.textContent = 'Проверить снова';
    } else {
      t.textContent = 'Игра открыта с GitHub Pages и обращается к серверу на этом компьютере: http://127.0.0.1:8701. Разрешите доступ к локальной сети, чтобы сохранять прогресс на ПК.';
      b.textContent = 'Разрешить доступ';
    }
  }
  function hideGate() { if (gate) gate.style.display = 'none'; }
  function unlock() {
    permState = 'granted';
    var list = waitList; waitList = [];
    for (var i = 0; i < list.length; i++) withLoop(list[i].input, list[i].init).then(list[i].res, list[i].rej);
  }
  function ask() {
    if (btnBusy) return;
    btnBusy = true;
    showGate('waiting');
    origFetch(BASE + '/api/seasons', { cache: 'no-store', targetAddressSpace: 'loopback' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.text();
    }).then(function () {
      return queryPerm();
    }).then(function (st) {
      btnBusy = false;
      if (st === 'granted') { hideGate(); unlock(); }
      else showGate(st === 'denied' ? 'denied' : 'failed');
    }).catch(function () {
      btnBusy = false;
      return queryPerm().then(function (st) {
        if (st === 'granted') { hideGate(); unlock(); }
        else showGate(st === 'denied' ? 'denied' : 'failed');
      });
    });
  }
  window.fetch = function (input, init) {
    if (!isLocal(input)) return origFetch(input, init);
    if (permState === 'granted') return withLoop(input, init);
    return ready.then(function () {
      if (permState === 'granted') return withLoop(input, init);
      showGate(permState === 'denied' ? 'denied' : 'prompt');
      return new Promise(function (res, rej) { waitList.push({ input: input, init: init, res: res, rej: rej }); });
    });
  };
  queryPerm().then(function (st) {
    resolveReady();
    if (st !== 'granted') showGate(st === 'denied' ? 'denied' : 'prompt');
  });
})();
