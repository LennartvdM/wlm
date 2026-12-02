/* Publicatieschijf: een lopende band van omslagen rond de naaf, met één held.
 *
 * Regel: er overlapt nooit iets. Geen kaart over een andere, geen kaart over een vlak.
 *
 * Vorm
 * - De naaf (de binnencirkel) toont het jaar. Daaromheen loopt de band: rechtopstaande
 *   omslagkaarten in drie maten die als gondels een cirkel volgen. Hun onderlinge
 *   afstand is zo gekozen dat hun omschreven cirkels elkaar niet raken, dus ze kunnen
 *   elkaar op geen enkel punt van de cirkel raken. Rechts van de naaf loopt de band
 *   het scherm uit.
 * - Links naast de ring is lege ruimte: het station van de held.
 *
 * Beweging (strikt na elkaar, zoals een indexerende band)
 *   1. intrekken: de held krimpt terug tot kaart en schuift zijn plek op de band in;
 *   2. doorlopen: de band draait tot de gevraagde kaart op negen uur staat;
 *   3. uitschuiven: die kaart schuift de band uit tot hij vrij is van zijn buren en
 *      groeit dán pas uit tot de hele omslag, met zijn rechterrand op een vaste lijn.
 *   De band loopt nooit terwijl er een kaart uit staat. De held is de kaart zelf.
 *
 * Inhoud
 * - De band loopt in tijdsvolgorde: omlaag scrollen gaat terug in de tijd, omhoog weer
 *   vooruit. Kaart c toont publicatie c, c ± aantal kaarten, …; hij wisselt alleen als
 *   hij drie uur passeert, rechts buiten beeld.
 *
 * Bediening
 * - Scrollen met de muis boven de band of de held (als het blok vrijwel helemaal in
 *   beeld staat): één stap per klik. Daarbuiten scrolt de pagina gewoon.
 * - De knoppen onder de held, de pijltjestoetsen, een horizontale veeg, of een klik op
 *   een kaart (die loopt dan door naar negen uur). Een klik op de held opent de pdf.
 *
 * De lijst (ul.pub-disc__pool) wordt gegenereerd door scripts/build-publicaties.mjs.
 */
