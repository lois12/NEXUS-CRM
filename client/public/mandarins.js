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
    var resolved = false;
    var pending = 2;
    var listA = null;
    var listB = null;

    function finish(pageNum) {
      if (resolved) return;
      resolved = true;
      cb(pageNum);
    }

    function applyList(list) {
      if (!list || !list.length) return false;
      var playable = [];
      for (var i = 0; i < list.length; i++) {
        if (!isExcludedUrl(list[i])) playable.push(list[i]);
      }
      if (!playable.length) return false;
      pagesList = playable;
      pageCount = playable.length;
      if (!explicit) {
        var idx = indexOfPath(playable);
        if (idx >= 0) {
          finish(idx + 1);
          return true;
        }
      }
      return false;
    }

    function settle() {
      if (--pending > 0) return;
      // приоритет у ручного списка; оба источника уже получены параллельно
      var list = listA && listA.length ? listA : listB;
      if (applyList(list)) return;
      finish(explicit || hashPage(location.pathname));
    }

    loadPagesList(function (list) { listA = list; settle(); });
    loadSitemap(function (list) { listB = list; settle(); });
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
      // варианты разной частоты: классических оранжевых меньше, остальные заметно отличаются
      var variant = Math.floor(rng() * 17); // 17 стилей из витрины
      items.push({
        id: id,
        page: ((id - 1) % pageCount) + 1,
        type: type,
        x: rng(),                       // 0..1 по ширине
        y: rng(),                       // 0..1 по высоте документа
        size: (26 + rng() * 26) * cfg.scale * (hard ? 0.55 : 1),
        variant: variant,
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

  // 17 стилей из витрины (без плоского минимализма) — у каждого мандарина свой вид
  var MANDARIN_STYLES = [
    '<svg viewBox="0 0 128 128"><ellipse cx="64" cy="112" rx="30" ry="7" fill="rgba(20,10,0,.22)"/> <circle cx="64" cy="68" r="42" fill="#ff8a1f"/><circle cx="64" cy="68" r="42" fill="none" stroke="#df6d00" stroke-width="3" opacity=".5"/> <path d="M64 27 C57 45 57 91 64 109 M64 27 C71 45 71 91 64 109" fill="none" stroke="#f07c10" stroke-width="2.4" opacity=".8"/> <ellipse cx="47" cy="50" rx="13" ry="9" fill="#ffdfb0" opacity=".5" transform="rotate(-28 47 50)"/> <path d="M64 29 L64 17" stroke="#7a4a1c" stroke-width="6" stroke-linecap="round"/> <path d="M66 18 C79 5 100 8 100 19 C91 27 76 27 66 18 Z" fill="#3fa34d"/> <path d="M32 43 C40 24 54 18 64 20 C72 16 87 24 93 40 C79 34 48 34 32 43 Z" fill="#fff" opacity=".94"/> <circle cx="46" cy="36" r="4.4" fill="#fff"/><circle cx="61" cy="30" r="5.2" fill="#fff"/><circle cx="77" cy="34" r="4.4" fill="#fff"/> </svg>', // classic
    '<svg viewBox="0 0 128 128"><defs><radialGradient id="g2" cx="34%" cy="28%" r="80%"> <stop offset="0%" stop-color="#ffc266"/><stop offset="55%" stop-color="#ff8a1f"/><stop offset="100%" stop-color="#c85a08"/></radialGradient></defs> <ellipse cx="64" cy="112" rx="28" ry="6" fill="rgba(20,10,0,.24)"/> <circle cx="64" cy="66" r="42" fill="url(#g2)"/> <ellipse cx="47" cy="46" rx="13" ry="9" fill="#fff" opacity=".55" transform="rotate(-25 47 46)"/> <ellipse cx="84" cy="92" rx="16" ry="10" fill="#8a3c00" opacity=".28" transform="rotate(-20 84 92)"/> <path d="M64 25 L64 14" stroke="#7a4a1c" stroke-width="5.5" stroke-linecap="round"/> <path d="M66 15 C78 3 97 6 97 16 C88 24 75 23 66 15 Z" fill="#4cb25c"/> </svg>', // soft3d
    '<svg viewBox="0 0 128 128"><defs> <radialGradient id="g3a" cx="35%" cy="30%" r="85%"><stop offset="0%" stop-color="#ffb24d"/><stop offset="60%" stop-color="#f97316"/><stop offset="100%" stop-color="#a34500"/></radialGradient> <radialGradient id="g3b" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fff" stop-opacity=".85"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient></defs> <circle cx="64" cy="66" r="42" fill="url(#g3a)"/> <circle cx="64" cy="66" r="42" fill="none" stroke="#7c3300" stroke-width="2" opacity=".35"/> <circle cx="52" cy="52" r="18" fill="url(#g3b)"/> <ellipse cx="45" cy="44" rx="8" ry="5.5" fill="#fff" opacity=".75" transform="rotate(-24 45 44)"/> <circle cx="80" cy="82" r="1.6" fill="#d2691e" opacity=".55"/><circle cx="55" cy="88" r="1.4" fill="#d2691e" opacity=".5"/> <circle cx="86" cy="55" r="1.5" fill="#d2691e" opacity=".45"/><circle cx="48" cy="70" r="1.3" fill="#d2691e" opacity=".45"/> <path d="M64 25 L64 13" stroke="#6b4226" stroke-width="5" stroke-linecap="round"/> <path d="M66 14 C77 2 96 5 96 15 C88 23 75 22 66 14 Z" fill="#3d9142"/> </svg>', // photo
    '<svg viewBox="0 0 128 128"> <circle cx="64" cy="68" r="41" fill="#ff8a1f"/> <ellipse cx="47" cy="55" rx="7" ry="8" fill="#fff"/><circle cx="47" cy="56" r="3.4" fill="#2b1a0e"/> <ellipse cx="81" cy="55" rx="7" ry="8" fill="#fff"/><circle cx="81" cy="56" r="3.4" fill="#2b1a0e"/> <circle cx="43" cy="49" r="1.8" fill="#fff"/><circle cx="77" cy="49" r="1.8" fill="#fff"/> <path d="M52 78 Q64 90 76 78" fill="none" stroke="#5b2c0c" stroke-width="4.5" stroke-linecap="round"/> <circle cx="40" cy="70" r="6.5" fill="#ff5f6d" opacity=".45"/><circle cx="88" cy="70" r="6.5" fill="#ff5f6d" opacity=".45"/> <path d="M64 27 L64 16" stroke="#7a4a1c" stroke-width="5.5" stroke-linecap="round"/> <path d="M66 17 C78 5 96 8 96 17 C88 24 75 23 66 17 Z" fill="#3fa34d"/> </svg>', // cartoon
    '<svg viewBox="0 0 128 128"> <path d="M64 4 L64 26" stroke="#e8c268" stroke-width="3"/> <rect x="52" y="24" width="24" height="12" rx="3" fill="#d4a24e"/> <path d="M58 24 h12 l-2 -7 h-8 z" fill="#e8c268"/> <circle cx="64" cy="72" r="38" fill="#ff8a1f"/> <circle cx="64" cy="72" r="38" fill="none" stroke="#df6d00" stroke-width="2.6" opacity=".55"/> <ellipse cx="48" cy="56" rx="11" ry="8" fill="#fff" opacity=".5" transform="rotate(-25 48 56)"/> <path d="M64 36 C58 50 58 88 64 104" fill="none" stroke="#f07c10" stroke-width="2" opacity=".7"/> </svg>', // ornament
    '<svg viewBox="0 0 128 128"> <circle cx="64" cy="68" r="40" fill="#bfe3ff" opacity=".38"/> <circle cx="64" cy="68" r="40" fill="none" stroke="#dff1ff" stroke-width="3" opacity=".8"/> <path d="M42 46 Q38 66 46 88" fill="none" stroke="#fff" stroke-width="5" opacity=".65" stroke-linecap="round"/> <circle cx="52" cy="52" r="8" fill="#fff" opacity=".35"/> <circle cx="78" cy="84" r="4" fill="#fff" opacity=".3"/> <path d="M64 28 L64 17" stroke="#8a6a3c" stroke-width="5" stroke-linecap="round"/> <path d="M66 18 C78 6 96 9 96 18 C88 25 75 24 66 18 Z" fill="#79c98a" opacity=".85"/> </svg>', // glass
    '<svg viewBox="0 0 128 128"> <circle cx="64" cy="68" r="39" fill="#221005" stroke="#ff9a3c" stroke-width="4" style="filter:drop-shadow(0 0 12px rgba(255,154,60,.95))"/> <path d="M64 32 C58 48 58 86 64 102" fill="none" stroke="#ffc069" stroke-width="3" style="filter:drop-shadow(0 0 8px rgba(255,180,90,.9))"/> <path d="M66 16 C78 4 96 7 96 16 C88 23 75 22 66 16 Z" fill="none" stroke="#8dff9e" stroke-width="3" style="filter:drop-shadow(0 0 9px rgba(120,255,150,.9))"/> <circle cx="88" cy="40" r="3" fill="#ffe9bd" style="filter:drop-shadow(0 0 8px rgba(255,220,150,.95))"/> </svg>', // neon
    '<svg viewBox="0 0 128 128"> <circle cx="64" cy="68" r="40" fill="#d97b3f" stroke="#8c4a22" stroke-width="3"/> <path d="M34 48 C44 30 58 24 64 26 C72 22 84 30 92 46 C76 39 50 39 34 48 Z" fill="#efe2c2"/> <path d="M64 30 L64 19" stroke="#7a5230" stroke-width="5" stroke-linecap="round"/> <path d="M66 19 C76 9 92 11 92 19 C85 26 74 25 66 19 Z" fill="#7d9b5f"/> <circle cx="50" cy="60" r="1.4" fill="#a5673c"/><circle cx="72" cy="76" r="1.2" fill="#a5673c"/><circle cx="84" cy="58" r="1.3" fill="#a5673c"/><circle cx="58" cy="92" r="1.1" fill="#a5673c"/><circle cx="88" cy="84" r="1.2" fill="#a5673c"/> </svg>', // vintage
    '<svg viewBox="0 0 128 128"> <circle cx="64" cy="68" r="40" fill="#e8823c"/> <circle cx="64" cy="68" r="34" fill="none" stroke="#fff" stroke-width="2.4" stroke-dasharray="5 6" opacity=".8"/> <path d="M64 30 L64 18" stroke="#c96a2f" stroke-width="6" stroke-linecap="round"/> <path d="M66 18 C77 7 94 9 94 18 C86 25 75 24 66 18 Z" fill="#7bb87b" stroke="#4e834e" stroke-width="1.6"/> <circle cx="64" cy="92" r="3.6" fill="#fff"/><rect x="62.2" y="90.2" width="3.6" height="3.6" rx="1.2" fill="#e8823c" opacity=".35"/> <circle cx="46" cy="52" r="2.2" fill="#fff" opacity=".8"/><circle cx="82" cy="58" r="2.2" fill="#fff" opacity=".8"/> </svg>', // felt
    '<svg viewBox="0 0 128 128" shape-rendering="crispEdges"> <rect x="52" y="12" width="8" height="8" fill="#7a4a1c"/><rect x="52" y="20" width="8" height="8" fill="#3fa34d"/><rect x="60" y="12" width="8" height="8" fill="#3fa34d"/> <rect x="40" y="28" width="40" height="8" fill="#fff"/><rect x="32" y="36" width="56" height="8" fill="#fff"/> <rect x="32" y="44" width="56" height="32" fill="#ff8a1f"/><rect x="40" y="76" width="40" height="8" fill="#ff8a1f"/> <rect x="36" y="44" width="8" height="8" fill="#ffb74d"/><rect x="32" y="52" width="8" height="8" fill="#ffb74d"/> <rect x="72" y="68" width="8" height="8" fill="#e0691a"/><rect x="64" y="76" width="8" height="8" fill="#e0691a"/> </svg>', // pixel
    '<svg viewBox="0 0 128 128"> <circle cx="64" cy="68" r="40" fill="none" stroke="#f2e6d0" stroke-width="3"/> <circle cx="64" cy="68" r="44" fill="none" stroke="#f2e6d0" stroke-width="1.4" opacity=".5"/> <path d="M64 30 C56 48 56 86 64 104 M50 36 C42 52 42 82 50 98 M78 36 C86 52 86 82 78 98" fill="none" stroke="#f2e6d0" stroke-width="1.6" opacity=".7"/> <path d="M64 28 L64 15 M66 16 C78 5 96 8 96 16 C88 23 75 22 66 16" fill="none" stroke="#f2e6d0" stroke-width="2.6" stroke-linecap="round"/> <path d="M38 44 L44 38 M86 44 L92 38 M64 96 L64 102" stroke="#f2e6d0" stroke-width="1.4" opacity=".6" stroke-linecap="round"/> </svg>', // sketch
    '<svg viewBox="0 0 128 128"><defs> <linearGradient id="g13" x1="20%" y1="0%" x2="80%" y2="100%"> <stop offset="0%" stop-color="#fff3c4"/><stop offset="35%" stop-color="#e8c268"/> <stop offset="65%" stop-color="#b8860b"/><stop offset="100%" stop-color="#8a6508"/></linearGradient></defs> <circle cx="64" cy="68" r="41" fill="url(#g13)"/> <ellipse cx="48" cy="50" rx="12" ry="8" fill="#fff" opacity=".8" transform="rotate(-25 48 50)"/> <path d="M64 28 C58 46 58 88 64 106" fill="none" stroke="#8a6508" stroke-width="2" opacity=".6"/> <path d="M66 17 C78 5 96 8 96 17 C88 24 75 23 66 17 Z" fill="url(#g13)"/> <path d="M100 30 l2 4.6 5 .6 -3.7 3.4 1 4.9 -4.3 -2.5 -4.3 2.5 1 -4.9 -3.7 -3.4 5 -.6 z" fill="#fff" opacity=".9"/> </svg>', // gold
    '<svg viewBox="0 0 128 128"> <circle cx="64" cy="74" r="38" fill="#ff8a1f"/> <ellipse cx="50" cy="60" rx="10" ry="7" fill="#ffdfb0" opacity=".5" transform="rotate(-25 50 60)"/> <path d="M34 46 C42 26 56 18 66 20 C80 12 96 24 96 40 C82 33 50 36 34 46 Z" fill="#e53935"/> <path d="M34 46 C48 38 82 36 96 40 C86 50 48 52 34 46 Z" fill="#fff"/> <circle cx="93" cy="22" r="8" fill="#fff"/> <path d="M52 88 Q64 98 76 88" fill="none" stroke="#5b2c0c" stroke-width="4" stroke-linecap="round" opacity=".7"/> </svg>', // santahat
    '<svg viewBox="0 0 128 128"><defs><filter id="f15" x="-20%" y="-20%" width="140%" height="140%"> <feGaussianBlur stdDeviation="3.2"/></filter></defs> <circle cx="64" cy="68" r="38" fill="#ff9a4d" opacity=".6" filter="url(#f15)"/> <circle cx="72" cy="60" r="30" fill="#ff7a1a" opacity=".55" filter="url(#f15)"/> <circle cx="55" cy="76" r="26" fill="#e85d04" opacity=".5" filter="url(#f15)"/> <path d="M64 30 C56 50 56 86 64 102" fill="none" stroke="#fff" stroke-width="2" opacity=".4"/> <path d="M66 18 C78 6 96 9 96 18 C88 25 75 24 66 18 Z" fill="#6faf6f" opacity=".65" filter="url(#f15)"/> <circle cx="86" cy="88" r="5" fill="#ff7a1a" opacity=".4" filter="url(#f15)"/> </svg>', // watercolor
    '<svg viewBox="0 0 128 128"><defs> <radialGradient id="g16" cx="32%" cy="24%" r="85%"> <stop offset="0%" stop-color="#fff6ea"/><stop offset="30%" stop-color="#ffd9a8"/> <stop offset="70%" stop-color="#ff9a3c"/><stop offset="100%" stop-color="#c25e12"/></radialGradient></defs> <circle cx="64" cy="68" r="41" fill="url(#g16)"/> <path d="M40 44 Q36 64 44 92" fill="none" stroke="#fff" stroke-width="7" opacity=".55" stroke-linecap="round"/> <ellipse cx="52" cy="44" rx="10" ry="6" fill="#fff" opacity=".85" transform="rotate(-22 52 44)"/> <path d="M64 28 C58 46 58 88 64 104" fill="none" stroke="#c25e12" stroke-width="1.6" opacity=".45"/> <path d="M66 17 C78 5 96 8 96 17 C88 24 75 23 66 17 Z" fill="#69b06f"/> <circle cx="88" cy="90" r="2" fill="#fff" opacity=".7"/><circle cx="46" cy="96" r="1.6" fill="#fff" opacity=".6"/> </svg>', // ceramic
    '<svg viewBox="0 0 128 128"> <circle cx="64" cy="66" r="42" fill="rgba(190,225,255,.16)" stroke="#dff1ff" stroke-width="3"/> <ellipse cx="48" cy="44" rx="12" ry="7" fill="#fff" opacity=".4" transform="rotate(-25 48 44)"/> <circle cx="64" cy="70" r="16" fill="#ff8a1f"/> <circle cx="59" cy="65" r="3.2" fill="#ffdfb0" opacity=".6"/> <rect x="38" y="52" width="7" height="3.2" rx="1.2" fill="#e53935" transform="rotate(-18 38 52)"/> <rect x="82" y="58" width="7" height="3.2" rx="1.2" fill="#ffd54f" transform="rotate(24 82 58)"/> <rect x="44" y="88" width="7" height="3.2" rx="1.2" fill="#42a5f5" transform="rotate(12 44 88)"/> <rect x="80" y="84" width="7" height="3.2" rx="1.2" fill="#8bc34a" transform="rotate(-22 80 84)"/> <circle cx="72" cy="42" r="2.4" fill="#e53935"/><circle cx="50" cy="76" r="2.2" fill="#ffd54f"/> </svg>', // confetti
    '<svg viewBox="0 0 128 128"> <circle cx="64" cy="70" r="40" fill="#ff8a1f"/> <ellipse cx="64" cy="62" rx="26" ry="22" fill="#fff" opacity=".92"/> <circle cx="55" cy="58" r="3.2" fill="#2b1a0e"/><circle cx="73" cy="58" r="3.2" fill="#2b1a0e"/> <path d="M64 64 L64 72" stroke="#ff7a00" stroke-width="5" stroke-linecap="round"/> <path d="M48 82 Q64 94 80 82 L80 90 Q64 100 48 90 Z" fill="#e53935"/> <path d="M42 46 C50 28 60 22 68 24 C78 20 88 28 92 42 C76 36 56 36 42 46 Z" fill="#fff" opacity=".92"/> <path d="M64 36 L64 25" stroke="#7a4a1c" stroke-width="5" stroke-linecap="round"/> <path d="M66 26 C77 15 94 17 94 26 C86 32 75 31 66 26 Z" fill="#3fa34d"/> </svg>', // snowman
  ];

  function mandarinSVG(variant) {
    var i = Math.abs(variant || 0) % MANDARIN_STYLES.length;
    return MANDARIN_STYLES[i];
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
    // ── новогодний декор (некликабельный): светящиеся ассеты ──
    '.ny-decor{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147481500;pointer-events:none;overflow:hidden}',
    '.ny-decor-world{position:absolute;left:0;top:0;width:100%;height:0}',
    '.ny-decor img{display:block;pointer-events:none}',
    '.ny-decor-tree-wrap{position:absolute;right:12px;transform:translateY(-100%)}',
    '.ny-decor-tree{display:block;width:106px;height:auto;',
    'filter:drop-shadow(0 0 18px rgba(255,190,90,.32));animation:ny-decor-breathe 7s cubic-bezier(.45,0,.55,1) infinite}',
    '.ny-decor-hang{position:absolute;top:-8px;transform-origin:top center;animation:ny-decor-sway 6.5s cubic-bezier(.45,0,.55,1) infinite}',
    '.ny-decor-fly{position:absolute;filter:drop-shadow(0 0 14px rgba(255,190,90,.28))}',
    '.ny-decor-ice{filter:drop-shadow(0 0 14px rgba(120,200,255,.34)) !important}',
    '@keyframes ny-decor-breathe{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-5px) scale(1.02)}}',
    '@keyframes ny-decor-sway{0%,100%{transform:rotate(-3.5deg)}50%{transform:rotate(3.5deg)}}',
    // на телефонах декор в хедере и футере компактнее
    '@media (max-width:768px){.ny-decor-tree{width:74px}.ny-decor-hang{width:40px !important}}',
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
    // слою намеренно не задаём height = scrollHeight: такая высота «пинает»
    // страницу и оставляет пустой кусок внизу, когда контент усаживается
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

  var run = { startedAt: 0, finishedAt: 0, token: null };

  function loadRun() {
    try {
      var raw = localStorage.getItem(KEY_RUN);
      if (raw) {
        var r = JSON.parse(raw);
        run.startedAt = r.startedAt || 0;
        run.finishedAt = r.finishedAt || 0;
        run.token = r.token || null;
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
      run.token = null;
      tokenTries = 0;
      saveRun();
    }
  }

  function saveRun() {
    try {
      localStorage.setItem(KEY_RUN, JSON.stringify({ startedAt: run.startedAt, finishedAt: run.finishedAt, token: run.token }));
    } catch (e) {}
  }

  // подписанный токен старта с сервера: без него результат не примут
  var tokenTries = 0;
  function ensureRunToken() {
    if (run.token || tokenTries >= 5) return;
    tokenTries++;
    var base = String(cfg.apiBase || '').replace(/\/+$/, '');
    if (!base || typeof fetch !== 'function') return;
    fetch(base + '/api/ny2027/run/start', { method: 'POST', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && j.success && j.data && j.data.token) {
          run.token = j.data.token;
          saveRun();
        } else {
          setTimeout(ensureRunToken, 4000);
        }
      })
      .catch(function () { setTimeout(ensureRunToken, 4000); });
  }

  function noteRunCatch() {
    if (!run.startedAt) {
      run.startedAt = Date.now();
      saveRun();
      toast('⏱ Время старта зафиксировано');
      updateTimers();
    }
    ensureRunToken();
  }

  function finishRun() {
    if (!run.startedAt) {
      run.startedAt = Date.now();
      saveRun();
    }
    if (!run.finishedAt) {
      run.finishedAt = Date.now();
      saveRun();
    }
    ensureRunToken();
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
    placeDecorTree();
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
        finishedAt: run.finishedAt ? new Date(run.finishedAt).toISOString() : null,
        token: run.token || null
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
        if (code === 'NEED_TOKEN' || code === 'BAD_TOKEN' || code === 'TIME_MISMATCH') {
          errMsg = 'Не удалось подтвердить время — обновите страницу и отправьте результат ещё раз';
          tokenTries = 0;
          run.token = null;
          saveRun();
          ensureRunToken();
        }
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

  // светящиеся ассеты: подарки, ёлочка, звёзды, колокольчики, гирлянда игрушек
  var DECOR_DEFAULTS = {
    enabled: true,
    gifts: true,   // 6 подарков — по всей длине страницы
    tree: true,    // ёлочка — в правом нижнем углу страницы
    stars: true,   // 6 звёзд-снежинок — по всей длине
    bells: true,   // 6 колокольчиков — по всей длине
    balls: true    // 5 игрушек-гирлянда — в хедере (закреплены)
  };

  var decorLayer = null;
  var decorWorld = null;
  var decorTreeWrap = null;
  var decorScrollBound = false;
  var decorScrollRaf = 0;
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

  function decorSrc(name) {
    return SCRIPT_BASE + 'glow-' + name + '.png';
  }

  // стабильный генератор от адреса: у каждой страницы своя раскладка
  function decorRnd() {
    var h = 5381;
    var s = location.pathname + location.search;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return mulberry32(h >>> 0);
  }

  function contentHeight() {
    return Math.max(
      document.documentElement.scrollHeight,
      document.body ? document.body.scrollHeight : 0
    );
  }

  // слой декора fixed: мир внутри сдвигается на -scrollY,
  // поэтому декор не участвует в высоте страницы
  function syncDecorWorld() {
    if (!decorWorld) return;
    var sy = window.pageYOffset || document.documentElement.scrollTop || 0;
    decorWorld.style.transform = 'translate3d(0,' + (-sy) + 'px,0)';
  }

  function queueDecorWorld() {
    if (decorScrollRaf) return;
    decorScrollRaf = requestAnimationFrame(function () {
      decorScrollRaf = 0;
      syncDecorWorld();
    });
  }

  function placeDecorTree() {
    if (!decorTreeWrap) return;
    // низ ёлки — над доком (кнопка + счётчик + чипы), иначе её перекрывает
    // счётчик-мешок и она выглядит обрезанной; открытая форма — по делу
    var dockH = 0;
    var row = document.querySelector('.ny2027-row');
    var timers = document.querySelector('.ny2027-timers');
    if (row) dockH += row.getBoundingClientRect().height;
    if (timers && timers.style.display !== 'none') {
      dockH += 8 + timers.getBoundingClientRect().height;
    }
    decorTreeWrap.style.top = Math.max(0, contentHeight() - (dockH + 46)) + 'px';
  }

  // пересобирает декор; при старте и при изменении настроек из CRM
  function buildDecor() {
    var d = mergeDecor();
    lastDecorSig = JSON.stringify(d);
    if (decorLayer) {
      decorLayer.remove();
      decorLayer = null;
      decorWorld = null;
      decorTreeWrap = null;
    }
    if (isExcludedPage()) return;
    // каждый эффект управляется своей галочкой; enabled — просто общий
    // переключатель в CRM (массовое вкл/выкл), но не блокирует выбор

    var rnd = decorRnd();
    decorLayer = document.createElement('div');
    decorLayer.className = 'ny-decor';
    decorWorld = document.createElement('div');
    decorWorld.className = 'ny-decor-world';
    decorLayer.appendChild(decorWorld);
    document.body.appendChild(decorLayer);
    if (!decorScrollBound) {
      decorScrollBound = true;
      window.addEventListener('scroll', queueDecorWorld, { passive: true });
      window.addEventListener('resize', function () {
        placeDecorTree();
        syncDecorWorld();
      });
    }
    syncDecorWorld();

    if (d.balls) decorBalls();
    if (d.tree) decorTree();
    if (d.gifts) decorFloaters('gift', 6, false, rnd);
    if (d.bells) decorFloaters('bell', 6, false, rnd);
    if (d.stars) decorFloaters('snow', 6, true, rnd);
  }

  // ёлочка — одна, в правом нижнем углу страницы (у самого низа)
  function decorTree() {
    var wrap = document.createElement('div');
    wrap.className = 'ny-decor-tree-wrap';
    var img = document.createElement('img');
    img.className = 'ny-decor-tree';
    img.alt = '';
    img.src = decorSrc('tree');
    wrap.appendChild(img);
    decorWorld.appendChild(wrap);
    decorTreeWrap = wrap;
    placeDecorTree();
  }

  // гирлянда игрушек — 5 штук в хедере, закреплены у верха экрана
  function decorBalls() {
    var xs = [9, 27, 48, 69, 88];
    for (var i = 0; i < 5; i++) {
      var img = document.createElement('img');
      img.className = 'ny-decor-hang ny-decor-ice';
      img.alt = '';
      img.src = decorSrc('ball');
      img.style.left = xs[i] + '%';
      img.style.width = (52 + (i % 3) * 10) + 'px';
      if (!reduced) img.style.animationDelay = (i * 0.9) + 's';
      decorLayer.appendChild(img);
    }
  }

  // летающие элементы: разбросаны по всей длине страницы, мягко дрейфуют
  function decorFloaters(kind, count, ice, rnd) {
    var layerH = contentHeight();
    for (var i = 0; i < count; i++) {
      var img = document.createElement('img');
      img.className = 'ny-decor-fly' + (ice ? ' ny-decor-ice' : '');
      img.alt = '';
      img.src = decorSrc(kind);
      // размеры уменьшены вдвое
      var size = kind === 'gift' ? 37 + rnd() * 28
        : kind === 'bell' ? 31 + rnd() * 21
        : 25 + rnd() * 20;
      img.style.width = size + 'px';
      img.style.left = (4 + rnd() * 88) + '%';
      // пиксели, а не проценты: проценты «уезжают» при росте слоя и растягивают страницу
      var frac = (3 + ((i + rnd() * 0.8) / count) * 88) / 100;
      img.style.top = (frac * Math.max(0, layerH - 200)) + 'px';
      decorWorld.appendChild(img);
      if (reduced) continue;
      var dx = rnd() * 130 - 65;
      var dy = rnd() * 150 - 75;
      var endRot = kind === 'snow' ? 320 + rnd() * 160 : (kind === 'bell' ? -7 : 12);
      img.animate([
        { transform: 'translate(0,0) rotate(' + (kind === 'bell' ? -7 : 0) + 'deg)' },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + (endRot / 2) + 'deg)', offset: 0.5 },
        { transform: 'translate(0,0) rotate(' + endRot + 'deg)' }
      ], { duration: 24000 + rnd() * 18000, iterations: Infinity, easing: 'cubic-bezier(.45,0,.55,1)' });
    }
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
    initDecor(); // декор стартует сразу, настройки из CRM догонят его фоном

    // состояние и номер страницы тянем параллельно — игра стартует,
    // когда оба готовы (раньше запросы шли цепочкой и тормозили старт)
    var stateReady = false;
    var pageReady = false;
    var page = 1;
    function launch() {
      if (!stateReady || !pageReady) return;
      currentPage = page;
      if (gameActive) startGame();
      startStatePoll();
    }
    syncWithServer(function () {
      stateReady = true;
      launch();
    });
    resolvePageNumber(function (p) {
      page = p;
      pageReady = true;
      launch();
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
