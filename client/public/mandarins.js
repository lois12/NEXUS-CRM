/*!
 * NY2027 Mandarins — новогодняя игра «поймай мандарин» для любого сайта (в т.ч. Тильда).
 *
 * Подключение (одна строка в <head> сайта):
 *   <script src="https://ваш-сервер/mandarins.js" defer></script>
 *
 * Прогресс каждого пользователя хранится отдельно в localStorage и НЕ сбрасывается:
 *   ny2027.caught — массив id пойманных мандаринов (счёт = его длина)
 *   ny2027.config — необязательный конфиг-оверрайд (легко заменить поведение/картинку)
 *
 * Пример замены мандаринов без правки кода (в консоли браузера):
 *   localStorage.setItem('ny2027.config', JSON.stringify({ emoji: '⛄', scale: 1.3 }));
 *   location.reload();
 *
 * Счётчик показывает ТОЛЬКО количество пойманных — общее число мандаринов
 * посетителю не раскрывается.
 *
 * Распределение по страницам — автоматическое, настройка не нужна:
 *   скрипт читает sitemap.xml сайта (у Тильды он есть всегда), узнаёт число
 *   страниц и делит 2027 мандаринов поровну между всеми: сколько бы страниц
 *   ни было. При отсутствии sitemap: ny2027-pages.json рядом с mandarins.js,
 *   затем data-ny-page / window.NY2027_PAGE / cfg.pageMap / hash.
 *
 * API для отладки: window.NY2027 { config, score, total, page, reset(), caught() }
 */
