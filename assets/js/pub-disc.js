/* Publicatieschijf: een lopende band in de vorm van een stadion, met één held.
 *
 * Regel: er overlapt nooit iets. Geen cel over een andere, niets over de held of de tekst.
 *
 * Vorm
 * - De band volgt een stadionbaan: een halve cirkel (het ronde eind, naar de tekst
 *   gekeerd) met twee rechte stukken die rechts het scherm uit lopen. In het ronde eind
 *   staat de naaf met het jaar. De cellen vullen de baan: rechthoeken op de rechte
 *   stukken, wiggen in de bocht, met een smalle naad ertussen. Elke cel is een vorm die
 *   uit de baan wordt berekend (clip-path); de omslag erin staat altijd rechtop.
 * - De cel op de top van de bocht is de held. Hij wordt uit de band getrokken: eerst
 *   los van zijn plek (er blijft een lege plek achter), dan vervormt hij tot een kaart
 *   met een trechtervormige hals naar de band, de hele omslag op de kaart. Daaronder
 *   staan jaar, soort, titel en auteurs.
 *
 * Beweging (strikt na elkaar)
 *   1. intrekken: de held vervormt terug tot cel en schuift zijn plek in;
 *   2. doorlopen: de band loopt tot de gevraagde cel op de top staat;
 *   3. uittrekken: die cel komt los en vervormt tot de held.
 *   De band loopt nooit terwijl er een cel uit staat.
 *
 * Inhoud
 * - Tijdsvolgorde: omlaag scrollen gaat terug in de tijd, omhoog weer vooruit; dezelfde
 *   stap terug brengt dezelfde publicatie terug. Een cel wisselt van publicatie op de
 *   terugweg van de band, rechts buiten beeld.
 *
 * Bediening
 * - Scrollen met de muis boven de band of de held (als het blok vrijwel helemaal in
 *   beeld staat): één stap per klik. Daarbuiten scrolt de pagina gewoon.
 * - De knoppen onder de held, de pijltjestoetsen, een horizontale veeg, of een klik op
 *   een cel (die loopt dan door naar de top). Een klik op de held opent de pdf.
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
  var RETRACT_S = .32, EXTEND_S = .6;
  var V_MIN = 1.6, V_MAX = 12, ACC = 40; /* band: stappen per seconde, en versnelling */
  var DETACH = .4;         /* deel van het uittrekken waarin de cel los komt (de rest: vervormen) */
  var K = 8;               /* punten per lange rand van een cel */
  var HUB_FILL = .66;      /* de naaf vult dit deel van de ruimte binnen de bocht */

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
  var SVGNS = 'http://www.w3.org/2000/svg';
  var win = el('div', 'pub-disc__window');
  var ghost = document.createElementNS(SVGNS, 'svg');
  ghost.setAttribute('class', 'pub-disc__ghost');
  ghost.setAttribute('aria-hidden', 'true');
  var ghostPath = document.createElementNS(SVGNS, 'path');
  ghost.appendChild(ghostPath);
  var hub = el('span', 'pub-disc__hub');
  hub.setAttribute('aria-hidden', 'true');
  var hubYear = el('span', 'pub-disc__hub-year');
  hub.appendChild(hubYear);
  var ring = el('div', 'pub-disc__ring');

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

  win.appendChild(ghost);
  win.appendChild(hub);
  win.appendChild(ring);
  win.appendChild(stage);
  root.insertBefore(win, root.firstChild);
  root.classList.add('is-ready');
  if (finePointer && !reduceMotion) { document.documentElement.classList.add('pub-disc-can-spin'); }

  /* ── toestand ── */
  var W = 0, H = 0;
  var cx = 0, cy = 0, rc = 0, T = 0;           /* middelpunt van de bocht, straal van de baan, dikte */
  var L1 = 0, Ls = 0, Lr = 0, Ltot = 0;        /* kwart bocht, recht stuk, terugweg, totaal */
  var pitch = 0, gap = 0, N = 0;
  var seamS = 0;                                /* hier (op de terugweg) wisselt een cel van publicatie */
  var card = { l: 0, t: 0, w: 0, h: 0 };        /* de kaart van de held */
  var neckX = 0, neckH = 0, pullX = 0;          /* hals van de trechter, en hoe ver de cel los komt */
  var cells = [];
  var step = 0, beltPos = 0, vel = 0, out = 0;
  var raf = 0, lastTime = 0;
  var shownIdx = -1;
  var polys = [];                               /* voor de controle: de vormen van dit frame */

  /* ── de baan ── */
  /* punt en buitenwaartse normaal op afstand s van de top van de bocht (s neemt toe
     naar boven, over de bovenste rechte naar rechts, terug, en onderlangs weer naar de top) */
  var at = function (s) {
    s = mod(s, Ltot);
    var th, u;
    if (s < L1) {
      th = Math.PI + s / rc;
      return { x: cx + rc * Math.cos(th), y: cy + rc * Math.sin(th), nx: Math.cos(th), ny: Math.sin(th), hidden: false };
    }
    if (s < L1 + Ls) {
      u = s - L1;
      return { x: cx + u, y: cy - rc, nx: 0, ny: -1, hidden: false };
    }
    if (s < L1 + Ls + Lr) {
      u = s - L1 - Ls;
      return { x: cx + Ls, y: cy - rc + u, nx: 1, ny: 0, hidden: true };
    }
    if (s < L1 + 2 * Ls + Lr) {
      u = s - L1 - Ls - Lr;
      return { x: cx + Ls - u, y: cy + rc, nx: 0, ny: 1, hidden: false };
    }
    th = Math.PI / 2 + (s - (Ltot - L1)) / rc;
    return { x: cx + rc * Math.cos(th), y: cy + rc * Math.sin(th), nx: Math.cos(th), ny: Math.sin(th), hidden: false };
  };

  /* de vorm van een cel rond s: buitenrand (van a naar b), dan binnenrand terug */
  var cellShape = function (s) {
    var half = (pitch - gap) / 2;
    var outer = [], inner = [], hidden = false;
    for (var i = 0; i < K; i++) {
      var p = at(s - half + (2 * half) * i / (K - 1));
      if (p.hidden) { hidden = true; }
      outer.push([p.x + p.nx * T / 2, p.y + p.ny * T / 2]);
      inner.push([p.x - p.nx * T / 2, p.y - p.ny * T / 2]);
    }
    return { outer: outer, inner: inner.reverse(), hidden: hidden };
  };

  var resample = function (pts, n) {
    var d = [0];
    for (var i = 1; i < pts.length; i++) { d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
    var total = d[d.length - 1] || 1, outPts = [], j = 0;
    for (var k = 0; k < n; k++) {
      var want = total * k / (n - 1);
      while (j < d.length - 2 && d[j + 1] < want) { j++; }
      var f = d[j + 1] > d[j] ? (want - d[j]) / (d[j + 1] - d[j]) : 0;
      outPts.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f]);
    }
    return outPts;
  };

  /* De held als vier randen die passen op de vier randen van de cel:
     buitenrand ↔ linkerrand van de kaart, bovenkant ↔ bovenkant van kaart en trechter,
     binnenrand ↔ de hals, onderkant ↔ trechter en onderkant van de kaart. */
  var heroEdges = function () {
    var top = card.t, bot = card.t + card.h, right = card.l + card.w;
    return {
      left: [[card.l, bot], [card.l, top]],
      top: [[card.l, top], [right, top], [neckX, cy - neckH / 2]],
      neck: [[neckX, cy - neckH / 2], [neckX, cy + neckH / 2]],
      bottom: [[neckX, cy + neckH / 2], [right, bot], [card.l, bot]]
    };
  };

  var morph = function (shape, b, lift) {
    /* lift: de cel krimpt iets (zodat hij zijn buren niet raakt) en schuift recht naar
       links tot hij helemaal buiten de band ligt (zijn rechterrand op de hals);
       b: pas dan vervormt hij tot de held. Omdat zowel de losse cel als de held links
       van de hals liggen, blijft elke tussenvorm daar ook: hij raakt de band nooit. */
    var all = shape.outer.concat(shape.inner);
    var mx = 0, my = 0, maxX = -Infinity;
    all.forEach(function (p) { mx += p[0]; my += p[1]; });
    mx /= all.length; my /= all.length;
    var sc = 1 - .2 * smooth(lift * 2.5);
    all.forEach(function (p) { maxX = Math.max(maxX, mx + (p[0] - mx) * sc); });
    var dx = -Math.max(0, maxX - neckX) * lift;
    var move = function (p) { return [mx + (p[0] - mx) * sc + dx, my + (p[1] - my) * sc]; };
    var o = shape.outer.map(move), i = shape.inner.map(move);
    if (b <= 0) { return o.concat(i); }
    var edges = [o, [o[o.length - 1], i[0]], i, [i[i.length - 1], o[0]]];
    var hE = heroEdges();
    var targets = [hE.left, hE.top, hE.neck, hE.bottom];
    var counts = [K, 6, K, 6];
    var pts = [];
    for (var e = 0; e < 4; e++) {
      var from = resample(edges[e], counts[e]), to = resample(targets[e], counts[e]);
      for (var k = 0; k < counts[e] - 1; k++) {
        pts.push([from[k][0] + (to[k][0] - from[k][0]) * b, from[k][1] + (to[k][1] - from[k][1]) * b]);
      }
    }
    return pts;
  };

  var bbox = function (pts) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
    return { l: x0, t: y0, w: x1 - x0, h: y1 - y0 };
  };

  /* ── cellen ── */
  var seat = function (cell, c) {
    cell.card = c;
    c.tabIndex = cell.id === mod(step, N) ? 0 : -1;
    cell.shape.appendChild(c);
  };
  var unseat = function (cell) {
    if (!cell.card) { return; }
    cell.shape.removeChild(cell.card);
    cell.card.style.cssText = '';
    cell.card = null;
  };

  var caption = function (idx) {
    shownIdx = idx;
    var c = cards[idx];
    var year = c.getAttribute('data-year') || '';
    var type = c.getAttribute('data-type') || '';
    var authors = c.getAttribute('data-authors') || '';
    var titleEl = c.querySelector('.card-title');
    hubYear.textContent = year;
    heroKicker.textContent = [year, type].filter(Boolean).join(' · ');
    heroTitle.textContent = titleEl ? titleEl.textContent : '';
    heroTitle.href = c.href;
    if (c.rel) { heroTitle.rel = c.rel; } else { heroTitle.removeAttribute('rel'); }
    heroAuthors.textContent = authors || ' ';
    heroFacts.textContent = c.getAttribute('data-facts') || '';
  };

  var place = function (cell, pts, rect) {
    var box = bbox(pts);
    var key = box.w.toFixed(1) + 'x' + box.h.toFixed(1);
    if (key !== cell.key) {
      cell.key = key;
      cell.el.style.width = box.w.toFixed(1) + 'px';
      cell.el.style.height = box.h.toFixed(1) + 'px';
    }
    cell.el.style.transform = 'translate(' + box.l.toFixed(2) + 'px,' + box.t.toFixed(2) + 'px)';
    cell.shape.style.clipPath = 'polygon(' + pts.map(function (p) {
      return (p[0] - box.l).toFixed(1) + 'px ' + (p[1] - box.t).toFixed(1) + 'px';
    }).join(',') + ')';
    if (!cell.card) { return; }
    var r = rect || box;
    var a = cell.card.style;
    a.left = (r.l - box.l).toFixed(1) + 'px';
    a.top = (r.t - box.t).toFixed(1) + 'px';
    a.width = r.w.toFixed(1) + 'px';
    a.height = r.h.toFixed(1) + 'px';
  };

  /* Eén pas per frame: elke cel op zijn plek op de baan, en de cel op de top zo ver
     uitgetrokken als 'out' zegt. */
  var render = function () {
    var gate = mod(Math.round(beltPos), N);
    var k, cell, changed = null;
    for (k = 0; k < N; k++) {
      cell = cells[k];
      /* afstand van cel k tot de top, afgewikkeld: telt op als de band doorloopt */
      var u = (beltPos - k) * pitch;
      var lap = Math.floor((u - seamS) / Ltot) + 1;
      var idx = mod(k + N * lap, P);
      cell.s = u;
      if (idx !== cell.idx) {
        cell.idx = idx;
        unseat(cell);
        (changed || (changed = [])).push(cell);
      }
    }
    if (changed) { changed.forEach(function (c) { seat(c, cards[c.idx]); }); }

    polys = [];
    var lift = smooth(out / DETACH), b = smooth((out - DETACH) / (1 - DETACH));
    for (k = 0; k < N; k++) {
      cell = cells[k];
      var shape = cellShape(cell.s);
      var isOut = k === gate && out > 0;
      var minX = Infinity;
      shape.outer.concat(shape.inner).forEach(function (p) { minX = Math.min(minX, p[0]); });
      var visible = !shape.hidden && minX < W + 2;
      if (visible !== cell.visible) { cell.visible = visible; cell.el.style.visibility = visible ? '' : 'hidden'; }
      if (!visible) { continue; }
      var pts, rect = null;
      if (isOut) {
        pts = morph(shape, b, lift);
        if (b > 0) {
          var from = bbox(morph(shape, 0, lift));
          rect = {
            l: from.l + (card.l - from.l) * b, t: from.t + (card.t - from.t) * b,
            w: from.w + (card.w - from.w) * b, h: from.h + (card.h - from.h) * b
          };
        }
      } else {
        pts = shape.outer.concat(shape.inner);
      }
      place(cell, pts, rect);
      polys.push(pts);
      var isHero = isOut && b > .5;
      if (isHero !== cell.hero) { cell.hero = isHero; cell.el.classList.toggle('is-hero', isHero); }
      if (isOut !== cell.lifting) { cell.lifting = isOut; cell.el.classList.toggle('is-out', isOut); }
    }

    /* de lege plek op de top, zolang er een cel uit staat */
    var g = out > 0 ? Math.min(1, out / DETACH * 1.5) : 0;
    if (g > 0) {
      var slot = cellShape((beltPos - gate) * pitch);
      var sp = slot.outer.concat(slot.inner);
      ghostPath.setAttribute('d', 'M' + sp.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L') + 'Z');
    }
    ghost.style.opacity = g.toFixed(3);

    var lead = cells[gate];
    if (lead.idx !== shownIdx) { caption(lead.idx); }
    var show = smooth((out - .7) / .3).toFixed(3);
    if (show !== heroText.__show) { heroText.__show = show; heroText.style.opacity = show; heroFacts.style.opacity = show; }
  };

  /* alleen de held (het doel van de stap) is een tabstop; de andere cellen zijn decor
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
  var layout = function () {
    var nextW = win.clientWidth, nextH = win.clientHeight;
    if (!nextW || !nextH) { return; }
    if (nextW === W && nextH === H && cells.length) { return; }
    W = nextW; H = nextH;
    var small = W < 600;
    var margin = small ? 6 : 10;
    var capGap = small ? 8 : 12;
    gap = small ? 4 : 6;
    caption(mod(step, P));

    /* Van groot naar klein tot alles past: de kaart (met tekst eronder) links, de
       trechter, de baan rechts daarvan met het middelpunt van de bocht binnen het
       scherm en een stuk rechte baan in beeld. */
    var outerR = 0, funnel = 0, capH = 0;
    card.l = margin;
    for (var f = 1; f >= .3; f -= .02) {
      card.h = Math.min(H * .58, 440) * f;
      card.w = card.h * .75;
      stage.style.width = card.w + 'px';
      capH = stage.getBoundingClientRect().height;
      outerR = Math.min(H / 2 - 6, card.h * .76);
      T = outerR * .4;
      rc = outerR - T / 2;
      pitch = T * 1.02;
      funnel = card.w * .3;
      pullX = Math.max(14, T * .24);
      neckX = card.l + card.w + funnel;
      cx = neckX + pullX + gap + outerR;
      if (card.h + capGap + capH <= H - 8 && W - cx >= (small ? T * .3 : pitch * 1.4)) { break; }
    }
    cy = H / 2;
    card.t = clamp(cy - card.h / 2, 4, H - 4 - card.h - capGap - capH);
    stage.style.left = card.l + 'px';
    stage.style.top = (card.t + card.h + capGap) + 'px';

    /* de baan: de rechte stukken lopen tot ruim voorbij de schermrand */
    L1 = Math.PI * rc / 2;
    Ls = (W - cx) + pitch * 2 + T;
    Lr = 2 * rc;
    Ltot = 2 * L1 + 2 * Ls + Lr;
    N = Math.max(8, Math.min(P - 1, Math.floor(Ltot / pitch)));
    pitch = Ltot / N;
    neckH = pitch - gap;
    seamS = L1 + Ls + Lr / 2;

    hub.style.left = cx + 'px';
    hub.style.top = cy + 'px';
    root.style.setProperty('--pub-disc-hub', Math.round(2 * (rc - T / 2) * HUB_FILL) + 'px');
    ghost.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    ghost.setAttribute('width', W);
    ghost.setAttribute('height', H);

    cells.forEach(unseat);
    ring.textContent = '';
    var frag = document.createDocumentFragment();
    cells = [];
    for (var k = 0; k < N; k++) {
      var node = el('div', 'pub-disc__tile');
      var shape = el('div', 'pub-disc__shape');
      node.appendChild(shape);
      frag.appendChild(node);
      var cell = { id: k, el: node, shape: shape, idx: -1, card: null, key: '', s: 0, visible: true, hero: false, lifting: false };
      node.__cell = cell;
      cells.push(cell);
    }
    ring.appendChild(frag);

    beltPos = step;
    vel = 0;
    out = 1;
    render();
    roles();
  };

  /* ── de beweging: intrekken, doorlopen, uittrekken ── */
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
        var want = dir * clamp(Math.abs(rem) * 6, V_MIN, V_MAX);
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

  /* klik op een cel: die loopt door naar de top, langs de kortste kant */
  var select = function (cell) {
    var j = mod(cell.id - step, N);
    go(step + (j <= N / 2 ? j : j - N));
  };

  var headerBottom = function () {
    var header = document.querySelector('.site-header');
    return header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  };

  /* Staat dit punt boven de band (het stadion) of boven de held, en staat het blok
     vrijwel helemaal in beeld? */
  var overDisc = function (clientX, clientY) {
    if (reduceMotion || !cells.length) { return false; }
    var rect = win.getBoundingClientRect();
    var x = clientX - rect.left, y = clientY - rect.top;
    var outerR = rc + T / 2 + 6;
    var onBelt = x <= cx ? Math.hypot(x - cx, y - cy) <= outerR : Math.abs(y - cy) <= outerR;
    var onHero = x >= card.l - 6 && x <= cx && y >= card.t - 6 && y <= card.t + card.h + 6;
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

  /* klik: de held opent zijn pdf; een andere cel loopt door naar de top (met ctrl/cmd of
     de middelste knop opent ook die gewoon zijn pdf) */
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

  /* eerste keer in beeld: de band loopt een stukje naar zijn plek en de held komt uit */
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

  window.PubDisc = {
    ownsWheel: ownsWheel,
    /* voor de controle op overlap: de vormen van dit frame (vakcoördinaten) */
    debug: function () {
      var s = stage.getBoundingClientRect(), w = win.getBoundingClientRect();
      return { polys: polys, caption: [s.left - w.left, s.top - w.top, s.width, s.height], hub: [cx, cy, (rc - T / 2) * HUB_FILL], out: out, pos: beltPos };
    }
  };
})();
