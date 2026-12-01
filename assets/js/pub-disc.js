/* Publicatieschijf: de omslagen als een groot rad van tegels naast de tekst van "Mijn werk".
 *
 * - Het middelpunt van het rad ligt buiten de band: rechts ernaast op een breed scherm,
 *   eronder op een smal scherm. Elke tegel beschrijft dus een cirkel die voor een deel
 *   buiten beeld loopt, en gaat één keer per omwenteling het scherm uit.
 * - Op een breed scherm staat het rad opzij, zodat de lezer langs de tekst gewoon verder
 *   scrolt; alleen wie bewust boven de omslagen scrolt, draait het rad.
 * - Het rad draait alleen als de lezer met de muis boven de omslagen scrolt (en de band
 *   vrijwel helemaal in beeld staat). Daarbuiten scrolt de pagina gewoon. Op een
 *   touchscreen draait een horizontale veeg; met de focus op een omslag de pijltjes.
 * - Een tegel krijgt pas een omslag vlak voordat hij de band in draait, en geeft hem
 *   terug zodra hij er weer helemaal uit is. Elke doorgang brengt dus een andere
 *   publicatie, en elke publicatie staat op één plek: in een tegel of in de wachtrij.
 * - Per frame alleen één transform op het rad plus rekenwerk; de DOM wordt alleen
 *   aangeraakt als een tegel de rand van de band passeert.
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
  if (cards.length < 12) { return; }

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var sideBySide = window.matchMedia('(min-width: 900px)');
  var DEG_PER_PX = 0.09;      /* wheel: ~9° per muisklik, 40 klikken per omwenteling */
  var DEG_PER_TOUCH_PX = 0.2; /* veeg */
  var DEG_PER_KEY = 12;
  var SHAPES = [['big', 2, 2, .16], ['tall', 1, 2, .34], ['wide', 2, 1, .2], ['small', 1, 1, .3]];

  var win = document.createElement('div');
  win.className = 'pub-disc__window';
  var ring = document.createElement('div');
  ring.className = 'pub-disc__ring';
  win.appendChild(ring);
  root.insertBefore(win, root.firstChild);
  root.classList.add('is-ready');
  if (finePointer && !reduceMotion) { document.documentElement.classList.add('pub-disc-can-spin'); }

  var W = 0, H = 0, CX = 0, CY = 0, margin = 0;
  var slots = [];
  var queue = cards.slice();
  var angle = -6, target = -6, raf = 0, lastTime = 0; /* licht gekanteld: het rad laat zien dat het draait */

  /* vaste seed: hetzelfde patroon bij elk bezoek */
  var rng = function (seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* Een vierkant raster rond het middelpunt van het rad. Een cel doet mee als hij ooit
     in beeld kan komen: niet helemaal binnen de afstand tot de onderrand, en niet
     helemaal buiten de afstand tot de verste hoek. */
  var pack = function (u, gap) {
    var pitch = u + gap;
    /* afstand van het middelpunt (buiten de band) tot de dichtstbijzijnde en de verste
       punt van de band */
    var rIn = Math.hypot(Math.max(0, CX - W, -CX), Math.max(0, CY - H, -CY));
    var rOut = Math.hypot(Math.max(CX, W - CX), Math.max(CY, H - CY)) + gap;
    var n = 2 * Math.ceil(rOut / pitch) + 2;
    var off = n / 2;
    var near = function (a0, a1) { return a0 <= 0 && a1 >= 0 ? 0 : Math.min(Math.abs(a0), Math.abs(a1)); };
    var ok = function (i, j) {
      if (i < 0 || j < 0 || i >= n || j >= n) { return false; }
      var x0 = (i - off) * pitch, y0 = (j - off) * pitch;
      var dMin = Math.hypot(near(x0, x0 + u), near(y0, y0 + u));
      var dMax = Math.hypot(Math.max(Math.abs(x0), Math.abs(x0 + u)), Math.max(Math.abs(y0), Math.abs(y0 + u)));
      return dMax > rIn && dMin < rOut;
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
        tiles.push({ shape: pick[0], x: x, y: y, w: w, h: h, cx: x + w / 2, cy: y + h / 2, hw: w / 2, hh: h / 2 });
      }
    }
    return tiles;
  };

  /* Hoe ver ligt de tegel bij deze hoek van de band af? <= 0: overlapt de band.
     Exacte omhullende van de gedraaide rechthoek, geen DOM-metingen. */
  var distance = function (t, c, s) {
    var x = CX + t.cx * c - t.cy * s;
    var y = CY + t.cx * s + t.cy * c;
    var ac = Math.abs(c), as = Math.abs(s);
    var ex = ac * t.hw + as * t.hh;
    var ey = as * t.hw + ac * t.hh;
    return Math.max(-(x + ex), x - ex - W, -(y + ey), y - ey - H);
  };

  var eager = function (card) {
    var img = card && card.querySelector('img');
    if (img && img.loading !== 'eager') { img.loading = 'eager'; }
  };

  /* Een omslag uit de oudere helft van de wachtrij; niet strikt de eerste, anders kan
     de volgorde gaan rijmen met de omwenteling en komen dezelfde omslagen terug. */
  var take = function () {
    if (!queue.length) { return null; }
    var card = queue.splice(Math.floor(Math.random() * Math.ceil(queue.length / 2)), 1)[0];
    eager(card);
    for (var k = 0; k < 3 && k < queue.length; k++) { eager(queue[k]); } /* de volgende alvast laden */
    return card;
  };

  /* De tegel draait mee met het rad, de omslag erin draait terug: het beeld blijft
     rechtop, de gekantelde tegel is een venster erop. De omslag wordt zo ver vergroot
     dat hij het gekantelde venster bij elke hoek helemaal vult; de titel krimpt evenveel
     terug, zodat hij even groot blijft. */
  var upright = function (slot, ac, as) {
    var t = slot.t;
    var grow = Math.max((t.w * ac + t.h * as) / t.w, (t.w * as + t.h * ac) / t.h);
    slot.card.style.transform = 'rotate(' + (-angle).toFixed(3) + 'deg) scale(' + grow.toFixed(4) + ')';
    if (slot.title) { slot.title.style.transform = 'scale(' + (1 / grow).toFixed(4) + ')'; }
  };

  var attach = function (slot, card) {
    slot.card = card;
    if (!card) { return; }
    slot.title = card.querySelector('.card-title');
    card.tabIndex = slot.shown ? 0 : -1;
    var rad = angle * Math.PI / 180;
    upright(slot, Math.abs(Math.cos(rad)), Math.abs(Math.sin(rad)));
    slot.el.appendChild(card);
    slot.el.classList.add('has-card');
  };

  /* Draait de omslag met de toetsenbordfocus uit beeld, dan gaat de focus eerst naar de
     zichtbare omslag die het dichtst bij het midden van de band staat; anders valt hij
     terug naar de body en bereiken de pijltjes het rad niet meer. */
  var handOffFocus = function (slot) {
    var rad = angle * Math.PI / 180;
    var c = Math.cos(rad), s = Math.sin(rad);
    var best = null, bestD = Infinity;
    for (var k = 0; k < slots.length; k++) {
      var other = slots[k];
      if (other === slot || !other.card || !other.shown) { continue; }
      var x = CX + other.t.cx * c - other.t.cy * s - W / 2;
      var y = CY + other.t.cx * s + other.t.cy * c - H / 2;
      var d = x * x + y * y;
      if (d < bestD) { bestD = d; best = other; }
    }
    if (best) { best.card.focus({ preventScroll: true }); }
  };

  var release = function (slot) {
    if (!slot.card) { return; }
    if (slot.card.contains(document.activeElement)) { handOffFocus(slot); }
    slot.el.removeChild(slot.card);
    slot.card.style.transform = '';
    if (slot.title) { slot.title.style.transform = ''; slot.title = null; }
    slot.el.classList.remove('has-card');
    queue.push(slot.card);
    slot.card = null;
  };

  /* near: binnen een marge rond de band (krijgt een omslag); shown: overlapt de band */
  var update = function () {
    var rad = angle * Math.PI / 180;
    var c = Math.cos(rad), s = Math.sin(rad);
    for (var k = 0; k < slots.length; k++) {
      var slot = slots[k];
      var d = distance(slot.t, c, s);
      var near = d < margin;
      var shown = d < 0;
      if (near !== slot.near) {
        slot.near = near;
        if (near) { attach(slot, take()); } else { release(slot); }
      }
      if (shown !== slot.shown) {
        slot.shown = shown;
        if (slot.card) { slot.card.tabIndex = shown ? 0 : -1; }
      }
      if (slot.card && near) { upright(slot, Math.abs(c), Math.abs(s)); }
    }
  };

  var apply = function () {
    ring.style.transform = 'rotate(' + angle.toFixed(3) + 'deg)';
    update();
  };

  var layout = function () {
    var nextW = win.clientWidth, nextH = win.clientHeight;
    if (!nextW || !nextH) { return; }
    if (nextW === W && nextH === H && slots.length) { return; }
    W = nextW; H = nextH;
    /* Breed scherm: het rad staat rechts naast de tekst en zijn middelpunt ligt rechts
       buiten beeld, dus de omslagen glijden omhoog als je omlaag scrolt. Smal scherm:
       een band onder de tekst met het middelpunt net eronder. (900px = breekpunt in
       style.css, .pub-disc-block) */
    if (sideBySide.matches) {
      CX = W + H * .22;
      CY = H / 2;
    } else {
      CX = W / 2;
      CY = H * 1.22;
    }
    var gap = W < 600 ? 6 : 10;
    var wanted = W < 600 ? 12 : 18; /* omslagen tegelijk (deels) in beeld */
    var tiles = [];
    var u = 240;
    for (; u >= 56; u -= 4) {
      tiles = pack(u, gap);
      var inView = tiles.filter(function (t) { return distance(t, 1, 0) < 0; }).length;
      if (inView >= wanted) { break; }
    }
    margin = u * .6;

    /* alle omslagen terug in de wachtrij, in hun huidige volgorde */
    var order = slots.filter(function (slot) { return slot.card; }).map(function (slot) { return slot.card; }).concat(queue);
    if (!order.length) { order = cards.slice(); }
    queue = order;
    ring.textContent = '';
    ring.style.left = CX + 'px';
    ring.style.top = CY + 'px';

    var frag = document.createDocumentFragment();
    slots = tiles.map(function (t) {
      var el = document.createElement('div');
      el.className = 'pub-disc__tile is-' + t.shape;
      el.style.left = t.x + 'px';
      el.style.top = t.y + 'px';
      el.style.width = t.w + 'px';
      el.style.height = t.h + 'px';
      frag.appendChild(el);
      return { t: t, el: el, card: null, near: false, shown: false };
    });
    ring.appendChild(frag);

    /* de nieuwste publicaties in de tegels die nu in beeld zijn, van linksboven af */
    var rad = angle * Math.PI / 180;
    var c = Math.cos(rad), s = Math.sin(rad);
    var ranked = slots.map(function (slot) { return { slot: slot, d: distance(slot.t, c, s) }; })
      .filter(function (e) { return e.d < margin; })
      .sort(function (a, b) {
        return ((a.d >= 0) - (b.d >= 0)) || (a.slot.t.cy - b.slot.t.cy) || (a.slot.t.cx - b.slot.t.cx);
      });
    ranked.forEach(function (e) {
      e.slot.near = true;
      e.slot.shown = e.d < 0;
      attach(e.slot, queue.shift() || null);
      eager(e.slot.card);
    });
    ring.style.transform = 'rotate(' + angle.toFixed(3) + 'deg)';
  };

  var tick = function (now) {
    raf = 0;
    var dt = lastTime ? Math.min(64, now - lastTime) : 16.7;
    lastTime = now;
    var k = 1 - Math.pow(1 - .16, dt / 16.7);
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

  var spin = function (deg, immediate) {
    target += deg;
    if (immediate || reduceMotion) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; lastTime = 0; root.classList.remove('is-spinning'); }
      angle = target;
      apply();
      return;
    }
    if (!raf) {
      root.classList.add('is-spinning');
      raf = requestAnimationFrame(tick);
    }
  };

  var headerBottom = function () {
    var header = document.querySelector('.site-header');
    return header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  };

  /* Is deze wheel voor het rad? Alleen boven de band, zonder ctrl (zoomen), en als de
     band vrijwel helemaal in beeld staat; anders scrolt de pagina gewoon. site.js
     vraagt dit ook, zodat de hoofdstuk-snap de wheel niet afpakt. */
  var ownsWheel = function (event) {
    if (reduceMotion || event.ctrlKey || !slots.length) { return false; }
    var el = event.target;
    if (!el || !el.closest || !el.closest('.pub-disc__window')) { return false; }
    var rect = win.getBoundingClientRect();
    var visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, headerBottom());
    return visible >= rect.height * .85;
  };

  win.addEventListener('wheel', function (event) {
    if (!ownsWheel(event)) { return; }
    event.preventDefault();
    var unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    var delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    spin(delta * unit * DEG_PER_PX);
  }, { passive: false });

  /* touch: horizontale veeg draait, verticaal blijft gewoon scrollen (touch-action: pan-y) */
  var drag = null;
  var dragMoved = false;
  win.addEventListener('pointerdown', function (event) {
    if (event.pointerType !== 'touch') { return; }
    drag = { x: event.clientX, total: 0 };
    dragMoved = false;
  });
  win.addEventListener('pointermove', function (event) {
    if (!drag || event.pointerType !== 'touch') { return; }
    var dx = event.clientX - drag.x;
    drag.x = event.clientX;
    drag.total += Math.abs(dx);
    if (drag.total > 8) { dragMoved = true; }
    spin(dx * DEG_PER_TOUCH_PX, true);
  });
  var endDrag = function () { drag = null; };
  win.addEventListener('pointerup', endDrag);
  win.addEventListener('pointercancel', endDrag);
  win.addEventListener('click', function (event) {
    if (dragMoved) { event.preventDefault(); dragMoved = false; }
  }, true);

  /* toetsenbord: met de focus op een omslag draaien de pijltjes het rad */
  win.addEventListener('keydown', function (event) {
    var dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!dir) { return; }
    event.preventDefault();
    spin(dir * DEG_PER_KEY);
  });

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 150);
  });
  layout();

  window.PubDisc = { ownsWheel: ownsWheel };
})();
