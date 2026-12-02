/* Publicatieschijf: een rond bento-rad van omslagen met één held.
 *
 * Idee
 * - Het rad is een kiesschijf door het werk, in tijdsvolgorde. De publicatie op negen
 *   uur is de held: zij wordt uit het rad gedeeld op een grote, rechte kaart met jaar,
 *   soort, titel en de link naar de pdf. De naaf toont het jaar, als een teller.
 * - Elke stap draait het rad één tegel verder: omlaag scrollen gaat terug in de tijd,
 *   omhoog weer vooruit. Dezelfde stap terug brengt dezelfde publicatie terug; er is
 *   geen toeval.
 *
 * Vorm
 * - Een rond raster van tegels met een grillige bento-rand rond een naaf vlak bij de
 *   rechterrand van het scherm; alleen de schermrand snijdt het rad af. De tegels
 *   draaien mee, de omslagen erin draaien terug en blijven rechtop.
 *
 * Inhoud
 * - De tegels zijn op hoek gesorteerd; tegel k toont in omwenteling t publicatie
 *   (t × aantal tegels + k). Een tegel wisselt van omslag op drie uur, buiten beeld.
 *
 * Bediening
 * - Scrollen met de muis boven het rad of de kaart (als het blok vrijwel helemaal in
 *   beeld staat): één stap per klik. Daarbuiten scrolt de pagina gewoon.
 * - De knoppen op de kaart, de pijltjestoetsen, een horizontale veeg, of een klik op
 *   een tegel (die wordt dan de held).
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
  var EASE = .12;          /* aandeel van de resterende hoek per frame (60 Hz) */
  var MAX_TILES = Math.min(20, Math.floor(P / 2));
  var SHAPES = [['big', 2, 2, .2], ['tall', 1, 2, .34], ['wide', 2, 1, .16], ['small', 1, 1, .3]];

  var mod = function (a, b) { return ((a % b) + b) % b; };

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
  ring.setAttribute('aria-hidden', 'true');
  var hub = el('span', 'pub-disc__hub');
  hub.setAttribute('aria-hidden', 'true');
  var hubYear = el('span', 'pub-disc__hub-year');
  hub.appendChild(hubYear);
  axis.appendChild(ring);
  axis.appendChild(hub);

  var chevron = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; };
  var stage = el('div', 'pub-disc__hero');
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', 'Publicatie in beeld');
  var heroLink = el('a', 'pub-disc__hero-cover');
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
  heroText.appendChild(heroFoot);
  stage.appendChild(heroLink);
  stage.appendChild(heroText);

  win.appendChild(axis);
  win.appendChild(stage);
  root.insertBefore(win, root.firstChild);
  root.classList.add('is-ready');
  if (finePointer && !reduceMotion) { document.documentElement.classList.add('pub-disc-can-spin'); }

  var W = 0, H = 0, CX = 0, CY = 0, R = 0, rHub = 0, N = 0;
  var slots = [];        /* op rang (hoek) gesorteerd */
  var stations = [];     /* hoek van het rad waarbij tegel k de held is, oplopend */
  var step = 0;          /* held = publicatie mod(step, P) */
  var angle = 0, target = 0, raf = 0, lastTime = 0;
  var lastStepAt = 0;

  /* vaste seed: hetzelfde patroon bij elk bezoek */
  var rng = function (seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* Een vierkant raster rond de as. Een cel doet mee als hij helemaal binnen de straal R
     valt (zo ontstaat de grillige rand) en buiten de naaf ligt. */
  var pack = function (u, gap, hubR) {
    var pitch = u + gap;
    var n = 2 * Math.ceil(R / pitch) + 2;
    var off = n / 2;
    var near = function (a0, a1) { return a0 <= 0 && a1 >= 0 ? 0 : Math.min(Math.abs(a0), Math.abs(a1)); };
    var ok = function (i, j) {
      if (i < 0 || j < 0 || i >= n || j >= n) { return false; }
      var x0 = (i - off) * pitch, y0 = (j - off) * pitch;
      var dMin = Math.hypot(near(x0, x0 + u), near(y0, y0 + u));
      var dMax = Math.hypot(Math.max(Math.abs(x0), Math.abs(x0 + u)), Math.max(Math.abs(y0), Math.abs(y0 + u)));
      return dMin >= hubR && dMax <= R;
    };
    var used = {};
    var tiles = [];
    var rand = rng(4242);
    for (var j = 0; j < n; j++) {
      for (var i = 0; i < n; i++) {
        if (!ok(i, j) || used[i + ',' + j]) { continue; }
        var fits = SHAPES.filter(function (s) {
          for (var a = 0; a < s[1]; a++) {
            for (var b = 0; b < s[2]; b++) {
              if (!ok(i + a, j + b) || used[(i + a) + ',' + (j + b)]) { return false; }
            }
          }
          return true;
        });
        var total = fits.reduce(function (sum, s) { return sum + s[3]; }, 0);
        var r = rand() * total;
        var pick = fits[fits.length - 1];
        for (var k = 0; k < fits.length; k++) { r -= fits[k][3]; if (r <= 0) { pick = fits[k]; break; } }
        for (var a = 0; a < pick[1]; a++) {
          for (var b = 0; b < pick[2]; b++) { used[(i + a) + ',' + (j + b)] = true; }
        }
        var w = pick[1] * u + (pick[1] - 1) * gap;
        var h = pick[2] * u + (pick[2] - 1) * gap;
        var x = (i - off) * pitch, y = (j - off) * pitch;
        tiles.push({ shape: pick[0], x: x, y: y, w: w, h: h, cx: x + w / 2, cy: y + h / 2 });
      }
    }
    return tiles;
  };

  var angleFor = function (s) { return Math.floor(s / N) * 360 + stations[mod(s, N)]; };

  /* welke publicatie hoort bij deze hoek in tegel k? Wisselt op een halve omwenteling
     van zijn heldenplek, dus op drie uur: rechts buiten beeld. */
  var indexFor = function (k) {
    return mod(Math.round((angle - stations[k]) / 360) * N + k, P);
  };

  /* De tegel draait mee met het rad, de omslag erin draait terug: het beeld blijft
     rechtop, de gekantelde tegel is een venster erop. De omslag wordt zo ver vergroot
     dat hij het venster bij elke hoek vult; getekende tekst krimpt evenveel terug. */
  var upright = function (slot, ac, as) {
    var t = slot.t;
    var grow = Math.max((t.w * ac + t.h * as) / t.w, (t.w * as + t.h * ac) / t.h);
    slot.card.style.transform = 'rotate(' + (-angle).toFixed(3) + 'deg) scale(' + grow.toFixed(4) + ')';
    if (slot.set) { slot.set.style.setProperty('--inv', (1 / grow).toFixed(4)); }
  };

  var seat = function (slot, card) {
    slot.card = card;
    slot.set = card.querySelector('.cover--set');
    card.tabIndex = -1;
    slot.el.appendChild(card);
  };
  var unseat = function (slot) {
    if (!slot.card) { return; }
    slot.el.removeChild(slot.card);
    slot.card.style.transform = '';
    if (slot.set) { slot.set.style.removeProperty('--inv'); }
    slot.card = null;
    slot.set = null;
  };

  var update = function () {
    var rad = angle * Math.PI / 180;
    var ac = Math.abs(Math.cos(rad)), as = Math.abs(Math.sin(rad));
    var k, slot, changed = null;
    for (k = 0; k < N; k++) {
      slot = slots[k];
      var idx = indexFor(k);
      if (idx !== slot.idx) {
        slot.idx = idx;
        unseat(slot);
        (changed || (changed = [])).push(slot);
      }
    }
    if (changed) { changed.forEach(function (s) { seat(s, cards[s.idx]); }); }
    for (k = 0; k < N; k++) { upright(slots[k], ac, as); }
  };

  var apply = function () {
    ring.style.transform = 'rotate(' + angle.toFixed(3) + 'deg)';
    update();
  };

  /* ── de held ── */
  var heroVisual = null;
  var showHero = function (fly) {
    var card = cards[mod(step, P)];
    var year = card.getAttribute('data-year') || '';
    var type = card.getAttribute('data-type') || '';
    var authors = card.getAttribute('data-authors') || '';
    var titleEl = card.querySelector('.card-title');
    var title = titleEl ? titleEl.textContent : '';
    hubYear.textContent = year;
    heroKicker.textContent = [year, type].filter(Boolean).join(' · ');
    heroTitle.textContent = title;
    heroAuthors.textContent = authors;
    heroAuthors.hidden = !authors;
    heroFacts.textContent = card.getAttribute('data-facts') || '';
    [heroLink, heroTitle].forEach(function (a) {
      a.href = card.href;
      if (card.rel) { a.rel = card.rel; } else { a.removeAttribute('rel'); }
    });
    heroLink.setAttribute('aria-label', title);

    var heroSlot = slots[mod(step, N)];
    slots.forEach(function (s) { s.el.classList.toggle('is-hero', s === heroSlot); });

    /* het beeld: een kopie van de omslag (foto of getekend) */
    var src = card.querySelector('img, .cover');
    var visual = el('span', 'pub-disc__hero-visual');
    if (src) {
      var copy = src.cloneNode(true);
      if (copy.tagName === 'IMG') {
        copy.loading = 'eager';
        if (Number(copy.getAttribute('width')) > Number(copy.getAttribute('height'))) { visual.classList.add('is-landscape'); }
      } else {
        copy.style.removeProperty('--inv');
      }
      visual.appendChild(copy);
    }
    var old = heroVisual;
    heroVisual = visual;
    heroLink.appendChild(visual);
    var animate = !reduceMotion && typeof visual.animate === 'function';
    if (old) {
      if (animate) {
        old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out', fill: 'forwards' })
          .onfinish = function () { if (old.parentNode) { old.parentNode.removeChild(old); } };
      } else if (old.parentNode) {
        old.parentNode.removeChild(old);
      }
    }
    if (!animate) { return; }
    if (fly && heroSlot) {
      /* de omslag vliegt van zijn tegel in het rad naar de kaart */
      var from = heroSlot.el.getBoundingClientRect();
      var to = heroLink.getBoundingClientRect();
      if (from.width && to.width) {
        var dx = (from.left + from.width / 2) - (to.left + to.width / 2);
        var dy = (from.top + from.height / 2) - (to.top + to.height / 2);
        var sc = Math.max(.2, Math.min(1, heroSlot.t.w / to.width));
        visual.animate([
          { transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + sc.toFixed(3) + ')', opacity: .5 },
          { transform: 'none', opacity: 1 }
        ], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' });
        return;
      }
    }
    visual.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
  };

  /* ── maatvoering ── */
  var layout = function () {
    var nextW = win.clientWidth, nextH = win.clientHeight;
    if (!nextW || !nextH) { return; }
    if (nextW === W && nextH === H && slots.length) { return; }
    W = nextW; H = nextH;
    /* het rad mag iets buiten het vak in de hoogte (de sectie heeft ruimte), en nooit
       verder naar links dan het vak */
    R = Math.min(H / 2 * 1.06, W - 8);
    var small = W < 600;
    var gap = small ? 6 : 10;
    var tiles = [];
    var u = 220;
    for (; u >= 52; u -= 2) {
      /* de naaf is groot genoeg dat elke tegel erbuiten helemaal uit beeld kan draaien:
         de as ligt binnen het scherm, iets voor de rechterrand */
      rHub = Math.max(u * .95, small ? 40 : 56);
      CX = W - rHub * .55;
      CY = H / 2;
      tiles = pack(u, gap, rHub + gap);
      if (tiles.length >= 16) { break; }
    }
    if (tiles.length > MAX_TILES) {
      tiles.sort(function (a, b) { return Math.hypot(a.cx, a.cy) - Math.hypot(b.cx, b.cy); });
      tiles = tiles.slice(0, MAX_TILES);
    }
    N = tiles.length;
    root.style.setProperty('--pub-disc-hub', Math.round(rHub * 2) + 'px');

    /* rang: de volgorde waarin de tegels negen uur passeren als het rad met de klok
       mee draait. De heldenhoek van tegel k ligt halverwege zijn echte hoek en een
       gelijke verdeling, zodat de stappen niet te ongelijk worden. */
    tiles.forEach(function (t) { t.a = mod(180 - Math.atan2(t.cy, t.cx) * 180 / Math.PI, 360); });
    tiles.sort(function (a, b) { return a.a - b.a; });
    stations = tiles.map(function (t, k) { return .5 * t.a + .5 * (tiles[0].a + k * 360 / N); });

    slots.forEach(unseat);
    ring.textContent = '';
    axis.style.left = CX + 'px';
    axis.style.top = CY + 'px';
    var frag = document.createDocumentFragment();
    slots = tiles.map(function (t, k) {
      var node = el('div', 'pub-disc__tile is-' + t.shape);
      node.style.left = t.x + 'px';
      node.style.top = t.y + 'px';
      node.style.width = t.w + 'px';
      node.style.height = t.h + 'px';
      frag.appendChild(node);
      var slot = { t: t, el: node, rank: k, idx: -1, card: null, set: null };
      node.__slot = slot;
      return slot;
    });
    ring.appendChild(frag);

    /* de kaart van de held: op negen uur, half over de rand van het rad */
    var coverH = Math.max(170, Math.min(H * (small ? .44 : .5), 380));
    var coverW = Math.round(coverH * .75);
    var pad = small ? 8 : 12;
    var stageW = coverW + pad * 2;
    stage.style.width = stageW + 'px';
    stage.style.left = Math.round(Math.max(small ? 6 : 8, CX - R - stageW * .6)) + 'px';
    stage.style.setProperty('--pub-hero-pad', pad + 'px');

    angle = target = angleFor(step);
    apply();
    showHero(false);
  };

  /* ── draaien ── */
  var tick = function (now) {
    raf = 0;
    var dt = lastTime ? Math.min(50, now - lastTime) : 16.7;
    lastTime = now;
    var k = 1 - Math.pow(1 - EASE, dt / 16.7);
    angle += (target - angle) * k;
    if (Math.abs(target - angle) < .02) { angle = target; }
    apply();
    if (angle !== target) {
      raf = requestAnimationFrame(tick);
    } else {
      lastTime = 0;
      root.classList.remove('is-spinning');
    }
  };

  var turnTo = function (deg) {
    target = deg;
    if (reduceMotion) {
      angle = target;
      apply();
      return;
    }
    if (!raf && angle !== target) {
      root.classList.add('is-spinning');
      raf = requestAnimationFrame(tick);
    }
  };

  var go = function (next) {
    if (!N || next === step) { return; }
    var now = Date.now();
    var calm = now - lastStepAt > 260 && Math.abs(next - step) === 1;
    lastStepAt = now;
    step = next;
    showHero(calm);
    turnTo(angleFor(step));
  };

  /* klik op een tegel: die wordt de held (de dichtstbijzijnde stap waarin hij dat is) */
  var select = function (slot) {
    var turn = Math.round((step - slot.rank) / N);
    go(turn * N + slot.rank);
  };

  var headerBottom = function () {
    var header = document.querySelector('.site-header');
    return header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  };

  /* Staat dit punt boven het rad of de kaart, en staat het blok vrijwel helemaal in beeld? */
  var overDisc = function (clientX, clientY) {
    if (reduceMotion || !N) { return false; }
    var rect = win.getBoundingClientRect();
    var dx = clientX - (rect.left + CX);
    var dy = clientY - (rect.top + CY);
    var inWheel = dx * dx + dy * dy <= (R + 6) * (R + 6);
    if (!inWheel) {
      var s = stage.getBoundingClientRect();
      if (clientX < s.left || clientX > s.right || clientY < s.top || clientY > s.bottom) { return false; }
    }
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

  /* muis: 'gewapend' boven het rad of de kaart */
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

  /* klik: een tegel kiezen (gewone klik); met ctrl/cmd of de middelste knop opent de pdf */
  win.addEventListener('click', function (event) {
    if (dragMoved) { event.preventDefault(); dragMoved = false; return; }
    var tile = event.target.closest && event.target.closest('.pub-disc__tile');
    if (!tile || !tile.__slot) { return; }
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) { return; }
    event.preventDefault();
    select(tile.__slot);
  }, true);

  btnNewer.addEventListener('click', function () { go(step - 1); });
  btnOlder.addEventListener('click', function () { go(step + 1); });
  stage.addEventListener('keydown', function (event) {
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

  /* eerste keer in beeld: het rad draait een stukje naar zijn plek */
  if (!reduceMotion && N && 'IntersectionObserver' in window) {
    angle = angleFor(step) - 42;
    apply();
    var intro = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) { return; }
      intro.disconnect();
      setTimeout(function () { turnTo(angleFor(step)); }, 250);
    }, { threshold: .5 });
    intro.observe(win);
  }

  window.PubDisc = { ownsWheel: ownsWheel };
})();