(function () {
  'use strict';

  var root = document.querySelector('[data-pub-disc]');
  if (!root) { return; }
  var pool = root.querySelector('.pub-disc__pool');
  if (!pool) { return; }
  var cards = Array.prototype.slice.call(pool.querySelectorAll('a'));
  var P = cards.length;
  if (P < 12) { return; }

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var STEP_PX = 70;        /* trackpad: zoveel scroll per stap */
  var STEP_TOUCH_PX = 46;  /* veeg */
  /* de kaarten op de band, in volgorde: maat als factor van de basisbreedte */
  var PATTERN = [1, .8, 1.25, 1, .8, 1, 1.25, .8, 1];
  var N = PATTERN.length;
  var RATIO = 4 / 3;       /* hoogte : breedte van een omslag */
  var HALF_DIAG = Math.sqrt(1 + RATIO * RATIO) / 2; /* straal van de omschreven cirkel per breedte */
  var RETRACT_S = .2, EXTEND_S = .42;
  var V_MIN = 1.6, V_MAX = 14, ACC = 46; /* band: stappen per seconde, en versnelling */
  var RAD = Math.PI / 180;
  var HERO_MIN = 2.8;      /* de held is minstens zoveel keer zo breed als een gewone kaart */
  var HUB_FILL = .8;       /* de naaf vult dit deel van de ruimte binnen de band */

  var mod = function (a, b) { return ((a % b) + b) % b; };
  var clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
  var smooth = function (x) { return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x); };

  /* ── opbouw ── */
  var el = function (tag, cls, html) {
    var node = document.createElement(tag);
    if (cls) { node.className = cls; }
    if (html) { node.innerHTML = html; }
    return node;
  };
  var win = el('div', 'pub-disc__window');
  var axis = el('div', 'pub-disc__axis');
  var ring = el('div', 'pub-disc__ring');
  var hub = el('span', 'pub-disc__hub');
  hub.setAttribute('aria-hidden', 'true');
  var hubYear = el('span', 'pub-disc__hub-year');
  hub.appendChild(hubYear);
  axis.appendChild(hub);
  axis.appendChild(ring);

  /* onder de held: zijn gegevens (verschijnen als hij uit staat) en de twee knoppen */
  var chevron = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; };
  var stage = el('div', 'pub-disc__hero');
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', 'Publicatie in beeld');
  var heroText = el('div', 'pub-disc__hero-text');
  var heroKicker = el('p', 'pub-disc__hero-kicker');
  var heroTitle = el('a', 'pub-disc__hero-title');
  var heroAuthors = el('p', 'pub-disc__hero-authors');
  var heroFoot = el('div', 'pub-disc__hero-foot');
  var heroFacts = el('span', 'pub-disc__hero-facts');
  var heroNav = el('span', 'pub-disc__hero-nav');
  var btnNewer = el('button', 'pub-disc__step', chevron('M6 15l6-6 6 6'));
  btnNewer.type = 'button';
  btnNewer.setAttribute('aria-label', 'Nieuwere publicatie');
  var btnOlder = el('button', 'pub-disc__step', chevron('M6 9l6 6 6-6'));
  btnOlder.type = 'button';
  btnOlder.setAttribute('aria-label', 'Oudere publicatie');
  heroNav.appendChild(btnNewer);
  heroNav.appendChild(btnOlder);
  heroFoot.appendChild(heroFacts);
  heroFoot.appendChild(heroNav);
  heroText.appendChild(heroKicker);
  heroText.appendChild(heroTitle);
  heroText.appendChild(heroAuthors);
  stage.appendChild(heroText);
  stage.appendChild(heroFoot);

  win.appendChild(axis);
  win.appendChild(stage);
  root.insertBefore(win, root.firstChild);
  root.classList.add('is-ready');
  if (finePointer && !reduceMotion) { document.documentElement.classList.add('pub-disc-can-spin'); }

  /* ── toestand ── */
  var W = 0, H = 0, CX = 0, CY = 0;
  var rho = 0;             /* straal van de band (middelpunten van de kaarten) */
  var reach = 0;           /* tot hier reikt de band vanaf de as (voor de wheel) */
  var centers = [];        /* hoek (graden) van kaart k op de band t.o.v. kaart 0 */
  var cells = [];
  var hero = { w: 0, h: 0, right: 0, cy: 0 }; /* de uitgeschoven held, t.o.v. de as */
  var step = 0;            /* de gevraagde held: publicatie mod(step, P) */
  var beltPos = 0;         /* de stand van de band in stappen (heel getal = kaart op negen uur) */
  var vel = 0;
  var out = 0;             /* 0 = held op de band, 1 = helemaal uitgeschoven */
  var raf = 0, lastTime = 0;
  var shownIdx = -1;

  /* hoek van de band (graden) bij stand s: stuksgewijs lineair tussen de kaarten */
  var psi = function (s) {
    var n = Math.floor(s), f = s - n;
    var a = centers[mod(n, N)] + 360 * Math.floor(n / N);
    if (!f) { return a; }
    var b = centers[mod(n + 1, N)] + 360 * Math.floor((n + 1) / N);
    return a + (b - a) * f;
  };

  var seat = function (cell, card) {
    cell.card = card;
    card.tabIndex = cell.id === mod(step, N) ? 0 : -1;
    cell.el.appendChild(card);
  };
  var unseat = function (cell) {
    if (!cell.card) { return; }
    cell.el.removeChild(cell.card);
    cell.card = null;
  };

  var caption = function (idx) {
    shownIdx = idx;
    var card = cards[idx];
    var year = card.getAttribute('data-year') || '';
    var type = card.getAttribute('data-type') || '';
    var authors = card.getAttribute('data-authors') || '';
    var titleEl = card.querySelector('.card-title');
    hubYear.textContent = year;
    heroKicker.textContent = [year, type].filter(Boolean).join(' · ');
    heroTitle.textContent = titleEl ? titleEl.textContent : '';
    heroTitle.href = card.href;
    if (card.rel) { heroTitle.rel = card.rel; } else { heroTitle.removeAttribute('rel'); }
    heroAuthors.textContent = authors || ' ';
    heroFacts.textContent = card.getAttribute('data-facts') || '';
  };

  /* Eén pas per frame: de plaats van elke kaart op de band, en voor de kaart op negen
     uur hoe ver hij uit staat. */
  var render = function () {
    var angle = psi(beltPos);
    var gate = mod(Math.round(beltPos), N);
    var k, cell, changed = null;
    for (k = 0; k < N; k++) {
      cell = cells[k];
      /* de publicatie wisselt een halve omwenteling van negen uur: op drie uur */
      var idx = mod(k + N * Math.round((angle - centers[k]) / 360), P);
      if (idx !== cell.idx) {
        cell.idx = idx;
        unseat(cell);
        (changed || (changed = [])).push(cell);
      }
    }
    if (changed) { changed.forEach(function (c) { seat(c, cards[c.idx]); }); }

    for (k = 0; k < N; k++) {
      cell = cells[k];
      var phi = (180 - (centers[k] - angle)) * RAD;
      var x = rho * Math.cos(phi), y = rho * Math.sin(phi);
      var w = cell.w, h = cell.h;
      var isOut = k === gate && out > 0;
      if (isOut) {
        /* eerst opzij tot de kaart vrij is van de ring (maat blijft gelijk), dan pas
           groeien, met de rechterrand op de vaste lijn hero.right */
        var slide = smooth(out / .34);
        var grow = smooth((out - .34) / .66);
        w = cell.w + (hero.w - cell.w) * grow;
        h = cell.h + (hero.h - cell.h) * grow;
        x = grow > 0 ? hero.right - w / 2 : -rho + (hero.right - cell.w / 2 + rho) * slide;
        /* de onderrand blijft boven de tekst: een hoge kaart schuift een fractie omhoog */
        var yStart = Math.min(0, hero.cy + hero.h / 2 - cell.h / 2 - 2);
        y = yStart * slide + (hero.cy - yStart) * grow;
      }
      var ws = w.toFixed(1), hs = h.toFixed(1);
      if (ws !== cell.ws) { cell.ws = ws; cell.el.style.width = ws + 'px'; }
      if (hs !== cell.hs) { cell.hs = hs; cell.el.style.height = hs + 'px'; }
      cell.el.style.transform = 'translate(' + (x - w / 2).toFixed(2) + 'px,' + (y - h / 2).toFixed(2) + 'px)';
      var isHero = isOut && out > .6;
      if (isHero !== cell.hero) { cell.hero = isHero; cell.el.classList.toggle('is-hero', isHero); }
    }
    /* het jaar in de naaf en de tekst onder de held horen bij de kaart op negen uur;
       de tekst is alleen zichtbaar als de held uit staat */
    var lead = cells[gate];
    if (lead.idx !== shownIdx) { caption(lead.idx); }
    var show = smooth((out - .55) / .45).toFixed(3);
    if (show !== heroText.__show) { heroText.__show = show; heroText.style.opacity = show; heroFacts.style.opacity = show; }
  };

  /* alleen de held (het doel van de stap) is een tabstop; de andere kaarten zijn decor
     voor hulpsoftware */
  var heroCell = function () { return cells[mod(step, N)]; };
  var roles = function () {
    var target = heroCell();
    cells.forEach(function (c) {
      var isHero = c === target;
      if (c.card) { c.card.tabIndex = isHero ? 0 : -1; }
      if (isHero) { c.el.removeAttribute('aria-hidden'); } else { c.el.setAttribute('aria-hidden', 'true'); }
    });
  };

  /* ── maatvoering ── */
  /* De straal waarbij de kaarten precies rondom passen: elke kaart krijgt de boog van
     zijn omschreven cirkel plus een tussenruimte. */
  var solveRho = function (radii, gap) {
    var lo = Math.max.apply(null, radii) + gap, hi = lo * 12;
    for (var i = 0; i < 40; i++) {
      var mid = (lo + hi) / 2, sum = 0;
      for (var k = 0; k < radii.length; k++) { sum += 2 * Math.asin(Math.min(1, (radii[k] + gap / 2) / mid)); }
      if (sum > 2 * Math.PI) { lo = mid; } else { hi = mid; }
    }
    return hi;
  };

  var layout = function () {
    var nextW = win.clientWidth, nextH = win.clientHeight;
    if (!nextW || !nextH) { return; }
    if (nextW === W && nextH === H && cells.length) { return; }
    W = nextW; H = nextH;
    var small = W < 600;
    var gap = small ? 7 : 12;
    var margin = small ? 6 : 10;
    caption(mod(step, P)); /* eerst de tekst: die bepaalt hoeveel hoogte de held overhoudt */

    /* De grootste basisbreedte waarbij alles past: de ring in de hoogte, en naast de
       ring nog een held van minstens HERO_MIN kaartbreedtes. */
    var w0, rHub = 0, radii = [], textH = 0, maxW = 0, rMax = 0;
    for (w0 = 150; w0 >= 30; w0 -= 2) {
      radii = PATTERN.map(function (f) { return f * w0 * HALF_DIAG; });
      rMax = Math.max.apply(null, radii);
      maxW = Math.max.apply(null, PATTERN) * w0;
      rho = solveRho(radii, gap);
      rHub = (rho - rMax - gap) * HUB_FILL;
      /* de naaf staat net binnen de rechterrand; op een smal scherm half erbuiten */
      CX = W - (small ? rHub * .2 : rHub + gap);
      CY = H / 2;
      hero.right = -(rho + maxW / 2 + gap * 1.5);
      var roomW = CX + hero.right - margin;
      if (roomW < w0 * HERO_MIN || 2 * (rho + rMax) > H - 4) { continue; }
      stage.style.width = roomW + 'px';
      textH = stage.getBoundingClientRect().height;
      var roomH = H - textH - gap - 8;
      hero.w = Math.min(roomW, roomH / RATIO, w0 * 3.6);
      hero.h = hero.w * RATIO;
      if (hero.w >= w0 * HERO_MIN) { break; }
    }
    /* held en tekst hangen samen om het midden */
    stage.style.width = hero.w + 'px';
    textH = stage.getBoundingClientRect().height;
    var top = -(hero.h + gap + textH) / 2;
    hero.cy = top + hero.h / 2;
    stage.style.left = (CX + hero.right - hero.w) + 'px';
    stage.style.top = (CY + top + hero.h + gap) + 'px';
    reach = rho + rMax;
    root.style.setProperty('--pub-disc-hub', Math.round(rHub * 2) + 'px');
    axis.style.left = CX + 'px';
    axis.style.top = CY + 'px';

    /* de hoeken op de band: buren staan hun twee halve bogen uit elkaar */
    var arcs = radii.map(function (r) { return 2 * Math.asin(Math.min(1, (r + gap / 2) / rho)) / RAD; });
    var total = arcs.reduce(function (a, b) { return a + b; }, 0);
    centers = [0];
    for (var k = 1; k < N; k++) { centers.push(centers[k - 1] + (arcs[k - 1] + arcs[k]) / 2 * 360 / total); }

    cells.forEach(unseat);
    ring.textContent = '';
    var frag = document.createDocumentFragment();
    cells = PATTERN.map(function (f, k) {
      var node = el('div', 'pub-disc__tile');
      frag.appendChild(node);
      var cell = { id: k, el: node, w: f * w0, h: f * w0 * RATIO, idx: -1, card: null, ws: '', hs: '', hero: false };
      node.__cell = cell;
      return cell;
    });
    ring.appendChild(frag);

    beltPos = step;
    vel = 0;
    out = 1;
    render();
    roles();
  };

  /* ── de beweging: intrekken, doorlopen, uitschuiven ── */
  var tick = function (now) {
    raf = 0;
    var dt = lastTime ? Math.min(.05, (now - lastTime) / 1000) : 1 / 60;
    lastTime = now;
    var busy = true;
    if (beltPos !== step) {
      if (out > 0) {
        out = Math.max(0, out - dt / RETRACT_S);
      } else {
        var rem = step - beltPos, dir = rem > 0 ? 1 : -1;
        var want = dir * clamp(Math.abs(rem) * 7, V_MIN, V_MAX);
        vel += clamp(want - vel, -ACC * dt, ACC * dt);
        var next = beltPos + vel * dt;
        if ((step - next) * dir <= 0) { next = step; vel = 0; }
        beltPos = next;
      }
    } else if (out < 1) {
      out = Math.min(1, out + dt / EXTEND_S);
    } else {
      busy = false;
    }
    render();
    if (busy) {
      raf = requestAnimationFrame(tick);
    } else {
      lastTime = 0;
      root.classList.remove('is-spinning');
    }
  };

  var run = function () {
    if (reduceMotion) {
      beltPos = step;
      vel = 0;
      out = 1;
      render();
      return;
    }
    if (!raf) {
      root.classList.add('is-spinning');
      raf = requestAnimationFrame(tick);
    }
  };

  var go = function (next) {
    if (!cells.length || next === step) { return; }
    var hadFocus = ring.contains(document.activeElement);
    step = next;
    run();
    roles();
    if (hadFocus) {
      var target = heroCell();
      if (target.card) { target.card.focus({ preventScroll: true }); }
    }
  };

  /* klik op een kaart: die loopt door naar negen uur, langs de kortste kant */
  var select = function (cell) {
    var j = mod(cell.id - step, N);
    go(step + (j <= N / 2 ? j : j - N));
  };

  var headerBottom = function () {
    var header = document.querySelector('.site-header');
    return header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  };

  /* Staat dit punt boven de band of het station van de held, en staat het blok vrijwel
     helemaal in beeld? */
  var overDisc = function (clientX, clientY) {
    if (reduceMotion || !cells.length) { return false; }
    var rect = win.getBoundingClientRect();
    var dx = clientX - (rect.left + CX);
    var dy = clientY - (rect.top + CY);
    var onBelt = dx * dx + dy * dy <= (reach + 6) * (reach + 6);
    var onHero = dx <= hero.right + 6 && dx >= hero.right - hero.w - 6 && Math.abs(dy) <= H / 2;
    if (!onBelt && !onHero) { return false; }
    var visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, headerBottom());
    return visible >= rect.height * .85;
  };

  /* site.js vraagt dit ook, zodat de hoofdstuk-snap de wheel niet afpakt */
  var ownsWheel = function (event) {
    return !event.ctrlKey && overDisc(event.clientX, event.clientY);
  };

  var bucket = 0, bucketAt = 0;
  win.addEventListener('wheel', function (event) {
    if (!ownsWheel(event)) { return; }
    event.preventDefault();
    root.classList.add('is-armed');
    var unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    var delta = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * unit;
    /* een muiswiel geeft losse klikken (grote delta's): één klik is één stap. Een
       trackpad geeft een stroom kleine delta's: die sparen we op tot een stap. */
    if (Math.abs(delta) >= 50) {
      bucket = 0;
      go(step + (delta > 0 ? 1 : -1) * Math.max(1, Math.min(3, Math.round(Math.abs(delta) / 100))));
      return;
    }
    var now = Date.now();
    if (now - bucketAt > 320 || (bucket !== 0 && (bucket > 0) !== (delta > 0))) { bucket = 0; }
    bucketAt = now;
    bucket += delta;
    var steps = bucket > 0 ? Math.floor(bucket / STEP_PX) : Math.ceil(bucket / STEP_PX);
    if (steps) {
      bucket -= steps * STEP_PX;
      go(step + Math.max(-3, Math.min(3, steps)));
    }
  }, { passive: false });

  /* muis: 'gewapend' boven de band of de held */
  if (finePointer) {
    win.addEventListener('pointermove', function (event) {
      if (event.pointerType !== 'mouse') { return; }
      root.classList.toggle('is-armed', overDisc(event.clientX, event.clientY));
    });
    win.addEventListener('pointerleave', function () { root.classList.remove('is-armed'); });
  }

  /* touch: horizontale veeg stapt, verticaal blijft gewoon scrollen (touch-action: pan-y) */
  var drag = null;
  var dragMoved = false;
  win.addEventListener('pointerdown', function (event) {
    if (event.pointerType !== 'touch') { return; }
    drag = { x: event.clientX, acc: 0 };
    dragMoved = false;
  });
  win.addEventListener('pointermove', function (event) {
    if (!drag || event.pointerType !== 'touch') { return; }
    drag.acc += drag.x - event.clientX;
    drag.x = event.clientX;
    var steps = drag.acc > 0 ? Math.floor(drag.acc / STEP_TOUCH_PX) : Math.ceil(drag.acc / STEP_TOUCH_PX);
    if (steps) {
      dragMoved = true;
      drag.acc -= steps * STEP_TOUCH_PX;
      go(step + steps);
    }
  });
  var endDrag = function () { drag = null; };
  win.addEventListener('pointerup', endDrag);
  win.addEventListener('pointercancel', endDrag);

  /* klik: de held opent zijn pdf; een andere kaart loopt door naar negen uur (met
     ctrl/cmd of de middelste knop opent ook die gewoon zijn pdf) */
  win.addEventListener('click', function (event) {
    if (dragMoved) { event.preventDefault(); dragMoved = false; return; }
    var tile = event.target.closest && event.target.closest('.pub-disc__tile');
    if (!tile || !tile.__cell) { return; }
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) { return; }
    if (tile.__cell === heroCell() && !raf) { return; }
    event.preventDefault();
    select(tile.__cell);
  }, true);

  btnNewer.addEventListener('click', function () { go(step - 1); });
  btnOlder.addEventListener('click', function () { go(step + 1); });
  win.addEventListener('keydown', function (event) {
    var dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!dir) { return; }
    event.preventDefault();
    go(step + dir);
  });

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 150);
  });
  layout();

  /* eerste keer in beeld: de band loopt een stukje naar zijn plek en de held schuift uit */
  if (!reduceMotion && cells.length && 'IntersectionObserver' in window) {
    beltPos = step - 1.5;
    out = 0;
    render();
    var intro = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) { return; }
      intro.disconnect();
      setTimeout(run, 250);
    }, { threshold: .5 });
    intro.observe(win);
  }

  window.PubDisc = { ownsWheel: ownsWheel };
})();