(function () {
  'use strict';

  var DEFAULTS = {
    total: 2027,            // всего мандаринов на сайте
    pages: 5,               // на сколько страниц разложены (делится ровно по кругу)
    seed: 2027,             // seed генерации — позиции стабильны между заходами
    scale: 1,               // общий масштаб
    fallingConcurrent: 5,   // сколько падающих одновременно на экране
    fallingEveryMs: 1700,   // как часто появляется новый падающий
    image: null,            // url картинки — заменяет нарисованный мандарин
    emoji: null,            // напр. '🍊' — заменяет нарисованный мандарин
    showCounter: true,
    allowReset: true,
    pageMap: null           // { '/snow': 2, '/gifts': 3 } — авто-определение страницы по URL
  };

  var KEY_CONFIG = 'ny2027.config';
  var KEY_CAUGHT = 'ny2027.caught';

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- utils ---------------- */

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function loadConfig() {
    var cfg = {}, k;
    for (k in DEFAULTS) cfg[k] = DEFAULTS[k];
    try {
      var raw = localStorage.getItem(KEY_CONFIG);
      if (raw) {
        var user = JSON.parse(raw);
        for (k in user) if (user[k] !== undefined) cfg[k] = user[k];
      }
    } catch (e) { /* повреждённый JSON — молча используем дефолт */ }
    return cfg;
  }

  var cfg = loadConfig();

  function loadCaught() {
    var set = {};
    try {
      var raw = localStorage.getItem(KEY_CAUGHT);
      if (raw) {
        var arr = JSON.parse(raw);
        for (var i = 0; i < arr.length; i++) set[arr[i]] = 1;
      }
    } catch (e) {}
    return set;
  }

  var caught = loadCaught();
  var caughtCount = 0;
  for (var ck in caught) if (caught[ck]) caughtCount++;

  function saveCaught() {
    var arr = [];
    for (var id in caught) if (caught[id]) arr.push(+id);
    try { localStorage.setItem(KEY_CAUGHT, JSON.stringify(arr)); } catch (e) {}
  }

  function safeImageUrl(url) {
    if (typeof url !== 'string') return null;
    if (/^https?:\/\//i.test(url)) return url;
    if (/^data:image\//i.test(url)) return url;
    return null;
  }

  /* ---------------- страница ---------------- */

  function clampPage(n) {
    n = Math.round(Number(n) || 1);
    if (n < 1) n = 1;
    if (n > pageCount) n = pageCount;
    return n;
  }

  // явный номер страницы: data-ny-page / window.NY2027_PAGE / pageMap.
  // null — если не задан (тогда используется список страниц или hash).
  function detectPageSync() {
    if (window.NY2027_PAGE) return clampPage(window.NY2027_PAGE);
    if (document.body && document.body.getAttribute('data-ny-page')) {
      return clampPage(document.body.getAttribute('data-ny-page'));
    }
    if (cfg.pageMap) {
      var path = location.pathname;
      for (var key in cfg.pageMap) {
        if (path.indexOf(key) !== -1) return clampPage(cfg.pageMap[key]);
      }
    }
    return null;
  }

  function normalizePath(p) {
    p = String(p || '');
    try { p = decodeURIComponent(p); } catch (e) {}
    p = p.replace(/\/index\.html?$/i, '/').replace(/\.html?$/i, '');
    if (p.length > 1) p = p.replace(/\/+$/, '');
    return p.toLowerCase();
  }

  function hashPage(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return (Math.abs(h) % pageCount) + 1;
  }

  // список страниц сайта (необязательный ручной оверрайд) — рядом с mandarins.js
  function loadPagesList(cb) {
    var src = document.currentScript && document.currentScript.src;
    var base = src ? src.replace(/[^/]*$/, '') : '';
    var url = cfg.pagesList || (base + 'ny2027-pages.json');
    if (typeof fetch !== 'function') { cb(null); return; }
    fetch(url, { cache: 'force-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (list) { cb(Array.isArray(list) && list.length ? list : null); })
      .catch(function () { cb(null); });
  }

  // sitemap.xml сайта — Тильда генерирует его автоматически.
  // по нему скрипт узнаёт, сколько страниц на сайте, и делит мандаринов поровну
  function loadSitemap(cb) {
    if (typeof fetch !== 'function') { cb(null); return; }
    fetch('/sitemap.xml', { cache: 'force-cache' })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (xml) {
        if (!xml) { cb(null); return; }
        var locs = [];
        var re = /<loc>\s*([^<]+?)\s*<\/loc>/gi, m;
        while ((m = re.exec(xml))) locs.push(m[1]);
        if (!locs.length) { cb(null); return; }
        if (!/<sitemapindex/i.test(xml)) { cb(locs); return; }
        // sitemap-index: достаём страницы из дочерних карт (максимум 5)
        var pending = Math.min(locs.length, 5);
        var out = [];
        locs.slice(0, 5).forEach(function (u) {
          fetch(u, { cache: 'force-cache' })
            .then(function (r) { return r.ok ? r.text() : ''; })
            .then(function (t2) {
              var re2 = /<loc>\s*([^<]+?)\s*<\/loc>/gi, m2;
              while ((m2 = re2.exec(t2))) out.push(m2[1]);
            })
            .catch(function () {})
            .then(function () {
              if (--pending === 0) cb(out.length ? out : null);
            });
        });
      })
      .catch(function () { cb(null); });
  }

  function indexOfPath(list) {
    var cur = normalizePath(location.pathname);
    for (var i = 0; i < list.length; i++) {
      if (normalizePath(list[i]) === cur) return i;
    }
    return -1;
  }

  function resolvePageNumber(cb) {
    var explicit = detectPageSync();
    function done(list) {
      if (list && list.length) {
        pagesList = list;
        pageCount = list.length;
        if (!explicit) {
          var idx = indexOfPath(list);
          if (idx >= 0) { cb(idx + 1); return; }
        }
      }
      cb(explicit || hashPage(location.pathname));
    }
    loadPagesList(function (list) {
      if (list) { done(list); return; }
      loadSitemap(done);
    });
  }

  var currentPage = 1;
  var pageCount = cfg.pages;
  var pagesList = null;

  /* ---------------- генерация 2027 мандаринов ---------------- */

  var items = [];

  function buildItems() {
    items = [];
    var rng = mulberry32(cfg.seed);
    for (var id = 1; id <= cfg.total; id++) {
      var t = rng();
      // ~42% статичные, ~40% появляются после скролла, ~18% падают сверху
      var type = t < 0.42 ? 'static' : (t < 0.82 ? 'scroll' : 'fall');
      items.push({
        id: id,
        page: ((id - 1) % pageCount) + 1,
        type: type,
        x: rng(),                       // 0..1 по ширине
        y: rng(),                       // 0..1 по высоте документа
        size: (26 + rng() * 26) * cfg.scale,
        variant: Math.floor(rng() * 4),
        sway: 0.5 + rng() * 1.3,
        spin: rng() * 2 - 1,
        dur: 7 + rng() * 7,
        el: null,
        raf: 0,
        cancelled: false,
        revealed: false,
        done: !!caught[id]
      });
    }
  }

  var pageItems = [];
  function collectPageItems() {
    pageItems = [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].page === currentPage && !items[i].done) pageItems.push(items[i]);
    }
  }

  /* ---------------- новогодний мандарин (SVG) ---------------- */

  function mandarinSVG(variant) {
    var v = variant % 4;
    var s = '<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">';
    s += '<ellipse cx="32" cy="58" rx="15" ry="3.6" fill="rgba(20,10,0,.18)"/>';
    // тело
    s += '<circle cx="32" cy="36" r="21" fill="#ff8a1f"/>';
    s += '<circle cx="32" cy="36" r="21" fill="none" stroke="#df6d00" stroke-width="1.6" opacity=".5"/>';
    // дольки
    s += '<path d="M32 15 C28.5 24 28.5 48 32 57" fill="none" stroke="#f07c10" stroke-width="1.3" opacity=".8"/>';
    s += '<path d="M32 15 C35.5 24 35.5 48 32 57" fill="none" stroke="#f07c10" stroke-width="1.3" opacity=".8"/>';
    s += '<path d="M32 15 C23 21 19 43 25 55" fill="none" stroke="#f07c10" stroke-width="1.1" opacity=".55"/>';
    s += '<path d="M32 15 C41 21 45 43 39 55" fill="none" stroke="#f07c10" stroke-width="1.1" opacity=".55"/>';
    // блик
    s += '<ellipse cx="23.5" cy="27" rx="7" ry="5" fill="#ffdfb0" opacity=".5" transform="rotate(-28 23.5 27)"/>';
    // веточка и лист
    s += '<path d="M32 16.5 L32 10.5" stroke="#7a4a1c" stroke-width="3.2" stroke-linecap="round"/>';
    s += '<path d="M33 11.5 C40 4.5 50.5 6 50.5 12 C46 16.5 38 16.5 33 11.5 Z" fill="#3fa34d"/>';
    s += '<path d="M34.5 11.5 C40 8.5 46 9 48.5 12" fill="none" stroke="#2c7c38" stroke-width="1.1"/>';
    // снежная шапка
    s += '<path d="M17.5 22.5 C21.5 12.5 29 9 32 10 C36 8 43.5 12 47 20.5 C40 17.5 25.5 17.5 17.5 22.5 Z" fill="#ffffff" opacity=".94"/>';
    s += '<circle cx="23.5" cy="19" r="2.3" fill="#fff"/><circle cx="31" cy="15.8" r="2.7" fill="#fff"/><circle cx="39" cy="17.6" r="2.3" fill="#fff"/>';
    s += '<circle cx="44" cy="21.5" r="1.7" fill="#eef5ff"/><circle cx="19" cy="23.5" r="1.6" fill="#eef5ff"/>';
    if (v === 1) {
      // бант
      s += '<path d="M20.5 13 L11 6.5 L9 14 L11 21.5 L20.5 16.5 Z" fill="#e53935"/>';
      s += '<path d="M20.5 13 L30 8.5 L33.5 15 L29 21 L20.5 16.5 Z" fill="#ef5350"/>';
      s += '<circle cx="21" cy="14.8" r="3.2" fill="#c62828"/>';
    } else if (v === 2) {
      // золотая звёздочка и искры
      s += '<path d="M53 11 l1.6 3.6 3.9 .4 -2.9 2.6 .8 3.8 -3.4 -1.9 -3.4 1.9 .8 -3.8 -2.9 -2.6 3.9 -.4 z" fill="#ffd54f"/>';
      s += '<circle cx="12" cy="31" r="1.7" fill="#fff" opacity=".9"/><circle cx="55" cy="41" r="1.5" fill="#ffe082"/>';
    } else if (v === 3) {
      // снежинки-искры
      s += '<path d="M13.5 30.5 h4 M15.5 28.5 v4" stroke="#e8f4ff" stroke-width="1.6" stroke-linecap="round"/>';
      s += '<path d="M50 26 h3.6 M51.8 24.2 v3.6" stroke="#e8f4ff" stroke-width="1.5" stroke-linecap="round"/>';
      s += '<path d="M15 45 h3 M16.5 43.5 v3" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>';
    }
    s += '</svg>';
    return s;
  }

  function markupFor(item) {
    var img = safeImageUrl(cfg.image);
    if (img) {
      return '<img src="' + img + '" alt="" style="width:100%;height:100%;object-fit:contain;pointer-events:none;filter:drop-shadow(0 4px 6px rgba(0,0,0,.25))">';
    }
    if (cfg.emoji) {
      return '<span style="display:block;font-size:' + Math.round(item.size * 0.84) + 'px;line-height:1;filter:drop-shadow(0 4px 6px rgba(0,0,0,.25))">' + cfg.emoji + '</span>';
    }
    return mandarinSVG(item.variant);
  }

  /* ---------------- стили ---------------- */

  var CSS = [
    '.ny2027-layer{position:absolute;left:0;top:0;width:100%;pointer-events:none;z-index:2147482000}',
    '.ny2027-fixed{position:fixed;left:0;top:0;right:0;bottom:0;overflow:hidden;pointer-events:none;z-index:2147482500}',
    '.ny2027-item{position:absolute;cursor:pointer;pointer-events:auto;user-select:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation;line-height:0}',
    '.ny2027-item:hover{transform:scale(1.12)}',
    '.ny2027-item--placed{transition:transform .18s ease}',
    '.ny2027-pop{animation:ny2027-pop .55s cubic-bezier(.2,1.5,.4,1) both}',
    '@keyframes ny2027-pop{0%{transform:scale(0);opacity:0}60%{transform:scale(1.18);opacity:1}100%{transform:scale(1);opacity:1}}',
    '.ny2027-plus{position:fixed;font:800 22px/1 -apple-system,BlinkMacSystemFont,Segoe UI,system-ui,sans-serif;color:#fff;text-shadow:0 2px 10px rgba(226,90,0,.9),0 0 18px rgba(255,170,40,.9);pointer-events:none;z-index:2147483620}',
    '.ny2027-spark{position:fixed;border-radius:50%;pointer-events:none;z-index:2147483610}',
    '.ny2027-ring{position:fixed;border-radius:50%;border:3px solid rgba(255,170,50,.85);pointer-events:none;z-index:2147483605}',
    // счётчик
    '.ny2027-counter{position:fixed;right:16px;bottom:16px;z-index:2147483640;display:flex;flex-direction:column;gap:6px;min-width:148px;padding:10px 14px 12px;border-radius:16px;',
    'background:linear-gradient(145deg,rgba(196,30,30,.95),rgba(140,16,16,.95));box-shadow:0 10px 28px rgba(120,10,10,.45),inset 0 1px 0 rgba(255,255,255,.22);',
    'color:#fff;font:700 15px/1.2 -apple-system,BlinkMacSystemFont,Segoe UI,system-ui,sans-serif;cursor:pointer;pointer-events:auto;user-select:none;',
    'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);transition:transform .18s ease}',
    '.ny2027-counter:hover{transform:translateY(-2px)}',
    '.ny2027-bump{animation:ny2027-bump .38s ease}',
    '@keyframes ny2027-bump{0%{transform:scale(1)}40%{transform:scale(1.1)}100%{transform:scale(1)}}',
    '.ny2027-counter-top{display:flex;align-items:center;gap:8px}',
    '.ny2027-counter-emoji{font-size:20px;line-height:1;filter:drop-shadow(0 2px 3px rgba(0,0,0,.25))}',
    '.ny2027-count{font-size:19px;font-variant-numeric:tabular-nums}',
    '.ny2027-hint{font-size:10.5px;font-weight:600;opacity:.75;letter-spacing:.02em}',
    // панель
    '.ny2027-panel{position:fixed;right:16px;bottom:96px;z-index:2147483641;width:min(300px,calc(100vw - 32px));padding:16px;border-radius:18px;',
    'background:rgba(28,12,12,.96);color:#fff;font:500 13px/1.5 -apple-system,BlinkMacSystemFont,Segoe UI,system-ui,sans-serif;',
    'box-shadow:0 18px 50px rgba(0,0,0,.45);pointer-events:auto;display:none}',
    '.ny2027-panel.open{display:block;animation:ny2027-pop .35s ease both}',
    '.ny2027-panel h3{margin:0 0 8px;font-size:15px}',
    '.ny2027-panel code{display:block;margin:8px 0;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.08);font:11px/1.5 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-all}',
    '.ny2027-panel button{margin-top:10px;padding:8px 12px;border:0;border-radius:10px;font:700 12.5px/1 inherit;cursor:pointer}',
    '.ny2027-btn-gold{background:linear-gradient(145deg,#ffd54f,#ff9800);color:#5d2c00}',
    '.ny2027-btn-ghost{background:rgba(255,255,255,.12);color:#fff}',
    '@media (prefers-reduced-motion: reduce){.ny2027-item:hover{transform:none}.ny2027-pop{animation:none}.ny2027-counter:hover{transform:none}}'
  ].join('');

  function injectStyles() {
    if (document.getElementById('ny2027-style')) return;
    var st = document.createElement('style');
    st.id = 'ny2027-style';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  /* ---------------- DOM-слои ---------------- */

  var layer = null;        // абсолютный слой в документе (статичные/скролловые)
  var fixedLayer = null;   // fixed-слой (падающие, частицы, +1)
  var counterEl = null;
  var panelEl = null;
  var scrollable = 1;

  function measure() {
    var doc = document.documentElement;
    scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
    if (layer) layer.style.height = doc.scrollHeight + 'px';
  }

  function docYFor(item) {
    return item.y * scrollable * 0.94 + 20;
  }

  function createLayers() {
    layer = document.createElement('div');
    layer.className = 'ny2027-layer';
    layer.setAttribute('aria-hidden', 'false');
    document.body.appendChild(layer);

    fixedLayer = document.createElement('div');
    fixedLayer.className = 'ny2027-fixed';
    document.body.appendChild(fixedLayer);
    measure();
  }

  /* ---------------- статичные и «после скролла» ---------------- */

  function spawnPlaced(item, pop) {
    var el = document.createElement('div');
    el.className = 'ny2027-item ny2027-item--placed' + (pop && !reduced ? ' ny2027-pop' : '');
    el.style.width = item.size + 'px';
    el.style.height = item.size + 'px';
    el.style.left = (3 + item.x * 94) + '%';
    el.style.top = docYFor(item) + 'px';
    el.style.marginLeft = (-item.size / 2) + 'px';
    el.innerHTML = markupFor(item);
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', 'Поймать мандарин №' + item.id);
    el.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      catchItem(item, el);
    });
    layer.appendChild(el);
    item.el = el;
    return el;
  }

  function syncPlaced() {
    if (!layer) return;
    var vh = window.innerHeight;
    var sy = window.pageYOffset || document.documentElement.scrollTop || 0;
    var top = sy - vh * 0.8;
    var bottom = sy + vh * 1.8;
    var revealLine = sy + vh * 0.96;

    for (var i = 0; i < pageItems.length; i++) {
      var it = pageItems[i];
      if (it.type === 'fall' || it.done) continue;
      var y = docYFor(it);
      var near = y > top && y < bottom;

      if (near && !it.el) {
        if (it.type === 'scroll') {
          if (it.revealed || y < revealLine) {
            var first = !it.revealed;
            it.revealed = true;
            spawnPlaced(it, first);
          }
        } else {
          spawnPlaced(it, false);
        }
      } else if (!near && it.el) {
        it.el.remove();
        it.el = null;
      }
    }
  }

  var syncQueued = false;
  function queueSync() {
    if (syncQueued) return;
    syncQueued = true;
    requestAnimationFrame(function () {
      syncQueued = false;
      measure();
      syncPlaced();
    });
  }

  /* ---------------- падающие мандарины ---------------- */

  var fallQueue = [];
  var activeFalls = 0;

  function initFalls() {
    fallQueue = [];
    if (reduced) return; // при reduce-motion падающих не запускаем
    for (var i = 0; i < pageItems.length; i++) {
      if (pageItems[i].type === 'fall' && !pageItems[i].done) fallQueue.push(pageItems[i]);
    }
  }

  function spawnFall() {
    if (!fixedLayer || document.hidden) return;
    if (activeFalls >= cfg.fallingConcurrent) return;
    while (fallQueue.length) {
      var item = fallQueue.shift();
      if (item.done || item.el) continue;

      var el = document.createElement('div');
      el.className = 'ny2027-item';
      el.style.position = 'absolute';
      el.style.left = '0';
      el.style.top = '0';
      el.style.width = item.size + 'px';
      el.style.height = item.size + 'px';
      el.style.willChange = 'transform';
      el.innerHTML = markupFor(item);
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', 'Поймать падающий мандарин №' + item.id);
      fixedLayer.appendChild(el);
      item.el = el;
      activeFalls++;

      (function (item, el) {
        el.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          catchItem(item, el);
        });
        var x0 = (0.06 + item.x * 0.88) * window.innerWidth;
        var amp = 30 + item.sway * 70;
        var durMs = item.dur * 1000;
        var t0 = performance.now();

        function frame(now) {
          if (item.cancelled || item.done) return;
          if (document.hidden) {
            item.raf = requestAnimationFrame(frame);
            t0 += 16;
            return;
          }
          var p = (now - t0) / durMs;
          if (p >= 1) {
            // не поймали — вернуть в очередь, пусть прилетит снова
            el.remove();
            item.el = null;
            activeFalls = Math.max(0, activeFalls - 1);
            fallQueue.push(item);
            return;
          }
          var y = p * (window.innerHeight + 140) - 90;
          var x = x0 + Math.sin(p * Math.PI * 2 * item.sway + item.id) * amp;
          var rot = item.spin * p * 420;
          el.style.transform = 'translate(' + x + 'px,' + y + 'px) rotate(' + rot + 'deg)';
          item.raf = requestAnimationFrame(frame);
        }
        item.raf = requestAnimationFrame(frame);
      })(item, el);

      return;
    }
  }

  var fallTimer = 0;
  function startFalling() {
    if (reduced) return;
    spawnFall();
    spawnFall();
    fallTimer = setInterval(function () {
      if (activeFalls < cfg.fallingConcurrent && fallQueue.length) spawnFall();
    }, Math.max(400, cfg.fallingEveryMs));
  }

  /* ---------------- анимация поимки ---------------- */

  function catchFx(el, item) {
    if (item.type === 'fall' && item.raf) cancelAnimationFrame(item.raf);
    if (item.type === 'fall') activeFalls = Math.max(0, activeFalls - 1);

    var r = el.getBoundingClientRect();
    var cx = r.left + r.width / 2;
    var cy = r.top + r.height / 2;

    // «испарение» мандарина
    var baseT = el.style.transform || getComputedStyle(el).transform;
    if (!baseT || baseT === 'none') baseT = 'scale(1)';
    try {
      el.animate(
        [
          { transform: baseT, opacity: 1 },
          { transform: baseT + ' scale(1.55)', opacity: 0 }
        ],
        { duration: 320, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' }
      );
    } catch (e) {}
    setTimeout(function () { el.remove(); }, 330);
    item.el = null;

    if (reduced) return;

    // круг-вспышка
    var ring = document.createElement('div');
    ring.className = 'ny2027-ring';
    ring.style.left = cx + 'px';
    ring.style.top = cy + 'px';
    ring.style.width = ring.style.height = '12px';
    ring.style.margin = '-6px 0 0 -6px';
    fixedLayer.appendChild(ring);
    ring.animate(
      [
        { transform: 'scale(.4)', opacity: 0.95 },
        { transform: 'scale(4.2)', opacity: 0 }
      ],
      { duration: 520, easing: 'cubic-bezier(.15,.8,.3,1)' }
    ).onfinish = function () { ring.remove(); };

    // новогодние частицы: мандариновый, золото, снег, красный
    var colors = ['#ff8a1f', '#ffb74d', '#ffd54f', '#ffffff', '#e53935', '#fff3e0'];
    for (var i = 0; i < 14; i++) {
      var sp = document.createElement('div');
      sp.className = 'ny2027-spark';
      var sz = 5 + Math.random() * 8;
      sp.style.width = sp.style.height = sz + 'px';
      sp.style.left = cx + 'px';
      sp.style.top = cy + 'px';
      sp.style.marginLeft = sp.style.marginTop = (-sz / 2) + 'px';
      sp.style.background = colors[i % colors.length];
      fixedLayer.appendChild(sp);
      (function (sp, i) {
        var ang = (Math.PI * 2 * i) / 14 + Math.random() * 0.6;
        var dist = 55 + Math.random() * 90;
        sp.animate(
          [
            { transform: 'translate(0,0) scale(1)', opacity: 1 },
            {
              transform: 'translate(' + (Math.cos(ang) * dist) + 'px,' + (Math.sin(ang) * dist) + 'px) scale(.2)',
              opacity: 0
            }
          ],
          { duration: 560 + Math.random() * 320, easing: 'cubic-bezier(.15,.75,.3,1)' }
        ).onfinish = function () { sp.remove(); };
      })(sp, i);
    }

    // всплывающее «+1»
    var plus = document.createElement('div');
    plus.className = 'ny2027-plus';
    plus.textContent = '+1';
    plus.style.left = cx - 14 + 'px';
    plus.style.top = cy - 26 + 'px';
    fixedLayer.appendChild(plus);
    plus.animate(
      [
        { transform: 'translateY(0) scale(.7)', opacity: 0 },
        { transform: 'translateY(-18px) scale(1.15)', opacity: 1, offset: 0.25 },
        { transform: 'translateY(-70px) scale(1)', opacity: 0 }
      ],
      { duration: 900, easing: 'cubic-bezier(.2,.7,.3,1)' }
    ).onfinish = function () { plus.remove(); };
  }

  function catchItem(item, el) {
    if (item.done || caught[item.id]) return;
    item.done = true;
    item.cancelled = true;
    caught[item.id] = 1;
    caughtCount++;
    saveCaught();
    catchFx(el, item);
    updateCounter(true);
  }

  /* ---------------- счётчик и панель ---------------- */

  function buildCounter() {
    if (!cfg.showCounter) return;
    counterEl = document.createElement('div');
    counterEl.className = 'ny2027-counter';
    counterEl.innerHTML =
      '<div class="ny2027-counter-top">' +
      '<span class="ny2027-counter-emoji">🍊</span>' +
      '<span class="ny2027-count">0</span>' +
      '</div>';
    document.body.appendChild(counterEl);
    counterEl.addEventListener('click', function () {
      if (panelEl) panelEl.classList.toggle('open');
    });

    panelEl = document.createElement('div');
    panelEl.className = 'ny2027-panel';
    panelEl.innerHTML =
      '<h3>Новогодние мандарины</h3>' +
      '<div>Поймано: <b class="ny2027-panel-score">0</b>. Статистика ведётся отдельно для каждого посетителя и сохраняется в localStorage — счёт не сбрасывается между визитами.</div>' +
      '<code>ny2027.caught — ваш прогресс\nny2027.config — настройки (заменить мандарины)</code>' +
      '<div>Пример замены мандаринов в консоли:</div>' +
      "<code>localStorage.setItem('ny2027.config',\n  JSON.stringify({ emoji: '⛄', scale: 1.2 }));\nlocation.reload();</code>" +
      (cfg.allowReset
        ? '<button type="button" class="ny2027-btn-gold ny2027-reset">Сбросить мой счёт</button>'
        : '');
    document.body.appendChild(panelEl);

    if (cfg.allowReset) {
      panelEl.querySelector('.ny2027-reset').addEventListener('click', function () {
        if (!window.confirm('Сбросить пойманные мандарины? Действие необратимо.')) return;
        try { localStorage.removeItem(KEY_CAUGHT); } catch (e) {}
        location.reload();
      });
    }
    updateCounter(false);
  }

  function updateCounter(bump) {
    if (!counterEl) return;
    counterEl.querySelector('.ny2027-count').textContent = String(caughtCount);
    var ps = panelEl && panelEl.querySelector('.ny2027-panel-score');
    if (ps) ps.textContent = String(caughtCount);
    if (bump) {
      counterEl.classList.remove('ny2027-bump');
      void counterEl.offsetWidth;
      counterEl.classList.add('ny2027-bump');
    }
  }

  /* ---------------- init ---------------- */

  function init() {
    if (!document.body) {
      setTimeout(init, 40);
      return;
    }
    resolvePageNumber(function (page) {
      currentPage = page;
      buildItems();
      collectPageItems();
      injectStyles();
      createLayers();
      buildCounter();
      initFalls();
      syncPlaced();
      startFalling();

      window.addEventListener('scroll', queueSync, { passive: true });
      window.addEventListener('resize', queueSync);
      window.addEventListener('load', queueSync);
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) queueSync();
      });

      setTimeout(queueSync, 300);
    });
  }

  window.NY2027 = {
    get config() { return cfg; },
    get score() { return caughtCount; },
    get total() { return cfg.total; },
    get page() { return currentPage; },
    caught: function () {
      var arr = [];
      for (var id in caught) if (caught[id]) arr.push(+id);
      return arr;
    },
    reset: function () {
      try { localStorage.removeItem(KEY_CAUGHT); } catch (e) {}
      location.reload();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
