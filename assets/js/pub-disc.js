/* Publicatieschijf: de omslagen als een rond bento-rad naast de tekst van "Mijn werk".
 *
 * Vorm
 * - Een rond raster van tegels met een grillige bento-rand, rond een naaf (as) vlak bij
 *   de rechterrand van het scherm. Alleen de schermrand snijdt het rad af.
 * - De tegels draaien mee; de omslagen erin draaien terug en blijven rechtop.
 *
 * Bediening
 * - Met de muis binnen het rad is het rad 'gewapend' (het komt iets naar voren) en draait
 *   scrollen het rad in plaats van de pagina, mits het blok vrijwel helemaal in beeld
 *   staat. Daarbuiten scrolt de pagina gewoon. Touch: horizontale veeg. Toetsenbord: met
 *   de focus op een omslag draaien de pijltjes het rad.
 * - Wijzen (of focus) op een omslag tilt hem op: rechtop, groter, met de titel.
 * - Bij het eerste in beeld komen draait het rad een klein stukje: het laat zien dat het
 *   draait (niet bij 'minder beweging').
 *
 * Verversen
 * - Een tegel krijgt pas een omslag vlak voordat hij van rechts het scherm in draait, en
 *   geeft hem terug zodra hij er weer helemaal uit is. Elke doorgang brengt dus een
 *   andere publicatie; elke publicatie staat op één plek: in een tegel of in de wachtrij.
 *
 * Per frame één transform op het rad en één per zichtbare omslag; de DOM wordt alleen
 * aangeraakt als een tegel de schermrand passeert.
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
  var DEG_PER_PX = 0.075;     /* wheel: ~7,5° per muisklik */
  var DEG_PER_TOUCH_PX = 0.25;
  var DEG_PER_KEY = 12;
  var EASE = .095;            /* aandeel van de resterende hoek per frame (60 Hz): zacht uitlopen */
  var LIFT = 1.32;            /* opgetilde omslag */
  var REST = -6;              /* rusthoek: licht gekanteld, het rad laat zien dat het draait */
  var SHAPES = [['big', 2, 2, .2], ['tall', 1, 2, .34], ['wide', 2, 1, .16], ['small', 1, 1, .3]];

  var win = document.createElement('div');
  win.className = 'pub-disc__window';
  var axis = document.createElement('div');
  axis.className = 'pub-disc__axis';
  var ring = document.createElement('div');
  ring.className = 'pub-disc__ring';
  var hub = document.createElement('span');
  hub.className = 'pub-disc__hub';
  hub.setAttribute('aria-hidden', 'true');
  hub.innerHTML = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4.5h-4.5"/></svg>';
  axis.appendChild(ring);
  axis.appendChild(hub);
  win.appendChild(axis);
  root.insertBefore(win, root.firstChild);
  root.classList.add('is-ready');
  if (finePointer && !reduceMotion) { document.documentElement.classList.add('pub-disc-can-spin'); }

  var W = 0, H = 0, CX = 0, CY = 0, R = 0, rHub = 0, margin = 0;
  var slots = [];
  var queue = cards.slice();
  var angle = REST, target = REST, raf = 0, lastTime = 0;
  var lifted = null;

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
        tiles.push({ shape: pick[0], x: x, y: y, w: w, h: h, cx: x + w / 2, cy: y + h / 2, hw: w / 2, hh: h / 2 });
      }
    }
    return tiles;
  };

  /* Hoe ver ligt de tegel bij deze hoek voorbij de rechterrand van het scherm?
     > 0: helemaal buiten beeld. Exacte omhullende van de gedraaide rechthoek. */
  var distance = function (t, c, s) {
    var x = CX + t.cx * c - t.cy * s;
    var ex = Math.abs(c) * t.hw + Math.abs(s) * t.hh;
    return x - ex - W;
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
     dat hij het venster bij elke hoek vult; titel en getekende tekst krimpen evenveel
     terug. Een opgetilde tegel staat zelf rechtop; de omslag erin dan ook. */
  var upright = function (slot, ac, as) {
    var t = slot.t;
    var grow = slot === lifted ? 1 : Math.max((t.w * ac + t.h * as) / t.w, (t.w * as + t.h * ac) / t.h);
    slot.card.style.transform = slot === lifted ? 'none' : 'rotate(' + (-angle).toFixed(3) + 'deg) scale(' + grow.toFixed(4) + ')';
    if (slot.title) { slot.title.style.transform = grow === 1 ? '' : 'scale(' + (1 / grow).toFixed(4) + ')'; }
    if (slot.set) { slot.set.style.setProperty('--inv', (1 / grow).toFixed(4)); }
  };

  var attach = function (slot, card) {
    slot.card = card;
    if (!card) { return; }
    slot.title = card.querySelector('.card-title');
    slot.set = card.querySelector('.cover--set');
    card.tabIndex = slot.shown ? 0 : -1;
    var rad = angle * Math.PI / 180;
    upright(slot, Math.abs(Math.cos(rad)), Math.abs(Math.sin(rad)));
    slot.el.appendChild(card);
    slot.el.classList.add('has-card');
  };

  /* Opgetild: de tegel draait de hoek van het rad terug, wordt groter en komt bovenop. */
  var lift = function (slot) {
    if (slot === lifted) { return; }
    drop();
    if (!slot || !slot.card || !slot.shown) { return; }
    lifted = slot;
    slot.el.classList.add('is-lifted');
    slot.el.style.transform = 'rotate(' + (-angle).toFixed(3) + 'deg) scale(' + LIFT + ')';
    upright(slot, 1, 0);
  };
  var drop = function () {
    if (!lifted) { return; }
    var slot = lifted;
    lifted = null;
    slot.el.classList.remove('is-lifted');
    slot.el.style.transform = '';
    if (slot.card) {
      var rad = angle * Math.PI / 180;
      upright(slot, Math.abs(Math.cos(rad)), Math.abs(Math.sin(rad)));
    }
  };

  /* Draait de omslag met de toetsenbordfocus uit beeld, dan gaat de focus eerst naar de
     zichtbare omslag die het verst van de schermrand staat; anders valt hij terug naar
     de body en bereiken de pijltjes het rad niet meer. */
  var handOffFocus = function (slot) {
    var rad = angle * Math.PI / 180;
    var c = Math.cos(rad), s = Math.sin(rad);
    var best = null, bestD = Infinity;
    for (var k = 0; k < slots.length; k++) {
      var other = slots[k];
      if (other === slot || !other.card || !other.shown) { continue; }
      var d = distance(other.t, c, s);
      if (d < bestD) { bestD = d; best = other; }
    }
    if (best) { best.card.focus({ preventScroll: true }); }
  };

  var release = function (slot) {
    if (!slot.card) { return; }
    if (slot === lifted) { drop(); }
    if (slot.card.contains(document.activeElement)) { handOffFocus(slot); }
    slot.el.removeChild(slot.card);
    slot.card.style.transform = '';
    if (slot.title) { slot.title.style.transform = ''; slot.title = null; }
    if (slot.set) { slot.set.style.removeProperty('--inv'); slot.set = null; }
    slot.el.classList.remove('has-card');
    queue.push(slot.card);
    slot.card = null;
  };

  /* near: binnen een marge voorbij de schermrand (krijgt een omslag); shown: in beeld */
  var update = function () {
    var rad = angle * Math.PI / 180;
    var c = Math.cos(rad), s = Math.sin(rad);
    var ac = Math.abs(c), as = Math.abs(s);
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
      if (slot.card) { upright(slot, ac, as); }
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
    drop();
    /* het rad mag iets buiten het vak in de hoogte (de sectie heeft ruimte), en nooit
       verder naar links dan het vak */
    R = Math.min(H / 2 * 1.06, W - 8);
    var small = W < 600;
    var gap = small ? 6 : 10;
    var wanted = 10; /* omslagen tegelijk (deels) in beeld */
    var tiles = [];
    var u = 220;
    for (; u >= 52; u -= 2) {
      /* de naaf: groot genoeg dat elke tegel erbuiten helemaal uit beeld kan draaien,
         want de as ligt binnen het scherm, iets voor de rechterrand */
      rHub = Math.max(u * .95, small ? 40 : 56);
      CX = W - rHub * .55;
      CY = H / 2;
      tiles = pack(u, gap, rHub + gap);
      var inView = tiles.filter(function (t) { return distance(t, 1, 0) < 0; }).length;
      if (inView >= wanted) { break; }
    }
    margin = u * .6;
    root.style.setProperty('--pub-disc-hub', Math.round(rHub * 2) + 'px');

    /* alle omslagen terug in de wachtrij, in hun huidige volgorde */
    var order = slots.filter(function (slot) { return slot.card; }).map(function (slot) { return slot.card; }).concat(queue);
    if (!order.length) { order = cards.slice(); }
    slots.forEach(function (slot) {
      if (slot.card) { slot.card.style.transform = ''; }
      if (slot.title) { slot.title.style.transform = ''; }
      if (slot.set) { slot.set.style.removeProperty('--inv'); }
    });
    queue = order;
    ring.textContent = '';
    axis.style.left = CX + 'px';
    axis.style.top = CY + 'px';

    var frag = document.createDocumentFragment();
    slots = tiles.map(function (t) {
      var el = document.createElement('div');
      el.className = 'pub-disc__tile is-' + t.shape;
      el.style.left = t.x + 'px';
      el.style.top = t.y + 'px';
      el.style.width = t.w + 'px';
      el.style.height = t.h + 'px';
      frag.appendChild(el);
      var slot = { t: t, el: el, card: null, title: null, set: null, near: false, shown: false };
      el.__slot = slot;
      return slot;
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
    var dt = lastTime ? Math.min(50, now - lastTime) : 16.7;
    lastTime = now;
    var k = 1 - Math.pow(1 - EASE, dt / 16.7);
    angle += (target - angle) * k;
    if (Math.abs(target - angle) < .01) { angle = target; }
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
    drop();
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

  /* Staat dit punt binnen het rad, en staat het blok vrijwel helemaal in beeld? */
  var overDisc = function (clientX, clientY) {
    if (reduceMotion || !slots.length) { return false; }
    var rect = win.getBoundingClientRect();
    var dx = clientX - (rect.left + CX);
    var dy = clientY - (rect.top + CY);
    if (dx * dx + dy * dy > (R + 6) * (R + 6)) { return false; }
    var visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, headerBottom());
    return visible >= rect.height * .85;
  };

  /* Is deze wheel voor het rad? (ook tussen de tegels, zodat een draai niet halverwege
     stopt). site.js vraagt dit ook, zodat de hoofdstuk-snap de wheel niet afpakt. */
  var ownsWheel = function (event) {
    return !event.ctrlKey && overDisc(event.clientX, event.clientY);
  };

  win.addEventListener('wheel', function (event) {
    if (!ownsWheel(event)) { return; }
    event.preventDefault();
    root.classList.add('is-armed');
    var unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    var delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    spin(delta * unit * DEG_PER_PX);
  }, { passive: false });

  /* muis: gewapend binnen het rad; een omslag optillen zodra het rad stilstaat */
  var pointerX = 0, pointerY = 0, pointerIn = false;
  var hoverCheck = function () {
    var armed = pointerIn && overDisc(pointerX, pointerY);
    root.classList.toggle('is-armed', armed);
    if (raf || !pointerIn) { return; }
    var el = document.elementFromPoint(pointerX, pointerY);
    var tile = el && el.closest ? el.closest('.pub-disc__tile') : null;
    if (tile && tile.__slot && tile.__slot.card) { lift(tile.__slot); } else { drop(); }
  };
  if (finePointer) {
    win.addEventListener('pointermove', function (event) {
      if (event.pointerType !== 'mouse') { return; }
      pointerX = event.clientX; pointerY = event.clientY; pointerIn = true;
      hoverCheck();
    });
    win.addEventListener('pointerleave', function () {
      pointerIn = false;
      root.classList.remove('is-armed');
      drop();
    });
  }
  /* na een draai: de omslag onder de stilstaande muis optillen */
  var settleWatch = new MutationObserver(function () {
    if (!root.classList.contains('is-spinning') && pointerIn) { hoverCheck(); }
  });
  settleWatch.observe(root, { attributes: true, attributeFilter: ['class'] });

  /* toetsenbord: focus tilt de omslag op; de pijltjes draaien het rad */
  win.addEventListener('focusin', function (event) {
    var tile = event.target.closest && event.target.closest('.pub-disc__tile');
    if (tile && tile.__slot && !raf) { lift(tile.__slot); }
  });
  win.addEventListener('focusout', function (event) {
    if (!win.contains(event.relatedTarget)) { drop(); }
  });
  win.addEventListener('keydown', function (event) {
    var dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!dir) { return; }
    event.preventDefault();
    spin(dir * DEG_PER_KEY);
  });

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
    spin(-dx * DEG_PER_TOUCH_PX, true);
  });
  var endDrag = function () { drag = null; };
  win.addEventListener('pointerup', endDrag);
  win.addEventListener('pointercancel', endDrag);
  win.addEventListener('click', function (event) {
    if (dragMoved) { event.preventDefault(); dragMoved = false; }
  }, true);

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 150);
  });
  layout();

  /* eerste keer in beeld: een korte draai naar de rusthoek */
  if (!reduceMotion && 'IntersectionObserver' in window) {
    angle = target = REST - 38;
    apply();
    var intro = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) { return; }
      intro.disconnect();
      setTimeout(function () { spin(38); }, 250);
    }, { threshold: .5 });
    intro.observe(win);
  }

  window.PubDisc = { ownsWheel: ownsWheel };
})();
