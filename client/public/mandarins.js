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
    pageMap: null,          // { '/snow': 2, '/gifts': 3 } — авто-определение страницы по URL
    apiBase: 'https://nexus-liberty.online', // сервер NEXUS CRM для отправки результатов
    showForm: true,         // форма «Имя + Телефон» рядом с мешком
    decor: null,            // оверрайд декора: { enabled, blizzard, drift, garland, lanterns, sleigh, moroz, bunny, cat }
    // страницы, где мандаринов быть не должно (адрес/имя файла, без учёта .html)
    excludePages: [
      'page271690209', 'page149379526', 'page95005656', 'page87764286',
      'page125622346', 'page112229856', 'page142366186',
      'svo_excursion', 'dev-work', 'dev-work_block', 'gallery',
      'excursion-popup', 'viktorina500let'
    ]
  };

  var KEY_CONFIG = 'ny2027.config';
  var KEY_CAUGHT = 'ny2027.caught';
  var KEY_SUBMITTED = 'ny2027.submitted';   // одна попытка: блокировка после отправки
  var KEY_ROUND = 'ny2027.round';           // номер раунда (перезапуск из CRM)
  var KEY_RUN = 'ny2027.run';               // таймер охоты: старт/финиш

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // вечером и ночью мандарины светятся, как гирлянда
  var isNight = (function () {
    var h = new Date().getHours();
    return h >= 19 || h < 7;
  })();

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

  // каталог, где лежит mandarins.js (там же — картинка мешка)
  var SCRIPT_BASE = (function () {
    var src = (document.currentScript && document.currentScript.src) || '';
    return src ? src.replace(/[^/]*$/, '') : String(cfg.apiBase || '').replace(/\/+$/, '') + '/';
  })();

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

  // страницы из excludePages — без мандаринов (точное совпадение последней части URL)
  function excludeSeg(seg) {
    return String(seg || '').toLowerCase().replace(/\.html?$/, '').replace(/^\/+|\/+$/g, '');
  }

  function urlPath(u) {
    return String(u || '').replace(/^https?:\/\/[^/]+/i, '').split('?')[0].split('#')[0];
  }

  function isExcludedUrl(u) {
    var list = cfg.excludePages;
    if (!list || !list.length) return false;
    var seg = excludeSeg(urlPath(u).split('/').filter(Boolean).pop());
    if (!seg) return false;
    for (var i = 0; i < list.length; i++) {
      var e = excludeSeg(list[i]);
      if (e && e === seg) return true;
    }
    return false;
  }

  function isExcludedPage() {
    return isExcludedUrl(location.pathname);
  }

  // список страниц сайта (необязательный ручной оверрайд) — same-origin,
  // чтобы не делать кросс-доменных запросов (CORS-шум на сторонних сайтах)
  function loadPagesList(cb) {
    var url = cfg.pagesList || '/ny2027-pages.json';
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
        // исключённые страницы не участвуют в дележе — их доля достаётся остальным
        var playable = [];
        for (var i = 0; i < list.length; i++) {
          if (!isExcludedUrl(list[i])) playable.push(list[i]);
        }
        if (playable.length) {
          pagesList = playable;
          pageCount = playable.length;
          if (!explicit) {
            var idx = indexOfPath(playable);
            if (idx >= 0) { cb(idx + 1); return; }
          }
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
      // семейства поведения; суммарно всегда 2027 штук
      var type;
      if (t < 0.18) type = 'static';          // неподвижные
      else if (t < 0.36) type = 'scroll';     // после скролла
      else if (t < 0.43) type = 'fall';       // падают сверху
      else if (t < 0.52) type = 'runaway';    // убегают от мышки
      else if (t < 0.57) type = 'teaser';     // дразнила: подлетает и уносится
      else if (t < 0.62) type = 'snowball';   // снежный ком: катится и растёт
      else if (t < 0.67) type = 'splitter';   // при поимке разлетается на части
      else if (t < 0.72) type = 'teleporter'; // телепортируется по экрану
      else if (t < 0.77) type = 'hopper';     // прыгает по дуге
      else if (t < 0.82) type = 'meteor';     // метеор с шлейфом
      else if (t < 0.88) type = 'melting';    // тающий: исчезает и появляется вновь
      else if (t < 0.95) type = 'spinner';    // качающаяся юла: вращается и покачивается
      else type = 'shy';                      // испуг: вздрагивает при наведении
      var hard = rng() < 0.10;          // сложные: крошечные, быстрые, в два клика
      items.push({
        id: id,
        page: ((id - 1) % pageCount) + 1,
        type: type,
        x: rng(),                       // 0..1 по ширине
        y: rng(),                       // 0..1 по высоте документа
        size: (26 + rng() * 26) * cfg.scale * (hard ? 0.55 : 1),
        variant: Math.floor(rng() * 6),
        ghost: id % 2 === 0,           // половина мандаринов полупрозрачные
        huge: false,                   // 4 огромных на страницу (см. collectPageItems)
        hard: hard,
        cracked: false,
        phase: 0,                      // для «тающих» и телепортеров
        sway: 0.5 + rng() * 1.3,
        spin: rng() * 2 - 1,
        dur: 7 + rng() * 7,
        el: null,
        raf: 0,
        dx: 0,                        // смещение «убегающих» после уворота
        dy: 0,
        dodgeAt: 0,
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
    // 4 огромных мандарина на страницу — через равные интервалы
    var n = pageItems.length;
    if (n >= 4) {
      var picks = [0.08, 0.36, 0.62, 0.88];
      for (var j = 0; j < picks.length; j++) {
        var it = pageItems[Math.floor(n * picks[j])];
        if (it && !it.huge) {
          it.huge = true;
          it.size = Math.min(it.size * 3.2, 150 * cfg.scale);
        }
      }
    }
  }

  /* ---------------- новогодний мандарин (SVG) ---------------- */

  function mandarinSVG(variant) {
    var v = variant % 6;
    var ice = v === 5;
    var s = '<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">';
    s += '<ellipse cx="32" cy="58" rx="15" ry="3.6" fill="rgba(20,10,0,.18)"/>';
    // тело
    s += '<circle cx="32" cy="36" r="21" fill="' + (ice ? '#a9dcf4' : '#ff8a1f') + '"/>';
    s += '<circle cx="32" cy="36" r="21" fill="none" stroke="' + (ice ? '#5db4e0' : '#df6d00') + '" stroke-width="1.6" opacity=".5"/>';
    // дольки
    var seg = ice ? '#7fc6e8' : '#f07c10';
    s += '<path d="M32 15 C28.5 24 28.5 48 32 57" fill="none" stroke="' + seg + '" stroke-width="1.3" opacity=".8"/>';
    s += '<path d="M32 15 C35.5 24 35.5 48 32 57" fill="none" stroke="' + seg + '" stroke-width="1.3" opacity=".8"/>';
    s += '<path d="M32 15 C23 21 19 43 25 55" fill="none" stroke="' + seg + '" stroke-width="1.1" opacity=".55"/>';
    s += '<path d="M32 15 C41 21 45 43 39 55" fill="none" stroke="' + seg + '" stroke-width="1.1" opacity=".55"/>';
    // блик
    s += '<ellipse cx="23.5" cy="27" rx="7" ry="5" fill="' + (ice ? '#ffffff' : '#ffdfb0') + '" opacity=".5" transform="rotate(-28 23.5 27)"/>';
    if (!ice) {
      // веточка и лист
      s += '<path d="M32 16.5 L32 10.5" stroke="#7a4a1c" stroke-width="3.2" stroke-linecap="round"/>';
      s += '<path d="M33 11.5 C40 4.5 50.5 6 50.5 12 C46 16.5 38 16.5 33 11.5 Z" fill="#3fa34d"/>';
      s += '<path d="M34.5 11.5 C40 8.5 46 9 48.5 12" fill="none" stroke="#2c7c38" stroke-width="1.1"/>';
    }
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
    } else if (v === 4) {
      // мишура (вращается — см. класс ny2027-rot)
      s += '<path d="M10 36 C18 28 26 42 34 34 C42 26 50 40 58 32" fill="none" stroke="#ffd54f" stroke-width="2.6" stroke-linecap="round"/>';
      s += '<path d="M10 36 C18 28 26 42 34 34 C42 26 50 40 58 32" fill="none" stroke="#e53935" stroke-width="1" stroke-dasharray="3 4"/>';
      s += '<circle cx="18" cy="33" r="1.8" fill="#e53935"/><circle cx="34" cy="34" r="1.8" fill="#c62828"/><circle cx="50" cy="34" r="1.8" fill="#e53935"/>';
    } else if (v === 5) {
      // ледяной кристалл
      s += '<path d="M32 20 L34 30 L44 26 L36 34 L46 40 L35 39 L36 50 L31 40 L22 46 L28 36 L18 33 L29 31 Z" fill="#ffffff" opacity=".35"/>';
      s += '<path d="M20 28 l3 0 m-1.5 -1.5 l0 3" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round"/>';
      s += '<path d="M48 44 l3 0 m-1.5 -1.5 l0 3" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round"/>';
      s += '<circle cx="46" cy="22" r="1.6" fill="#fff"/><circle cx="18" cy="44" r="1.4" fill="#fff"/>';
    }
    s += '</svg>';
    return s;
  }

  function markupFor(item) {
    var img = safeImageUrl(cfg.image);
    var inner;
    if (img) {
      inner = '<img src="' + img + '" alt="" style="width:100%;height:100%;object-fit:contain;pointer-events:none;filter:drop-shadow(0 4px 6px rgba(0,0,0,.25))">';
    } else if (cfg.emoji) {
      inner = '<span style="display:block;font-size:' + Math.round(item.size * 0.84) + 'px;line-height:1;filter:drop-shadow(0 4px 6px rgba(0,0,0,.25))">' + cfg.emoji + '</span>';
    } else {
      inner = mandarinSVG(item.variant);
    }
    // мишура (variant 4) медленно вращается; «юла» крутится всегда
    var rot = '';
    if (item.type === 'spinner') rot = ' ny2027-inner--spin';
    else if (!img && !cfg.emoji && item.variant % 6 === 4) rot = ' ny2027-rot';
    return '<div class="ny2027-inner' + rot + '">' + inner + '</div>';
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
    // варианты мандаринов
    '.ny2027-inner{width:100%;height:100%;line-height:0}',
    '.ny2027-rot{animation:ny2027-spin 18s linear infinite}',
    '@keyframes ny2027-spin{to{transform:rotate(360deg)}}',
    '.ny2027-ghost{opacity:.42;transition:opacity .18s ease}',
    '.ny2027-ghost:hover{opacity:.85}',
    // после записи результата мандарины остаются на виду, но не ловятся
    '.ny2027-frozen .ny2027-item{pointer-events:none;cursor:default}',
    // «убегающие» мандарины: резво отпрыгивают от курсора
    '.ny2027-runaway{transition:transform .38s cubic-bezier(.25,.9,.3,1)}',
    // качающаяся юла: внешний блок качается, внутренний крутится
    '.ny2027-rock{animation:ny2027-rock 2.9s cubic-bezier(.45,0,.55,1) infinite}',
    '@keyframes ny2027-rock{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}',
    '.ny2027-inner--spin{animation:ny2027-topsin 7s linear infinite}',
    '@keyframes ny2027-topsin{to{transform:rotate(360deg)}}',
    // испуг: чуть заметная «вздрагивающая» зона на наведении
    '.ny2027-shy{transition:transform .12s ease}',
    // новые типы
    '.ny2027-meteor{filter:drop-shadow(0 0 14px rgba(255,150,40,.95))}',
    '.ny2027-snowball{filter:drop-shadow(0 4px 8px rgba(120,170,255,.55))}',
    '.ny2027-cracked{opacity:.66}',
    '.ny2027-cracked .ny2027-inner{filter:grayscale(.3) brightness(1.2)}',
    // тосты и таймеры
    '.ny2027-toast{position:fixed;left:50%;bottom:120px;z-index:2147483645;pointer-events:none;',
    'padding:10px 18px;border-radius:999px;background:rgba(20,10,10,.92);color:#fff;',
    'font:700 13.5px/1.2 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,system-ui,sans-serif;',
    'box-shadow:0 12px 34px rgba(0,0,0,.4);white-space:nowrap}',
    '.ny2027-timers{display:flex;gap:8px;align-self:flex-end;flex-wrap:wrap;justify-content:flex-end;pointer-events:auto}',
    '.ny2027-chip{display:flex;align-items:baseline;gap:7px;padding:8px 14px;border-radius:12px;',
    'background:rgba(20,10,10,.74);border:1px solid rgba(255,215,140,.3);',
    'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,system-ui,sans-serif;',
    'box-shadow:0 6px 18px rgba(0,0,0,.3);white-space:nowrap}',
    '.ny2027-chip i{font-style:normal;font-size:15px;line-height:1}',
    '.ny2027-chip u{text-decoration:none;font-size:11px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:rgba(255,230,190,.72)}',
    '.ny2027-chip b{font-size:15px;font-weight:800;color:#ffe6b8;font-variant-numeric:tabular-nums;letter-spacing:.01em}',
    // снежная пыль за курсором и снежинки при поимке
    '.ny2027-trail{position:fixed;border-radius:50%;background:#eef7ff;pointer-events:none;z-index:2147483602;box-shadow:0 0 6px rgba(200,230,255,.9)}',
    '.ny2027-flake{position:fixed;font:400 14px/1 sans-serif;color:#eaf6ff;pointer-events:none;z-index:2147483612;text-shadow:0 0 6px rgba(160,210,255,.9)}',
    // ночью мандарины светятся, как гирлянда
    '.ny2027-night .ny2027-item{filter:drop-shadow(0 0 9px rgba(255,196,86,.7))}',
    '.ny2027-night .ny2027-ghost{filter:drop-shadow(0 0 12px rgba(150,210,255,.75))}',
    '.ny2027-night .ny2027-counter{box-shadow:0 0 26px rgba(255,170,60,.5),0 10px 28px rgba(120,10,10,.45),inset 0 1px 0 rgba(255,255,255,.22)}',
    // юбилейный салют
    '.ny2027-jubilee{position:fixed;left:50%;top:36%;transform:translate(-50%,-50%);z-index:2147483650;pointer-events:none;',
    'font:900 clamp(26px,6vw,54px)/1.15 -apple-system,BlinkMacSystemFont,Segoe UI,system-ui,sans-serif;color:#fff;',
    'text-shadow:0 2px 18px rgba(255,140,20,.95),0 0 40px rgba(255,200,80,.8);white-space:nowrap}',
    // док внизу справа: ряд [Отправить результат] + [счётчик-мешок], форма раскрывается сверху
    '.ny2027-dock{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:2147483640;display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none}',
    '.ny2027-row{display:flex;align-items:center;gap:8px;pointer-events:auto}',
    '.ny2027-toggle{flex:0 0 auto;white-space:nowrap;padding:12px 14px;border:0;border-radius:14px;cursor:pointer;',
    'background:linear-gradient(145deg,#ffd54f,#ff9800);color:#5d2c00;box-shadow:0 8px 22px rgba(120,60,0,.35);',
    'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,system-ui,sans-serif;font-size:13px;font-weight:700;line-height:1;',
    'appearance:none;-webkit-appearance:none}',
    '.ny2027-counter{display:flex;align-items:center;gap:10px;min-width:104px;padding:10px 16px 10px 10px;border-radius:18px;',
    'background:linear-gradient(145deg,rgba(196,30,30,.95),rgba(140,16,16,.95));box-shadow:0 10px 28px rgba(120,10,10,.45),inset 0 1px 0 rgba(255,255,255,.22);',
    'color:#fff;font:700 15px/1.2 -apple-system,BlinkMacSystemFont,Segoe UI,system-ui,sans-serif;cursor:pointer;user-select:none;',
    'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);transition:transform .18s ease}',
    '.ny2027-counter:hover{transform:translateY(-2px)}',
    '.ny2027-bump{animation:ny2027-bump .38s ease}',
    '@keyframes ny2027-bump{0%{transform:scale(1)}40%{transform:scale(1.1)}100%{transform:scale(1)}}',
    '.ny2027-bag{width:48px;height:44px;flex:0 0 auto;filter:drop-shadow(0 3px 5px rgba(0,0,0,.28))}',
    '.ny2027-bag svg{width:100%;height:100%;display:block}',
    '.ny2027-bag-img{width:100%;height:100%;object-fit:contain;display:block}',
    '.ny2027-bag-full{animation:ny2027-bagglow .9s ease}',
    '@keyframes ny2027-bagglow{0%,100%{filter:drop-shadow(0 3px 5px rgba(0,0,0,.28))}45%{filter:drop-shadow(0 0 14px rgba(255,200,80,.95))}}',
    '.ny2027-roll{overflow:hidden;display:inline-block;vertical-align:middle;height:24px}',
    '.ny2027-count{display:inline-block;font-size:21px;line-height:24px;font-variant-numeric:tabular-nums}',
    // форма результата — раскрывается над рядом
    '.ny2027-form{display:none;flex-direction:column;gap:8px;width:min(262px,calc(100vw - 32px));',
    'padding:12px 14px 13px;border-radius:16px;background:rgba(28,12,12,.96);color:#fff;',
    'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,system-ui,sans-serif;font-size:13px;line-height:1.4;',
    'box-shadow:0 18px 50px rgba(0,0,0,.45);pointer-events:auto}',
    '.ny2027-dock.open .ny2027-form{display:flex;animation:ny2027-formopen .22s ease both}',
    '@keyframes ny2027-formopen{0%{opacity:0;transform:translateY(-6px)}100%{opacity:1;transform:translateY(0)}}',
    '.ny2027-form-head{display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.ny2027-form-close{flex:0 0 auto;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:rgba(255,255,255,.12);color:#fff;cursor:pointer;font-size:13px;line-height:1;',
    'appearance:none;-webkit-appearance:none}',
    '.ny2027-form-title{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,system-ui,sans-serif;font-size:13.5px;font-weight:700;line-height:1.3;opacity:.95}',
    '.ny2027-form-title b{color:#ffd97a}',
    '.ny2027-input{width:100%;padding:9px 11px;border:1px solid rgba(255,255,255,.16);border-radius:10px;',
    'background:rgba(255,255,255,.08);color:#fff;outline:none;box-sizing:border-box;',
    'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,system-ui,sans-serif;font-size:13.5px;font-weight:500;line-height:1.2;',
    'appearance:none;-webkit-appearance:none;box-shadow:none}',
    '.ny2027-input::placeholder{color:rgba(255,255,255,.45)}',
    '.ny2027-input:focus{border-color:rgba(255,213,79,.7);background:rgba(255,255,255,.12)}',
    '.ny2027-form .ny2027-submit{width:100%;padding:10px 12px;border:0;border-radius:10px;cursor:pointer;',
    'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,system-ui,sans-serif;font-size:13px;font-weight:700;line-height:1;',
    'appearance:none;-webkit-appearance:none}',
    '.ny2027-form .ny2027-submit:disabled{opacity:.55;cursor:default}',
    '.ny2027-form-msg{min-height:14px;font-size:11.5px;font-weight:600;color:#ffd97a}',
    '.ny2027-form-msg.err{color:#ff8a80}',
    '.ny2027-form-done{text-align:center;padding:2px 0;color:#9ee493;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,system-ui,sans-serif;font-size:13px;font-weight:700;line-height:1.4;white-space:nowrap}',
    '.ny2027-btn-gold{background:linear-gradient(145deg,#ffd54f,#ff9800);color:#5d2c00}',
    '.ny2027-btn-ghost{background:rgba(255,255,255,.12);color:#fff}',
    // мобильные/тач: без авто-зума iOS на инпутах, крупнее зоны нажатия
    '@media (pointer:coarse){.ny2027-input{font-size:16px;min-height:44px}.ny2027-form .ny2027-submit{min-height:44px}.ny2027-toggle{min-height:44px;font-size:12.5px;padding:12px}.ny2027-counter{padding:12px 18px 12px 12px}}',
    // ── новогодний декор (некликабельный) ──
    '.ny-decor{position:fixed;inset:0;z-index:2147481500;pointer-events:none;overflow:hidden}',
    '.ny-decor-snow{position:absolute;left:0;top:0;width:100%;height:100%}',
    '.ny-decor-banks{position:absolute;left:0;right:0;bottom:-2px;height:132px}',
    '.ny-decor-banks svg{width:100%;height:100%;display:block}',
    '.ny-decor-drift{position:absolute;left:0;bottom:0;width:100%;height:120px}',
    // гирлянда
    '.ny-decor-garland{position:absolute;left:0;top:0;width:100%;height:84px}',
    '.ny-decor-garland-cord{position:absolute;inset:0;width:100%;height:100%}',
    '.ny-decor-garland-bulbs i{position:absolute;width:7px;height:7px;border-radius:50%;transform:translate(-50%,-50%);',
    'box-shadow:0 0 12px 3px rgba(255,220,160,.5),0 0 3px 1px rgba(255,255,255,.6);',
    'animation:ny-decor-pulse 4.6s cubic-bezier(0.32,0.72,0,1) infinite}',
    '@keyframes ny-decor-pulse{0%,100%{opacity:.42}50%{opacity:1}}',
    // фонарики
    '.ny-decor-lantern{position:absolute;top:0;width:30px;transform-origin:top center;animation:ny-decor-sway 7.2s cubic-bezier(0.32,0.72,0,1) infinite}',
    '.ny-decor-lantern-line{position:absolute;left:14px;top:0;width:1px;height:var(--len,80px);background:rgba(232,194,104,.5)}',
    '.ny-decor-lantern-halo{position:absolute;left:-16px;top:calc(var(--len,80px) - 14px);width:58px;height:58px;border-radius:50%;',
    'background:radial-gradient(circle,rgba(255,190,110,.32),transparent 70%);animation:ny-decor-pulse 5.8s cubic-bezier(0.32,0.72,0,1) infinite}',
    '.ny-decor-lantern-body{position:absolute;left:2px;top:var(--len,80px);line-height:0}',
    '.ny-decor-lantern-body svg{filter:drop-shadow(0 6px 16px rgba(255,170,80,.35))}',
    '@keyframes ny-decor-sway{0%,100%{transform:rotate(-3.2deg)}50%{transform:rotate(3.2deg)}}',
    // спящий котик
    '.ny-decor-cat{position:absolute;left:22px;bottom:14px;width:132px;height:92px;animation:ny-decor-breathe 4.6s cubic-bezier(0.32,0.72,0,1) infinite}',
    '.ny-decor-cat-still{animation:none}',
    '.ny-decor-cat-hearth{position:absolute;left:-30px;top:-24px;width:170px;height:150px;border-radius:50%;',
    'background:radial-gradient(circle,rgba(255,180,90,.18),transparent 68%)}',
    '.ny-decor-cat-svg{position:absolute;left:0;top:6px;width:120px;height:80px;',
    'filter:drop-shadow(0 0 18px rgba(255,210,150,.28))}',
    '.ny-decor-cat-zz i{position:absolute;left:96px;top:8px;font:italic 700 15px/1 Georgia,serif;color:rgba(255,228,190,.65);',
    'animation:ny-decor-zz 3.2s cubic-bezier(0.32,0.72,0,1) infinite}',
    '.ny-decor-cat-zz i:nth-child(2){left:110px;top:0;font-size:12px;animation-delay:1s}',
    '.ny-decor-cat-zz i:nth-child(3){left:122px;top:-8px;font-size:10px;animation-delay:2s}',
    '@keyframes ny-decor-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.035)}}',
    '@keyframes ny-decor-zz{0%{opacity:0;transform:translateY(6px)}30%{opacity:.9}100%{opacity:0;transform:translateY(-24px)}}',
    // персонажи-силуэты
    '.ny-decor-actor{position:absolute;line-height:0;will-change:transform;color:rgba(240,228,206,.85);opacity:0}',
    '.ny-decor-actor svg{filter:drop-shadow(0 0 16px rgba(255,210,150,.3))}',
    '.ny-decor-actor--moroz{color:rgba(225,238,252,.85)}',
    '.ny-decor-actor--bunny{color:rgba(242,216,190,.85)}',
    '.ny-decor-stardust{position:absolute;width:3px;height:3px;border-radius:50%;pointer-events:none;',
    'background:#ffe9bd;box-shadow:0 0 8px 2px rgba(255,220,150,.75)}',
    '@media (prefers-reduced-motion: reduce){.ny2027-item:hover{transform:none}.ny2027-pop{animation:none}.ny2027-counter:hover{transform:none}.ny2027-rot{animation:none}.ny2027-rock{animation:none}.ny2027-inner--spin{animation:none}}'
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
  var dockEl = null;       // док внизу справа: форма и ряд [кнопка+счётчик]
  var rowEl = null;
  var timersEl = null;     // строка под кнопкой: таймер охоты и отсчёт до конца
  var counterEl = null;
  var formEl = null;
  var scrollable = 1;
  var gameActive = true;   // игра включена (окно расписания из CRM)
  var gameFrozen = false;  // после записи результата ловить больше нельзя
  var gameStarted = false;
  var serverState = null;  // состояние из CRM (раунд, окно времени)

  function buildDock() {
    dockEl = document.createElement('div');
    dockEl.className = 'ny2027-dock';
    rowEl = document.createElement('div');
    rowEl.className = 'ny2027-row';
    dockEl.appendChild(rowEl);
    timersEl = document.createElement('div');
    timersEl.className = 'ny2027-timers';
    timersEl.style.display = 'none';
    dockEl.appendChild(timersEl);
    document.body.appendChild(dockEl);
  }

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
    el.className = 'ny2027-item ny2027-item--placed'
      + (item.type === 'runaway' ? ' ny2027-runaway' : '')
      + (item.type === 'spinner' ? ' ny2027-rock' : '')
      + (item.type === 'shy' ? ' ny2027-shy' : '')
      + (item.ghost ? ' ny2027-ghost' : '')
      + (pop && !reduced ? ' ny2027-pop' : '');
    el.style.width = item.size + 'px';
    el.style.height = item.size + 'px';
    el.style.left = (3 + item.x * 94) + '%';
    el.style.top = docYFor(item) + 'px';
    el.style.marginLeft = (-item.size / 2) + 'px';
    if (item.dx || item.dy) el.style.transform = 'translate(' + item.dx + 'px,' + item.dy + 'px)';
    // мандарины, чьё движение рисует анимация, не должны «догонять» его CSS-переходом
    if (item.type === 'hopper' || item.type === 'teleporter' || item.type === 'teaser') el.style.transition = 'none';
    el.innerHTML = markupFor(item);
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', 'Поймать мандарин №' + item.id);
    el.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      catchItem(item, el);
    });
    // «испуг»: вздрагивает при наведении, но остаётся на месте
    if (item.type === 'shy') {
      el.addEventListener('mouseenter', function () {
        if (reduced || item.done) return;
        var b = el.style.transform || '';
        el.animate(
          [
            { transform: b + ' translate(0,0) rotate(0deg)' },
            { transform: b + ' translate(-8px,3px) rotate(-7deg)' },
            { transform: b + ' translate(7px,-3px) rotate(6deg)' },
            { transform: b + ' translate(-4px,2px) rotate(-3deg)' },
            { transform: b + ' translate(0,0) rotate(0deg)' }
          ],
          { duration: 420, easing: 'cubic-bezier(.36,.07,.19,.97)' }
        );
      });
    }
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
      if (it.done) continue;
      if (it.type === 'fall' || it.type === 'meteor' || it.type === 'snowball') continue;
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

  function isFlying(it) {
    return it.type === 'fall' || it.type === 'meteor' || it.type === 'snowball';
  }

  function initFalls() {
    fallQueue = [];
    if (reduced) return; // при reduce-motion падающих не запускаем
    for (var i = 0; i < pageItems.length; i++) {
      if (isFlying(pageItems[i]) && !pageItems[i].done) fallQueue.push(pageItems[i]);
    }
  }

  function spawnFall() {
    if (!fixedLayer || document.hidden || gameFrozen || !gameActive) return;
    if (activeFalls >= cfg.fallingConcurrent) return;
    while (fallQueue.length) {
      var item = fallQueue.shift();
      if (item.done || item.el) continue;

      var el = document.createElement('div');
      el.className = 'ny2027-item'
        + (item.ghost ? ' ny2027-ghost' : '')
        + (item.type === 'meteor' ? ' ny2027-meteor' : (item.type === 'snowball' ? ' ny2027-snowball' : ''));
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
        var W = window.innerWidth;
        var H = window.innerHeight;
        var x0 = (0.06 + item.x * 0.88) * W;
        var amp = 30 + item.sway * 70;
        var durMs = item.dur * 1000 * (item.hard ? 0.62 : 1);
        var dir = (item.id % 2) ? 1 : -1;
        var meteorY = (0.08 + item.y * 0.72) * H;
        var snowX0 = dir > 0 ? -60 : W + 60;
        var trailAt = 0;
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
          var x, y, sc = 1;
          if (item.type === 'meteor') {
            // метеор: быстро поперёк экрана, с огненным шлейфом
            x = dir > 0 ? -80 + p * (W + 160) : W + 80 - p * (W + 160);
            y = meteorY + Math.sin(p * Math.PI * 2) * 26;
            if (now - trailAt > 70) {
              trailAt = now;
              meteorTrail(x + item.size / 2, y + item.size / 2);
            }
          } else if (item.type === 'snowball') {
            // снежный ком: катится по диагонали и подрастает
            x = snowX0 + dir * p * (W + 120) * 0.8 + Math.sin(p * Math.PI * 3) * 30;
            y = -60 + p * (H + 120);
            sc = 0.65 + p * 0.9;
          } else {
            y = p * (H + 140) - 90;
            x = x0 + Math.sin(p * Math.PI * 2 * item.sway + item.id) * amp;
          }
          var rot = item.spin * p * (item.type === 'snowball' ? 260 : 420);
          el.style.transform = 'translate(' + x + 'px,' + y + 'px) rotate(' + rot + 'deg)' + (sc !== 1 ? ' scale(' + sc.toFixed(3) + ')' : '');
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

    // снежинки при поимке
    for (var f = 0; f < 7; f++) {
      var fl = document.createElement('div');
      fl.className = 'ny2027-flake';
      fl.textContent = '❄';
      fl.style.left = cx + 'px';
      fl.style.top = cy + 'px';
      fixedLayer.appendChild(fl);
      (function (fl, f) {
        var ang = (Math.PI * 2 * f) / 7 + Math.random();
        var dist = 40 + Math.random() * 70;
        fl.animate(
          [
            { transform: 'translate(-50%,-50%) scale(.6) rotate(0deg)', opacity: 1 },
            {
              transform: 'translate(calc(-50% + ' + (Math.cos(ang) * dist) + 'px), calc(-50% + ' + (Math.sin(ang) * dist + 26) + 'px)) scale(1.15) rotate(' + (Math.random() * 180 - 90) + 'deg)',
              opacity: 0
            }
          ],
          { duration: 800 + Math.random() * 400, easing: 'cubic-bezier(.2,.7,.3,1)' }
        ).onfinish = function () { fl.remove(); };
      })(fl, f);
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
    if (!gameActive || gameFrozen) return; // после записи результата ловить нельзя
    if (item.done || caught[item.id]) return;

    // сложные мандарины — в два клика: первый раскалывает
    if (item.hard && !item.cracked) {
      item.cracked = true;
      if (el) {
        el.classList.add('ny2027-cracked');
        try {
          var b = el.style.transform || '';
          el.animate(
            [{ transform: b + ' scale(1)' }, { transform: b + ' scale(1.3)' }, { transform: b + ' scale(1)' }],
            { duration: 280, easing: 'ease-out' }
          );
        } catch (e) {}
      }
      return;
    }

    item.done = true;
    item.cancelled = true;
    caught[item.id] = 1;
    caughtCount++;
    saveCaught();
    catchFx(el, item);
    if (item.type === 'splitter') splitFx(el, item);
    noteRunCatch();
    updateCounter(true);

    // финал охоты: собраны все мандарины — салют и фиксация времени
    if (caughtCount >= cfg.total) {
      finishRun();
    } else if (caughtCount === 100 || caughtCount === 500 || caughtCount === 1000) {
      jubileeFx(caughtCount);
    }
  }

  /* ---------------- таймер охоты: старт от первого мандарина ---------------- */

  var run = { startedAt: 0, finishedAt: 0 };

  function loadRun() {
    try {
      var raw = localStorage.getItem(KEY_RUN);
      if (raw) {
        var r = JSON.parse(raw);
        run.startedAt = r.startedAt || 0;
        run.finishedAt = r.finishedAt || 0;
      }
    } catch (e) {}
  }

  // если таймер охоты «старше» текущего окна конкурса — он мусорный, сбрасываем
  function syncRunWithWindow() {
    if (!serverState || !serverState.startsAt) return;
    var w = Date.parse(serverState.startsAt);
    if (!Number.isFinite(w)) return;
    if (run.startedAt && run.startedAt < w) {
      run.startedAt = 0;
      run.finishedAt = 0;
      saveRun();
    }
  }

  function saveRun() {
    try {
      localStorage.setItem(KEY_RUN, JSON.stringify({ startedAt: run.startedAt, finishedAt: run.finishedAt }));
    } catch (e) {}
  }

  function noteRunCatch() {
    if (run.startedAt) return;
    run.startedAt = Date.now();
    saveRun();
    toast('⏱ Время старта зафиксировано');
    updateTimers();
  }

  function finishRun() {
    if (!run.startedAt) {
      run.startedAt = Date.now();
    }
    if (!run.finishedAt) {
      run.finishedAt = Date.now();
      saveRun();
    }
    finaleFx();
    toast('🏁 Финиш зафиксирован: ' + fmtDur(run.finishedAt - run.startedAt));
    updateTimers();
  }

  function fmtDur(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var d = Math.floor(s / 86400);
    var h = Math.floor((s % 86400) / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    if (d) return d + ' д ' + h + ' ч';
    if (h) return h + ' ч ' + m + ' мин';
    if (m) return m + ' мин ' + sec + ' сек';
    return sec + ' сек';
  }

  function timerChip(icon, label, value) {
    return '<span class="ny2027-chip"><i>' + icon + '</i><u>' + label + '</u><b>' + value + '</b></span>';
  }

  function updateTimers() {
    if (!timersEl) return;
    var html = '';
    if (run.startedAt) {
      var end = run.finishedAt || Date.now();
      html += timerChip(run.finishedAt ? '🏁' : '⏱', run.finishedAt ? 'сбор' : 'охота', fmtDur(end - run.startedAt));
    }
    if (serverState && serverState.endsAt) {
      var left = Date.parse(serverState.endsAt) - Date.now();
      if (left > 0) html += timerChip('⏳', 'до конца', fmtDur(left));
    }
    if (html) {
      timersEl.innerHTML = html;
      timersEl.style.display = '';
    } else {
      timersEl.style.display = 'none';
    }
  }

  function toast(text) {
    if (!fixedLayer) return;
    var t = document.createElement('div');
    t.className = 'ny2027-toast';
    t.textContent = text;
    fixedLayer.appendChild(t);
    t.animate(
      [
        { transform: 'translate(-50%, 14px)', opacity: 0 },
        { transform: 'translate(-50%, 0)', opacity: 1, offset: 0.18 },
        { transform: 'translate(-50%, 0)', opacity: 1, offset: 0.72 },
        { transform: 'translate(-50%, -12px)', opacity: 0 }
      ],
      { duration: 2800, easing: 'ease-out' }
    ).onfinish = function () { t.remove(); };
  }

  // «делитель»: при поимке разлетается на три мандаринчика (украшение, счёт уже зачтён)
  function splitFx(el, item) {
    if (reduced || !fixedLayer || !el) return;
    var r = el.getBoundingClientRect();
    var cx = r.left + r.width / 2;
    var cy = r.top + r.height / 2;
    for (var i = 0; i < 3; i++) {
      var m = document.createElement('div');
      var sz = Math.max(10, item.size * 0.42);
      m.className = 'ny2027-spark';
      m.style.width = m.style.height = sz + 'px';
      m.style.left = cx + 'px';
      m.style.top = cy + 'px';
      m.style.marginLeft = m.style.marginTop = (-sz / 2) + 'px';
      m.style.background = '#ff8a1f';
      fixedLayer.appendChild(m);
      (function (m, i) {
        var ang = (Math.PI * 2 * i) / 3 + Math.random() * 0.7;
        var dist = 70 + Math.random() * 70;
        m.animate(
          [
            { transform: 'translate(0,0) scale(.5)', opacity: 1 },
            {
              transform: 'translate(' + (Math.cos(ang) * dist) + 'px,' + (Math.sin(ang) * dist + 36) + 'px) scale(1)',
              opacity: 0
            }
          ],
          { duration: 950 + Math.random() * 350, easing: 'cubic-bezier(.2,.7,.3,1)' }
        ).onfinish = function () { m.remove(); };
      })(m, i);
    }
  }

  // финальный салют на весь экран при полном сборе
  function finaleFx() {
    if (!fixedLayer || reduced) return;
    var colors = ['#ffd54f', '#ff8a1f', '#e53935', '#7ee8fa', '#ffffff', '#8bc34a', '#ff5f6d'];
    for (var b = 0; b < 10; b++) {
      (function (b) {
        setTimeout(function () {
          var ox = window.innerWidth * (0.08 + Math.random() * 0.84);
          var oy = window.innerHeight * (0.1 + Math.random() * 0.55);
          for (var i = 0; i < 22; i++) {
            var p = document.createElement('div');
            p.className = 'ny2027-spark';
            var sz = 4 + Math.random() * 7;
            p.style.width = p.style.height = sz + 'px';
            p.style.left = ox + 'px';
            p.style.top = oy + 'px';
            p.style.marginLeft = p.style.marginTop = (-sz / 2) + 'px';
            p.style.background = colors[(i + b) % colors.length];
            fixedLayer.appendChild(p);
            (function (p, i) {
              var ang = (Math.PI * 2 * i) / 22 + Math.random() * 0.4;
              var dist = 90 + Math.random() * 150;
              p.animate(
                [
                  { transform: 'translate(0,0) scale(1)', opacity: 1 },
                  { transform: 'translate(' + (Math.cos(ang) * dist) + 'px,' + (Math.sin(ang) * dist + 50) + 'px) scale(.15)', opacity: 0 }
                ],
                { duration: 1000 + Math.random() * 600, easing: 'cubic-bezier(.12,.75,.3,1)' }
              ).onfinish = function () { p.remove(); };
            })(p, i);
          }
        }, b * 160);
      })(b);
    }
    var t = document.createElement('div');
    t.className = 'ny2027-jubilee';
    t.innerHTML = '🎉 Все мандарины собраны!<br><span style="font-size:.55em">ваше время: '
      + fmtDur((run.finishedAt || Date.now()) - run.startedAt) + '</span>';
    fixedLayer.appendChild(t);
    t.animate(
      [
        { transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 },
        { transform: 'translate(-50%,-50%) scale(1.08)', opacity: 1, offset: 0.18 },
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.72 },
        { transform: 'translate(-50%,-56%) scale(.96)', opacity: 0 }
      ],
      { duration: 3400, easing: 'cubic-bezier(.2,.8,.3,1)' }
    ).onfinish = function () { t.remove(); };
  }

  /* ---------------- юбилейный салют ---------------- */

  function jubileeFx(n) {
    if (!fixedLayer || reduced) return;
    var colors = ['#ffd54f', '#ff8a1f', '#e53935', '#7ee8fa', '#ffffff', '#8bc34a', '#ff5f6d'];
    for (var b = 0; b < 6; b++) {
      (function (b) {
        setTimeout(function () {
          var ox = window.innerWidth * (0.12 + Math.random() * 0.76);
          var oy = window.innerHeight * (0.12 + Math.random() * 0.5);
          for (var i = 0; i < 20; i++) {
            var p = document.createElement('div');
            p.className = 'ny2027-spark';
            var sz = 4 + Math.random() * 7;
            p.style.width = p.style.height = sz + 'px';
            p.style.left = ox + 'px';
            p.style.top = oy + 'px';
            p.style.marginLeft = p.style.marginTop = (-sz / 2) + 'px';
            p.style.background = colors[(i + b) % colors.length];
            fixedLayer.appendChild(p);
            (function (p, i) {
              var ang = (Math.PI * 2 * i) / 20 + Math.random() * 0.4;
              var dist = 80 + Math.random() * 130;
              p.animate(
                [
                  { transform: 'translate(0,0) scale(1)', opacity: 1 },
                  { transform: 'translate(' + (Math.cos(ang) * dist) + 'px,' + (Math.sin(ang) * dist + 40) + 'px) scale(.15)', opacity: 0 }
                ],
                { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.12,.75,.3,1)' }
              ).onfinish = function () { p.remove(); };
            })(p, i);
          }
        }, b * 190);
      })(b);
    }
    var t = document.createElement('div');
    t.className = 'ny2027-jubilee';
    t.textContent = n + ' мандаринов!';
    fixedLayer.appendChild(t);
    t.animate(
      [
        { transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 },
        { transform: 'translate(-50%,-50%) scale(1.08)', opacity: 1, offset: 0.18 },
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.72 },
        { transform: 'translate(-50%,-56%) scale(.96)', opacity: 0 }
      ],
      { duration: 2600, easing: 'cubic-bezier(.2,.8,.3,1)' }
    ).onfinish = function () { t.remove(); };
  }

  /* ---------------- снежная пыль за курсором ---------------- */

  function startSnowTrail() {
    if (reduced) return;
    var last = 0;
    window.addEventListener('mousemove', function (e) {
      var now = performance.now();
      if (now - last < 55) return;
      last = now;
      if (!fixedLayer) return;
      var f = document.createElement('div');
      f.className = 'ny2027-trail';
      var sz = 2 + Math.random() * 4;
      f.style.width = f.style.height = sz + 'px';
      f.style.left = (e.clientX + (Math.random() * 16 - 8)) + 'px';
      f.style.top = (e.clientY + (Math.random() * 16 - 8)) + 'px';
      fixedLayer.appendChild(f);
      f.animate(
        [
          { transform: 'translate(0,0) scale(1)', opacity: 0.9 },
          {
            transform: 'translate(' + (Math.random() * 30 - 15) + 'px,' + (22 + Math.random() * 36) + 'px) scale(.3)',
            opacity: 0
          }
        ],
        { duration: 700 + Math.random() * 500, easing: 'ease-out' }
      ).onfinish = function () { f.remove(); };
    }, { passive: true });
  }

  /* ---------------- «убегающие» мандарины ---------------- */

  function startDodge() {
    if (reduced) return;
    var queued = false;
    var lastX = 0, lastY = 0;
    function onMove(x, y) {
      lastX = x;
      lastY = y;
      cursorX = x;
      cursorY = y;
      if (queued || gameFrozen || !gameActive) return;
      queued = true;
      requestAnimationFrame(function () {
        queued = false;
        dodgeFrom(lastX, lastY);
      });
    }
    window.addEventListener('mousemove', function (e) {
      onMove(e.clientX, e.clientY);
    }, { passive: true });
    window.addEventListener('touchmove', function (e) {
      if (e.touches && e.touches[0]) onMove(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
  }

  function dodgeFrom(cx, cy) {
    for (var i = 0; i < pageItems.length; i++) {
      var it = pageItems[i];
      if (it.type !== 'runaway' || it.done || !it.el) continue;
      var now = performance.now();
      if (it.dodgeAt && now - it.dodgeAt < 650) continue;
      var r = it.el.getBoundingClientRect();
      if (!r.width) continue;
      var ex = r.left + r.width / 2;
      var ey = r.top + r.height / 2;
      var dx = ex - cx;
      var dy = ey - cy;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 40 + it.size * 1.15) continue;

      // ускакиваем в сторону от курсора, чуть вбок для хаоса
      var ang = (dist > 0.5 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2) + (Math.random() * 1.2 - 0.6);
      var jump = 130 + Math.random() * 120;
      var tx = ex + Math.cos(ang) * jump;
      var ty = ey + Math.sin(ang) * jump;
      if (tx < 30 || tx > window.innerWidth - 30 || ty < 30 || ty > window.innerHeight - 30) {
        // у края экрана в ту сторону бежать некуда — убегаем к центру
        ang = Math.atan2(window.innerHeight / 2 - ey, window.innerWidth / 2 - ex) + (Math.random() - 0.5);
        tx = ex + Math.cos(ang) * jump;
        ty = ey + Math.sin(ang) * jump;
      }
      tx = Math.min(Math.max(tx, 24), window.innerWidth - 24);
      ty = Math.min(Math.max(ty, 24), window.innerHeight - 24);
      it.dx += tx - ex;
      it.dy += ty - ey;

      it.el.style.transform = 'translate(' + it.dx + 'px,' + it.dy + 'px)';
      it.dodgeAt = now;
    }
  }

  function meteorTrail(x, y) {
    if (!fixedLayer || reduced) return;
    var d = document.createElement('div');
    d.className = 'ny2027-trail';
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    d.style.width = d.style.height = '5px';
    d.style.background = 'rgba(255,170,60,.85)';
    fixedLayer.appendChild(d);
    d.animate(
      [{ transform: 'scale(1)', opacity: 0.8 }, { transform: 'scale(.2)', opacity: 0 }],
      { duration: 520, easing: 'ease-out' }
    ).onfinish = function () { d.remove(); };
  }

  function poofRing(x, y) {
    if (!fixedLayer || reduced) return;
    var ring = document.createElement('div');
    ring.className = 'ny2027-ring';
    ring.style.left = x + 'px';
    ring.style.top = y + 'px';
    ring.style.width = ring.style.height = '12px';
    ring.style.margin = '-6px 0 0 -6px';
    fixedLayer.appendChild(ring);
    ring.animate(
      [{ transform: 'scale(.3)', opacity: 0.9 }, { transform: 'scale(3.2)', opacity: 0 }],
      { duration: 380, easing: 'ease-out' }
    ).onfinish = function () { ring.remove(); };
  }

  /* ---------------- тикер эффектов: тающие, телепортеры, прыгуны, дразнилы ---------------- */

  var cursorX = -99999;
  var cursorY = -99999;

  function startTicker() {
    if (reduced) return;
    setInterval(tickEffects, 280);
  }

  function tickEffects() {
    if (gameFrozen || !gameActive) return;
    var now = performance.now();
    for (var i = 0; i < pageItems.length; i++) {
      var it = pageItems[i];
      if (it.done || !it.el || isFlying(it)) continue;
      if (it.type === 'melting') tickMelting(it, now);
      else if (it.type === 'teleporter') tickTeleporter(it, now);
      else if (it.type === 'hopper') tickHopper(it, now);
      else if (it.type === 'teaser') tickTeaser(it, now);
    }
  }

  function tickMelting(it, now) {
    if (!it.meltAt) it.meltAt = now + 3600 + Math.random() * 1800;
    if (now < it.meltAt || it.phase === 1) return;
    it.phase = 1; // таем и появляемся в другом месте
    try {
      var base = it.el.style.transform || '';
      it.el.animate(
        [{ transform: base + ' scale(1)', opacity: 1 }, { transform: base + ' scale(.55)', opacity: 0 }],
        { duration: 700, easing: 'ease-in', fill: 'forwards' }
      );
    } catch (e) {}
    setTimeout(function () {
      if (it.done) return;
      if (it.el) { it.el.remove(); it.el = null; }
      it.dx = 0;
      it.dy = 0;
      it.x = 0.05 + Math.random() * 0.9;
      it.y = Math.random();
      it.meltAt = 0;
      it.phase = 0;
      queueSync();
    }, 720);
  }

  function tickTeleporter(it, now) {
    if (!it.nextTp) it.nextTp = now + 2000 + Math.random() * 1800;
    if (now < it.nextTp) return;
    it.nextTp = now + 2000 + Math.random() * 1800;
    var r = it.el.getBoundingClientRect();
    if (!r.width) return;
    var ex = r.left + r.width / 2;
    var ey = r.top + r.height / 2;
    poofRing(ex, ey);
    var tx = 30 + Math.random() * (window.innerWidth - 60);
    var ty = 30 + Math.random() * (window.innerHeight - 60);
    it.dx += tx - ex;
    it.dy += ty - ey;
    it.el.style.transform = 'translate(' + it.dx + 'px,' + it.dy + 'px)';
    try {
      it.el.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 280, easing: 'ease-out' }
      );
    } catch (e) {}
  }

  function tickHopper(it, now) {
    if (!it.nextHop) it.nextHop = now + 1200 + Math.random() * 1200;
    if (now < it.nextHop) return;
    it.nextHop = now + 1200 + Math.random() * 1200;
    var r = it.el.getBoundingClientRect();
    if (!r.width) return;
    var ex = r.left + r.width / 2;
    var ey = r.top + r.height / 2;
    var ang = Math.random() * Math.PI * 2;
    var jump = 90 + Math.random() * 90;
    var tx = Math.min(Math.max(ex + Math.cos(ang) * jump, 24), window.innerWidth - 24);
    var ty = Math.min(Math.max(ey + Math.sin(ang) * jump * 0.7 - 35, 24), window.innerHeight - 24);
    var ndx = it.dx + (tx - ex);
    var ndy = it.dy + (ty - ey);
    it.el.style.transform = 'translate(' + ndx + 'px,' + ndy + 'px)';
    try {
      it.el.animate(
        [
          { transform: 'translate(' + it.dx + 'px,' + it.dy + 'px)' },
          { transform: 'translate(' + ((it.dx + ndx) / 2) + 'px,' + (Math.min(it.dy, ndy) - 55) + 'px)', offset: 0.5 },
          { transform: 'translate(' + ndx + 'px,' + ndy + 'px)' }
        ],
        { duration: 480, easing: 'cubic-bezier(.3,.7,.4,1)' }
      );
    } catch (e) {}
    it.dx = ndx;
    it.dy = ndy;
  }

  function tickTeaser(it, now) {
    if (cursorX < -999) return;
    var r = it.el.getBoundingClientRect();
    if (!r.width) return;
    var ex = r.left + r.width / 2;
    var ey = r.top + r.height / 2;
    var dx = cursorX - ex;
    var dy = cursorY - ey;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 280 || dist < 1) return;
    if (it.dodgeAt && now - it.dodgeAt < 700) return;
    if (dist > 95) {
      // тихо подкрадывается к курсору
      it.dx += (dx / dist) * 16;
      it.dy += (dy / dist) * 16;
    } else {
      // в последний момент уносится
      var ang = Math.atan2(-dy, -dx) + (Math.random() - 0.5);
      var jump = 140 + Math.random() * 110;
      var tx = Math.min(Math.max(ex + Math.cos(ang) * jump, 24), window.innerWidth - 24);
      var ty = Math.min(Math.max(ey + Math.sin(ang) * jump, 24), window.innerHeight - 24);
      it.dx += tx - ex;
      it.dy += ty - ey;
      it.dodgeAt = now;
    }
    it.el.style.transform = 'translate(' + it.dx + 'px,' + it.dy + 'px)';
  }

  /* ---------------- счётчик и панель ---------------- */

  // мешок: внутри виднеются мандарины, уровень наполнения растёт со счётом
  function bagSVG() {
    return '<svg viewBox="0 0 64 72" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs><clipPath id="ny2027-bagclip"><path d="M12 22 Q7 48 17 62 Q32 72 47 62 Q57 48 52 22 Z"/></clipPath></defs>' +
      '<g clip-path="url(#ny2027-bagclip)">' +
      '<rect x="0" y="0" width="64" height="72" fill="#8c1818"/>' +
      '<rect class="ny2027-bag-fill" x="0" y="72" width="64" height="72" fill="#ff8a1f" opacity=".92"/>' +
      '<circle cx="21" cy="19" r="7.5" fill="#ff9a3c" opacity=".62"/>' +
      '<circle cx="33.5" cy="15" r="6.5" fill="#ff8a1f" opacity=".55"/>' +
      '<circle cx="45" cy="19" r="7" fill="#ffb74d" opacity=".6"/>' +
      '<circle cx="26" cy="22.5" r="5" fill="#ff8a1f" opacity=".45"/>' +
      '<circle cx="39" cy="22.5" r="5" fill="#ffb74d" opacity=".45"/>' +
      '</g>' +
      '<path d="M12 22 Q7 48 17 62 Q32 72 47 62 Q57 48 52 22 Z" fill="none" stroke="#5d0c0c" stroke-width="2.4"/>' +
      '<path d="M9 21 C18 15 46 15 55 21 L55 27 C46 21 18 21 9 27 Z" fill="#c22"/>' +
      '<path d="M24 16 C28 10 36 10 40 16" fill="none" stroke="#ffd54f" stroke-width="2.4" stroke-linecap="round"/>' +
      '<circle cx="32" cy="13.5" r="3" fill="#ffd54f"/>' +
      '</svg>';
  }

  function buildCounter() {
    if (!cfg.showCounter) return;
    counterEl = document.createElement('div');
    counterEl.className = 'ny2027-counter';
    counterEl.innerHTML =
      '<div class="ny2027-bag">' + bagSVG() + '</div>' +
      '<div class="ny2027-roll"><span class="ny2027-count">' + caughtCount + '</span></div>';
    rowEl.appendChild(counterEl);
    // картинка мешка с мандаринами (рядом с mandarins.js); если не загрузится — останется SVG
    (function () {
      var bagBox = counterEl.querySelector('.ny2027-bag');
      var img = new Image();
      img.className = 'ny2027-bag-img';
      img.alt = '';
      img.onload = function () { bagBox.innerHTML = ''; bagBox.appendChild(img); };
      img.onerror = function () { /* остаётся нарисованный мешок */ };
      img.src = SCRIPT_BASE + 'mandarins-bag.png';
    })();
    // клик по мешку — лёгкая тряска, без подсказок
    counterEl.addEventListener('click', shakeCounter);
    updateCounter(false);
  }

  function shakeCounter() {
    if (!counterEl || reduced) return;
    try {
      counterEl.animate(
        [
          { transform: 'translate(0,0) rotate(0deg)' },
          { transform: 'translate(-3px,1px) rotate(-3deg)' },
          { transform: 'translate(3px,-1px) rotate(3deg)' },
          { transform: 'translate(-2px,1px) rotate(-2deg)' },
          { transform: 'translate(2px,-1px) rotate(2deg)' },
          { transform: 'translate(0,0) rotate(0deg)' }
        ],
        { duration: 420, easing: 'ease-in-out' }
      );
      var bag = counterEl.querySelector('.ny2027-bag');
      if (bag) {
        bag.animate(
          [
            { transform: 'rotate(0deg)' },
            { transform: 'rotate(-8deg)' },
            { transform: 'rotate(8deg)' },
            { transform: 'rotate(-5deg)' },
            { transform: 'rotate(5deg)' },
            { transform: 'rotate(0deg)' }
          ],
          { duration: 460, easing: 'ease-in-out' }
        );
      }
    } catch (e) {}
  }

  function updateCounter(bump) {
    if (!counterEl) return;
    // перекатывающиеся цифры
    var cnt = counterEl.querySelector('.ny2027-count');
    var newVal = String(caughtCount);
    if (cnt && cnt.textContent !== newVal) {
      if (reduced) {
        cnt.textContent = newVal;
      } else {
        cnt.animate(
          [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-90%)', opacity: 0 }],
          { duration: 130, easing: 'ease-in' }
        ).onfinish = function () {
          cnt.textContent = newVal;
          cnt.animate(
            [{ transform: 'translateY(90%)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
            { duration: 170, easing: 'ease-out' }
          );
        };
      }
    }
    // наполнение мешка (по сотням — общий запас не раскрывается)
    var fill = counterEl.querySelector('.ny2027-bag-fill');
    if (fill) {
      var ratio = caughtCount > 0 ? (caughtCount % 100) / 100 : 0;
      var full = caughtCount > 0 && caughtCount % 100 === 0;
      if (full) ratio = 1;
      fill.setAttribute('y', String(72 - 72 * ratio));
      if (full && bump) {
        var bag = counterEl.querySelector('.ny2027-bag');
        if (bag) {
          bag.classList.remove('ny2027-bag-full');
          void bag.offsetWidth;
          bag.classList.add('ny2027-bag-full');
        }
      }
    }
    var fs = formEl && formEl.querySelector('.ny2027-form-score');
    if (fs) fs.textContent = caughtCount + ' 🍊';
    if (bump) {
      counterEl.classList.remove('ny2027-bump');
      void counterEl.offsetWidth;
      counterEl.classList.add('ny2027-bump');
    }
  }

  /* ---------------- форма результата (Имя + Телефон) ---------------- */

  function loadSubmitted() {
    try {
      var raw = localStorage.getItem(KEY_SUBMITTED);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function buildForm() {
    if (!cfg.showForm) return;
    // На http:// (без SSL) форму не показываем: Chrome помечает поля ввода как
    // «небезопасные», и личные данные не стоит собирать по незащищённому каналу.
    // На https:// форма работает как обычно.
    if (location.protocol === 'http:' &&
        location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      return;
    }
    if (loadSubmitted()) {
      // одна попытка: результат уже записан с этого устройства
      var done = document.createElement('div');
      done.className = 'ny2027-form-done';
      done.textContent = '✓ Результат записан';
      rowEl.insertBefore(done, counterEl);
      return;
    }
    formEl = document.createElement('div');
    formEl.className = 'ny2027-form';
    formEl.innerHTML =
      '<div class="ny2027-form-head">' +
      '<div class="ny2027-form-title">Ваш результат: <b class="ny2027-form-score">' + caughtCount + ' 🍊</b></div>' +
      '<button type="button" class="ny2027-form-close" aria-label="Свернуть">✕</button>' +
      '</div>' +
      '<input class="ny2027-input ny2027-name" type="text" placeholder="Имя" maxlength="60" autocomplete="name">' +
      '<input class="ny2027-input ny2027-phone" type="tel" placeholder="Телефон" maxlength="20" autocomplete="tel">' +
      '<button type="button" class="ny2027-btn-gold ny2027-submit">Записать</button>' +
      '<div class="ny2027-form-msg"></div>';
    dockEl.insertBefore(formEl, rowEl);

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'ny2027-toggle';
    toggle.textContent = 'Отправить результат 🏆';
    rowEl.insertBefore(toggle, counterEl);

    function setOpen(open) {
      if (open) {
        dockEl.classList.add('open');
        var nameEl = formEl && formEl.querySelector('.ny2027-name');
        if (nameEl) nameEl.focus();
      } else {
        dockEl.classList.remove('open');
      }
    }
    toggle.addEventListener('click', function () {
      setOpen(!dockEl.classList.contains('open'));
    });
    formEl.querySelector('.ny2027-form-close').addEventListener('click', function () {
      setOpen(false);
    });
    formEl.querySelector('.ny2027-submit').addEventListener('click', submitResult);
  }

  function submitResult() {
    if (!formEl || loadSubmitted()) return;
    var nameEl = formEl.querySelector('.ny2027-name');
    var phoneEl = formEl.querySelector('.ny2027-phone');
    var msg = formEl.querySelector('.ny2027-form-msg');
    var btn = formEl.querySelector('.ny2027-submit');
    var name = (nameEl.value || '').trim().slice(0, 60);
    var phoneRaw = (phoneEl.value || '').trim();
    var digits = phoneRaw.replace(/\D/g, '');
    msg.className = 'ny2027-form-msg';
    if (name.length < 2) {
      msg.className = 'ny2027-form-msg err';
      msg.textContent = 'Укажите имя';
      return;
    }
    if (digits.length < 10 || digits.length > 15) {
      msg.className = 'ny2027-form-msg err';
      msg.textContent = 'Укажите телефон';
      return;
    }
    btn.disabled = true;
    msg.textContent = 'Отправляем…';
    var base = String(cfg.apiBase || '').replace(/\/+$/, '');
    fetch(base + '/api/ny2027/results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name,
        phone: digits,
        score: caughtCount,
        durationMs: run.startedAt ? (run.finishedAt || Date.now()) - run.startedAt : null,
        startedAt: run.startedAt ? new Date(run.startedAt).toISOString() : null,
        finishedAt: run.finishedAt ? new Date(run.finishedAt).toISOString() : null
      })
    })
      .then(function (r) {
        return r.json()
          .catch(function () { return {}; })
          .then(function (j) { return { ok: r.ok, j: j }; });
      })
      .then(function (res) {
        if (res.ok && res.j && res.j.success) {
          try {
            localStorage.setItem(KEY_SUBMITTED, JSON.stringify({
              name: name, phone: digits, score: caughtCount, at: new Date().toISOString()
            }));
          } catch (e) {}
          if (dockEl) dockEl.classList.remove('open');
          if (formEl) {
            formEl.remove();
            formEl = null;
          }
          if (rowEl) {
            var t = rowEl.querySelector('.ny2027-toggle');
            if (t) {
              var done = document.createElement('div');
              done.className = 'ny2027-form-done';
              done.textContent = '✓ Результат записан';
              rowEl.replaceChild(done, t);
            }
          }
          // результат записан — ловля больше недоступна
          freezeGame();
          return;
        }
        var code = res.j && (res.j.code || res.j.errorCode);
        var errMsg = (res.j && (res.j.error || res.j.message)) || 'Не удалось записать результат';
        if (code === 'PHONE_EXISTS') errMsg = 'Этот телефон уже записан';
        msg.className = 'ny2027-form-msg err';
        msg.textContent = errMsg;
        btn.disabled = false;
      })
      .catch(function () {
        msg.className = 'ny2027-form-msg err';
        msg.textContent = 'Нет связи с сервером — попробуйте позже';
        btn.disabled = false;
      });
  }

  /* ================= НОВОГОДНИЙ ДЕКОР (отдельно от игры) ================= */

  var DECOR_DEFAULTS = {
    enabled: true,
    blizzard: true,  // метель с порывами ветра
    drift: true,     // позёмка внизу страницы
    garland: true,   // гирлянда с лампочками сверху
    lanterns: true,  // свисающие фонарики по бокам
    sleigh: true,    // сани с оленями по небу
    moroz: true,     // Дед Мороз проходит внизу
    bunny: true,     // зайчик пробегает с конфеткой
    cat: true        // спящий котик в углу
  };

  var decorLayer = null;
  var decorGen = 0;
  var lastDecorSig = '';

  function mergeDecor() {
    var d = {}, k;
    for (k in DECOR_DEFAULTS) d[k] = DECOR_DEFAULTS[k];
    if (cfg.decor && typeof cfg.decor === 'object') {
      for (k in cfg.decor) if (cfg.decor[k] !== undefined) d[k] = !!cfg.decor[k];
    }
    if (serverState && serverState.decor && typeof serverState.decor === 'object') {
      for (k in serverState.decor) if (serverState.decor[k] !== undefined) d[k] = !!serverState.decor[k];
    }
    return d;
  }

  function initDecor() {
    buildDecor();
  }

  // пересобирает декор; вызывается при старте и при изменении настроек из CRM
  function buildDecor() {
    var d = mergeDecor();
    lastDecorSig = JSON.stringify(d);
    if (decorLayer) {
      decorLayer.remove();
      decorLayer = null;
    }
    decorGen++; // гасим анимации старого слоя
    if (!d.enabled) return;
    if (isExcludedPage()) return; // на страницах без мандаринов и декора нет

    var gen = decorGen;
    decorLayer = document.createElement('div');
    decorLayer.className = 'ny-decor';
    document.body.appendChild(decorLayer);

    if (d.garland) buildGarland(!reduced);
    if (d.lanterns) buildLanterns(!reduced);
    if (d.cat) buildCat(!reduced);
    if (reduced) return;

    if (d.blizzard) startBlizzard(gen);
    if (d.drift) startDrift(gen);
    if (d.sleigh) scheduleActor('sleigh', gen);
    if (d.moroz) scheduleActor('moroz', gen);
    if (d.bunny) scheduleActor('bunny', gen);
  }

  /* — метель: три слоя мягкого снега с порывами ветра — */
  function startBlizzard(gen) {
    var cv = document.createElement('canvas');
    cv.className = 'ny-decor-snow';
    decorLayer.appendChild(cv);
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var W = 0, H = 0;
    var wind = 0.8, gust = 0, gustAt = 0;

    function makeSprite(r, a) {
      var d = Math.ceil(r * 4.2);
      var s = document.createElement('canvas');
      s.width = s.height = d;
      var sc = s.getContext('2d');
      var g = sc.createRadialGradient(d / 2, d / 2, 0, d / 2, d / 2, d / 2);
      g.addColorStop(0, 'rgba(255,255,255,' + a + ')');
      g.addColorStop(0.4, 'rgba(235,244,255,' + a * 0.5 + ')');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      sc.fillStyle = g;
      sc.fillRect(0, 0, d, d);
      return s;
    }

    var layers = [
      { sprite: makeSprite(1.6, 0.34), n: 46, speed: 0.55, sway: 0.5 },
      { sprite: makeSprite(3.1, 0.5), n: 34, speed: 1.05, sway: 0.9 },
      { sprite: makeSprite(5.4, 0.62), n: 16, speed: 1.8, sway: 1.5 }
    ];

    function resize() {
      W = cv.width = window.innerWidth;
      H = cv.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    for (var l = 0; l < layers.length; l++) {
      var flakes = [];
      for (var i = 0; i < layers[l].n; i++) {
        flakes.push({
          x: Math.random() * W,
          y: Math.random() * H,
          d: Math.random() * Math.PI * 2,
          s: layers[l].speed * (0.75 + Math.random() * 0.5)
        });
      }
      layers[l].flakes = flakes;
    }

    (function tick(t) {
      if (gen !== decorGen) return;
      requestAnimationFrame(tick);
      if (document.hidden) return;
      wind = 0.9 + Math.sin(t / 5200) * 1.15;
      if (t - gustAt > 9000 + Math.random() * 7000) {
        gustAt = t;
        gust = 2.2 + Math.random() * 2.4;
      }
      gust *= 0.985;
      ctx.clearRect(0, 0, W, H);
      for (var l = 0; l < layers.length; l++) {
        var L = layers[l];
        var sp = L.sprite;
        for (var i = 0; i < L.flakes.length; i++) {
          var f = L.flakes[i];
          f.d += 0.008 * L.sway;
          f.y += f.s * 1.35;
          f.x += (wind * f.s + gust * f.s * 0.6 + Math.sin(f.d) * L.sway * 0.7);
          if (f.y > H + 12) { f.y = -12; f.x = Math.random() * W; }
          if (f.x > W + 14) f.x = -14;
          else if (f.x < -14) f.x = W + 14;
          ctx.drawImage(sp, f.x - sp.width / 2, f.y - sp.height / 2);
        }
      }
    })(0);
  }

  /* — позёмка: мягкие сугробы и низинная дымка — */
  function startDrift(gen) {
    var banks = document.createElement('div');
    banks.className = 'ny-decor-banks';
    banks.innerHTML =
      '<svg viewBox="0 0 1440 130" preserveAspectRatio="none">' +
      '<path d="M0 62 C 200 26 380 92 600 64 C 820 36 1020 92 1230 58 C 1330 42 1400 62 1440 54 L1440 130 L0 130 Z" fill="rgba(190,215,245,.13)"/>' +
      '<path d="M0 88 C 240 58 430 110 680 86 C 930 62 1130 108 1440 80 L1440 130 L0 130 Z" fill="rgba(225,238,252,.20)"/>' +
      '<path d="M0 106 C 280 88 540 118 820 102 C 1100 86 1290 112 1440 98 L1440 130 L0 130 Z" fill="rgba(255,255,255,.34)"/>' +
      '</svg>';
    decorLayer.appendChild(banks);

    var cv = document.createElement('canvas');
    cv.className = 'ny-decor-drift';
    decorLayer.appendChild(cv);
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var W = 0, H = 120;
    function resize() {
      W = cv.width = window.innerWidth;
      cv.height = H;
    }
    resize();
    window.addEventListener('resize', resize);

    var wisps = [];
    for (var i = 0; i < 7; i++) {
      var r = 60 + Math.random() * 120;
      wisps.push({
        sprite: (function (r) {
          var d = Math.ceil(r * 2.2);
          var s = document.createElement('canvas');
          s.width = d; s.height = Math.ceil(d * 0.4);
          var sc = s.getContext('2d');
          var g = sc.createRadialGradient(s.width / 2, s.height / 2, 0, s.width / 2, s.height / 2, s.width / 2);
          g.addColorStop(0, 'rgba(255,255,255,.16)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          sc.fillStyle = g;
          sc.fillRect(0, 0, s.width, s.height);
          return s;
        })(r),
        x: Math.random() * W,
        y: 26 + Math.random() * (H - 40),
        s: 0.35 + Math.random() * 0.8,
        ph: Math.random() * Math.PI * 2
      });
    }
    (function tick(t) {
      if (gen !== decorGen) return;
      requestAnimationFrame(tick);
      if (document.hidden) return;
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < wisps.length; i++) {
        var w = wisps[i];
        w.x += w.s * (1 + Math.sin(t / 6000 + w.ph) * 0.7);
        if (w.x > W + w.sprite.width) w.x = -w.sprite.width;
        ctx.globalAlpha = 0.55 + Math.sin(t / 3400 + w.ph) * 0.25;
        ctx.drawImage(w.sprite, w.x, w.y);
      }
      ctx.globalAlpha = 1;
    })(0);
  }

  /* — гирлянда: золотые дуги и тёплые лампы с мягким дыханием — */
  function buildGarland(animate) {
    var g = document.createElement('div');
    g.className = 'ny-decor-garland';
    var swags = 'M0 22 C 120 62 240 62 360 22 C 480 62 600 62 720 22 C 840 62 960 62 1080 22 C 1200 62 1320 62 1440 22';
    var svg = '<svg class="ny-decor-garland-cord" viewBox="0 0 1440 80" preserveAspectRatio="none">' +
      '<path d="' + swags + '" fill="none" stroke="rgba(232,194,104,.55)" stroke-width="1.6"/></svg>';
    g.innerHTML = svg;
    var bulbs = document.createElement('div');
    bulbs.className = 'ny-decor-garland-bulbs';
    // положения ламп по дугам (параметрически)
    var colors = ['#e8c268', '#f6ead2', '#bcd9f2', '#e2a294', '#e8c268', '#f6ead2'];
    for (var i = 0; i < 24; i++) {
      var t = (i + 0.5) / 24;
      var x = t * 100;
      var phase = (t * 4) % 1;
      var y = 22 + Math.sin(phase * Math.PI) * 34;
      var b = document.createElement('i');
      b.style.left = x + '%';
      b.style.top = y + 'px';
      b.style.background = colors[i % colors.length];
      if (animate) b.style.animationDelay = ((i % 7) * 0.65) + 's';
      else b.style.opacity = '.8';
      bulbs.appendChild(b);
    }
    g.appendChild(bulbs);
    decorLayer.appendChild(g);
  }

  /* — фонарики: стеклянные, тёплые, с маятниковым раскачиванием — */
  function buildLanterns(animate) {
    var conf = [
      { side: 'l', x: 18, len: 78 },
      { side: 'l', x: 64, len: 138 },
      { side: 'r', x: 22, len: 116 },
      { side: 'r', x: 70, len: 84 }
    ];
    var svg = '<svg width="26" height="42" viewBox="0 0 26 42" fill="none">' +
      '<path d="M13 0 V9" stroke="rgba(232,194,104,.6)" stroke-width="1.2"/>' +
      '<path d="M13 9 l-6 3.6 h12 z" fill="#caa25a"/>' +
      '<rect x="5.5" y="13" width="15" height="21" rx="7.5" fill="url(#lampG)"/>' +
      '<ellipse cx="13" cy="24" rx="3.4" ry="5" fill="#ffdf9e" opacity=".95"/>' +
      '<path d="M7 34.5 h12 l-1.6 3.4 h-8.8 z" fill="#b8904c"/>' +
      '<defs><radialGradient id="lampG" cx="35%" cy="28%" r="80%">' +
      '<stop offset="0%" stop-color="#ffe7b4"/><stop offset="55%" stop-color="#e9a44f"/>' +
      '<stop offset="100%" stop-color="#a76a2c"/></radialGradient></defs></svg>';
    for (var i = 0; i < conf.length; i++) {
      var c = conf[i];
      var el = document.createElement('div');
      el.className = 'ny-decor-lantern ny-decor-lantern--' + c.side;
      el.style.setProperty('--len', c.len + 'px');
      if (c.side === 'l') el.style.left = c.x + 'px';
      else el.style.right = c.x + 'px';
      if (animate) el.style.animationDelay = (i * 1.35) + 's';
      else el.style.animation = 'none';
      el.innerHTML = '<span class="ny-decor-lantern-line"></span>' +
        '<span class="ny-decor-lantern-halo"></span>' +
        '<span class="ny-decor-lantern-body">' + svg + '</span>';
      decorLayer.appendChild(el);
    }
  }

  /* — спящий котик у тёплого очага — */
  function buildCat(animate) {
    var c = document.createElement('div');
    c.className = 'ny-decor-cat' + (animate ? '' : ' ny-decor-still');
    c.innerHTML =
      '<span class="ny-decor-cat-hearth"></span>' +
      '<svg class="ny-decor-cat-svg" viewBox="0 0 120 80" fill="none">' +
      '<path d="M22 62 C 10 58 8 42 20 32 C 33 20 62 18 80 28 C 96 37 98 54 86 62 C 72 71 38 71 22 62 Z" fill="rgba(240,220,190,.82)"/>' +
      '<path d="M78 30 C 82 18 90 12 98 12 C 96 20 94 28 88 34" fill="rgba(240,220,190,.82)"/>' +
      '<path d="M92 14 l4 -8 3 8 z" fill="rgba(240,220,190,.82)"/>' +
      '<path d="M84 16 l2 -9 5 7 z" fill="rgba(240,220,190,.82)"/>' +
      '<path d="M22 62 C 10 66 6 74 12 78 C 26 74 44 72 58 72" stroke="rgba(240,220,190,.72)" stroke-width="5" stroke-linecap="round"/>' +
      '<circle cx="93" cy="26" r="1.7" fill="rgba(80,50,30,.75)"/>' +
      '</svg>' +
      (animate ? '<span class="ny-decor-cat-zz"><i>z</i><i>z</i><i>z</i></span>' : '');
    decorLayer.appendChild(c);
  }

  /* — персонажи-силуэты: живут независимо от игры и её «заморозки» — */
  function scheduleActor(kind, gen) {
    var first = kind === 'sleigh'
      ? 10000 + Math.random() * 16000
      : 35000 + Math.random() * 55000;
    var gap = kind === 'sleigh' ? 85000 + Math.random() * 55000 : 150000 + Math.random() * 100000;
    setTimeout(function run() {
      if (gen !== decorGen) return;
      if (!document.hidden) spawnActor(kind);
      setTimeout(run, gap);
    }, first);
  }

  function actorSVG(kind) {
    if (kind === 'sleigh') {
      return '<svg width="190" height="86" viewBox="0 0 190 86" fill="none">' +
        // олень
        '<path d="M126 52 C 132 38 152 34 164 40 L172 34 L176 40 L170 46 C 174 58 164 68 150 68 L136 68 C 128 64 122 58 126 52 Z" fill="currentColor"/>' +
        '<path d="M168 38 l-4 -12 M172 36 l4 -12 M164 26 l-6 -2 M176 26 l6 -2" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M134 66 l-4 12 M146 68 l2 12 M156 66 l6 10" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>' +
        // сани
        '<path d="M28 58 C 32 40 56 34 74 40 L82 46 L78 54 C 60 60 40 62 30 60 Z" fill="currentColor"/>' +
        '<path d="M22 64 C 44 72 78 70 92 56" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M46 38 L58 26 L72 30 L66 40 Z" fill="currentColor" opacity=".85"/>' +
        '<path d="M78 48 C 96 44 112 42 126 46" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
        '</svg>';
    }
    if (kind === 'moroz') {
      return '<svg width="64" height="96" viewBox="0 0 64 96" fill="none">' +
        '<path d="M20 92 L26 40 C 26 26 36 18 44 24 C 52 30 50 42 46 52 L54 92 Z" fill="currentColor"/>' +
        '<circle cx="38" cy="16" r="10" fill="currentColor"/>' +
        '<path d="M30 20 C 28 30 32 38 40 38 C 46 38 48 32 46 26" fill="currentColor" opacity=".75"/>' +
        '<path d="M22 44 L10 34" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M6 28 C 12 22 22 22 24 30 C 18 34 10 34 6 28 Z" fill="currentColor"/>' +
        '<path d="M46 40 L58 28" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' +
        '</svg>';
    }
    // лисёнок с конфеткой
    return '<svg width="110" height="72" viewBox="0 0 110 72" fill="none">' +
      '<path d="M18 52 C 24 34 44 26 62 30 C 66 20 72 16 78 18 L76 28 C 84 32 88 42 84 52 L72 58 L58 62 L42 62 L32 56 Z" fill="currentColor"/>' +
      '<path d="M20 50 C 6 46 2 30 14 22 C 12 34 18 42 30 44" fill="currentColor"/>' +
      '<path d="M62 30 l2 -12 7 10 z M74 26 l7 -10 2 12 z" fill="currentColor"/>' +
      '<circle cx="82" cy="34" r="1.8" fill="rgba(60,30,10,.8)"/>' +
      '<rect x="86" y="38" width="14" height="8" rx="4" fill="#e8c268" opacity=".9"/>' +
      '</svg>';
  }

  function spawnActor(kind) {
    if (!decorLayer || !decorLayer.isConnected) return;
    var el = document.createElement('div');
    el.className = 'ny-decor-actor ny-decor-actor--' + kind;
    el.innerHTML = actorSVG(kind);
    var W = window.innerWidth;
    var dir = Math.random() < 0.5 ? 1 : -1;
    var from = dir > 0 ? -260 : W + 260;
    var to = dir > 0 ? W + 260 : -260;
    var flip = dir > 0 ? 1 : -1;

    if (kind === 'sleigh') {
      el.style.top = (48 + Math.random() * 120) + 'px';
      decorLayer.appendChild(el);
      stardustTrail(el, 15000);
      el.animate(
        [
          { transform: 'translateX(' + from + 'px) translateY(0) scaleX(' + flip + ')', opacity: 0 },
          { transform: 'translateX(' + (from * 0.55) + 'px) translateY(-14px) scaleX(' + flip + ')', opacity: 0.85, offset: 0.14 },
          { transform: 'translateX(' + (W * 0.5) + 'px) translateY(10px) scaleX(' + flip + ')', opacity: 0.85, offset: 0.52 },
          { transform: 'translateX(' + (to * 0.55) + 'px) translateY(-10px) scaleX(' + flip + ')', opacity: 0.85, offset: 0.86 },
          { transform: 'translateX(' + to + 'px) translateY(0) scaleX(' + flip + ')', opacity: 0 }
        ],
        { duration: 15000, easing: 'cubic-bezier(0.32,0.72,0,1)' }
      ).onfinish = function () { el.remove(); };
      return;
    }

    el.style.bottom = '10px';
    decorLayer.appendChild(el);
    var dur = kind === 'moroz' ? 21000 : 11000;
    el.animate(
      [
        { transform: 'translateX(' + from + 'px) translateY(0) scaleX(' + flip + ')', opacity: 0 },
        { transform: 'translateX(' + (from * 0.6) + 'px) translateY(-4px) scaleX(' + flip + ')', opacity: 0.85, offset: 0.1 },
        { transform: 'translateX(' + (W * 0.5) + 'px) translateY(0) scaleX(' + flip + ')', opacity: 0.85, offset: 0.5 },
        { transform: 'translateX(' + (to * 0.6) + 'px) translateY(-4px) scaleX(' + flip + ')', opacity: 0.85, offset: 0.9 },
        { transform: 'translateX(' + to + 'px) translateY(0) scaleX(' + flip + ')', opacity: 0 }
      ],
      { duration: dur, easing: 'cubic-bezier(0.32,0.72,0,1)' }
    ).onfinish = function () { el.remove(); };
  }

  // мерцающая пыль за санями
  function stardustTrail(el, dur) {
    if (!fixedLayer && !decorLayer) return;
    var host = decorLayer;
    var t0 = performance.now();
    (function push(now) {
      if (now - t0 > dur || !el.isConnected) return;
      var r = el.getBoundingClientRect();
      var d = document.createElement('span');
      d.className = 'ny-decor-stardust';
      d.style.left = (r.left + Math.random() * r.width * 0.7) + 'px';
      d.style.top = (r.top + Math.random() * r.height * 0.8) + 'px';
      host.appendChild(d);
      d.animate(
        [{ transform: 'translate(0,0) scale(1)', opacity: 0.85 },
        { transform: 'translate(' + (Math.random() * 26 - 13) + 'px,' + (16 + Math.random() * 26) + 'px) scale(.2)', opacity: 0 }],
        { duration: 1200 + Math.random() * 900, easing: 'cubic-bezier(0.32,0.72,0,1)' }
      ).onfinish = function () { d.remove(); };
      setTimeout(function () { push(performance.now()); }, 130);
    })(t0);
  }

  /* ---------------- синхронизация с CRM: расписание, раунды, перепрохождение ---------------- */

  function apiGet(path, cb) {
    var base = String(cfg.apiBase || '').replace(/\/+$/, '');
    if (!base || typeof fetch !== 'function') { cb(null); return; }
    fetch(base + path, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { cb(j && j.success ? j.data : null); })
      .catch(function () { cb(null); });
  }

  function syncWithServer(cb) {
    apiGet('/api/ny2027/state', function (state) {
      var savedRound = null;
      try { savedRound = localStorage.getItem(KEY_ROUND); } catch (e) {}
      if (state) {
        serverState = state;
        // новый раунд (перезапуск из CRM) — прогресс обнуляется
        if (state.round != null && savedRound !== null && String(state.round) !== savedRound) {
          try {
            localStorage.removeItem(KEY_CAUGHT);
            localStorage.removeItem(KEY_SUBMITTED);
            localStorage.removeItem(KEY_RUN);
          } catch (e) {}
          caught = {};
          caughtCount = 0;
          run.startedAt = 0;
          run.finishedAt = 0;
        }
        if (state.round != null) {
          try { localStorage.setItem(KEY_ROUND, String(state.round)); } catch (e) {}
        }
        // общее количество мандаринов задаётся из CRM
        if (state.total != null && Number(state.total) > 0) {
          cfg.total = Math.floor(Number(state.total));
        }
        gameActive = state.active !== false;
      }
      loadRun();
      syncRunWithWindow();
      // если админ удалил результат — даём пройти заново (видно после обновления страницы)
      var submitted = loadSubmitted();
      if (submitted && submitted.phone) {
        apiGet('/api/ny2027/results/check?phone=' + encodeURIComponent(submitted.phone), function (data) {
          if (data && data.exists === false) {
            try {
              localStorage.removeItem(KEY_SUBMITTED);
              localStorage.removeItem(KEY_CAUGHT);
            } catch (e) {}
            caught = {};
            caughtCount = 0;
          } else {
            // результат записан (или сервер молчит — перестраховываемся) — ловить нельзя
            gameFrozen = true;
          }
          cb();
        });
        return;
      }
      cb();
    });
  }

  function startStatePoll() {
    setInterval(function () {
      apiGet('/api/ny2027/state', function (state) {
        if (!state) return;
        var savedRound = null;
        try { savedRound = localStorage.getItem(KEY_ROUND); } catch (e) {}
        if (state.round != null && savedRound !== null && String(state.round) !== savedRound) {
          location.reload(); // новый раунд — начнём с чистого листа
          return;
        }
        serverState = state;
        // изменилось общее количество мандаринов — пересоберём раздачу
        if (state.total != null && Number(state.total) > 0 && cfg.total !== Math.floor(Number(state.total))) {
          location.reload();
          return;
        }
        syncRunWithWindow();
        // настройки декора из CRM применяем на лету — без обновления страницы
        if (JSON.stringify(mergeDecor()) !== lastDecorSig) {
          buildDecor();
        }
        var active = state.active !== false;
        if (active === gameActive) return;
        gameActive = active;
        if (gameActive) {
          if (!gameStarted) startGame();
          else showGame();
        } else {
          hideGame();
        }
      });
    }, 30000);
  }

  function hideGame() {
    if (layer) layer.style.display = 'none';
    if (fixedLayer) fixedLayer.style.display = 'none';
    if (dockEl) dockEl.style.display = 'none';
    if (fallTimer) { clearInterval(fallTimer); fallTimer = 0; }
  }

  function showGame() {
    if (layer) layer.style.display = '';
    if (fixedLayer) fixedLayer.style.display = '';
    if (dockEl) dockEl.style.display = '';
    if (!gameFrozen && !reduced && !fallTimer) startFalling();
  }

  function freezeGame() {
    gameFrozen = true;
    if (fallTimer) { clearInterval(fallTimer); fallTimer = 0; }
    if (layer) layer.classList.add('ny2027-frozen');
    if (fixedLayer) fixedLayer.classList.add('ny2027-frozen');
  }

  /* ---------------- init ---------------- */

  function init() {
    if (!document.body) {
      setTimeout(init, 40);
      return;
    }
    if (isExcludedPage()) return; // на этих страницах мандаринов нет
    injectStyles();
    syncWithServer(function () {
      initDecor();
      resolvePageNumber(function (page) {
        currentPage = page;
        if (gameActive) startGame();
        startStatePoll();
      });
    });
  }

  function startGame() {
    if (gameStarted) return;
    gameStarted = true;
    buildItems();
    collectPageItems();
    createLayers();
    buildDock();
    buildCounter();
    buildForm();
    initFalls();
    syncPlaced();

    if (gameFrozen) {
      freezeGame();
    } else {
      startFalling();
    }
    startSnowTrail();
    startDodge();
    startTicker();
    updateTimers();
    setInterval(updateTimers, 1000);

    if (isNight && layer && fixedLayer) {
      layer.classList.add('ny2027-night');
      fixedLayer.classList.add('ny2027-night');
    }

    window.addEventListener('scroll', queueSync, { passive: true });
    window.addEventListener('resize', queueSync);
    window.addEventListener('load', queueSync);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) queueSync();
    });

    setTimeout(queueSync, 300);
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
