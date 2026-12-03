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
 *   (in rust precies de kaart, geen lip ervoor), de hele omslag op de kaart. Daaronder
 *   staan jaar, soort, titel en auteurs.
 *
 * Beweging (een lopende band met vaste snelheid, geen veer)
 * - Hoe ver een cel uit staat volgt uit zijn plek op de band. Een cel komt al ruim vóór
 *   de top naar buiten en groeit: als de held uit staat, is de volgende al half uit.
 *   Na de top zakt hij terug. Alleen het doel en de vertrekkende held worden held.
 * - Alles buiten de band is één verdeling (partition): tussen elke twee buren ligt één
 *   grens (binnen de band hun naad, daarbuiten een rechte lijn naar een gedeeld
 *   buitenpunt), en elke vorm ligt tussen zijn twee grenzen, een halve naad ervan af.
 *   Een uitgeschoven cel is een wig tot een boog; een held is een hals, een trechter
 *   langs de grenzen en een kaart op de koorde tussen zijn buitenpunten. Hoe meer held,
 *   hoe meer de buitenpunten naar de hoeken van de kaart gaan; willen twee buren elk
 *   iets anders, dan geeft de zachtste toe. Niemand wordt afgesneden of gemaskeerd: buren
 *   sluiten altijd met dezelfde naad op elkaar aan.
 * - Buiten de band loopt alles op de klok van de bovenste band, zodat buren dezelfde naad
 *   delen; de vertrekkende held krimpt over de hele stap het gat in dat de (snellere)
 *   onderste band voor hem opent.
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
  var STEP_MS = 820;       /* de band loopt met vaste snelheid: één cel per STEP_MS, geen versnelling */
  var MAX_MS = 2500;       /* langste run, hoe ver ook */
  /* Het uittrekken (e van 0 tot 1) is één familie van vormen met rechte randen:
     - tot GROW schuift de buitenrand van de cel langs zijn eigen naden naar buiten en
       wordt hij recht (de binnenrand blijft in de band): een uitgeschoven wig;
     - van GROW tot 1 komt de binnenrand los van de band en wordt de hals, en verbreedt
       het buitenste deel zich tot de trechter en de kaart. De as van de vorm is de
       straal van de cel en draait de laatste graden mee naar recht als de band aankomt. */
  var GROW = .3;
  var RADIAL = GROW;       /* cellen die alleen passeren of wachten, groeien hooguit tot hier */
  /* e hangt alleen af van de plek op de band (d: stappen tot de top, negatief = nadert):
     van ANT (twee) tot 1 stap vóór de top schuift een cel uit, lineair, gelijk op met de
     held die tegelijk opkomt en de held die vertrekt; één stap voor de top (de
     volgende, terwijl de held uit staat) is hij een hele uitgeschoven wig; in die laatste
     stap naar de top wordt hij de held, in één beweging (MORPH = de hele stap); DEP
     stappen erna is hij weer in de band */
  var ANT = 2, MORPH = 1, DEP = 1;
  var LIP = .3;                                 /* waar de radiale grenzen van de held op richten: zo ver achter de hoek (× breedte kaart) */
  var K = 8;               /* punten per lange rand van een cel */
  var HUB_FILL = .66;      /* de naaf vult dit deel van de ruimte binnen de bocht */
  var HUB_VIS = .7;        /* zoveel van de straal van de naaf valt nog binnen het scherm */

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
  var funnelLen = 0;                            /* lengte van de trechter */
  var capBox = { l: 0, t: 0, w: 0, h: 0 };
  var navBox = { l: 0, t: 0, w: 0, h: 0 };      /* de twee knoppen, binnen dat vak */      /* het vak van de tekst en knoppen onder de held */
  var neckX = 0, neckH = 0, pullX = 0;          /* hals van de trechter, en hoe ver de cel los komt */
  var cells = [];
  var step = 0, beltPos = 0;
  var tween = null;
  /* De onderste band (alles wat de top voorbij is) loopt op een eigen klok, bottomPos. In
     rust staat hij gelijk met de bovenste; tijdens een stap loopt hij voor: omlaag haalt
     hij zijn cel in de eerste helft van de stap, omhoog pas in de tweede. Zo is de
     vertrekkende held al weg als de nieuwe ruimte nodig heeft (en omgekeerd). */
  var BOTTOM_F = 5;
  var bottomPos = 0, btween = null;
  var origin = -1;         /* de vertrekkende held: mag terug vervormen terwijl hij wegloopt */
  var raf = 0, lastTime = 0;
  var shownIdx = -1;
  var fellBack = 0;                             /* (oude controle, blijft 0) */
  var polys = [], meta = [];                    /* voor de controle: de vormen van dit frame */

  /* ── de baan ── */
  /* punt en buitenwaartse normaal op afstand s van de top van de bocht (s neemt toe
     naar boven, over de bovenste rechte naar rechts, terug, en onderlangs weer naar de top) */
  var at = function (s) {
    s = mod(s, Ltot);
    var th, u;
    if (s < L1) {
      th = Math.PI + s / rc;
      return { x: cx + rc * Math.cos(th), y: cy + rc * Math.sin(th), nx: Math.cos(th), ny: Math.sin(th), hidden: false, curve: true };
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
    return { x: cx + rc * Math.cos(th), y: cy + rc * Math.sin(th), nx: Math.cos(th), ny: Math.sin(th), hidden: false, curve: true };
  };

  /* Een rand van de cel rond sMid, op afstand o van de middellijn (naar buiten +).
     De naad tussen twee cellen is overal even breed (gap): in de bocht staan de zijkanten
     niet op de straal maar evenwijdig eraan, dus de rand begint op een afstand die met
     de straal meeschaalt. Zo is de naad aan de binnenkant even breed als aan de buitenkant,
     en ook als een cel naar buiten groeit. */
  var edge = function (sMid, o, hiddenOut) {
    var a = sMid - pitch / 2, b = sMid + pitch / 2;
    var pa = at(a), pb = at(b);
    var s0 = a + gap / 2 * (pa.curve ? rc / (rc + o) : 1);
    var s1 = b - gap / 2 * (pb.curve ? rc / (rc + o) : 1);
    if (hiddenOut && (pa.hidden || pb.hidden)) { hiddenOut.hidden = true; }
    /* de hoeken exact: de normaal op de naad, een halve naad opzij (raaklijn = (-ny, nx)) */
    var pts = [[pa.x + pa.nx * o - pa.ny * gap / 2, pa.y + pa.ny * o + pa.nx * gap / 2]];
    for (var q = 1; q < K - 1; q++) {
      var p = at(s0 + (s1 - s0) * q / (K - 1));
      if (p.hidden && hiddenOut) { hiddenOut.hidden = true; }
      pts.push([p.x + p.nx * o, p.y + p.ny * o]);
    }
    pts.push([pb.x + pb.nx * o + pb.ny * gap / 2, pb.y + pb.ny * o - pb.nx * gap / 2]);
    return pts;
  };

  /* de vorm van een cel rond s: buitenrand (van a naar b), dan binnenrand terug */
  var cellShape = function (s) {
    var flag = { hidden: false };
    var outer = edge(s, T / 2, flag), inner = edge(s, -T / 2, flag);
    return { outer: outer, inner: inner.reverse(), hidden: flag.hidden };
  };

  /* Een groeiende cel volgt zijn voorganger: hij wordt afgesneden langs een lijn die
     precies één naad (gap) van die vorm af ligt. De lijn is de beste scheidingslijn
     langs een van de randen van de voorganger, verschoven tot de hele voorganger aan de
     andere kant ligt; zo raakt de cel hem nooit, en is de naad overal even breed. */
  var clipAway = function (pts, other) {
    var cxo = 0, cyo = 0;
    other.forEach(function (q) { cxo += q[0]; cyo += q[1]; });
    cxo /= other.length; cyo /= other.length;
    var best = null;
    for (var i = 0; i < other.length; i++) {
      var a = other[i], c = other[(i + 1) % other.length];
      var ex = c[0] - a[0], ey = c[1] - a[1], len = Math.hypot(ex, ey);
      if (len < 1) { continue; }
      var nx = ey / len, ny = -ex / len;
      if (nx * (a[0] - cxo) + ny * (a[1] - cyo) < 0) { nx = -nx; ny = -ny; }
      var h = -Infinity;
      other.forEach(function (q) { h = Math.max(h, nx * q[0] + ny * q[1]); });
      var lo = Infinity;
      pts.forEach(function (p) { lo = Math.min(lo, nx * p[0] + ny * p[1]); });
      var score = lo - h;
      if (!best || score > best.score) { best = { nx: nx, ny: ny, h: h + gap, score: score }; }
    }
    if (!best || best.score >= gap) { return pts; }
    /* Sutherland-Hodgman tegen het halfvlak n·p >= h */
    var keep = function (p) { return best.nx * p[0] + best.ny * p[1] >= best.h; };
    var cut = function (p, q) {
      var fp = best.nx * p[0] + best.ny * p[1] - best.h, fq = best.nx * q[0] + best.ny * q[1] - best.h;
      var t = fp / (fp - fq);
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    };
    var res = [];
    for (var j = 0; j < pts.length; j++) {
      var cur = pts[j], prev = pts[(j + pts.length - 1) % pts.length];
      if (keep(cur)) {
        if (!keep(prev)) { res.push(cut(prev, cur)); }
        res.push(cur);
      } else if (keep(prev)) {
        res.push(cut(prev, cur));
      }
    }
    return res;
  };

  var polyArea = function (P) {
    var a2 = 0;
    for (var i = 0; i < P.length; i++) { var p = P[i], q = P[(i + 1) % P.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
    return Math.abs(a2) / 2;
  };

  /* Ligt vorm A overal minstens één naad (gap) van de vormen in obst af? */
  var segDist = function (p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    var t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  var inside = function (pt, P) {
    var c = false;
    for (var i = 0, j = P.length - 1; i < P.length; j = i++) {
      var a = P[i], b = P[j];
      if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) { c = !c; }
    }
    return c;
  };
  var clearOf = function (A, obst) {
    var ba = bbox(A), need = gap - .3;
    for (var o = 0; o < obst.length; o++) {
      var B = obst[o], bb = B.box || (B.box = bbox(B));
      if (ba.l - gap > bb.l + bb.w || bb.l - gap > ba.l + ba.w || ba.t - gap > bb.t + bb.h || bb.t - gap > ba.t + ba.h) { continue; }
      if (inside(A[0], B) || inside(B[0], A)) { return false; }
      var i, j;
      for (i = 0; i < A.length; i++) {
        var a0 = A[i], a1 = A[(i + 1) % A.length];
        for (j = 0; j < B.length; j++) {
          var b0 = B[j], b1 = B[(j + 1) % B.length];
          if (segDist(a0, b0, b1) < need) { return false; }
          /* kruisen de randen elkaar halverwege? */
          var o1 = (b1[0] - b0[0]) * (a0[1] - b0[1]) - (b1[1] - b0[1]) * (a0[0] - b0[0]);
          var o2 = (b1[0] - b0[0]) * (a1[1] - b0[1]) - (b1[1] - b0[1]) * (a1[0] - b0[0]);
          var o3 = (a1[0] - a0[0]) * (b0[1] - a0[1]) - (a1[1] - a0[1]) * (b0[0] - a0[0]);
          var o4 = (a1[0] - a0[0]) * (b1[1] - a0[1]) - (a1[1] - a0[1]) * (b1[0] - a0[0]);
          if (o1 * o2 < 0 && o3 * o4 < 0) { return false; }
        }
      }
      for (i = 0; i < B.length; i++) { for (j = 0; j < A.length; j++) { if (segDist(B[i], A[j], A[(j + 1) % A.length]) < need) { return false; } } }
    }
    return true;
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
    /* waar de rij met de knoppen nu staat (alleen bij een andere publicatie gemeten) */
    navBox = { l: heroFoot.offsetLeft + heroNav.offsetLeft, t: heroFoot.offsetTop + heroNav.offsetTop, w: heroNav.offsetWidth, h: heroNav.offsetHeight };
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

  /* hoeveel stappen cel k van de top af is (negatief: nog onderweg ernaartoe) */
  var offset = function (k) { var d = beltPos - k; return d - N * Math.round(d / N); };
  /* waar cel k werkelijk staat: voorbij de top neemt hij de voorsprong van de onderste
     band over, vanaf de top geleidelijk. De afstand tot de
     buren wordt zo alleen groter, nooit kleiner. (binnen een kwart stap helemaal) */
  /* de vertrekkende held: zijn plek neemt de voorsprong van de onderste band snel over
     (hij schuift de vrijgekomen ruimte in), zijn vorm krimpt rustig over de hele stap */
  var HERO_RAMP = 4;
  var EXIT_PACE = 1;       /* de vertrekkende held krimpt over de hele stap (1/EXIT_PACE ervan) */
  var place_d = function (k, hero) {
    var d = offset(k);
    if (d <= 0) { return d; }
    /* nooit meer dan één cel voorsprong: zo is het gat hooguit twee cellen breed */
    var lead = clamp(bottomPos - beltPos, 0, 1);
    return d + lead * Math.min(1, d * (hero ? HERO_RAMP : 4));
  };
  var heroCell = function () { return cells[mod(step, N)]; };

  /* e als functie van de plek op de band (d in stappen; negatief = nadert de top) */
  var profile = function (d) {
    if (d <= -ANT) { return 0; }
    if (d < -1) { return GROW * (d + ANT) / (ANT - 1); }
    if (d < -MORPH) { return GROW; }
    return GROW + (1 - GROW) * (1 + Math.min(0, d) / MORPH);
  };

  /* ── De verdeling buiten de band ──
     Alle vormen buiten de band komen uit één verdeling, niet uit losse vormen die achteraf
     tegen elkaar worden afgesneden. Tussen elke twee buren ligt één grens: binnen de band
     hun naad (op de straal), daarbuiten een rechte lijn naar een buitenpunt. Dat buitenpunt
     ligt op de buitencirkel, of, waar de kaart van de held staat, op de lijn waar de kaart
     begint (Γ). Elke vorm ligt tussen zijn twee grenzen, met een halve naad ervan af: buren
     raken elkaar dus nooit en sluiten altijd met dezelfde naad op elkaar aan.
     - een wig (uitgeschoven cel): van de binnenrand van de band tot de buitenrand Γ;
     - een held (of half held): een hals die met E van de binnenrand naar het buitenpunt
       schuift (in rust: de rand van de kaart), de grenzen als trechter, en op de
       koorde tussen de twee buitenpunten een kaart (zo groot als die koorde).
     Waar een cel buitenpunten wil hebben: een wig op zijn eigen naden, een held naar de
     hoeken van de kaart (naar rato van hoe ver hij held is). Willen twee buren elk iets
     anders, dan geeft de zachtste toe (een wig helemaal, de held in rust niet). */
  /* De buitenrand Γ: binnen de hoek van de kaart de lijn waar de kaart begint, daarbuiten
     een ovaal: de cirkel van de band (zelfde middelpunt, zelfde hoogte), zo ver in de
     breedte uitgerekt dat hij door de hoek van de kaart gaat. Zo loopt hij van de ronding
     van de band naar de hoek van de held: boven en onder komt een wig niet verder dan de
     band, naar de held toe precies tot de kaart. */
  var cornerAngles = function () {
    var X2 = card.l + card.w, dx = Math.abs(X2 - cx), rOut = rc + T / 2;
    var tt = mod(Math.atan2(card.t - cy, X2 - cx), 2 * Math.PI);
    var tb = mod(Math.atan2(card.t + card.h - cy, X2 - cx), 2 * Math.PI);
    var oval = function (dy) {
      var b = Math.max(rOut, Math.abs(dy) + gap);
      return { a: dx / Math.sqrt(1 - (dy / b) * (dy / b)), b: b };
    };
    /* de radiale grenzen van de held richten op een punt een lip-lengte achter de hoek van de
       kaart: zo komen ze een eind onder de hoek op de rand van de kaart uit en lopen ze dan
       langs die rand naar de hoek (geen punt die in de lege bocht naar de hoek wijst) */
    var Xv = X2 - card.w * LIP;
    var vt = mod(Math.atan2(card.t - cy, Xv - cx), 2 * Math.PI);
    var vb = mod(Math.atan2(card.t + card.h - cy, Xv - cx), 2 * Math.PI);
    return { X2: X2, tt: tt, tb: tb, vt: vt, vb: vb, top: oval(card.t - cy), bot: oval(card.t + card.h - cy) };
  };
  var gammaR = function (psi, K) {
    if (psi > K.tb && psi < K.tt) { return (K.X2 - cx) / Math.cos(psi); }
    var o = psi >= K.tt ? K.top : K.bot, c = Math.cos(psi), sn = Math.sin(psi);
    return 1 / Math.sqrt(c * c / (o.a * o.a) + sn * sn / (o.b * o.b));
  };
  /* de buitenrand van p naar q (zonder eindpunten): tussen de eindpunten in, met de bolling
     van Γ (naar rato van g), en met flat 1 recht */
  var outerEdge = function (p, q, n, flat, g, K) {
    var a0 = Math.atan2(p[1] - cy, p[0] - cx), a1 = Math.atan2(q[1] - cy, q[0] - cx);
    var da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), r0 = radius(p), r1 = radius(q);
    var G0 = gammaR(mod(a0, 2 * Math.PI), K), G1 = gammaR(mod(a1, 2 * Math.PI), K), out = [];
    for (var i = 1; i < n; i++) {
      var f = i / n, a = a0 + da * f;
      var r = r0 + (r1 - r0) * f + (gammaR(mod(a, 2 * Math.PI), K) - (G0 + (G1 - G0) * f)) * g;
      var ax = cx + r * Math.cos(a), ay = cy + r * Math.sin(a);
      out.push([ax + (p[0] + (q[0] - p[0]) * f - ax) * flat, ay + (p[1] + (q[1] - p[1]) * f - ay) * flat]);
    }
    return out;
  };
  var polar = function (th, r) { return [cx + r * Math.cos(th), cy + r * Math.sin(th)]; };
  var radius = function (q) { return Math.hypot(q[0] - cx, q[1] - cy); };
  var cellState = function (c) {
    if (!c || !c.visible || !(c.e > 0)) { return { out: false, give: 0 }; }
    if (c.exitX >= 0) { return { out: true, hero: true, E: c.exitX, reach: c.exitX, give: 1 - c.exitX }; }
    if (c.e > GROW) { var E = (c.e - GROW) / (1 - GROW); return { out: true, hero: true, E: E, reach: 1, give: 1 - E }; }
    return { out: true, hero: false, g: c.e / GROW, give: 1 };
  };
  /* een polylijn een halve naad opzij (side +1: naar de cel erboven) */
  var offsetLine = function (B, side) {
    var o = side * gap / 2, segs = [], i;
    for (i = 0; i < B.length - 1; i++) {
      var dx = B[i + 1][0] - B[i][0], dy = B[i + 1][1] - B[i][1], l = Math.hypot(dx, dy);
      if (l < 1e-6) { segs.push(null); continue; }
      segs.push({ p: B[i], d: [dx / l, dy / l], n: [-dy / l, dx / l] });
    }
    /* een segment zonder lengte neemt de richting van een buur over */
    for (i = 0; i < segs.length; i++) { if (!segs[i]) { var nb = segs[i - 1] || segs[i + 1] || { d: [1, 0], n: [0, 1] }; segs[i] = { p: B[i], d: nb.d, n: nb.n }; } }
    for (i = segs.length - 1; i >= 0; i--) { if (segs[i].p !== B[i]) { segs[i] = { p: B[i], d: segs[i].d, n: segs[i].n }; } }
    var out = [[B[0][0] + segs[0].n[0] * o, B[0][1] + segs[0].n[1] * o]];
    for (i = 1; i < segs.length; i++) {
      var A = segs[i - 1], C2 = segs[i];
      var a0 = [A.p[0] + A.n[0] * o, A.p[1] + A.n[1] * o], c0 = [C2.p[0] + C2.n[0] * o, C2.p[1] + C2.n[1] * o];
      var den = A.d[0] * C2.d[1] - A.d[1] * C2.d[0];
      if (Math.abs(den) < 1e-6) { out.push(c0); continue; }
      var t = ((c0[0] - a0[0]) * C2.d[1] - (c0[1] - a0[1]) * C2.d[0]) / den;
      out.push([a0[0] + A.d[0] * t, a0[1] + A.d[1] * t]);
    }
    var Lz = segs[segs.length - 1], e = B[B.length - 1];
    out.push([e[0] + Lz.n[0] * o, e[1] + Lz.n[1] * o]);
    return out;
  };
  /* het stuk van een (naar buiten lopende) polylijn tussen straal r0 en r1 */
  var crossR = function (p, q, r) {
    var dx = q[0] - p[0], dy = q[1] - p[1], fx = p[0] - cx, fy = p[1] - cy;
    var A = dx * dx + dy * dy, Bq = 2 * (fx * dx + fy * dy), Cq = fx * fx + fy * fy - r * r;
    var disc = Math.max(0, Bq * Bq - 4 * A * Cq), t = (-Bq + Math.sqrt(disc)) / (2 * A || 1);
    t = clamp(t, 0, 1);
    return [p[0] + dx * t, p[1] + dy * t];
  };
  /* een zijde (P, K, Q, ...: naad op de binnenrand, punt op de buitenrand van de band,
     buitenpunt) van straal a tot het punt op een fractie f van K naar Q:
     zo krimpt een zijde gelijkmatig, ook als hij schuin loopt */
  var sideTo = function (L, a, f) {
    /* het pad K → Q' → Q (Q' = waar de radiale lijn de rand van de kaart raakt) */
    var l1 = Math.hypot(L[2][0] - L[1][0], L[2][1] - L[1][1]), l2 = Math.hypot(L[3][0] - L[2][0], L[3][1] - L[2][1]);
    var want = (l1 + l2) * f, seg = want > l1 && l2 > 1e-9 ? 1 : 0;
    var p0 = L[1 + seg], p1 = L[2 + seg], ls = seg ? l2 : l1;
    var t = ls > 1e-9 ? clamp((want - (seg ? l1 : 0)) / ls, 0, 1) : 1;
    var end = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
    var walk = seg ? [L[1], L[2], end] : [L[1], end], out = [], k;
    if (a <= radius(L[1]) + 1e-6) {
      out.push(radius(L[0]) >= a ? L[0] : crossR(L[0], L[1], a));
      out = out.concat(walk);
    } else {
      for (k = 0; k < walk.length - 1 && radius(walk[k + 1]) <= a; k++) { }
      if (k >= walk.length - 1) { out.push(end, end); }
      else { out.push(crossR(walk[k], walk[k + 1], a)); out = out.concat(walk.slice(k + 1)); }
    }
    out.idx = 1 + seg;            /* het eindpunt ligt op het stuk L[idx] → L[idx + 1] */
    return out;
  };
  /* boog van p naar q om het middelpunt (zonder eindpunten), met flat 1 recht */
  var arcPts = function (p, q, n, flat) {
    var a0 = Math.atan2(p[1] - cy, p[0] - cx), a1 = Math.atan2(q[1] - cy, q[0] - cx);
    var da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), r0 = radius(p), r1 = radius(q), out = [];
    for (var i = 1; i < n; i++) {
      var f = i / n, a = a0 + da * f, r = r0 + (r1 - r0) * f;
      var ax = cx + r * Math.cos(a), ay = cy + r * Math.sin(a);
      out.push([ax + (p[0] + (q[0] - p[0]) * f - ax) * flat, ay + (p[1] + (q[1] - p[1]) * f - ay) * flat]);
    }
    return out;
  };
  var partition = function (outs) {
    var K = cornerAngles(), pa = pitch / rc;
    var rIn = rc - T / 2, rOut = rc + T / 2;
    var desire = function (c, S, up, v) {
      var th = Math.PI + c.sp / rc + (up ? pa / 2 : -pa / 2);
      if (S.hero) { th += ((up ? (v ? K.vt : K.tt) : (v ? K.vb : K.tb)) - th) * S.E; }
      return th;
    };
    var raw = {}, bounds = {};
    var stOf = function (c) { return c.st || (c.st = cellState(c)); };
    /* de grens tussen cel k (onder) en k+1 (boven): eerst alleen de middellijn tot het buitenpunt */
    var centre = function (k) {
      k = mod(k, N);
      if (raw[k]) { return raw[k]; }
      var D = cells[k], U = cells[mod(k + 1, N)], SD = stOf(D), SU = stOf(U);
      var seamD = Math.PI + D.sp / rc + pa / 2, seamU = Math.PI + U.sp / rc - pa / 2;
      var psi, psiR;
      if (SD.out && SU.out) {
        /* hoe sterk ieder zijn plek opeist: een held naar hoe ver hij held is, een wig
           nauwelijks; en wie verdwijnt (terug de band in) eist steeds minder op, tot niets:
           zo verandert er niets op het moment dat hij weg is */
        var prD = SD.hero ? SD.reach : SD.g, prU = SU.hero ? SU.reach : SU.g;
        var eD = SD.hero ? SD.E * SD.reach : 0, eU = SU.hero ? SU.E * SU.reach : 0, lowE = .05 * (1 - Math.max(eD, eU));
        var wD = eD + lowE * prD, wU = eU + lowE * prU, wt = wD + wU;
        var fD = wt > 1e-9 ? wD / wt : .5;
        psi = desire(D, SD, true) * fD + desire(U, SU, false) * (1 - fD);
        psiR = desire(D, SD, true, 1) * fD + desire(U, SU, false, 1) * (1 - fD);
      } else if (SD.out) {
        psi = desire(D, SD, true); psiR = desire(D, SD, true, 1);
      } else {
        psi = desire(U, SU, false); psiR = desire(U, SU, false, 1);
      }
      return (raw[k] = { D: D, U: U, seamD: seamD, seamU: seamU, psi: psi, psiR: psiR,
        Q: polar(psi, gammaR(psi, K)), Qv: polar(psiR, gammaR(psiR, K)) });
    };
    /* de as van een (half) held: loodrecht op de koorde tussen zijn buitenpunten, naar buiten */
    var axisOf = function (c) {
      if (c.axis) { return c.axis; }
      var q0 = centre(c.id - 1).Q, q1 = centre(c.id).Q;
      var x = q1[1] - q0[1], y = -(q1[0] - q0[0]), l = Math.hypot(x, y) || 1;
      x /= l; y /= l;
      if (x * ((q0[0] + q1[0]) / 2 - cx) + y * ((q0[1] + q1[1]) / 2 - cy) < 0) { x = -x; y = -y; }
      return (c.axis = [x, y]);
    };
    /* voorbij het buitenpunt loopt de grens rechtdoor, in de gemiddelde richting van de
       kaarten aan weerszijden (naar rato van hoe ver ze kaart zijn): zo lopen twee kaarten
       naast elkaar met één naad, en een kaart naast een wig (die daar niet komt) loopt
       langs zijn eigen as */
    var boundary = function (k) {
      k = mod(k, N);
      if (bounds[k]) { return bounds[k]; }
      var c0 = centre(k), SD = stOf(c0.D), SU = stOf(c0.U);
      var Nm = polar((c0.seamU + c0.seamD) / 2, rOut);
      var dx = c0.Q[0] - Nm[0], dy = c0.Q[1] - Nm[1], l = Math.hypot(dx, dy) || 1;
      var eD = SD.hero ? Math.max(SD.E, 1e-3) : 0, eU = SU.hero ? Math.max(SU.E, 1e-3) : 0;
      var vx = eD || eU ? 0 : dx / l, vy = eD || eU ? 0 : dy / l, ax;
      if (eD) { ax = axisOf(c0.D); vx += ax[0] * eD; vy += ax[1] * eD; }
      if (eU) { ax = axisOf(c0.U); vx += ax[0] * eU; vy += ax[1] * eU; }
      var vl = Math.hypot(vx, vy) || 1;
      var far = [c0.Q[0] + vx / vl * card.w * 3, c0.Q[1] + vy / vl * card.w * 3];
      /* binnen de band houdt ieder zijn eigen naad, daarna recht naar het gedeelde
         buitenpunt; lopen de twee banden gelijk, dan is dat één lijn, loopt de onderste
         voor, dan loopt de geopende plek in de band taps toe naar dat punt */
      var sU = c0.seamU, sD = c0.seamD;
      if (SD.out && SU.out) {
        /* twee vormen buiten de band delen één naad, ook in de band: wie op weg terug is
           naar zijn plek in de onderste band geeft toe (zijn hals wordt iets breder), zo
           komt er tussen twee helden nooit een open spie */
        var wD = c0.D.drift || 0, wU = c0.U.drift || 0;
        var one = wD + wU > 1e-9 ? (c0.seamU * wD + c0.seamD * wU) / (wD + wU) : c0.seamU;
        /* pas als een van de twee bijna weg is, gaat de naad weer uiteen (naar ieders
           eigen plek): zo is de overgang naar 'terug in de band' zonder sprong */
        var prD = SD.hero ? SD.reach : SD.g, prU = SU.hero ? SU.reach : SU.g;
        var split = Math.pow(1 - clamp(Math.min(prD, prU), 0, 1), 3);
        sU = one + (c0.seamU - one) * split;
        sD = one + (c0.seamD - one) * split;
      }
      /* buiten de band loopt de grens recht naar het midden van de naaf (radiaal, door het
         buitenpunt Q); dwars door de band loopt hij schuin van de naad naar die lijn */
      var pU = SU.out ? (SU.hero ? SU.reach : SU.g) : 0, pD = SD.out ? (SD.hero ? SD.reach : SD.g) : 0;
      /* op de rand: schuift de lijn een cel zijn plek in, dan volgt die cel hem altijd (ook
         als hij nog in de band ligt: dan wordt hij langs die lijn bijgesneden); de buurman
         aan de andere kant volgt hem naar rato van hoe ver hij uit is. Zo lopen de twee
         lijnen nooit door elkaar, hooguit iets uit elkaar */
      /* naast een held in rust loopt de lijn radiaal naar de rand van de kaart en dan langs die
         rand naar de hoek (w = 1). Twee kaarten naast elkaar delen één rechte naad: dan geen
         stuk langs de rand (w → 0, de lijn loopt recht van de band naar het buitenpunt) */
      var hD = SD.hero ? SD.E : 0, hU = SU.hero ? SU.E : 0;
      /* alleen een held die (bijna) helemaal kaart is: halverwege zou de rand een hoek in de
         vorm geven, dan loopt de lijn nog recht */
      var w = Math.pow(Math.max(hD, hU), 6) * (1 - clamp(3 * Math.min(hD, hU), 0, 1));
      var psi = c0.psiR + (c0.psi - c0.psiR) * (1 - w);
      var kU = psi < sU ? sU + (psi - sU) * pU : psi, kD = psi > sD ? sD + (psi - sD) * pD : psi;
      var KU = polar(kU, rOut), KD = polar(kD, rOut);
      var bend = function (Kp) { return [c0.Qv[0] * w + (Kp[0] + c0.Q[0]) / 2 * (1 - w), c0.Qv[1] * w + (Kp[1] + c0.Q[1]) / 2 * (1 - w)]; };
      var BU = [polar(sU, rIn), KU, bend(KU), c0.Q, far];
      var BD = [polar(sD, rIn), KD, bend(KD), c0.Q, far];
      return (bounds[k] = { lo: offsetLine(BU, 1), hi: offsetLine(BD, -1) });
    };
    var boundaryOf = function (k) {
      return boundary(k);
    };
    /* vanaf punt A (op zijde L, na index i) verder langs L tot de afstand langs de as d is */
    var advance = function (L, i, A, ax, d, shared) {
      /* hooguit anderhalf keer de diepte langs de grens: loopt de grens erg schuin (een
         cel die bijna terug is), dan gaat de kaartrand daarna recht langs de as. Ligt aan
         de overkant ook een kaart, dan blijft hij op de grens (één naad tussen de twee) */
      var prev = A, acc = 0, len = 0, cap = (shared ? 6 : 1.5) * d, via = [];
      for (var j = i + 1; j < L.length; j++) {
        var q = L[j], sx = q[0] - prev[0], sy = q[1] - prev[1], sl = Math.hypot(sx, sy) || 1e-9;
        var dp = (sx * ax[0] + sy * ax[1]) / sl;            /* as-winst per px langs de grens */
        var need = dp > 1e-6 ? (d - acc) / dp : Infinity;
        var room = cap - len, go = Math.min(need, room, sl);
        prev = [prev[0] + sx / sl * go, prev[1] + sy / sl * go];
        acc += dp * go; len += go;
        if (go === need || go === room) { break; }
        if (j < L.length - 1) { via.push(q); }
      }
      return { p: [prev[0] + ax[0] * Math.max(0, d - acc), prev[1] + ax[1] * Math.max(0, d - acc)], via: via };
    };
    /* Buiten de band lopen alle vormen op de klok van de bovenste band: zo delen buren
       altijd precies dezelfde naad. Pas als een vorm bijna terug is in de onderste band
       (die vooruit kan lopen), schuift hij naar zijn plek daar. */
    cells.forEach(function (c) {
      c.st = null; c.axis = null;
      var S = stOf(c), sTop = -c.dTop * pitch, w = 0;
      if (S.out) { w = S.hero ? (c.exitX >= 0 ? Math.pow(1 - c.exitX, 3) : 0) : 1 - S.g; }
      c.sp = S.out ? sTop + (c.s - sTop) * w : c.s;
      c.drift = S.out ? w : 1;
    });
    outs.forEach(function (c) {
      var S = stOf(c);
      var lo = boundary(c.id - 1).lo, hi = boundary(c.id).hi;   /* van de grens eronder de bovenkant, van die erboven de onderkant */
      var pts, cardBox = null, E = 0;
      if (!S.hero) {
        /* tot op de boog door de buitenpunten (naar rato van g): zo is een hele wig precies
           de held die nog moet beginnen */
        var sl = sideTo(lo, rIn, S.g), sh = sideTo(hi, rIn, S.g);
        if (sl.length < 2 || sh.length < 2) { c.po = { pts: [], cardBox: null, E: 0 }; return; }
        pts = sl.concat(outerEdge(sl[sl.length - 1], sh[sh.length - 1], 10, 0, S.g, K), sh.slice().reverse(), arcPts(sh[0], sl[0], 6, 0));
      } else {
        E = S.E;
        /* de hals schuift naar rato van E van de binnenrand van de band naar het buitenpunt
           (de hoek van de kaart): een held is precies de kaart, zonder lip ervoor */
        var sl2 = sideTo(lo, rIn + (radius(lo[2]) - rIn) * E, S.reach), sh2 = sideTo(hi, rIn + (radius(hi[2]) - rIn) * E, S.reach);
        var i0 = sl2.idx, i1 = sh2.idx;
        if (sl2.length < 2 || sh2.length < 2) { c.po = { pts: [], cardBox: null, E: 0 }; return; }
        var A0 = sl2[sl2.length - 1], A1 = sh2[sh2.length - 1];
        var chx = A1[0] - A0[0], chy = A1[1] - A0[1], chl = Math.hypot(chx, chy) || 1;
        var ax2 = [chy / chl, -chx / chl];
        if (ax2[0] * ((A0[0] + A1[0]) / 2 - cx) + ax2[1] * ((A0[1] + A1[1]) / 2 - cy) < 0) { ax2 = [-ax2[0], -ax2[1]]; }
        var Dp = card.w * E;
        /* de kaart: zijn zijkanten lopen verder langs de grenzen */
        var SB = stOf(cells[mod(c.id - 1, N)]), SA = stOf(cells[mod(c.id + 1, N)]);
        var G0 = advance(lo, i0, A0, ax2, Dp, SB.hero), G1 = advance(hi, i1, A1, ax2, Dp, SA.hero);
        var F0 = G0.p, F1 = G1.p, side0 = G0.via, side1 = G1.via;
        var farEdge = outerEdge(F0, F1, 10, E, S.reach, K);
        var neck = arcPts(sh2[0], sl2[0], 6, E);   /* de hals: recht naar rato van E */
        pts = sl2.concat(Dp > .5 ? side0.concat([F0], farEdge, [F1], side1.slice().reverse()) : outerEdge(A0, A1, 10, 0, S.reach, K), sh2.slice().reverse(), neck);
        cardBox = bbox([A0, A1, F0, F1]);
      }
      c.po = { pts: pts, cardBox: cardBox, E: E };
    });
    return boundaryOf;
  };
  /* een cel in de band naast een uitgetrokken cel: bijsnijden langs hun grens (een
     halfvlak door de eerste twee punten), keep +1: de kant van de cel erboven houden */
  var trimBy = function (pts, L, keep) {
    var P = L[0], dx = L[1][0] - P[0], dy = L[1][1] - P[1], out = [], i;
    var side = function (q) { return keep * ((q[0] - P[0]) * -dy + (q[1] - P[1]) * dx); };
    for (i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length], sa = side(a), sb = side(b);
      if (sa >= 0) { out.push(a); }
      if ((sa >= 0) !== (sb >= 0)) { var t = sa / (sa - sb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  };

  /* Eén pas per frame. Hoe ver een cel uit staat volgt uit zijn plek op de band; alleen
     het doel en de vertrekkende held mogen helemaal uit (held worden), cellen die alleen
     passeren komen hooguit naar buiten. Volgorde van plaatsen: eerst de held (in wording),
     dan de cellen die naar buiten komen; hun groei wordt zo begrensd dat ze de held, de
     tekst en elkaar niet raken. */
  var render = function () {
    var k, cell, changed = null;
    for (k = 0; k < N; k++) {
      cell = cells[k];
      /* plaats van cel k op de baan t.o.v. de top (s neemt toe naar boven). De band
         loopt omlaag door de top als je omlaag scrolt: de volgende cel komt van boven,
         dus de cel die al naar buiten komt, staat boven de held. */
      var u = (k - beltPos) * pitch;
      var lap = -(Math.floor((u - seamS) / Ltot) + 1);
      var idx = mod(k + N * lap, P);
      cell.dTop = offset(k);
      cell.dd = place_d(k, k === mod(step, N) || k === origin);
      cell.s = -cell.dd * pitch;
      if (idx !== cell.idx) {
        cell.idx = idx;
        unseat(cell);
        (changed || (changed = [])).push(cell);
      }
    }
    if (changed) { changed.forEach(function (c) { seat(c, cards[c.idx]); }); }

    var target = mod(step, N);
    polys = [];
    meta = [];
    var placed = [];            /* vormen die al vast liggen en niet geraakt mogen worden */
    /* de tekst en de knoppen onder de held: daar blijft alles van af */
    var outs = [], ins = [];
    for (k = 0; k < N; k++) {
      cell = cells[k];
      var d = cell.dd;
      /* Wie held mag zijn (het doel en de vertrekkende held): vóór de top de weg naar de
         held, voorbij de top de rechtstreekse weg terug. Cellen die alleen passeren
         blijven een wig: uitgeschoven tot de top, daarna in één beweging terug. */
      var heroic = k === target || k === origin;
      var e, exitX = -1;
      if (d <= 0) {
        e = profile(d);
        if (!heroic) { e = Math.min(e, GROW); }
      } else if (heroic) {
        /* rustig krimpen, over de hele stap, maar nooit groter dan zijn plek toelaat (bij
           een lange run staat hij al verder weg) */
        exitX = clamp(1 - Math.max(cell.dTop * EXIT_PACE, d - 1) / DEP, 0, 1);
        e = exitX;
      } else {
        e = GROW * clamp(1 - cell.dTop / DEP, 0, 1);   /* op de klok van de bovenste band */
      }
      cell.e = e;
      cell.exitX = exitX;
      cell.d = d;
      /* De onderkant van de groeiende cel draait naar de held toe, als zijn voorganger
         (de cel onder hem) held is of was: op één stap voor de top helemaal, en weer
         terug op de eigen naad tegen de tijd dat hij zelf held gaat worden. */
      var predK = mod(k - 1, N);
      cell.swing = (d < 0 && (predK === target || predK === origin))
        ? (d <= -1 ? smooth(e / GROW) : MORPH < 1 ? smooth((-d - MORPH) / (1 - MORPH)) : 1) : 0;
      cell.shapeNow = cellShape(cell.s);
      var minX = Infinity;
      cell.shapeNow.outer.concat(cell.shapeNow.inner).forEach(function (p) { minX = Math.min(minX, p[0]); });
      var visible = !cell.shapeNow.hidden && minX < W + 2;
      if (visible !== cell.visible) { cell.visible = visible; cell.el.style.visibility = visible ? '' : 'hidden'; }
      if (!visible) { continue; }
      if (e > 0) { outs.push(cell); } else { ins.push(cell); }
    }
    /* De tekst onder de held is weg tijdens een stap; dan blijven alleen de twee knoppen
       vrij. Voordat de tekst weer verschijnt, groeit het vrije vak terug tot het hele vak. */
    var showCap = smooth((cells[target].e - .7) / .15);   /* vrij vóórdat de tekst verschijnt (.85) */
    var nl = capBox.l + navBox.l, nt = capBox.t + navBox.t, nr = nl + navBox.w, nb = nt + navBox.h;
    var cl = capBox.l, ct = capBox.t, cr = capBox.l + capBox.w, cbm = Math.max(capBox.t + capBox.h, nb);
    var rl = nl + (cl - nl) * showCap, rt = nt + (ct - nt) * showCap, rr = nr + (cr - nr) * showCap, rb = nb + (cbm - nb) * showCap;
    placed.push([[rl, rt], [rr, rt], [rr, rb], [rl, rb]]);
    var isFan = function (c) { return c.exitX < 0 && c.e <= GROW; };
    var ghosts = [], swung = [];
    /* Geen voorrang: twee buren die elkaar zouden raken delen één rechte scheidslijn, net
       als de naden op de band. Ieder houdt een rechte rand op een halve naad ervan. De lijn
       ligt waar ze elkaar het minst overlappen; wie op dat moment het zachtst is (een wig,
       een held die net begint te groeien of bijna terug is) geeft het meest toe. Zo schuift
       de lijn in één beweging mee: aan het begin wijkt de nieuwe, halverwege allebei even
       veel, aan het eind de oude. Alleen de tekst en de knoppen wijken nooit. */
    var capRes = placed[0];
    var bnd = partition(outs);
    outs.forEach(function (c) { c.isOut = true; });
    ins.forEach(function (c) {
      var pts0 = c.shapeNow.outer.concat(c.shapeNow.inner);
      if (cells[mod(c.id + 1, N)].isOut) { pts0 = trimBy(pts0, bnd(c.id).hi, -1); }
      if (cells[mod(c.id - 1, N)].isOut) { pts0 = trimBy(pts0, bnd(c.id - 1).lo, 1); }
      place(c, pts0, null);
      polys.push(pts0);
      meta.push({ id: c.id, s: mod(c.s, Ltot), e: 0 });
      setFlags(c, 0);
    });
    outs.forEach(function (c) { c.isOut = false; });
    outs.forEach(function (c) {
      c.pts = c.po.pts;
      if (c.pts.length >= 3 && !clearOf(c.pts, [capRes])) { c.pts = clipAway(c.pts, capRes); }
    });
    outs.forEach(function (c) {
      var po = c.po, pts = c.pts;
      c.po = c.pts = null;
      if (c.swing > 0 && isFan(c)) { swung.push({ cell: c, pts: pts }); }
      if (pts.length < 3) {
        if (c.visible) { c.visible = false; c.el.style.visibility = 'hidden'; }
        return;
      }
      /* de omslag: eerst over de hele vorm, dan steeds meer alleen op de kaart */
      var rect = null;
      if (po.cardBox) {
        var whole = bbox(pts), cb = po.cardBox, E = po.E;
        rect = {
          l: whole.l + (cb.l - whole.l) * E, t: whole.t + (cb.t - whole.t) * E,
          w: whole.w + (cb.w - whole.w) * E, h: whole.h + (cb.h - whole.h) * E
        };
      }
      place(c, pts, rect);
      polys.push(pts);
      /* hoeveel er van de vorm af ging bij de scheidslijn (voor de controle) */
      meta.push({ id: c.id, s: mod(c.s, Ltot), sp: c.sp, sraw: c.s, dTop: c.dTop, x: c.exitX, e: c.e, exit: c.exitX >= 0, hero: c.exitX >= 0 || c.e > GROW, give: c.st ? c.st.give : 0, cut: 1 - polyArea(pts) / Math.max(1, polyArea(po.pts)) });
      setFlags(c, c.e);
      if (c.exitX >= 0 ? c.exitX > .2 : c.e > GROW + .05) { ghosts.push(c); }
    });

    /* de lege plekken die uitgetrokken cellen achterlaten (lopen mee met de band) */
    if (ghosts.length) {
      ghostPath.setAttribute('d', ghosts.map(function (c) {
        var sp = c.shapeNow.outer.concat(c.shapeNow.inner);
        /* waar de groeiende cel de lege plek in draait, wijkt de stippellijn */
        swung.forEach(function (f) { if (f.cell !== c && f.pts.length >= 3 && sp.length >= 3) { sp = clipAway(sp, f.pts); } });
        if (sp.length < 3) { return ''; }
        return 'M' + sp.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L') + 'Z';
      }).join(''));
    }
    ghost.style.opacity = ghosts.length ? '1' : '0';

    /* het jaar telt mee met de cel die het dichtst bij de top is; de tekst onder de
       held hoort bij het doel en verschijnt als die bijna uit is */
    var near = mod(Math.round(beltPos), N);
    var lead = cells[cells[target].e > .5 ? target : near];
    if (lead.idx !== shownIdx) { caption(lead.idx); }
    var show = smooth((cells[target].e - .85) / .15).toFixed(3);
    if (show !== heroText.__show) { heroText.__show = show; heroText.style.opacity = show; heroFacts.style.opacity = show; }
  };

  var setFlags = function (cell, e) {
    var isHero = e > .75;
    if (isHero !== cell.hero) { cell.hero = isHero; cell.el.classList.toggle('is-hero', isHero); }
    var isOut = e > 0;
    if (isOut !== cell.lifting) { cell.lifting = isOut; cell.el.classList.toggle('is-out', isOut); }
  };

  /* alleen de held (het doel van de stap) is een tabstop; de andere cellen zijn decor
     voor hulpsoftware */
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

    /* Van groot naar klein tot alles past. Alleen het stuk rond de naaf is te zien: de
       rechterrand van het scherm snijdt net door de naaf (HUB_VIS van zijn straal blijft
       zichtbaar), de rechte stukken van de band liggen erachter. Links daarvan de bocht,
       en diep in de bocht de kaart (met tekst eronder). */
    var outerR = 0, funnel = 0, capH = 0;
    for (var f = 1; f >= .3; f -= .02) {
      /* zo groot als de hoogte toelaat: de band vult het vak van boven tot onder, de kaart
         hoort daarbij (en moet met zijn tekst eronder nog passen) */
      outerR = (H / 2 - 6) * f;
      card.h = outerR / .76;
      card.w = card.h * .75;
      stage.style.width = card.w + 'px';
      capH = stage.getBoundingClientRect().height;
      T = outerR * .4;
      rc = outerR - T / 2;
      pitch = T * 1.02;
      funnel = card.w * LIP;
      pullX = Math.max(14, T * .24);
      cx = W - (rc - T / 2) * HUB_FILL * HUB_VIS;
      card.l = cx - outerR - gap - pullX - card.w;
      neckX = card.l + card.w;
      if (card.h + capGap + capH <= H - 8 && card.l >= margin) { break; }
    }
    /* de kaart (met tekst eronder) zo midden mogelijk; de band draait om het midden van de
       kaart, zodat een vertrekkende kaart symmetrisch langs de tekst eronder komt. Steekt de
       band daardoor iets boven het vak uit, dan valt dat in de marge van de sectie. */
    card.t = clamp(H / 2 - card.h / 2, 4, H - 4 - card.h - capGap - capH);
    cy = card.t + card.h / 2;
    stage.style.left = card.l + 'px';
    stage.style.top = (card.t + card.h + capGap) + 'px';
    funnelLen = funnel;
    capBox = { l: card.l, t: card.t + card.h + capGap, w: card.w, h: capH };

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
    bottomPos = step;
    tween = null;
    btween = null;
    origin = -1;
    render();
    roles();
  };

  /* ── de beweging: een lopende band met vaste snelheid ── */
  /* Lineair: geen aanzetten, geen uitlopen, geen veer. Komt er een stap bij terwijl de
     band loopt, dan loopt hij met dezelfde snelheid door naar het nieuwe doel. */
  var tick = function (now) {
    raf = 0;
    if (!tween) { return; }
    if (!tween.start) { tween.start = now; }
    var x = Math.min(1, (now - tween.start) / tween.ms);
    beltPos = x >= 1 ? tween.to : tween.from + (tween.to - tween.from) * x;
    if (btween) {
      var xb = clamp((now - tween.start - btween.delay) / btween.ms, 0, 1);
      bottomPos = x >= 1 ? btween.to : btween.from + (btween.to - btween.from) * xb;
    }
    render();
    if (x < 1) {
      raf = requestAnimationFrame(tick);
    } else {
      tween = null;
      btween = null;
      bottomPos = beltPos;
      origin = -1;
      root.classList.remove('is-spinning');
      render();
    }
  };

  var run = function () {
    if (reduceMotion) {
      beltPos = step;
      bottomPos = step;
      origin = -1;
      render();
      return;
    }
    if (beltPos === step) { render(); return; }
    /* binnen een run een vaste snelheid; een lange run loopt sneller (zoals een band die
       een tandje hoger gaat), en duurt nooit langer dan MAX_MS */
    var dist = Math.abs(step - beltPos);
    tween = { from: beltPos, to: step, start: 0, ms: Math.min(MAX_MS, STEP_MS * Math.min(dist, 1 + (dist - 1) * .35)) };
    /* de onderste band: even ver, in een kortere tijd; omlaag meteen, omhoog aan het eind.
       Bij een lange run is het verschil kleiner. */
    var F = dist <= 1 ? BOTTOM_F : 1 + (BOTTOM_F - 1) / dist;
    var msB = tween.ms / F;
    btween = { from: bottomPos, to: step, ms: msB, delay: step > beltPos ? 0 : tween.ms - msB };
    if (!raf) {
      root.classList.add('is-spinning');
      raf = requestAnimationFrame(tick);
    }
  };

  var go = function (next) {
    if (!cells.length || next === step) { return; }
    var hadFocus = ring.contains(document.activeElement);
    /* de held die nu (nog) uit staat, mag terug vervormen terwijl hij wegloopt */
    var cur = -1, best = RADIAL;
    cells.forEach(function (c, k) { if (c.e > best) { best = c.e; cur = k; } });
    if (cur >= 0) { origin = cur; }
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
    if (tile.__cell === heroCell() && !raf && tile.__cell.e > .99) { return; }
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

  /* eerste keer in beeld: de band glijdt een stukje naar zijn plek en de held komt uit */
  if (!reduceMotion && cells.length && 'IntersectionObserver' in window) {
    beltPos = step - 1.5;
    bottomPos = beltPos;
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
      return { polys: polys, meta: meta, L1: L1, Ls: Ls, Ltot: Ltot, caption: [s.left - w.left, s.top - w.top, s.width, s.height], hub: [cx, cy, (rc - T / 2) * HUB_FILL], out: cells.length ? cells[mod(step, N)].e : 0, pos: beltPos, bottom: bottomPos, fellBack: fellBack, geo: { cx: cx, cy: cy, rc: rc, T: T, gap: gap, card: card, pitch: pitch } };
    }
  };
})();
