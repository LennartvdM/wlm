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
  /* de omslag is een tabstop met een plaatje zonder alt: geef de link de naam van de publicatie */
  cards.forEach(function (c) {
    var t = c.querySelector('.card-title');
    if (!t || c.hasAttribute('aria-label')) { return; }
    var meta = [c.getAttribute('data-type'), c.getAttribute('data-year')].filter(Boolean).join(', ');
    c.setAttribute('aria-label', t.textContent.trim() + (meta ? ' (' + meta + ')' : ''));
  });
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
  var DIM = .75;           /* sterkte van de omslagen die niet de held zijn */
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
  if (!reduceMotion) { document.documentElement.classList.add(finePointer ? 'pub-disc-can-spin' : 'pub-disc-can-swipe'); }

  /* ── toestand ── */
  var W = 0, H = 0;
  var cx = 0, cy = 0, rc = 0, T = 0;           /* middelpunt van de bocht, straal van de baan, dikte */
  var L1 = 0, Ls = 0, Lr = 0, Ltot = 0;        /* kwart bocht, recht stuk, terugweg, totaal */
  var pitch = 0, gap = 0, N = 0;
  var seamS = 0;                                /* hier (op de terugweg) wisselt een cel van publicatie */
  var card = { l: 0, t: 0, w: 0, h: 0 };        /* de kaart van de held */
  var capBox = { l: 0, t: 0, w: 0, h: 0 };
  var navBox = { l: 0, t: 0, w: 0, h: 0 };      /* de twee knoppen, binnen dat vak */      /* het vak van de tekst en knoppen onder de held */
  var neckX = 0, neckH = 0, pullX = 0;          /* hals van de trechter, en hoe ver de cel los komt */
  var cells = [];
  var step = 0, beltPos = 0;
  var tween = null;
  /* De onderste band (alles wat de top voorbij is) staat los van de bovenste en loopt alleen
     vooruit. De oude held heeft er voorrang: de rij voor hem loopt tijdens de stap sneller
     (1 + beltE plekken in één stap) en blijft beltE plekken voor; de cel direct onder de held
     is daardoor breder (1 + beltE), zodat de oude held groot zijn plek in kan glijden. In de
     volgende stap wordt hij gewoon breed; het verschil met de bovenste band wordt achter de
     rand van het scherm ingelopen (lowSeam). De oude held zelf: de veeg-straal duwt hem
     omlaag en opzij tot onder de nieuwe held (PARK van zijn maat, hij mag buiten het vak
     steken), en daarna glijdt hij op zijn eigen klok (SETTLE_MS) zonder te stoppen door,
     schuin naar de naaf en vooruit, zijn brede cel in. */
  var SETTLE_MS = 1400;
  /* Vloeiend (nieuw ontwerp, body.nieuw): de band zet aan en loopt uit in plaats van met één vaste
     snelheid, en de vertrekkende held maakt één beweging: vanaf het begin van de stap buigt hij al
     naar zijn cel af, en de vorm van de cel sluit zich in datzelfde tempo om hem heen. Plaats en
     vorm komen dus tegelijk tot rust. De huidige site houdt de oude beweging. */
  var FLOW = document.body.classList.contains('nieuw');
  var FLOW_STEP_MS = 980, FLOW_MS = 1750;
  var FLOW_KICK = .5;      /* beginsnelheid van een stap (t.o.v. het gemiddelde) */
  var FLOW_CROP = .25;     /* tot hier blijft de omslag heel; daarna sluit de celvorm zich geleidelijk */
  /* kromme van Hermite: begint op snelheid m0, eindigt in rust op D */
  /* stap terug: hoe ver de held in zijn cel zit bij plek d, zodat hij op de band ligt zoals op de heenweg
     (het begin van de terugweg haalt het uitlopen van de heenweg in) */
  var flowQ = function (d) {
    var lo = 0, hi = 1, i;
    for (i = 0; i < 24; i++) { var m = (lo + hi) / 2; if (flowX(m, FLOW_KICK, 1) < d) { lo = m; } else { hi = m; } }
    var q1 = FLOW_STEP_MS / FLOW_MS;
    return hi * q1 + (1 - q1) * smooth((d - .4) / .6);
  };
  var FLOW_DROP_MS = 260;  /* een groeiende held die bij snel doorklikken toch geen held wordt, krimpt in deze tijd terug */
  var flowX = function (x, m0, D) { return m0 * x * (1 - x) * (1 - x) + D * x * x * (3 - 2 * x); };
  var PARK = .8;
  var QA = .45;            /* vanaf hier sluit de vorm van de cel zich om hem heen */
  var QF = 1;              /* zo lang (deel van SETTLE_MS) glijdt hij, snel en dan uitlopend */
  var E_MAX = 1.2;         /* hooguit zoveel plekken loopt de onderste band voor */
  var HOLD_MS = 150;
  var lastRender = 0, snap = true;
  var beltInfo = null, beltE = null, beltNeed = null, beltYb = 0, beltYe = 0, beltSe = 0;
  var origin = -1;         /* de vertrekkende held: mag terug vervormen terwijl hij wegloopt */
  var leaving = -1;        /* een held die nog de onderste band in zakt als er al een nieuwe stap bij komt: hij maakt dat af */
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
  var edge = function (a, b, o, hiddenOut) {
    var pa = at(a), pb = at(b);
    var s0 = a + gap / 2 * (pa.curve ? rc / (rc + o) : 1);
    var s1 = b - gap / 2 * (pb.curve ? rc / (rc + o) : 1);
    if (hiddenOut && (pa.hidden || pb.hidden)) { hiddenOut.hidden = true; }
    /* de hoeken exact: de normaal op de naad, een halve naad opzij (raaklijn = (-ny, nx)) */
    var pts = [[pa.x + pa.nx * o - pa.ny * gap / 2, pa.y + pa.ny * o + pa.nx * gap / 2]];
    /* gelijk verdeeld, plus precies waar de bocht in een recht stuk overgaat */
    var ss = [], q, J = [L1, L1 + Ls, L1 + Ls + Lr, Ltot - L1];
    var Kn = Math.max(K, Math.ceil(K * Math.abs(s1 - s0) / pitch));   /* (een langere cel: evenredig meer) */
    for (q = 1; q < Kn - 1; q++) { ss.push(s0 + (s1 - s0) * q / (Kn - 1)); }
    J.forEach(function (j) { var v = j + Ltot * Math.ceil((s0 - j) / Ltot); if (v > s0 + .5 && v < s1 - .5) { ss.push(v); } });
    ss.sort(function (x, y) { return x - y; });
    for (q = 0; q < ss.length; q++) {
      var p = at(ss[q]);
      if (p.hidden && hiddenOut) { hiddenOut.hidden = true; }
      pts.push([p.x + p.nx * o, p.y + p.ny * o]);
    }
    pts.push([pb.x + pb.nx * o + pb.ny * gap / 2, pb.y + pb.ny * o - pb.nx * gap / 2]);
    return pts;
  };

  /* de vorm van een cel rond s: buitenrand (van a naar b), dan binnenrand terug. De naden
     liggen waar de hover ze heen schuift (warp), en een cel onder de muis wordt ook dikker
     (gr): naar binnen en naar buiten, langs zijn eigen naden, dus nooit over een buur. */
  var cellShape = function (s, sa, sb) {
    var flag = { hidden: false }, gr = hoverGrow(s);
    var a = bendS(warp(sa === undefined || sa === null ? s - pitch / 2 : sa)), b = bendS(warp(sb === undefined || sb === null ? s + pitch / 2 : sb));
    var outer = edge(a, b, T / 2 + gr, flag), inner = edge(a, b, -T / 2 - gr, flag);
    return { outer: outer, inner: inner.reverse(), hidden: flag.hidden };
  };

  /* ── hover: de cel onder de muis groeit, de keten maakt plaats ──
     Een vergrootglas op de band: rond de cel onder de muis rekken de naden uit (die cel
     wordt breder), de buren worden er smaller door, verder weg verandert niets. Elke naad
     schuift dus, maar blijft één naad tussen twee buren: er overlapt niets. Daarbij wordt de
     cel zelf dikker, naar de naaf en naar buiten toe. De held groeit naar links en naar
     boven (rechts ligt Γ', onder de tekst). Aan en uit in HOVER_MS, met een zachte start
     en landing; tijdens een stap gaat hij uit. */
  var HOVER_MS = 180, HOV_W = .24, HOV_R = .11, HOV_HERO = .045;
  var hovAmt = {}, hovTarget = -1, hovRaf = 0, hovLast = 0;
  var lens = [];              /* per frame: { s: midden, v: sterkte } */
  var heroGrow = 0, heroGrowId = -1;
  var warp = function (s) {
    var out = s, sg = 1.6 * pitch, A = HOV_W / Math.exp(-Math.pow(pitch / (2 * sg), 2));
    for (var i = 0; i < lens.length; i++) {
      var u = s - lens[i].s;
      u -= Ltot * Math.round(u / Ltot);
      out += lens[i].v * A * u * Math.exp(-(u * u) / (sg * sg));
    }
    return out;
  };
  var hoverGrow = function (s) {
    var g = 0;
    for (var i = 0; i < lens.length; i++) {
      var u = s - lens[i].s;
      u -= Ltot * Math.round(u / Ltot);
      g += lens[i].v * HOV_R * T * Math.exp(-2 * (u * u) / (pitch * pitch));
    }
    return g;
  };

  /* ── de bocht rond de held ──
     De grens tussen de held en de cel erboven (en eronder) is een straal door het midden
     van de naaf die precies door de hoek van de kaart gaat (KAP, een halve naad opzij).
     Daarom staan de naden vlak bij de top niet op gelijke afstand: de plek van de held
     loopt van -KAP tot KAP, de buren worden smaller, vanaf 2,5 cel is alles weer gewoon.
     Per stuk lineair: elke naad loopt tijdens een stap met vaste snelheid. Zo is de
     scheiding tussen de vertrekkende en de nieuwe held één straal die in één beweging van
     de bovenhoek naar de onderhoek van de kaart veegt. */
  var KAP = 0;
  var bendU = function (u) {
    var pa = pitch / rc, h0 = pa / 2, h1 = Math.min(5 * pa / 2, Math.PI / 2 - .05), a = Math.abs(u);
    if (!(KAP > h0) || KAP >= h1 || a >= h1) { return u; }
    if (a <= h0) { return u * KAP / h0; }
    return (u < 0 ? -1 : 1) * (KAP + (a - h0) * (h1 - KAP) / (h1 - h0));
  };
  var bendS = function (s) {
    var w = s - Ltot * Math.round(s / Ltot);
    return s + rc * bendU(w / rc) - w;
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
    if (cell.txt) { cell.txt.style.opacity = ''; }
    cell.txtFor = cell.txt = null;
    cell.card = null;
  };

  /* Lange titels passen niet altijd in het vak onder de omslag. Zet ze dan stapsgewijs kleiner
     (niet onder 11px) in plaats van ze af te kappen; het vak zelf blijft even hoog. */
  var titleFits = {};
  var fitTitle = function () {
    var width = heroTitle.clientWidth, height = heroTitle.clientHeight;
    if (!width || !height) { return; }
    var key = shownIdx + '|' + width + 'x' + height;
    var style = heroTitle.style;
    if (!titleFits[key]) {
      heroTitle.classList.remove('is-tight');
      style.fontSize = '';
      style.webkitLineClamp = 'none';
      var fits = function () { return heroTitle.scrollHeight <= height + 1; };
      var size = parseFloat(getComputedStyle(heroTitle).fontSize);
      var tight = !fits();
      if (tight) {
        heroTitle.classList.add('is-tight');
        while (!fits() && size > 11) {
          size = Math.max(11, size - .5);
          style.fontSize = size + 'px';
        }
      }
      titleFits[key] = { tight: tight, size: tight ? size + 'px' : '', lines: tight ? String(Math.floor((height + 1) / (size * 1.22))) : '' };
    }
    var fit = titleFits[key];
    heroTitle.classList.toggle('is-tight', fit.tight);
    style.fontSize = fit.size;
    style.webkitLineClamp = fit.lines;
  };

  var caption = function (idx) {
    shownIdx = idx;
    var c = cards[idx];
    var year = c.getAttribute('data-year') || '';
    var type = c.getAttribute('data-type') || '';
    var authors = c.getAttribute('data-authors') || '';
    var titleEl = c.querySelector('.card-title');
    hubYear.textContent = preview ? yearOf(preview.idx) : year;
    heroKicker.textContent = [year, type].filter(Boolean).join(' · ');
    heroTitle.textContent = titleEl ? titleEl.textContent : '';
    heroTitle.href = c.href;
    if (c.rel) { heroTitle.rel = c.rel; } else { heroTitle.removeAttribute('rel'); }
    heroAuthors.textContent = authors || ' ';
    heroFacts.textContent = c.getAttribute('data-facts') || '';
    fitTitle();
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
    /* een omslag van alleen tekst: de titel pas tonen als hij helemaal binnen de rechterrand
       valt (anders loopt hij half uit beeld, midden in een woord afgesneden) */
    if (cell.txtFor !== cell.card) { cell.txtFor = cell.card; cell.txtOp = null; cell.txt = cell.card.querySelector('.cover--set .cover__title'); }
    if (cell.txt) {
      var tf = clamp((W - 2 - r.l) / Math.max(1, r.w), 0, 1), to = smooth((tf - .9) / .1).toFixed(2);
      if (to !== cell.txtOp) { cell.txtOp = to; cell.txt.style.opacity = to === '1.00' ? '' : to; }
    }
  };

  /* hoeveel stappen cel k van de top af is (negatief: nog onderweg ernaartoe) */
  var offset = function (k) { var d = beltPos - k; return d - N * Math.round(d / N); };
  /* De onderste band is een eigen, starre ketting zonder motor: zijn cellen staan
     1 + beltE plekken uit elkaar (ruimer dan boven, de oude helden blijven groot). Bij een
     stap staat hij stil tot de omslag van de oude held hem raakt (beltNeed: hoe ver die
     omslag onderweg reikt) en wordt dan als geheel 1 + beltE plekken vooruit geduwd, steeds
     voor de omslag uit. Pas achter de rand van het scherm (beltYe..beltYb), waar niemand
     het ziet, loopt de ketting weer in op de gewone band. y in stappen voorbij de top, de
     naad in plekken vanaf de top (de held ligt van -.5 tot .5). Elke naad loopt alleen
     vooruit als de band vooruit loopt. */
  var needAt = function (x) {
    if (!beltNeed) { return x; }
    var fi = clamp(x, 0, 1) * (beltNeed.length - 1), i0 = Math.floor(fi), i1 = Math.min(beltNeed.length - 1, i0 + 1);
    return beltNeed[i0] + (beltNeed[i1] - beltNeed[i0]) * (fi - i0);
  };
  var rigid = function (y) {
    var k = Math.floor(y), x = y - k, B = 1 + (beltE || 0), n1 = needAt(1);
    return .5 + k * B + (n1 > 1e-6 ? B * needAt(x) / n1 : x * B);
  };
  var lowSeam = function (y) {
    if (y <= 0 || y >= beltYb) { return y + .5; }
    if (y >= beltYe) { return beltSe + (y - beltYe) * (beltYb + .5 - beltSe) / Math.max(1e-6, beltYb - beltYe); }
    return rigid(y);
  };
  /* waar cel k werkelijk staat: voorbij de top neemt hij de voorsprong van de onderste
     band over, vanaf de top geleidelijk. De afstand tot de
     buren wordt zo alleen groter, nooit kleiner. (binnen een kwart stap helemaal) */
  /* de vertrekkende held: zijn plek neemt de voorsprong van de onderste band snel over
     (hij schuift de vrijgekomen ruimte in), zijn vorm krimpt rustig over de hele stap */
  var EXIT_SLIDE = .5;     /* een held die de band onder in gaat, schuift eerst zo ver omlaag (deel van zijn hoogte) */
  var EXIT_PACE = 1;       /* de vertrekkende held krimpt over de hele stap (1/EXIT_PACE ervan) */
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
  var cornerAngles = function (shift) {
    var X2 = card.l + card.w + (shift || 0), dx = Math.abs(X2 - cx), rOut = rc + T / 2, h = card.h / 2;
    var tt = mod(Math.atan2(card.t - cy, X2 - cx), 2 * Math.PI);
    var tb = mod(Math.atan2(card.t + card.h - cy, X2 - cx), 2 * Math.PI);
    /* boven en onder de hoek: een kwart ellips die recht (verticaal) uit de rand van de kaart
       komt en vlak op de hoogte van de band uitkomt; zo heeft Γ geen knik */
    return { X2: X2, tt: tt, tb: tb, a: dx, h: h, b: Math.max(rOut, h + gap) - h };
  };
  var gammaR = function (psi, K) {
    if (psi > K.tb && psi < K.tt) { return (K.X2 - cx) / Math.cos(psi); }
    var c = Math.cos(psi), sn = Math.abs(Math.sin(psi));
    var qa = c * c / (K.a * K.a) + sn * sn / (K.b * K.b), qb = -2 * sn * K.h / (K.b * K.b), qc = K.h * K.h / (K.b * K.b) - 1;
    return (-qb + Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa);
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
    /* Γ' : de buitenrand voor alles wat in de bocht blijft, een naad van de kaart af */
    var X2 = card.l + card.w, Kw = cornerAngles(gap), pa = pitch / rc;
    var rIn = rc - T / 2, rOut = rc + T / 2, FAR = W + H + card.w * 4, cb = card.t + card.h;
    var bounds = {};
    var stOf = function (c) { return c.st || (c.st = cellState(c)); };
    var lerp = function (a, b, f) { return a + (b - a) * f; };
    var at = function (L, s) { return [L.p[0] + L.u[0] * s, L.p[1] + L.u[1] * s]; };
    /* een rechte lijn op een naad (een straal door het midden van de naaf), een halve naad
       opzij naar de cel die hij begrenst; als [punt, ver punt] met richting naar buiten */
    var line = function (th, side) {
      var B = offsetLine([polar(th, 1), polar(th, FAR)], side);
      var dx = B[1][0] - B[0][0], dy = B[1][1] - B[0][1], l = Math.hypot(dx, dy);
      B.p = B[0]; B.u = [dx / l, dy / l];
      return B;
    };
    var sR = function (L, r) { var q = crossR(L.p, L[1], r); return Math.hypot(q[0] - L.p[0], q[1] - L.p[1]); };
    var sX = function (L, x) { return (x - L.p[0]) / L.u[0]; };
    /* de buitenrand als straal per richting: van de band (g 0) tot Γ' (g 1); met box > 0
       schuift Γ' naar de rechthoek [x vanaf X2', y tussen bx.t en bx.b] (rechte randen) */
    var outerR = function (g, box, bx) {
      return function (a) {
        var G = gammaR(a, Kw);
        if (box > 0) {
          /* de rechthoek met een afgeronde hoek (straal rho, krimpt naar 0): zo komt er
             nooit een flauwe knik in de rand */
          var c = Math.cos(a), sn = Math.sin(a), xl = X2 + gap, B = (xl - cx) / c;
          if (Math.abs(sn) > 1e-9) {
            var yE = sn < 0 ? bx.t : bx.b, rho = Kw.b * (1 - box), C = [xl + rho, yE + (sn < 0 ? rho : -rho)];
            var tL = B, tE = (yE - cy) / sn, zone;
            if (tL <= tE) { var yL = cy + sn * tL; zone = sn < 0 ? yL < C[1] : yL > C[1]; B = tL; }
            else { zone = cx + c * tE < C[0]; B = tE; }
            if (zone && rho > 1e-6) {
              var ox = cx - C[0], oy = cy - C[1], od = ox * c + oy * sn;
              B = -od + Math.sqrt(Math.max(0, od * od - (ox * ox + oy * oy) + rho * rho));
            }
          }
          G += (B - G) * box;
        }
        return rOut + (G - rOut) * g;
      };
    };
    var angOf = function (q) { return mod(Math.atan2(q[1] - cy, q[0] - cx), 2 * Math.PI); };
    /* waar de lijn die buitenrand raakt */
    var sG = function (L, R) {
      var lo = sR(L, rIn), hi = FAR;
      for (var i = 0; i < 40; i++) {
        var m = (lo + hi) / 2, q = at(L, m);
        if (radius(q) < R(angOf(q))) { lo = m; } else { hi = m; }
      }
      return (lo + hi) / 2;
    };
    /* de buitenrand tussen twee stralen; waar hij sterk buigt (de hoek van Γ') fijner
       bemonsterd, zodat een ronding nooit als losse facetten zichtbaar wordt */
    var rim = function (p, q, n, R) {
      var a0 = Math.atan2(p[1] - cy, p[0] - cx), a1 = Math.atan2(q[1] - cy, q[0] - cx);
      var da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), out = [];
      var pt = function (a) { var r = R(mod(a, 2 * Math.PI)); return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
      var fine = function (aA, A, aB, B, d) {
        var aM = (aA + aB) / 2, M = pt(aM), ex = B[0] - A[0], ey = B[1] - A[1], l = Math.hypot(ex, ey) || 1;
        if (d < 6 && Math.abs((M[0] - A[0]) * ey - (M[1] - A[1]) * ex) / l > .2) {
          fine(aA, A, aM, M, d + 1); out.push(M); fine(aM, M, aB, B, d + 1);
        }
      };
      var pa0 = a0, P0 = pt(a0);
      for (var i = 1; i <= n; i++) {
        var a = a0 + da * i / n, Q = pt(a);
        fine(pa0, P0, a, Q, 0);
        if (i < n) { out.push(Q); }
        pa0 = a; P0 = Q;
      }
      return out;
    };
    /* De grens tussen cel k (onder) en k+1 (boven): op hun naad, recht naar het midden van
       de naaf, binnen en buiten de band. Ieder houdt er een halve naad van af. */
    var boundary = function (k) {
      k = mod(k, N);
      if (bounds[k]) { return bounds[k]; }
      var D = cells[k], U = cells[mod(k + 1, N)], SD = stOf(D), SU = stOf(U);
      var seamD = Math.PI + bendS(warp(D.spHi)) / rc, seamU = Math.PI + bendS(warp(U.spLo)) / rc;
      var sU = seamU, sD = seamD;
      if (SD.out && SU.out) {
        /* twee vormen buiten de band delen één naad, ook in de band: wie op weg terug is
           naar zijn plek in de onderste band geeft toe; pas als een van de twee bijna weg is,
           gaat de naad weer uiteen (naar ieders eigen plek) */
        var wD = D.drift || 0, wU = U.drift || 0;
        var one = wD + wU > 1e-9 ? (seamU * wD + seamD * wU) / (wD + wU) : seamU;
        var prD = SD.hero ? SD.E : SD.g, prU = SU.hero ? SU.E : SU.g;
        var split = Math.pow(1 - clamp(Math.min(prD, prU), 0, 1), 3);
        sU = one + (seamU - one) * split;
        sD = one + (seamD - one) * split;
      }
      return (bounds[k] = { lo: line(sU, 1), hi: line(sD, -1) });
    };
    /* een wig: tussen twee grenzen, van de binnenrand van de band (een boog, met flat 1
       recht) tot de buitenrand (naar rato van g van de band tot Γ') */
    var wedge = function (Llo, Lhi, flat, g, kIn, box, bx, gr) {
      var R = outerR(g, box || 0, bx), ri = rIn - (gr || 0);
      var a0 = at(Llo, lerp(sR(Llo, ri), sX(Llo, X2), kIn || 0)), a1 = at(Lhi, lerp(sR(Lhi, ri), sX(Lhi, X2), kIn || 0));
      var b0 = at(Llo, sG(Llo, R)), b1 = at(Lhi, sG(Lhi, R));
      return [a0, b0].concat(rim(b0, b1, 36, R), [b1, a1], arcPts(a1, a0, 6, flat));
    };
    /* halfvlak-snijders */
    var cut = function (pts, inside) {
      var out = [], n = pts.length;
      for (var i = 0; i < n; i++) {
        var a = pts[i], b = pts[(i + 1) % n], fa = inside(a), fb = inside(b);
        if (fa >= 0) { out.push(a); }
        if ((fa >= 0) !== (fb >= 0)) { var t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      }
      return out;
    };
    var cutLine = function (pts, P, d, ref) {
      var side = function (q) { return (q[0] - P[0]) * d[1] - (q[1] - P[1]) * d[0]; };
      var sg = side(ref) >= 0 ? 1 : -1;
      return cut(pts, function (q) { return sg * side(q); });
    };
    /* De held die van boven komt (of naar boven vertrekt) ligt tussen zijn twee grenzen
       (stralen door de naaf): onder de veeg-straal die hij met de andere held deelt, boven
       die met de cel erboven. Van binnen een hals die van de binnenrand van de band naar de
       rand van de kaart schuift (en recht wordt), van buiten een afgeronde rechthoek die in
       één beweging van Γ' (E 0) naar de kaart (E 1) gaat: linkerrand, bovenrand en de ronde
       hoek lineair. Waar de veeg-straal de bovenrand van de kaart snijdt, ligt de linkerrand
       nooit verder naar rechts: wat van de kaart boven de straal ligt, is van hem (geen gat
       tussen de twee helden). Een vertrekkende held is hetzelfde, gespiegeld, maar zijn
       vorm gaat naar de cirkel van de band (hij verdwijnt erin). */
    var heroIn = function (Llo, Lhi, E, drop) {
      var k1 = clamp(E / .3, 0, 1);
      var NL = at(Llo, lerp(sR(Llo, rIn), sX(Llo, X2), E)), NU = at(Lhi, lerp(sR(Lhi, rIn), sX(Lhi, X2), E));
      var pts = [NL, [NL[0] + Llo.u[0] * FAR, NL[1] + Llo.u[1] * FAR], [cx - 3 * FAR, cy],
        [NU[0] + Lhi.u[0] * FAR, NU[1] + Lhi.u[1] * FAR], NU].concat(arcPts(NU, NL, 8, k1));
      /* begin (E 0): Γ' */
      var x0 = X2 + gap, y0 = cy - Kw.h - Kw.b, a0 = Kw.a, b0 = Kw.b;
      var base = lerp(x0, card.l, E), yT = lerp(y0, card.t, E), ra = a0 * (1 - E), rb = b0 * (1 - E);
      /* de veeg-straal op de bovenrand van de kaart (bij E 0 rechts van x0: daar opgeschoven);
         de nieuwe held komt nooit minder ver naar links dan die: geen gat tussen de helden */
      var xj = Llo.u[1] < -1e-9 ? Llo.p[0] + Llo.u[0] * (card.t - Llo.p[1]) / Llo.u[1] : -Infinity;
      var xj0 = X2 + gap / Math.sin(KAP || .5);
      var xL = Math.max(card.l, Math.min(base, xj + (x0 - xj0) * (1 - E)));
      if (drop) { xL += (Math.max(card.l, base) - xL) * smooth(drop); }
      var R = [[xL, cb], [xL, yT + rb]], XR = cx + FAR, n = 64, i;
      for (i = 1; i < n; i++) { var f = Math.PI * (1 + .5 * i / n); R.push([xL + ra + ra * Math.cos(f), yT + rb + rb * Math.sin(f)]); }
      R.push([xL + ra, yT], [XR, yT], [XR, cb]);
      /* R loopt met de klok (in schermcoördinaten): binnen = rechts van elke rand */
      for (i = 0; i < R.length && pts.length; i++) {
        var A0 = R[i], B0 = R[(i + 1) % R.length], ex = B0[0] - A0[0], ey = B0[1] - A0[1];
        if (ex * ex + ey * ey < 1e-9) { continue; }
        pts = cut(pts, function (q) { return ex * (q[1] - A0[1]) - ey * (q[0] - A0[0]); });
      }
      return soften(pts);
    };
    /* een vorm afknippen op een cirkel om de naaf (straal Rd): wat erbuiten valt, wordt de
       boog van die cirkel */
    var clipDisk = function (P, Rd) {
      var n = P.length, i, k0 = -1;
      for (i = 0; i < n; i++) { if (radius(P[i]) <= Rd) { k0 = i; break; } }
      if (k0 < 0) { return []; }
      var Q = P.slice(k0).concat(P.slice(0, k0)), out = [], exitP = null;
      var hits = function (a, b) {
        var dx = b[0] - a[0], dy = b[1] - a[1], fx = a[0] - cx, fy = a[1] - cy;
        var A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - Rd * Rd, D = B * B - 4 * A * C;
        if (D < 0 || A < 1e-12) { return []; }
        var sq = Math.sqrt(D), r = [(-B - sq) / (2 * A), (-B + sq) / (2 * A)].filter(function (t) { return t > 0 && t < 1; });
        return r.map(function (t) { return [a[0] + dx * t, a[1] + dy * t]; });
      };
      var arc = function (p, q) {
        var a0 = Math.atan2(p[1] - cy, p[0] - cx), a1 = Math.atan2(q[1] - cy, q[0] - cx);
        var da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), m = Math.max(2, Math.ceil(Math.abs(da) * Rd / 5));
        for (var j = 1; j < m; j++) { var a = a0 + da * j / m; out.push([cx + Rd * Math.cos(a), cy + Rd * Math.sin(a)]); }
      };
      for (i = 0; i < n; i++) {
        var a = Q[i], b = Q[(i + 1) % n], ia = radius(a) <= Rd, ib = radius(b) <= Rd;
        if (ia) { out.push(a); }
        var X = hits(a, b);
        if (ia && !ib) { out.push(X[0] || b); exitP = X[0] || b; }
        else if (!ia && ib) { var Y = X[0] || a; if (exitP) { arc(exitP, Y); } out.push(Y); exitP = null; }
        else if (!ia && !ib && X.length === 2) { if (exitP) { arc(exitP, X[0]); } out.push(X[0], X[1]); exitP = X[1]; }
      }
      return out;
    };
    /* De held die de band onder in gaat (of er omhoog uit komt: dezelfde film achterstevoren)
       zakt als één hele omslag: een rechthoek met de verhouding van de kaart, nergens geknipt en
       nergens bijgesneden. De veeg-straal duwt hem voor zich uit langs een vast pad: eerst op
       volle grootte omlaag (EXIT_SLIDE van zijn hoogte) en opzij (DX), tot zijn rechterkant tegen
       de onderste band aan ligt, dan in één beweging kleiner (in verhouding) naar zijn plek in de
       band, met zijn rechterkant steeds tegen de band die hij voor zich uit duwt. Hij
       ligt steeds zo ver op dat pad dat hij net onder de straal blijft. Pas als hij op zijn plek
       ligt en de straal hem daar bereikt, sluit de vorm van de cel zich om hem heen (binnenrand,
       buitenrand, ondergrens en de straal zelf, tegelijk). Geeft de vorm en het vak van de omslag. */
    /* Het pad van de vertrekkende held, los van een cel: alles wat alleen van de maat afhangt. */
    var yAt = function (L, x) { return L.p[1] + L.u[1] * (x - L.p[0]) / L.u[0]; };
    var ang = function (L) { return mod(Math.atan2(L.u[1], L.u[0]), 2 * Math.PI); };
    var mix = function (A, B, f) { return { l: lerp(A.l, B.l, f), t: lerp(A.t, B.t, f), w: lerp(A.w, B.w, f), h: lerp(A.h, B.h, f) }; };
    /* het vak van een hele omslag over een cel: zo breed en hoog dat hij de cel vult, bovenaan
       gelijk (zoals de omslag in een cel ligt: object-fit cover, object-position boven) */
    var fit = function (bx) {
      var sc = Math.max(bx.w / card.w, bx.h / card.h), w = card.w * sc;
      return { l: bx.l - (w - bx.w) / 2, t: bx.t, w: w, h: card.h * sc };
    };
    var slot = function (A, B) {
      var o1 = at(A, sR(A, rOut)), o2 = at(B, sR(B, rOut));
      return bbox([at(A, sR(A, rIn)), o1].concat(arcPts(o1, o2, 12, 0), [o2, at(B, sR(B, rIn))]));
    };
    var Fa = line(Math.PI + bendS(-pitch / 2) / rc, -1), Fb = line(Math.PI + bendS(-1.5 * pitch) / rc, 1);
    var RT = fit(slot(Fb, Fa));
    /* waar hij is als de stap klaar is (RP): groot, een naad naast de kaart, zijn hoek
       linksboven op de straal van de nieuwe held */
    var pk = Math.max(PARK, RT.w / card.w), pl0 = X2 + gap;
    var RP = { l: pl0, t: yAt(Fa, pl0), w: card.w * pk, h: card.h * pk };
    var DS = card.h * EXIT_SLIDE;
    var DX = 0;   /* zijwaarts tijdens het zakken, tot hij tegen de onderste band aan ligt (zie onder) */
    var rectAt = function (g) {
      var f = Math.min(g, 1);
      return mix({ l: card.l + DX * f, t: card.t + DS * f, w: card.w, h: card.h }, RP, clamp(g - 1, 0, 1));
    };
    /* hoe ver hij onder de straal L uitsteekt (> 0: ligt er deels boven) */
    var over = function (L, R) { return Math.max(yAt(L, R.l), yAt(L, R.l + R.w)) - R.t; };
    /* hoe ver op het pad: het eerste punt waar hij onder de straal ligt */
    var gOf = function (L) {
      var g = 0, i;
      if (over(L, rectAt(0)) > 0) {
        if (over(L, RP) > 0) { g = 2; }
        else { var g0 = 0, g1 = 2; for (i = 0; i < 40; i++) { g = (g0 + g1) / 2; if (over(L, rectAt(g)) > 0) { g0 = g; } else { g1 = g; } } g = g1; }
      }
      return g;
    };
    /* na de stap: zonder te stoppen door, van RP naar het vak van zijn (brede) cel; snel en
       dan uitlopend, zodat hij de vaart van het zakken houdt */
    var glide = function (RN, qv) { return mix(RP, RN, 1 - Math.pow(1 - Math.min(1, qv / QF), 2)); };
    /* de kleinste hoek (verst op de onderste band) waar de omslag (een halve naad dikker) in
       de band ligt; Infinity als hij er niet in ligt */
    var thMin = function (R) {
      var h = gap / 2, x0 = R.l - h, x1 = R.l + R.w + h, y0 = R.t - h, y1 = R.t + R.h + h, th = Infinity;
      var ra = rIn - 4, rb = rOut + 4;
      var add = function (x, y) {
        var r = Math.hypot(x - cx, y - cy);
        if (r >= ra - 1e-6 && r <= rb + 1e-6) { th = Math.min(th, mod(Math.atan2(y - cy, x - cx), 2 * Math.PI)); }
      };
      add(x0, y0); add(x1, y0); add(x1, y1); add(x0, y1);
      [ra, rb].forEach(function (r) {
        [x0, x1].forEach(function (x) { var q2 = r * r - (x - cx) * (x - cx); if (q2 >= 0) { var sq = Math.sqrt(q2); if (cy - sq >= y0 && cy - sq <= y1) { add(x, cy - sq); } if (cy + sq >= y0 && cy + sq <= y1) { add(x, cy + sq); } } });
        [y0, y1].forEach(function (y) { var q2 = r * r - (y - cy) * (y - cy); if (q2 >= 0) { var sq = Math.sqrt(q2); if (cx - sq >= x0 && cx - sq <= x1) { add(cx - sq, y); } if (cx + sq >= x0 && cx + sq <= x1) { add(cx + sq, y); } } });
      });
      return th;
    };
    /* waar de naad onder hem dan minstens moet liggen (in stappen vanaf de top, min .5) */
    var shoveOf = function (R) {
      var th = thMin(R);
      if (th === Infinity) { return 0; }
      var sa = -4 * pitch, sb = 0;
      for (var j = 0; j < 40; j++) { var sm = (sa + sb) / 2; if (Math.PI + bendS(sm) / rc > th) { sb = sm; } else { sa = sm; } }
      return -.5 - sa / pitch;
    };
    /* tegen de band aan: zo ver opzij dat hij (een halve naad dikker) de naad onder de held raakt */
    (function () {
      var A = { l: card.l, t: card.t + DS, w: card.w, h: card.h }, d0 = 0, d1 = RP.l + RP.w - card.l - card.w;
      var hit = function (d) { return shoveOf({ l: A.l + d, t: A.t, w: A.w, h: A.h }) > 1e-4; };
      if (!hit(d1)) { DX = d1; return; }
      if (hit(0)) { DX = 0; return; }
      for (var j = 0; j < 40; j++) { var dm = (d0 + d1) / 2; if (hit(dm)) { d1 = dm; } else { d0 = dm; } }
      DX = d0;
    })();
    /* Hoe ver de onderste band geduwd wordt (eens per maat): precies zo ver als de omslag van de
       oude held op zijn pad reikt (need), zodat de band steeds tegen hem aan ligt. */
    var beltLead = function () {
      var lz = lens; lens = [];
      var BNn = 32, i, need = [], run = 0;
      for (i = 0; i <= BNn; i++) {
        var x = i / BNn, Wx = line(Math.PI + bendS(-(x - .5) * pitch) / rc, -1);
        run = Math.max(run, shoveOf(rectAt(gOf(Wx))));
        need.push(run);
      }
      /* vloeiend: dezelfde som, maar langs het gemengde pad van exitFlow (de klok van een gewone stap) */
      if (FLOW) {
        var Ef = clamp(run - 1, 0, E_MAX);
        for (var it = 0; it < 4; it++) {
          need = []; run = 0;
          for (i = 0; i <= BNn; i++) {
            var xf = i / BNn, t0 = 0, t1 = 1;
            for (var j = 0; j < 24; j++) { var tm = (t0 + t1) / 2; if (flowX(tm, FLOW_KICK, 1) < xf) { t0 = tm; } else { t1 = tm; } }
            var Lh = line(Math.PI + bendS(-(xf - .5) * pitch) / rc, -1), Ll = line(Math.PI + bendS(-(.5 + (1 + Ef) * xf) * pitch) / rc, 1);
            run = Math.max(run, shoveOf(flowCov(Ll, Lh, gOf(Lh), t1 * FLOW_STEP_MS / FLOW_MS).R));
            need.push(run);
          }
          Ef = clamp(run - 1, 0, E_MAX);
        }
      }
      var RNof = function (E) { return fit(slot(line(Math.PI + bendS(-(1.5 + E) * pitch) / rc, 1), Fa)); };
      var ctr = function (R) { return mod(Math.atan2(R.t + R.h / 2 - cy, R.l + R.w / 2 - cx), 2 * Math.PI); };
      var aP = ctr(RP), e0 = 0, e1 = E_MAX, Em;
      if (ctr(RNof(0)) <= aP) { Em = 0; }
      else if (ctr(RNof(E_MAX)) > aP) { Em = E_MAX; }
      else { for (i = 0; i < 30; i++) { var em = (e0 + e1) / 2; if (ctr(RNof(em)) <= aP) { e1 = em; } else { e0 = em; } } Em = e1; }
      /* (raakt hij onderweg naar zijn cel toch de rij, dan sluit de vorm van de cel zich daar al) */
      var E = clamp(run - 1, 0, E_MAX);
      lens = lz;
      return { E: E, need: need, Em: Em, run: run, DX: DX };
    };
    /* De held die de band onder in gaat (of er omhoog uit komt: dezelfde film achterstevoren)
       zakt als één hele omslag: een rechthoek met de verhouding van de kaart, nergens geknipt en
       nergens bijgesneden. De veeg-straal duwt hem voor zich uit langs een vast pad: omlaag en
       opzij tegen de band aan, dan kleiner tot onder de nieuwe held (RP). Daarna glijdt hij op zijn eigen klok
       door, vooruit en naar de naaf, het vak van zijn cel in, terwijl de vorm van de cel zich om
       hem heen sluit. Geeft de vorm en het vak van de omslag. */
    var exitShape = function (c, Llo, Lhi) {
      var RN = fit(slot(Llo, Lhi)), g = gOf(Lhi);
      if (FLOW) { return exitFlow(c, Llo, Lhi, g); }
      if (c.h === true) { c.h = Math.max(0, 3 - g - clamp(c.q, 0, 1)); c.hk = c.h / Math.max(.02, c.dTop); }
      var u = Math.min(3, g + clamp(c.q, 0, 1) + (c.h || 0)), qs = clamp(u - 2, 0, 1), m = clamp((qs - QA) / (1 - QA), 0, 1);
      var cov = u <= 2 ? rectAt(u) : glide(RN, qs);
      c.colOut = clamp((cov.l - X2) / gap, 0, 1);   /* 0 zolang hij nog boven de tekstkolom ligt */
      c.parked = m <= 0 && c.q < 1;
      var corners = [[cov.l, cov.t], [cov.l + cov.w, cov.t], [cov.l + cov.w, cov.t + cov.h], [cov.l, cov.t + cov.h]];
      /* raakt hij de rij voor hem, of komt hij te dicht bij de naaf, dan ligt hij vanaf daar in
         zijn eigen cel (de vorm sluit zich) */
      var rMin = rIn - T * .2;
      var dN = Math.hypot(Math.max(0, cov.l - cx, cx - cov.l - cov.w), Math.max(0, cov.t - cy, cy - cov.t - cov.h));
      if (m <= 0 && (thMin(cov) < ang(Llo) - 1e-6 || dN < rMin)) { m = 1e-6; }
      if (m <= 0) {
        /* (een run: de straal loopt door over waar hij hangt; dan wijkt hij voor de cel boven hem) */
        if (over(Lhi, cov) > .5) { corners = cutLine(corners, Lhi.p, Lhi.u, polar(ang(Lhi) - .25, rc)); }
        return { pts: corners, cov: cov };
      }
      return close(cov, corners, dN, rMin, m, Llo, Lhi, ang(Llo));
    };
    /* Vloeiend: het vak van de omslag is een mengsel van het pad onder de straal (rectAt) en zijn cel
       (RN). Het vak van de cel steekt met zijn hoek boven de straal van de nieuwe held uit: zolang de
       celvorm hem daar nog niet afsnijdt (m), zakt het mengsel tot eronder. */
    var flowCov = function (Llo, Lhi, g, qf) {
      var R = mix(rectAt(g), fit(slot(Llo, Lhi)), smooth(qf)), m = smooth((qf - FLOW_CROP) / (1 - FLOW_CROP));
      R.t += Math.max(0, over(Lhi, R)) * (1 - m);
      return { R: R, m: m };
    };
    var exitFlow = function (c, Llo, Lhi, g) {
      if (c.h === true) { c.h = Math.max(0, 1 - clamp(c.q, 0, 1)); c.hk = c.h / Math.max(.02, c.dTop); }
      var qf = clamp(c.q + (c.h || 0), 0, 1), G = smooth(qf), fc = flowCov(Llo, Lhi, g, qf), m = fc.m, cov = fc.R;
      c.colOut = clamp((cov.l - X2) / gap, 0, 1);
      c.parked = G < .6;
      var corners = [[cov.l, cov.t], [cov.l + cov.w, cov.t], [cov.l + cov.w, cov.t + cov.h], [cov.l, cov.t + cov.h]];
      if (m < 1e-6) { return { pts: corners, cov: cov }; }
      var dN = Math.hypot(Math.max(0, cov.l - cx, cx - cov.l - cov.w), Math.max(0, cov.t - cy, cy - cov.t - cov.h));
      var aN = Infinity;
      corners.forEach(function (q) { aN = Math.min(aN, mod(Math.atan2(q[1] - cy, q[0] - cx), 2 * Math.PI)); });
      return close(cov, corners, dN, rIn - T * .2, m, Llo, Lhi, Math.min(lerp(aN, ang(Llo), m), ang(Llo)));
    };
    /* de vorm van de cel sluit zich (m van 0 tot 1) om de omslag; pf: de hoek van de ondergrens */
    var close = function (cov, corners, dN, rMin, m, Llo, Lhi, pf) {
      /* de vorm sluit zich: de binnenrand komt van de naaf, de buitenrand van buiten; elk
         begint waar hij de omslag net raakt */
      var i, dF = 0;
      corners.forEach(function (q) { dF = Math.max(dF, radius(q)); });
      var rN = lerp(clamp(dN, rMin, rIn), rIn, m), Rd = lerp(Math.max(dF + 1, rOut), rOut, m);
      var pb = ang(Lhi);
      var ray = function (ph) {
        var dx = Math.cos(ph), dy2 = Math.sin(ph);
        var tN = 0, tF = Infinity, ok = true, sN = 0, sF = 0;
        [[dx, cx, cov.l, cov.l + cov.w], [dy2, cy, cov.t, cov.t + cov.h]].forEach(function (S, ax) {
          if (Math.abs(S[0]) < 1e-12) { if (S[1] < S[2] || S[1] > S[3]) { ok = false; } return; }
          var t1 = (S[2] - S[1]) / S[0], t2 = (S[3] - S[1]) / S[0];
          if (Math.min(t1, t2) > tN) { tN = Math.min(t1, t2); sN = ax; }
          if (Math.max(t1, t2) < tF) { tF = Math.max(t1, t2); sF = ax; }
        });
        if (!ok) { tF = -1; }
        var lo = rN, li = 0, hi = Rd, hiI = 0;
        if (tN > lo) { lo = tN; li = 1 + sN; }
        if (tF < hi) { hi = tF; hiI = 2 + sF; }
        return { lo: lo, hi: hi, li: li, hiI: hiI };
      };
      var uf = [Math.cos(pf), Math.sin(pf)], d0 = -Llo.u[1] * (Llo.p[0] - cx) + Llo.u[0] * (Llo.p[1] - cy);
      var Pf = [cx - uf[1] * d0, cy + uf[0] * d0];
      var p0 = Math.min(pf, pb) - .04, p1 = Math.max(pf, pb) + .04;
      var n = Math.ceil((p1 - p0) / .004), ts = [], prev = null;
      for (i = 0; i <= n; i++) {
        var t = p0 + (p1 - p0) * i / n, R = ray(t);
        /* waar de grens wisselt: precies de hoek zoeken */
        if (prev && (R.li !== prev.R.li || R.hiI !== prev.R.hiI || (R.hi > R.lo) !== (prev.R.hi > prev.R.lo))) {
          var ta = prev.t, tb = t, Ra = prev.R;
          for (var j = 0; j < 30; j++) {
            var tm = (ta + tb) / 2, Rm = ray(tm);
            if (Rm.li === Ra.li && Rm.hiI === Ra.hiI && (Rm.hi > Rm.lo) === (Ra.hi > Ra.lo)) { ta = tm; } else { tb = tm; }
          }
          ts.push({ t: ta, R: ray(ta) }, { t: tb, R: ray(tb) });
        }
        ts.push({ t: t, R: R });
        prev = { t: t, R: R };
      }
      /* de langste aaneengesloten reeks stralen met iets erop */
      var best = null, cur = null;
      ts.forEach(function (o) {
        if (o.R.hi > o.R.lo + 1e-6) { (cur || (cur = [])).push(o); if (!best || cur.length > best.length) { best = cur; } }
        else { cur = null; }
      });
      if (!best || best.length < 2) { return { pts: [], cov: cov }; }
      var outer = best.map(function (o) { return polar(o.t, o.R.hi); });
      var inner = best.map(function (o) { return polar(o.t, o.R.lo); }).reverse();
      /* uitdunnen (Douglas-Peucker, 0,15 px): rechte stukken worden één lijnstuk, hoeken blijven
         precies, rondingen houden alleen de punten die ze nodig hebben */
      var raw = outer.concat(inner), pts = [], far = 0, fd = -1;
      raw.forEach(function (q, j) { var d2 = Math.hypot(q[0] - raw[0][0], q[1] - raw[0][1]); if (d2 > fd) { fd = d2; far = j; } });
      var thin = function (A) {
        var keep = [], st = [[0, A.length - 1]];
        keep[0] = keep[A.length - 1] = true;
        while (st.length) {
          var se = st.pop(), s0 = se[0], e0 = se[1], mx = 0, mi = -1;
          var ex = A[e0][0] - A[s0][0], ey = A[e0][1] - A[s0][1], el = Math.hypot(ex, ey);
          for (var j = s0 + 1; j < e0; j++) {
            var d = el > 1e-9 ? Math.abs((A[j][0] - A[s0][0]) * ey - (A[j][1] - A[s0][1]) * ex) / el : Math.hypot(A[j][0] - A[s0][0], A[j][1] - A[s0][1]);
            if (d > mx) { mx = d; mi = j; }
          }
          if (mx > .15) { keep[mi] = true; st.push([s0, mi], [mi, e0]); }
        }
        return A.filter(function (q, j) { return keep[j]; });
      };
      if (far > 0) {
        var h1 = thin(raw.slice(0, far + 1)), h2 = thin(raw.slice(far).concat([raw[0]]));
        pts = h1.concat(h2.slice(1, -1));
      }
      var ref = polar((pf + pb) / 2, (rN + Rd) / 2);
      pts = cutLine(pts, Pf, uf, ref);
      pts = cutLine(pts, Lhi.p, Lhi.u, ref);
      return { pts: soften(pts, 4), cov: cov };
    };
    /* Waar de veeg-straal een rand van de kaart onder een kleine hoek snijdt, zou een rechte
       rand zichtbaar knikken. Daar komt een ronding (raakt aan beide randen, groeit mee met
       hoe lang de randen zijn): zo blijft de rand heel. Grote hoeken (die van de kaart, de
       punt bij de hals) blijven scherp; rondingen die al uit stukjes bestaan, raakt dit niet. */
    var soften = function (P, from) {
      var n = P.length, out = [], i, j;
      from = from || 9;
      if (n < 4) { return P; }
      for (i = 0; i < n; i++) {
        var v = P[i], p = P[(i + n - 1) % n], q = P[(i + 1) % n];
        var ax = v[0] - p[0], ay = v[1] - p[1], bx = q[0] - v[0], by = q[1] - v[1];
        var la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
        var lm = Math.min(la, lb);
        if (lm < 6) { out.push(v); continue; }
        var phi = Math.acos(clamp((ax * bx + ay * by) / (la * lb), -1, 1)) * 180 / Math.PI;
        var w = smooth((phi - from) / (from * .45)) * smooth((42 - phi) / 10) * smooth((lm - 6) / 10), L = w * Math.min(lm, 320) * .45;
        if (L < .5) { out.push(v); continue; }
        var S = [v[0] - ax / la * L, v[1] - ay / la * L], Z = [v[0] + bx / lb * L, v[1] + by / lb * L];
        for (j = 0; j <= 10; j++) {
          var f = j / 10, g = 1 - f;
          out.push([g * g * S[0] + 2 * g * f * v[0] + f * f * Z[0], g * g * S[1] + 2 * g * f * v[1] + f * f * Z[1]]);
        }
      }
      return out;
    };
    if (outs === null) { return beltLead(); }
    cells.forEach(function (c) {
      c.st = null;
      var S = stOf(c), sTop = -c.dTop * pitch, w = 0;
      if (S.out) { w = S.hero ? (c.exitX >= 0 ? Math.pow(1 - c.exitX, 3) : 0) : 1 - S.g; }
      c.sp = S.out ? sTop + (c.s - sTop) * w : c.s;
      /* de naden van de cel (onder, boven), net zo meeschuivend */
      var hiN = c.sHi === null || c.sHi === undefined ? c.s + pitch / 2 : c.sHi, loN = c.sLo === null || c.sLo === undefined ? c.s - pitch / 2 : c.sLo;
      c.spHi = S.out ? sTop + pitch / 2 + (hiN - sTop - pitch / 2) * w : hiN;
      /* (nooit voorbij de naad van de onderste band: die staat stil tot hij geduwd wordt) */
      var loT = Math.max(sTop - pitch / 2, loN);
      c.spLo = S.out ? loT + (loN - loT) * w : loN;
      c.drift = S.out ? w : 1;
    });
    outs.forEach(function (c) {
      var S = stOf(c);
      var lo = boundary(c.id - 1).lo, hi = boundary(c.id).hi;   /* van de grens eronder de bovenkant, van die erboven de onderkant */
      var pts, E = 0;
      if (!S.hero) {
        pts = wedge(lo, hi, 0, S.g, 0, 0, null, hoverGrow(c.sp));
      } else {
        E = S.E;
        if (c.exitX < 0) { pts = heroIn(lo, hi, E, FLOW ? c.drop : 0); }
        else {
          /* zijn ondergrens is de naad van de cel die hij voor zich uit duwt */
          var Nb = cells[mod(c.id - 1, N)];
          if (!stOf(Nb).out) { lo = line(Math.PI + bendS(warp(Nb.spHi)) / rc, 1); }
          var ex = exitShape(c, lo, hi, E); pts = ex.pts;
        }
      }
      var cbx = S.hero ? { l: card.l, t: card.t, w: card.w, h: card.h } : null;
      /* de vertrekkende: de omslag schuift heel mee (onder het masker) en krimpt aan het eind */
      if (ex && S.hero && c.exitX >= 0) { cbx = ex.cov; E = 1; ex = null; }
      if (S.hero && c.id === heroGrowId && heroGrow > 0) {
        /* de held onder de muis: geschaald om zijn hoek rechtsonder (X2, onderkant van de
           kaart), dus groter naar links en naar boven. Rechts van X2 ligt Γ' (wat daar
           staat, komt nooit links van X2 + naad), onder de kaart de tekst: daar komt hij
           niet. Begint er een stap, dan is hij in de eerste 30% (de nieuwe held is dan nog
           een wig rechts van X2) alweer op zijn maat. */
        var kz = 1 + heroGrow * HOV_HERO;
        var zoom = function (q) { return [X2 - (X2 - q[0]) * kz, cb - (cb - q[1]) * kz]; };
        pts = pts.map(zoom);
        var z0 = zoom([cbx.l, cbx.t]);
        cbx = { l: z0[0], t: z0[1], w: cbx.w * kz, h: cbx.h * kz };
      }
      c.po = { pts: pts, cardBox: cbx, E: E, zoom: S.hero && c.id === heroGrowId && heroGrow > 0 };
    });
    /* vloeiend: raakt de omslag onderweg de rij die hij voor zich uit duwt, dan wijkt hij daar */
    if (FLOW) {
      outs.forEach(function (c) {
        if (!(c.exitX >= 0) || c.po.pts.length < 3) { return; }
        for (var j = 1; j <= 3; j++) {
          var o = cells[mod(c.id - j, N)];
          if (!o.visible) { continue; }
          var op = o.po ? o.po.pts : o.shapeNow.outer.concat(o.shapeNow.inner);
          if (op.length >= 3 && c.po.pts.length >= 3 && !clearOf(c.po.pts, [op])) { c.po.pts = clipAway(c.po.pts, op); }
        }
      });
    }
    /* een held onder de muis die begint te vertrekken: de nieuwe komt meteen de kaart in,
       dus de vergroting wijkt (langs hun grens, een naad ervan af) */
    outs.forEach(function (c) {
      if (!c.po.zoom) { return; }
      outs.forEach(function (o) {
        if (o !== c && o.po.pts.length >= 3 && c.po.pts.length >= 3 && !clearOf(c.po.pts, [o.po.pts])) { c.po.pts = soften(clipAway(c.po.pts, o.po.pts)); }
      });
    });
    return boundary;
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
    /* de vergrootglazen van dit frame (cel onder de muis, of die net losgelaten is) */
    lens = [];
    heroGrow = 0;
    heroGrowId = -1;
    for (var hid in hovAmt) {
      var hv = smooth(hovAmt[hid]);
      hid = +hid;
      if (!(hv > 0) || hid >= N) { continue; }
      /* de held onder de muis (in rust), of diezelfde held als hij vertrekt; een cel die
         onder de muis lag en nu held wordt, houdt zijn vergrootglas tot dat uit is */
      var hHero = tween ? hid === origin : hid === mod(step, N);
      if (hHero) { heroGrow = hv; heroGrowId = hid; continue; }
      lens.push({ s: -(cells[hid].dd || 0) * pitch, v: hv });
    }
    for (k = 0; k < N; k++) {
      cell = cells[k];
      /* plaats van cel k op de baan t.o.v. de top (s neemt toe naar boven). De band
         loopt omlaag door de top als je omlaag scrolt: de volgende cel komt van boven,
         dus de cel die al naar buiten komt, staat boven de held. */
      var u = (k - beltPos) * pitch;
      var lap = -(Math.floor((u - seamS) / Ltot) + 1);
      var idx = mod(k + N * lap, P);
      cell.dTop = offset(k);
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
    if (leaving >= 0 && !(cells[leaving].dTop > 0 && cells[leaving].dTop < DEP)) { leaving = -1; }
    /* de eigen klok van elke oude held (q: 0 hangt groot onder de held, 1 op zijn plek) */
    var nowR = performance.now(), dt = lastRender ? Math.min(64, Math.max(0, nowR - lastRender)) : 0;
    lastRender = nowR;
    var back = !!tween && tween.to < tween.from;
    /* een lange run: het doel is dan een hele ronde verder, dezelfde cel komt eerst nog als
       gewone cel langs; en de held van het begin is allang weg */
    var tgt = Math.abs(beltPos - step) < N / 2 ? target : -1;
    if (origin >= 0 && cells[origin].dTop > 2.5) { origin = -1; }
    /* hangt er nog een oude held onder de kaart, dan is daar geen plek voor een tweede */
    var hanging = cells.some(function (c) { return c.q < 1 && c.dTop > 0; });
    for (k = 0; k < N; k++) {
      cell = cells[k];
      var dT0 = cell.dTop, q0 = cell.q === undefined || snap ? 1 : cell.q;
      if (dT0 <= 0) { q0 = 1; }
      else if (k === tgt && back) {
        /* een wig die midden in een run het doel wordt: niet in één frame een grote omslag,
           maar in HOLD_MS per fase de film terug */
        if (!snap && dT0 < 1 && cell.exitX < 0 && !cell.h && !hanging) { cell.h = true; }
        q0 = Math.min(q0, FLOW ? flowQ(dT0) : dT0);
      }
      else if (FLOW && (k === origin || k === leaving) && dT0 < 1) {
        if (cell.q === 1) { q0 = 0; }
        q0 = Math.min(.999, q0 + dt / FLOW_MS);
      }
      else if ((k === origin || k === leaving) && dT0 < 1) { q0 = 0; }
      else if (q0 < 1) { q0 = Math.min(1, Math.max(q0 + dt / (FLOW ? FLOW_MS : SETTLE_MS), (dT0 - 1) / .5)); }
      cell.q = q0;
      if (dT0 <= 0 || snap) { cell.h = 0; }
      else if (cell.h && cell.h !== true) { cell.h = Math.max(0, Math.min(cell.h - dt / HOLD_MS, cell.hk * dT0)); }
    }
    var outs, ins, instant = snap;
    var settle = function () {
    outs = [];
    ins = [];
    for (k = 0; k < N; k++) {
      cell = cells[k];
      var dT = cell.dTop, qz = cell.q < 1 && dT > 0;
      var heroic = k === tgt || k === origin || k === leaving || qz;
      /* voorbij de top: tussen de naden van de onderste band (lowSeam) */
      if (dT > 0) {
        cell.sLo = -lowSeam(dT) * pitch;
        cell.sHi = -lowSeam(dT - 1) * pitch;
        cell.dd = -(cell.sLo + cell.sHi) / 2 / pitch;
      } else { cell.sLo = cell.sHi = null; cell.dd = dT; }
      cell.s = -cell.dd * pitch;
      cell.colOut = null;
      cell.parked = false;
      var d = cell.dd;
      /* Wie held mag zijn (het doel en de vertrekkende held): vóór de top de weg naar de
         held, voorbij de top de rechtstreekse weg terug. Cellen die alleen passeren
         blijven een wig: uitgeschoven tot de top, daarna in één beweging terug. */
      var e, exitX = -1;
      if (d <= 0) {
        e = profile(d);
        if (FLOW) {
          /* drop: 0 mag held worden, 1 blijft een wig; ertussen in FLOW_DROP_MS, en rond vóór de top */
          var aim = heroic ? 0 : 1, had = cell.drop === undefined ? aim : cell.drop;
          cell.drop = instant || e <= GROW ? aim : had + clamp(aim - had, -dt / FLOW_DROP_MS, dt / FLOW_DROP_MS);
          cell.drop = aim ? Math.max(cell.drop, 1 + d / .35) : Math.min(cell.drop, Math.max(0, -d / .35));
          if (cell.drop > 0 && e > GROW) { e += (GROW - e) * smooth(cell.drop); }
        } else if (!heroic) { e = Math.min(e, GROW); }
      } else if (heroic) {
        cell.drop = 0;
        /* rustig krimpen, over de hele stap, maar nooit groter dan zijn plek toelaat (bij
           een lange run staat hij al verder weg) */
        exitX = clamp(1 - cell.dTop * EXIT_PACE / DEP, 0, 1);
        if (qz && exitX < 1e-3) { exitX = 1e-3; }
        e = exitX;
      } else {
        cell.drop = 1;
        e = GROW * clamp(1 - cell.dTop / DEP, 0, 1);   /* op de klok van de bovenste band */
      }
      cell.e = e;
      cell.exitX = exitX;
      cell.d = d;
      /* De onderkant van de groeiende cel draait naar de held toe, als zijn voorganger
         (de cel onder hem) held is of was: op één stap voor de top helemaal, en weer
         terug op de eigen naad tegen de tijd dat hij zelf held gaat worden. */
      var predK = mod(k - 1, N);
      cell.swing = (d < 0 && (predK === tgt || predK === origin || predK === leaving))
        ? (d <= -1 ? smooth(e / GROW) : MORPH < 1 ? smooth((-d - MORPH) / (1 - MORPH)) : 1) : 0;
      cell.shapeNow = cellShape(cell.s, cell.sLo, cell.sHi);
      var minX = Infinity;
      cell.shapeNow.outer.concat(cell.shapeNow.inner).forEach(function (p) { minX = Math.min(minX, p[0]); });
      var visible = !cell.shapeNow.hidden && minX < W + 2;
      if (visible !== cell.visible) { cell.visible = visible; cell.el.style.visibility = visible ? '' : 'hidden'; }
      if (!visible) { continue; }
      if (e > 0) { outs.push(cell); } else { ins.push(cell); }
    }
    };
    if (beltE === null) {
      var bl = partition(null); beltE = bl.E; beltNeed = bl.need; beltInfo = bl;
      /* de ketting loopt in vanaf het eind van het rechte stuk, ruim achter de rand */
      beltSe = (L1 + Ls) / pitch;
      var ya = 0, yb = beltYb;
      if (rigid(yb) <= beltSe) { ya = yb; } else { for (var it = 0; it < 50; it++) { var ym = (ya + yb) / 2; if (rigid(ym) < beltSe) { ya = ym; } else { yb = ym; } } }
      beltYe = ya;
    }
    settle();
    var bnd = partition(outs);
    snap = false;
    /* de tekst komt pas terug als de oude held uit de kolom van de kaart is */
    var capGate = 1;
    outs.forEach(function (c) { if (c.colOut !== null) { capGate = Math.min(capGate, smooth(c.colOut)); } });
    /* De tekst onder de held is weg tijdens een stap; dan blijven alleen de twee knoppen
       vrij. Voordat de tekst weer verschijnt, groeit het vrije vak terug tot het hele vak. */
    /* vrij vóórdat de tekst verschijnt (.85), en pas als de vertrekkende held weer in de
       bocht is (dan staat er niets meer onder de kaart) */
    var showCap = smooth((cells[target].e - .915) / .025) * capGate;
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
      /* (de held die de band onder in schuift, gaat ongeknipt over de plek van de tekst: die is dan weg; komt de tekst al terug, dan wijkt hij wel) */
      if ((c.exitX < 0 || showCap > 0) && c.pts.length >= 3 && !clearOf(c.pts, [capRes])) { c.pts = clipAway(c.pts, capRes); }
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
      meta.push({ id: c.id, s: mod(c.s, Ltot), sp: c.sp, sraw: c.s, dTop: c.dTop, x: c.exitX, e: c.e, q: c.q, h: c.h, sLo: c.sLo, sHi: c.sHi, exit: c.exitX >= 0,  hero: c.exitX >= 0 || c.e > GROW, give: c.st ? c.st.give : 0, cut: 1 - polyArea(pts) / Math.max(1, polyArea(po.pts)) });
      setFlags(c, c.e);
      if (c.exitX >= 0 ? (c.exitX > .2 || c.parked) : c.e > GROW + .05) { ghosts.push(c); }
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
    var capCell = cells[cells[target].e > .5 ? target : near];
    if (capCell.idx !== shownIdx) { caption(capCell.idx); }
    var show = (smooth((cells[target].e - .94) / .06) * capGate).toFixed(3);
    if (show !== heroText.__show) { heroText.__show = show; heroText.style.opacity = show; heroFacts.style.opacity = show; }
  };

  var setFlags = function (cell, e) {
    var isHero = e > .75;
    if (isHero !== cell.hero) { cell.hero = isHero; cell.el.classList.toggle('is-hero', isHero); }
    var isOut = e > 0;
    if (isOut !== cell.lifting) { cell.lifting = isOut; cell.el.classList.toggle('is-out', isOut); }
    /* Alleen de held op volle sterkte: de andere omslagen staan gedimd (ze zakken weg in het
       papier). Hoe ver een cel held is, volgt uit zijn vorm (een held die komt of gaat, gaat
       mee met zijn groei), dus het dimmen loopt gelijk op met de beweging. De cel onder de
       muis komt helemaal terug. */
    if (!cell.card) { return; }
    var f = cell.exitX >= 0 ? cell.exitX : e > GROW ? (e - GROW) / (1 - GROW) : 0;
    var hv = hovAmt[cell.id] > 0 ? smooth(hovAmt[cell.id]) : 0;
    var op = (DIM + (1 - DIM) * Math.max(f, hv)).toFixed(3);
    if (op !== cell.dimOp || cell.card !== cell.dimCard) { cell.dimOp = op; cell.dimCard = cell.card; cell.card.style.opacity = op === '1.000' ? '' : op; }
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
    var outerR = 0, capH = 0;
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
    /* waar de onderste band zijn voorsprong inloopt: achter de rand, op de terugweg */
    beltE = null; beltNeed = null;
    beltYb = N / 2 - 1;
    /* de straal door de bovenhoek van de kaart, een halve naad opzij (zie bendU) */
    var kdx = cx - (card.l + card.w), kdy = cy - card.t;
    KAP = Math.atan2(kdy, kdx) + Math.asin(gap / 2 / Math.hypot(kdx, kdy));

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
    snap = true;
    tween = null;
    origin = leaving = -1;
    render();
    roles();
  };

  /* ── de beweging: een lopende band met vaste snelheid ── */
  /* Lineair: geen aanzetten, geen uitlopen, geen veer. Komt er een stap bij terwijl de
     band loopt, dan loopt hij met dezelfde snelheid door naar het nieuwe doel. */
  var settling = function () { return cells.some(function (c) { return c.q < 1 && c.dTop > 0; }); };
  var tick = function (now) {
    raf = 0;
    if (!tween) {
      /* geen stap, maar er krimpt nog een oude held naar zijn plek */
      if (settling()) { hoverStep(now); render(); if (settling()) { raf = requestAnimationFrame(tick); } }
      return;
    }
    if (!tween.start) { tween.start = now; }
    var x = Math.min(1, (now - tween.start) / tween.ms);
    hoverStep(now);
    if (FLOW) {
      var D = tween.to - tween.from, m0 = tween.m0;
      beltPos = x >= 1 ? tween.to : tween.from + flowX(x, m0, D);
      tween.v = (m0 * (1 - x) * (1 - 3 * x) + D * 6 * x * (1 - x)) / tween.ms;
    } else {
      beltPos = x >= 1 ? tween.to : tween.from + (tween.to - tween.from) * x;
    }
    render();
    if (x < 1) {
      raf = requestAnimationFrame(tick);
    } else {
      tween = null;
      origin = leaving = -1;
      root.classList.remove('is-spinning');
      render();
      rehover();
      if (settling()) { raf = requestAnimationFrame(tick); }
    }
  };

  var run = function () {
    if (reduceMotion) {
      beltPos = step;
      snap = true;
      origin = leaving = -1;
      render();
      rehover();
      return;
    }
    if (beltPos === step) { render(); return; }
    /* binnen een run een vaste snelheid; een lange run loopt sneller (zoals een band die
       een tandje hoger gaat), en duurt nooit langer dan MAX_MS */
    var dist = Math.abs(step - beltPos);
    var v0 = tween && tween.v || 0, dir = step > beltPos ? 1 : -1;
    tween = { from: beltPos, to: step, start: 0, ms: Math.min(MAX_MS, STEP_MS * Math.min(dist, 1 + (dist - 1) * .35)) };
    if (FLOW) {
      tween.ms = Math.min(MAX_MS, FLOW_STEP_MS * (dist < 1 ? Math.max(.6, dist) : 1 + (dist - 1) * .35));
      /* een zetje bij de start; loopt de band al, dan houdt hij zijn snelheid */
      tween.m0 = dir * clamp(Math.max(v0 * dir * tween.ms, FLOW_KICK * dist), 0, 2.8 * dist);
    }
    if (!raf) { raf = requestAnimationFrame(tick); }
    if (!root.classList.contains('is-spinning')) {
      root.classList.add('is-spinning');
      hubPreview(null);
      hovTarget = -1;
      if (hovRaf) { cancelAnimationFrame(hovRaf); hovRaf = 0; }
      hovLast = 0;
    }
  };

  var go = function (next) {
    if (!cells.length || next === step) { return; }
    var hadFocus = ring.contains(document.activeElement);
    /* de held die nu (nog) uit staat, mag terug vervormen terwijl hij wegloopt */
    var cur = -1, best = RADIAL;
    cells.forEach(function (c, k) { if (c.e > best && !(FLOW && c.exitX < 0 && c.drop > .5)) { best = c.e; cur = k; } });
    if (cur >= 0) {
      if (origin >= 0 && origin !== cur && cells[origin].exitX > 0) { leaving = origin; }
      origin = cur;
    }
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

  /* Wie al scrollend bij de schijf aankomt, is nog met de pagina bezig: die beweging (ook de
     uitloop van een trackpad of een doordraaiend wiel) mag de band niet laten draaien. De band
     luistert pas als de pagina stil staat en het wiel even (QUIET_MS) heeft gezwegen; tot dan
     slikt hij het wiel in (de pagina schiet dus ook niet door). Scrolt de pagina weer, of gaat
     het wiel ergens anders heen, dan begint dat opnieuw. */
  var QUIET_MS = 220;
  var wheelReady = false, wheelAt = 0, wheelGap = Infinity, pageMovedAt = 0;
  document.addEventListener('wheel', function (event) {
    var now = Date.now();
    wheelGap = now - wheelAt;
    wheelAt = now;
    if (!ownsWheel(event)) { wheelReady = false; }
  }, { capture: true, passive: true });
  window.addEventListener('scroll', function () { pageMovedAt = Date.now(); wheelReady = false; }, { passive: true });

  var bucket = 0, bucketAt = 0;
  win.addEventListener('wheel', function (event) {
    if (!ownsWheel(event)) { return; }
    event.preventDefault();
    if (!wheelReady) {
      if (wheelGap < QUIET_MS || Date.now() - pageMovedAt < QUIET_MS) { return; }
      wheelReady = true;
      bucket = 0;
    }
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

  /* muis boven een cel: de naaf toont het jaar van die cel (niet tijdens een stap, en niet
     voor de held zelf: dat jaar staat er al) */
  var preview = null, lastX = -1, lastY = -1;
  var yearOf = function (idx) { return idx >= 0 && cards[idx] ? cards[idx].getAttribute('data-year') || '' : ''; };
  var hubPreview = function (cell) {
    if (cell && (cell.idx < 0 || cell === heroCell() || raf)) { cell = null; }
    if (cell === preview) { return; }
    preview = cell;
    hub.classList.toggle('is-preview', !!cell);
    hubYear.textContent = yearOf(cell ? cell.idx : shownIdx);
  };
  var cellAt = function (x, y) {
    var t = document.elementFromPoint(x, y);
    t = t && t.closest && t.closest('.pub-disc__tile');
    return t && t.__cell && win.contains(t) ? t.__cell : null;
  };
  if (finePointer) {
    win.addEventListener('pointerover', function (event) {
      if (event.pointerType !== 'mouse') { return; }
      lastX = event.clientX; lastY = event.clientY;
      var t = event.target.closest && event.target.closest('.pub-disc__tile');
      hubPreview(t ? t.__cell : null);
      setHover(t ? t.__cell : null);
    });
    win.addEventListener('pointermove', function (event) { lastX = event.clientX; lastY = event.clientY; });
    win.addEventListener('pointerleave', function () { lastX = -1; hubPreview(null); setHover(null); });
  }
  /* de schaal-hover: per cel een sterkte van 0 tot 1, lineair in HOVER_MS (zacht weergegeven) */
  var hoverStep = function (now) {
    var dt = hovLast ? Math.min(64, now - hovLast) : 16, busy = false;
    hovLast = now;
    for (var id in hovAmt) {
      var goal = +id === hovTarget && !tween ? 1 : 0, a = hovAmt[id];
      a = clamp(a + (goal > a ? 1 : -1) * dt / (tween ? HOVER_MS / 2 : HOVER_MS), 0, 1);
      if (goal === 0 && a <= 0) { delete hovAmt[id]; continue; }
      hovAmt[id] = a;
      if (a !== goal) { busy = true; }
    }
    return busy;
  };
  var hoverLoop = function (now) {
    hovRaf = 0;
    if (raf) { return; }
    var busy = hoverStep(now);
    render();
    if (busy) { hovRaf = requestAnimationFrame(hoverLoop); } else { hovLast = 0; }
  };
  var setHover = function (cell) {
    var id = cell && !raf && !reduceMotion ? cell.id : -1;
    if (id === hovTarget) { return; }
    hovTarget = id;
    if (id >= 0 && !(id in hovAmt)) { hovAmt[id] = 0; }
    if (!raf && !hovRaf) { hovLast = 0; hovRaf = requestAnimationFrame(hoverLoop); }
  };
  /* na een stap: wat ligt er nu onder de muis */
  var rehover = function () { var c = lastX >= 0 ? cellAt(lastX, lastY) : null; hubPreview(c); setHover(c); };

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
    resizeTimer = setTimeout(function () { layout(); fitTitle(); }, 150);
  });
  layout();
  fitTitle();
  if (document.fonts && document.fonts.ready) {
    /* gemeten met het reservelettertype klopt niet meer */
    document.fonts.ready.then(function () { titleFits = {}; fitTitle(); });
  }

  window.PubDisc = {
    ownsWheel: ownsWheel,
    /* voor de controle op overlap: de vormen van dit frame (vakcoördinaten) */
    debug: function () {
      var s = stage.getBoundingClientRect(), w = win.getBoundingClientRect();
      return { lens: lens, heroGrow: heroGrow, heroGrowId: heroGrowId, polys: polys, meta: meta, L1: L1, Ls: Ls, Ltot: Ltot, caption: [s.left - w.left, s.top - w.top, s.width, s.height], hub: [cx, cy, (rc - T / 2) * HUB_FILL], out: cells.length ? cells[mod(step, N)].e : 0, step: step, tw: tween ? [tween.from, tween.to] : null, pos: beltPos, bottom: beltPos + (beltE || 0), beltInfo: beltInfo, beltE: beltE, beltNeed: beltNeed, beltYe: beltYe, beltSe: beltSe, beltYb: beltYb, seams: cells.map(function (c) { return [c.id, c.dTop, c.sLo, c.sHi]; }), fellBack: fellBack, geo: { cx: cx, cy: cy, rc: rc, T: T, gap: gap, card: card, pitch: pitch } };
    }
  };
})();
