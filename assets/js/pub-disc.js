/* Publicatieschijf: een rond bento-rad van omslagen waarin één tegel de held wordt.
 *
 * Idee
 * - Het rad is een kiesschijf door het werk, in tijdsvolgorde. De tegel die negen uur
 *   nadert, vervormt tot de held: hij schuift uit het rad naar voren, draait recht,
 *   groeit uit tot de hele omslag in haar echte verhouding en landt op de kaart met
 *   jaar, soort en titel. Bij de volgende stap vervormt hij terug naar zijn cel en
 *   neemt de volgende tegel het over. Er zijn geen kopieën: de held is de tegel zelf.
 * - De tegels eromheen wijken voor de held uit, zodat het rad om hem heen plooit.
 * - Elke stap draait het rad één tegel verder: omlaag gaat terug in de tijd, omhoog
 *   weer vooruit. Dezelfde stap terug brengt dezelfde publicatie terug. De naaf toont
 *   het jaar, als een teller.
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
 *   een tegel (die wordt dan de held). Een klik op de held opent de pdf.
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
  var MAX_TILES = Math.min(20, Math.floor(P / 2));
  var SHAPES = [['big', 2, 2, .2], ['tall', 1, 2, .34], ['wide', 2, 1, .16], ['small', 1, 1, .3]];
  var RAD = Math.PI / 180;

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
  var hub = el('span', 'pub-disc__hub');
  hub.setAttribute('aria-hidden', 'true');
  var hubYear = el('span', 'pub-disc__hub-year');
  hub.appendChild(hubYear);
  axis.appendChild(ring);
  axis.appendChild(hub);

  /* de kaart: een leeg vak waarin de held landt, met daaronder zijn gegevens */
  var chevron = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; };
  var stage = el('div', 'pub-disc__hero');
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', 'Publicatie in beeld');
  var heroBay = el('div', 'pub-disc__hero-bay');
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
  stage.appendChild(heroBay);
  stage.appendChild(heroText);

  win.appendChild(axis);
  win.appendChild(stage);
  root.insertBefore(win, root.firstChild);
  root.classList.add('is-ready');
  if (finePointer && !reduceMotion) { document.documentElement.classList.add('pub-disc-can-spin'); }

  var W = 0, H = 0, CX = 0, CY = 0, R = 0, rHub = 0, N = 0;
  var slots = [];        /* op rang (hoek) gesorteerd */
  var stations = [];     /* hoek van het rad waarbij tegel k de held is, oplopend */
  var gapNext = [];      /* hoek tot het station van de volgende tegel */
  var step = 0;          /* held = publicatie mod(step, P) */
  var angle = 0, target = 0, raf = 0;
  /* de landingsplek van de held en het veld waarmee de buren uitwijken, t.o.v. de as */
  var heroX = 0, heroY = 0, heroW = 0, heroH = 0;
  var fieldX = 0, fieldY = 0, fieldA = 0, fieldS = 1;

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

  var seat = function (slot, card) {
    slot.card = card;
    slot.set = card.querySelector('.cover--set');
    card.tabIndex = N && slot.rank === mod(step, N) ? 0 : -1;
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

  /* Eén pas per frame over alle tegels:
     1. inhoud: welke publicatie hoort bij deze hoek? (wisselt op drie uur, buiten beeld)
     2. heldhaftigheid e (0…1): hoe dicht is de tegel bij zijn moment op negen uur?
     3. plaats: de plek op het rad, weggeduwd door de held, of onderweg naar de kaart
     4. vorm: de maat van de cel, of onderweg naar de hele omslag; de tegel draait recht
     5. beeld: de omslag draait de resterende kanteling terug en vult het venster */
  var update = function () {
    var k, slot, changed = null;
    for (k = 0; k < N; k++) {
      slot = slots[k];
      var turn = Math.round((angle - stations[k]) / 360);
      var idx = mod(turn * N + k, P);
      slot.turn = turn;
      if (idx !== slot.idx) {
        slot.idx = idx;
        unseat(slot);
        (changed || (changed = [])).push(slot);
      }
    }
    if (changed) { changed.forEach(function (s) { seat(s, cards[s.idx]); }); }

    var c = Math.cos(angle * RAD), s = Math.sin(angle * RAD);
    var lead = null, leadE = -1;
    for (k = 0; k < N; k++) {
      slot = slots[k];
      var t = slot.t;
      /* d: graden voorbij (of vóór) het eigen heldenmoment */
      var d = angle - (slot.turn * 360 + stations[k]);
      var span = d < 0 ? gapNext[mod(k - 1, N)] : gapNext[k];
      var hness = 1 - Math.abs(d) / span;
      var e = hness <= 0 ? 0 : hness * hness * (3 - 2 * hness);
      if (e > leadE) { leadE = e; lead = slot; }

      /* middelpunt op het scherm t.o.v. de as */
      var X = t.cx * c - t.cy * s, Y = t.cx * s + t.cy * c;
      /* uitwijken voor de held */
      var px = X - fieldX, py = Y - fieldY;
      var dist = Math.hypot(px, py) || 1;
      var push = fieldA * Math.exp(-(dist * dist) / (fieldS * fieldS)) * (1 - e);
      var bx = X + px / dist * push, by = Y + py / dist * push;
      /* onderweg naar de kaart */
      var fx = bx + (heroX - bx) * e, fy = by + (heroY - by) * e;

      var w = t.w + (heroW - t.w) * e, h = t.h + (heroH - t.h) * e;
      /* de tegel draait recht: zijn eigen kanteling op het heldenmoment (slot.a0, de
         kortste weg naar rechtop) plus wat het rad sindsdien verder draaide */
      var rho = e ? -(slot.a0 + d) * e : 0;
      if (e > 0 || slot.morphed) {
        slot.el.style.width = w.toFixed(1) + 'px';
        slot.el.style.height = h.toFixed(1) + 'px';
        slot.el.style.zIndex = e > 0 ? (e > .5 ? 7 : 6) : '';
        slot.morphed = e > 0;
        var isHero = e > .6;
        if (isHero !== slot.hero) { slot.hero = isHero; slot.el.classList.toggle('is-hero', isHero); }
      }
      /* Het rad zelf is geen gedraaid element: elke tegel krijgt zijn eigen plaats en
         kanteling. Zo delen de tegels en de kaart één stapelvolgorde, en kan de held
         bovenop de kaart landen terwijl de andere tegels eronder door draaien. */
      var net = angle + rho;
      slot.el.style.transform = 'translate(' + (fx - t.x - w / 2).toFixed(2) + 'px,' + (fy - t.y - h / 2).toFixed(2) + 'px) rotate(' + net.toFixed(3) + 'deg)';

      /* de omslag: rechtop in het (nog) gekantelde venster, zo ver vergroot dat hij het vult */
      var ac = Math.abs(Math.cos(net * RAD)), as = Math.abs(Math.sin(net * RAD));
      var grow = Math.max((w * ac + h * as) / w, (w * as + h * ac) / h);
      slot.card.style.transform = 'rotate(' + (-net).toFixed(3) + 'deg) scale(' + grow.toFixed(4) + ')';
      if (slot.set) { slot.set.style.setProperty('--inv', (1 / grow).toFixed(4)); }
    }
    /* de tekst op de kaart en het jaar in de naaf volgen de tegel die nu het meest
       held is: ze wisselen halverwege de vervorming, en tellen mee bij snel bladeren */
    if (lead && lead.idx !== shownIdx) { caption(lead.idx); }
  };

  var apply = update;

  /* ── de gegevens van de held en het jaar in de naaf ── */
  var shownIdx = -1;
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

  /* alleen de held (het doel van de stap) is een tabstop; de andere tegels zijn decor
     voor hulpsoftware */
  var roles = function () {
    var heroSlot = slots[mod(step, N)];
    slots.forEach(function (s) {
      var isHero = s === heroSlot;
      if (s.card) { s.card.tabIndex = isHero ? 0 : -1; }
      if (isHero) { s.el.removeAttribute('aria-hidden'); } else { s.el.setAttribute('aria-hidden', 'true'); }
    });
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
       mee draait. Het station van tegel k ligt halverwege zijn echte hoek en een
       gelijke verdeling, zodat de stappen niet te ongelijk worden. */
    tiles.forEach(function (t) { t.a = mod(180 - Math.atan2(t.cy, t.cx) * 180 / Math.PI, 360); });
    tiles.sort(function (a, b) { return a.a - b.a; });
    stations = tiles.map(function (t, k) { return .5 * t.a + .5 * (tiles[0].a + k * 360 / N); });
    gapNext = stations.map(function (st, k) { return k + 1 < N ? stations[k + 1] - st : stations[0] + 360 - st; });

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
      /* a0: de kanteling van de tegel op zijn heldenmoment, teruggebracht tot -90…90
         (een rechthoek is na een halve slag weer dezelfde) */
      var a0 = mod(stations[k] + 90, 180) - 90;
      var slot = { t: t, el: node, rank: k, a0: a0, idx: -1, turn: 0, card: null, set: null, morphed: false, hero: false };
      node.__slot = slot;
      return slot;
    });
    ring.appendChild(frag);

    /* de kaart op negen uur, half over de rand van het rad; het vak erin is de
       landingsplek van de held (omslag in de verhouding 3:4) */
    var bayH = Math.max(170, Math.min(H * (small ? .44 : .5), 380));
    var bayW = Math.round(bayH * .75);
    var pad = small ? 8 : 12;
    var stageW = bayW + pad * 2;
    stage.style.width = stageW + 'px';
    stage.style.left = Math.round(Math.max(small ? 6 : 8, CX - R - stageW * .6)) + 'px';
    stage.style.setProperty('--pub-hero-pad', pad + 'px');
    caption(mod(step, P)); /* eerst de tekst: die bepaalt de hoogte van de kaart, en dus waar het vak ligt */
    var winRect = win.getBoundingClientRect();
    var bay = heroBay.getBoundingClientRect();
    var plate = stage.getBoundingClientRect();
    heroW = bay.width;
    heroH = bay.height;
    heroX = bay.left + bay.width / 2 - winRect.left - CX;
    heroY = bay.top + bay.height / 2 - winRect.top - CY;
    fieldX = plate.left + plate.width / 2 - winRect.left - CX;
    fieldY = plate.top + plate.height / 2 - winRect.top - CY;
    fieldA = plate.width * .42;
    fieldS = plate.height * .6;

    angle = target = angleFor(step);
    apply();
    roles();
  };

  /* ── draaien ── */
  /* Een stap is een getimede beweging, geen veer: vanuit stilstand rustig in en uit,
     zodat de vervorming te volgen is. Komt er een stap bij terwijl het rad al draait,
     dan loopt de beweging vanaf de huidige hoek door, zonder opnieuw aan te zetten. */
  var tween = null;
  var easeInOut = function (x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  var easeOut = function (x) { return 1 - Math.pow(1 - x, 3); };
  var tick = function (now) {
    raf = 0;
    if (!tween) { return; }
    if (!tween.start) { tween.start = now; }
    var x = Math.min(1, (now - tween.start) / tween.ms);
    angle = tween.from + (tween.to - tween.from) * tween.ease(x);
    if (x >= 1) { angle = tween.to; }
    apply();
    if (x < 1) {
      raf = requestAnimationFrame(tick);
    } else {
      tween = null;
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
    if (angle === target) { return; }
    var moving = !!tween;
    var span = Math.abs(target - angle);
    tween = {
      from: angle,
      to: target,
      start: 0,
      ms: Math.min(1300, (moving ? 420 : 560) + span * 7),
      ease: moving ? easeOut : easeInOut
    };
    if (!raf) {
      root.classList.add('is-spinning');
      raf = requestAnimationFrame(tick);
    }
  };

  var go = function (next) {
    if (!N || next === step) { return; }
    var hadFocus = ring.contains(document.activeElement);
    step = next;
    turnTo(angleFor(step));
    roles();
    if (hadFocus) {
      var hero = slots[mod(step, N)];
      if (hero.card) { hero.card.focus({ preventScroll: true }); }
    }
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

  /* klik: de held opent zijn pdf; een andere tegel wordt de held (met ctrl/cmd of de
     middelste knop opent ook die gewoon zijn pdf) */
  win.addEventListener('click', function (event) {
    if (dragMoved) { event.preventDefault(); dragMoved = false; return; }
    var tile = event.target.closest && event.target.closest('.pub-disc__tile');
    if (!tile || !tile.__slot) { return; }
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) { return; }
    if (tile.__slot === slots[mod(step, N)] && !raf) { return; }
    event.preventDefault();
    select(tile.__slot);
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

  /* eerste keer in beeld: het rad draait een stap naar zijn plek, de held vervormt mee */
  if (!reduceMotion && N && 'IntersectionObserver' in window) {
    angle = angleFor(step) - gapNext[mod(step - 1, N)] * 1.6;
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
