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
 * Beweging (een lopende band met vaste snelheid, geen veer)
 * - Hoe ver een cel uit staat volgt uit zijn plek op de band. Een cel komt al ruim vóór
 *   de top naar buiten en groeit: als de held uit staat, is de volgende al half uit.
 *   Na de top zakt hij terug. Alleen het doel en de vertrekkende held worden held.
 * - De vormen buiten de band hebben rechte randen en staan in het assenstelsel van de
 *   cel zelf (de as is zijn straal). NAAR de held: eerst schuift de buitenrand langs de
 *   eigen naden naar buiten tot de buitencirkel, de straal waar de kaart van de held
 *   begint (een uitgeschoven wig met een boog als buitenrand: de volgende groeit al), dan komt de
 *   binnenrand los als hals en verbreedt het buitenste deel zich tot trechter en kaart.
 *   VAN de held terug: één beweging, rechtstreeks van kaart naar cel, zonder omweg langs
 *   de uitgeschoven wig.
 * - Waar een cel zijn voorganger nadert, wordt hij afgesneden langs een lijn op precies
 *   één naad afstand: hij volgt de vorm van de held met dezelfde naad als overal.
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
     van ANT tot 1 stap vóór de top schuift een cel uit; één stap voor de top (de
     volgende, terwijl de held uit staat) is hij een hele uitgeschoven wig; in die laatste
     stap naar de top wordt hij de held, in één beweging (MORPH = de hele stap); DEP
     stappen erna is hij weer in de band */
  var ANT = 1.8, MORPH = 1, DEP = 1;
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
  var fellBack = 0;                             /* voor de controle: hoe vaak follow niet kon */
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

  /* ── de vormen buiten de band: één bouwsteen, twee wegen ──
     Alle vormen hebben rechte randen en worden beschreven in het assenstelsel van de cel
     zelf: r langs de as (vanuit het middelpunt van de bocht naar buiten), y dwars erop.
     Binnen de band liggen de zijkanten op de eigen naden; pas buiten de band (voorbij rf)
     mag de vorm zich verbreden. De as draait pas naar recht als de cel los is van de band. */
  var build = function (sMid, o) {
    /* o: { turn, a (binnenrand), sh (schouder), out (buitenrand), hs (halve breedte van de
       kaart), flatIn, flatOut (0 = boog zoals in de band, 1 = recht) } */
    var p0 = at(sMid);
    var theta = Math.atan2(p0.ny, p0.nx);
    var dth = Math.atan2(Math.sin(Math.PI - theta), Math.cos(Math.PI - theta));
    var phi = theta + dth * o.turn;
    var ux = Math.cos(phi), uy = Math.sin(phi), tx = -uy, ty = ux;
    var ox = cx, oy = cy + (card.t + card.h / 2 - cy) * o.turn;
    var P = function (r, y) { return [ox + ux * r + tx * y, oy + uy * r + ty * y]; };
    var halfAng = pitch / rc / 2;
    var w = function (r) { return r * Math.tan(halfAng) - (gap / 2) / Math.cos(halfAng); };
    var rOut = rc + T / 2, rf = rOut + gap, a1 = rOut + gap + pullX;
    /* een hoek op de naad, op straal r (flat 0: op de cirkel, 1: op de rechte rand) */
    var onSeam = function (r, flat) {
      var x = r, y = w(r);
      for (var it = 0; it < 3; it++) { x = r * flat + Math.sqrt(Math.max(0, r * r - y * y)) * (1 - flat); y = w(x); }
      return [x, y];
    };
    /* een dwarsrand op straal r van -half tot +half: boog (flat 0) of recht (flat 1) */
    var cross = function (r, half, flat, n) {
      var out = [];
      for (var q = 1; q < n; q++) {
        var y = -half + 2 * half * q / n;
        out.push([r * flat + Math.sqrt(Math.max(0, r * r - y * y)) * (1 - flat), y]);
      }
      return out;
    };
    var top = [], bot = [], innerHalf, innerR = o.a;
    if (o.a < rf) {
      var ci = onSeam(o.a, o.flatIn), cb = onSeam(Math.min(rf, o.out), o.out < rf ? o.flatOut : 1);
      top.push([ci[0], -ci[1]], [cb[0], -cb[1]]);
      bot.push([ci[0], ci[1]], [cb[0], cb[1]]);
      innerHalf = ci[1];
    } else {
      innerHalf = w(rf) + (neckH / 2 - w(rf)) * smooth((o.a - rf) / Math.max(1, a1 - rf));
      top.push([o.a, -innerHalf]);
      bot.push([o.a, innerHalf]);
    }
    var pts, cardBox = null;
    if (o.out > rf) {
      /* de buitenrand: een boog om het middelpunt (flatOut 0) of recht (flatOut 1); de
         hoeken liggen op die rand */
      var sh = Math.max(o.sh, o.a, rf);
      var xo = o.out * o.flatOut + Math.sqrt(Math.max(0, o.out * o.out - o.hs * o.hs)) * (1 - o.flatOut);
      if (sh < xo - .5) { top.push([sh, -o.hs]); bot.push([sh, o.hs]); }
      top.push([xo, -o.hs]);
      bot.push([xo, o.hs]);
      pts = top.concat(cross(o.out, o.hs, o.flatOut, 6), bot.reverse());
      cardBox = bbox([P(Math.min(sh, xo), -o.hs), P(o.out, -o.hs), P(o.out, o.hs), P(Math.min(sh, xo), o.hs)]);
    } else {
      /* nog helemaal in de band: de buitenrand tussen de naden */
      pts = top.concat(cross(o.out, top[top.length - 1][1] * -1, o.flatOut, 6), bot.reverse());
    }
    pts = pts.concat(cross(innerR, innerHalf, o.a < rf ? o.flatIn : 1, 6).reverse());
    /* een punt op de as van waaruit de hele vorm te zien is (voor follow) */
    var rMid = (o.a + o.out) / 2;
    if (o.out > rf) { rMid = Math.max(rMid, Math.min(rf + 2, (rf + o.out) / 2)); }
    return { pts: pts.map(function (q) { return P(q[0], q[1]); }), cardBox: cardBox, centre: P(rMid, 0) };
  };

  /* De uitgeschoven wig: de cel die al aan het groeien is. Zijn bovenkant is de eigen
     naad, recht doorgetrokken; zijn buitenrand is een boog op de buitencirkel (g = 1: de
     straal waarop de kaart van de held begint), om hetzelfde middelpunt als de band. Zijn
     onderkant draait (gl van 0 naar 1) om de eigen binnenhoek van de naad naar de held
     toe: zo vult hij de ruimte tot aan de held, die hij verder op één naad afstand volgt
     (follow). */
  var fanShape = function (sMid, g, gl) {
    var rOut = rc + T / 2, r2 = rOut + gap + pullX + funnelLen;
    var R = rOut + (r2 - rOut) * g;
    var inner = edge(sMid, -T / 2), arc = edge(sMid, R - rc);
    var p0 = at(sMid), pa = at(sMid - pitch / 2), pts;
    if (gl > 0 && pa.curve) {
      /* de richting van de onderkant: van de eigen naad (gl 0) naar de lijn die vanaf de
         binnenhoek precies één naad langs de bovenhoek van de hals van de held loopt (gl 1) */
      var th = Math.atan2(pa.ny, pa.nx), c0 = inner[0];
      var oy = card.t + card.h / 2, fx = -funnelLen, fy = -(card.h - neckH) / 2, fl = Math.hypot(fx, fy) || 1;
      var gx = cx - (rOut + gap + pullX) - fy / fl * gap, gy = oy - neckH / 2 + fx / fl * gap;
      var aim = Math.atan2(gy - c0[1], gx - c0[0]);
      /* alleen omlaag naar de top toe draaien (de cel staat erboven), nooit de eigen cel in */
      var turnBy = Math.atan2(Math.sin(aim - th), Math.cos(aim - th));
      if (!(pa.ny < 0 && turnBy < 0)) { turnBy = 0; }
      var ph = th + turnBy * gl;
      var ux = Math.cos(ph), uy = Math.sin(ph);
      var mx = c0[0] - cx, my = c0[1] - cy, bq = mx * ux + my * uy;
      var t = -bq + Math.sqrt(Math.max(0, bq * bq - (mx * mx + my * my - R * R)));
      var hx = c0[0] + ux * t, hy = c0[1] + uy * t;
      var a0 = Math.atan2(hy - cy, hx - cx), a1 = Math.atan2(arc[0][1] - cy, arc[0][0] - cx);
      var da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
      var n = Math.max(1, Math.ceil(Math.abs(da) / .06));
      pts = [];
      for (var q = 0; q < n; q++) { pts.push([cx + R * Math.cos(a0 + da * q / n), cy + R * Math.sin(a0 + da * q / n)]); }
      pts = pts.concat(arc, inner.reverse());
    } else {
      pts = arc.concat(inner.reverse());
    }
    return { pts: pts, cardBox: null, E: 0, centre: [p0.x, p0.y] };
  };

  /* Twee vormen mengen (b: aandeel van A). Beide worden langs hun omtrek in even veel
     gelijke stukken verdeeld, in dezelfde draairichting, vanaf het punt dat het dichtst
     bij het ankerpunt ligt; dan punt voor punt gemengd. */
  var blend = function (A, B, b, anchor) {
    var M = 96;
    var prep = function (P) {
      var ar = 0, i, n = P.length;
      for (i = 0; i < n; i++) { var p = P[i], q = P[(i + 1) % n]; ar += p[0] * q[1] - q[0] * p[1]; }
      if (ar < 0) { P = P.slice().reverse(); }
      var i0 = 0, best = Infinity;
      for (i = 0; i < n; i++) { var dd = Math.hypot(P[i][0] - anchor.x, P[i][1] - anchor.y); if (dd < best) { best = dd; i0 = i; } }
      P = P.slice(i0).concat(P.slice(0, i0));
      var cum = [0];
      for (i = 0; i < n; i++) { var u = P[i], v = P[(i + 1) % n]; cum.push(cum[i] + Math.hypot(v[0] - u[0], v[1] - u[1])); }
      var out = [], j = 0, L = cum[n];
      for (i = 0; i < M; i++) {
        var t = L * i / M;
        while (j < n - 1 && cum[j + 1] < t) { j++; }
        var f = (t - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]), u2 = P[j], v2 = P[(j + 1) % n];
        out.push([u2[0] + (v2[0] - u2[0]) * f, u2[1] + (v2[1] - u2[1]) * f]);
      }
      return out;
    };
    var pa = prep(A), pb = prep(B);
    return pa.map(function (p, i) { return [p[0] * b + pb[i][0] * (1 - b), p[1] * b + pb[i][1] * (1 - b)]; });
  };

  /* NAAR de held (de cel nadert de top, d ≤ 0): eerst een uitgeschoven wig (de volgende
     is al aan het groeien), daarna van wig naar held. */
  var entryShape = function (sMid, e, gl, avoid) {
    var halfAng = pitch / rc / 2, rIn = rc - T / 2, rOut = rc + T / 2, a1 = rOut + gap + pullX;
    var r2 = a1 + funnelLen;   /* de buitencirkel: de straal waarop de kaart van de held begint */
    if (e <= GROW) { return fanShape(sMid, smooth(e / GROW), gl || 0); }
    /* Van wig naar held in één beweging, net als het teruggaan: over de hele stap tegelijk
       draait de as naar recht (en schuift de vorm mee naar de hoogte van de kaart), komt de
       binnenrand los als hals, groeit de kaart vanaf de buitencirkel naar buiten en worden
       de bogen recht. Alles op dezelfde maat (E), en die loopt gelijk op met de band:
       geen fase wacht op een andere, en niets versnelt of remt. */
    var x = (e - GROW) / (1 - GROW), E = x;
    var w0 = r2 * Math.sin(halfAng) - (gap / 2) * Math.cos(halfAng);   /* halve breedte van de wig op de buitencirkel */
    var res = build(sMid, {
      turn: E,
      a: rIn + (a1 - rIn) * E,
      sh: r2,
      out: r2 + card.w * E,
      hs: w0 + (card.h / 2 - w0) * E,
      flatIn: E,
      flatOut: E
    });
    res.E = E;
    /* in rust ligt de onderkant van de wig tegen de held (gl); die draait niet eerst terug,
       maar gaat geleidelijk op in de beweging */
    if (gl > 0) {
      var b = gl * (1 - smooth(x / .45));
      if (b > 0) {
        /* de wig zoals hij in rust lag: op één naad van de held die nu vertrekt */
        var fan = fanShape(sMid, 1, gl), fpts = fan.pts;
        if (avoid && avoid.length) { fpts = follow(fpts, fan.centre, avoid) || fpts; }
        res.pts = blend(fpts, res.pts, b, at(sMid - pitch / 2));
      }
    }
    return res;
  };

  /* VAN de held terug de band in (de cel is de top voorbij, d > 0): één beweging,
     rechtstreeks van kaart naar cel. De kaart krimpt terwijl de hals de band in zakt;
     geen omweg langs de uitgeschoven wig. x: 1 = held, 0 = cel in de band. */
  var exitShape = function (sMid, x) {
    var X = x;
    var halfAng = pitch / rc / 2, rIn = rc - T / 2, rOut = rc + T / 2, a1 = rOut + gap + pullX;
    var wOut = rOut * Math.tan(halfAng) - (gap / 2) / Math.cos(halfAng);
    var res = build(sMid, {
      turn: smooth((x - .25) / .75),
      a: rIn + (a1 - rIn) * smooth(x / .5),
      sh: rOut + (a1 + funnelLen - rOut) * X,
      out: rOut + (a1 + funnelLen + card.w - rOut) * X,
      hs: wOut + (card.h / 2 - wOut) * X,
      flatIn: smooth(x / .3),
      flatOut: smooth(X * 5)
    });
    res.E = X;
    return res;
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


  /* Het halfvlak n·p >= h van een vorm (Sutherland-Hodgman): een rechte snede. */
  var halfPlane = function (pts, nx, ny, h) {
    var keep = function (p) { return nx * p[0] + ny * p[1] >= h; };
    var cut = function (p, q) {
      var fp = nx * p[0] + ny * p[1] - h, fq = nx * q[0] + ny * q[1] - h, t = fp / (fp - fq);
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    };
    var res = [];
    for (var j = 0; j < pts.length; j++) {
      var cur = pts[j], prev = pts[(j + pts.length - 1) % pts.length];
      if (keep(cur)) {
        if (!keep(prev)) { res.push(cut(prev, cur)); }
        res.push(cur);
      } else if (keep(prev)) { res.push(cut(prev, cur)); }
    }
    return res;
  };
  var polyArea = function (P) {
    var a2 = 0;
    for (var i = 0; i < P.length; i++) { var p = P[i], q = P[(i + 1) % P.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
    return Math.abs(a2) / 2;
  };

  /* De gedeelde scheidslijn van twee buren A en B: een richting n met A aan de lage kant en
     B aan de hoge. o is hoeveel er langs n samen af moet, inclusief de naad. Elke richting
     scheidt ze; de beste is die met de kleinste o. Maar als twee richtingen ongeveer even
     goed zijn en het stuivertje wisselt, zou de lijn in één frame omklappen. Daarom het
     gewogen gemiddelde van alle richtingen (hoe minder er af moet, hoe zwaarder): de lijn
     draait vloeiend van de ene naar de andere. */
  var SEAM_SOFT = 8;      /* px: hoe ruim de richtingen meetellen */
  var seamLog = [];
  var seamLine = function (A, B) {
    var span = function (ang) {
      var nx = Math.cos(ang), ny = Math.sin(ang), hi = -Infinity, lo = Infinity, i, v;
      for (i = 0; i < A.length; i++) { v = nx * A[i][0] + ny * A[i][1]; if (v > hi) { hi = v; } }
      for (i = 0; i < B.length; i++) { v = nx * B[i][0] + ny * B[i][1]; if (v < lo) { lo = v; } }
      return { ang: ang, nx: nx, ny: ny, hiA: hi, loB: lo, o: hi - lo + gap };
    };
    var all = [], k, min = Infinity;
    for (k = 0; k < 180; k++) { var c = span(k * Math.PI / 90); all.push(c); if (c.o < min) { min = c.o; } }
    if (min <= 0) { return null; }
    var sx = 0, sy = 0;
    all.forEach(function (c) { var w = Math.exp(-(c.o - min) / SEAM_SOFT); sx += w * c.nx; sy += w * c.ny; });
    return span(Math.atan2(sy, sx));
  };

  /* Een vorm volgt wat er al ligt: overal waar hij dichter dan één naad (gap) bij een
     andere vorm zou komen, wijkt zijn rand tot precies die afstand. Gezien vanuit een
     punt binnen de vorm (c): langs elke straal loopt de vorm tot zijn eigen rand, of tot
     waar de straal binnen een naad van een andere vorm komt. Zo is de naad langs de hele
     omtrek van de voorganger even breed, ook om zijn hoeken. Geeft null als dat vanuit
     c niet kan (dan snijdt de aanroeper langs een rechte lijn, clipAway). */
  var follow = function (pts, c, placed) {
    var bb = bbox(pts), near = [], g = gap, i, n = pts.length;
    for (i = 0; i < placed.length; i++) {
      var qb = placed[i].box || (placed[i].box = bbox(placed[i]));
      if (qb.l - g < bb.l + bb.w && qb.l + qb.w + g > bb.l && qb.t - g < bb.t + bb.h && qb.t + qb.h + g > bb.t) { near.push(placed[i]); }
    }
    if (!near.length) { return pts; }
    var cast = function (ang) {
      var dx = Math.cos(ang), dy = Math.sin(ang), tf = Infinity, tq = Infinity, id = 'f', k, j, a, b, t;
      for (k = 0; k < n; k++) {
        a = pts[k]; b = pts[(k + 1) % n];
        var ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) { continue; }
        var wx = a[0] - c[0], wy = a[1] - c[1];
        t = (wx * ey - wy * ex) / den;
        var u = (wx * dy - wy * dx) / den;
        if (t > 0 && u >= -1e-7 && u <= 1 + 1e-7 && t < tf) { tf = t; }
      }
      for (j = 0; j < near.length; j++) {
        var Q = near[j], m = Q.length;
        for (k = 0; k < m; k++) {
          a = Q[k]; b = Q[(k + 1) % m];
          var vx = c[0] - a[0], vy = c[1] - a[1];
          /* de hoek a: een cirkel met straal g */
          var mm = vx * dx + vy * dy, qq = vx * vx + vy * vy - g * g;
          if (qq <= 0) { return { ang: ang, t: 0, id: 'x' }; }
          var disc = mm * mm - qq;
          if (disc >= 0) { t = -mm - Math.sqrt(disc); if (t >= 0 && t < tq) { tq = t; id = 'q' + j + 'v' + k; } }
          /* de rand a-b: twee lijnen op afstand g */
          var sx = b[0] - a[0], sy = b[1] - a[1], L = Math.hypot(sx, sy);
          if (L < 1e-6) { continue; }
          sx /= L; sy /= L;
          var h0 = vy * sx - vx * sy, dn = dy * sx - dx * sy;
          if (Math.abs(h0) <= g) {
            var u0 = vx * sx + vy * sy;
            if (u0 >= 0 && u0 <= L) { return { ang: ang, t: 0, id: 'x' }; }
          } else if (h0 * dn < 0) {
            t = (Math.abs(h0) - g) / Math.abs(dn);
            var u1 = (vx + dx * t) * sx + (vy + dy * t) * sy;
            if (u1 >= 0 && u1 <= L && t < tq) { tq = t; id = 'q' + j + 's' + k; }
          }
        }
      }
      return tq < tf - .01 ? { ang: ang, t: tq, id: id } : { ang: ang, t: tf, id: 'f' };
    };
    /* de richtingen: elk eigen hoekpunt, en ertussen om de paar graden */
    var list = [], acc = Math.atan2(pts[0][1] - c[1], pts[0][0] - c[0]), a00 = acc, sign = 0;
    list.push({ ang: acc, vert: true });
    for (i = 1; i <= n; i++) {
      var p = pts[i % n], an = Math.atan2(p[1] - c[1], p[0] - c[0]);
      var dlt = Math.atan2(Math.sin(an - acc), Math.cos(an - acc));
      if (Math.abs(dlt) > 1e-6) {
        if (sign && dlt * sign < 0) {
          if (Math.abs(dlt) > .03) { return null; }       /* niet vanuit c te overzien */
          dlt = 0;                                         /* een spriet van een paar px: afrondingsruis */
        } else { sign = dlt; }
      }
      var steps = Math.max(1, Math.ceil(Math.abs(dlt) / .035));
      for (var s2 = 1; s2 <= steps; s2++) {
        if (i === n && s2 === steps) { break; }
        list.push({ ang: acc + dlt * s2 / steps, vert: s2 === steps });
      }
      acc += dlt;
    }
    if (Math.abs(Math.abs(acc - a00) - 2 * Math.PI) > .01) { return null; }
    var S = [], cutAny = false;
    for (i = 0; i < list.length; i++) {
      var r = cast(list[i].ang);
      if (!(r.t > 1) || !isFinite(r.t)) { return null; }
      r.vert = list[i].vert;
      if (r.id !== 'f') { cutAny = true; }
      S.push(r);
    }
    if (!cutAny) { return pts; }
    var res = [];
    var put = function (r) { res.push([c[0] + Math.cos(r.ang) * r.t, c[1] + Math.sin(r.ang) * r.t]); };
    var xy = function (r) { return [c[0] + Math.cos(r.ang) * r.t, c[1] + Math.sin(r.ang) * r.t]; };
    /* Het stuk rand tussen twee stralen. Zelfde begrenzing: een rechte rand is klaar, een
       boogje om een hoek van de ander wordt fijner bemonsterd. Andere begrenzing: de
       overgang (de hoek) opzoeken en beide kanten apart afmaken. */
    var bad = function (r) { return !(r.t > 1) || !isFinite(r.t); };
    var round = function (A, B, lvl) {
      if (A.id.indexOf('v') < 0 || lvl > 6) { return true; }
      var pa = xy(A), pb = xy(B);
      if (Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) < 1.5) { return true; }
      var mid = cast((A.ang + B.ang) / 2);
      if (bad(mid)) { return false; }
      if (mid.id !== A.id) { return span(A, mid, 9) && (put(mid), span(mid, B, 9)); }
      return round(A, mid, lvl + 1) && (put(mid), round(mid, B, lvl + 1));
    };
    var span = function (A, B, depth) {
      if (A.id === B.id) { return round(A, B, 0); }
      var lo = A, hi = B, third = null;
      for (var it = 0; it < 14 && Math.abs(hi.ang - lo.ang) * Math.max(lo.t, hi.t) > .04; it++) {
        var mid = cast((lo.ang + hi.ang) / 2);
        if (bad(mid)) { return false; }
        if (mid.id === lo.id) { lo = mid; } else if (mid.id === hi.id) { hi = mid; } else { third = mid; break; }
      }
      if (lo !== A) { if (!round(A, lo, 0)) { return false; } put(lo); }
      if (third) {
        if (depth < 6 && !span(lo, third, depth + 1)) { return false; }
        put(third);
        if (depth < 6 && !span(third, hi, depth + 1)) { return false; }
      }
      if (hi !== B) { put(hi); return round(hi, B, 0); }
      return true;
    };
    for (i = 0; i < S.length; i++) {
      var A = S[i], B = S[i + 1] || { ang: S[0].ang + (acc - a00), t: S[0].t, id: S[0].id };
      if (A.id !== 'f' || A.vert) { put(A); }
      if (!span(A, B, 0)) { return null; }
    }
    return res;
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
  /* de grootste waarde tussen lo en hi waarbij de vorm vrij ligt (lo geldt als vrij) */
  var yieldOn = function (lo, hi, make, obst) {
    for (var it = 0; it < 12; it++) {
      var mid = (lo + hi) / 2;
      if (clearOf(make(mid).pts, obst)) { lo = mid; } else { hi = mid; }
    }
    return lo;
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
  var EXIT_PACE = 1.5;     /* de vertrekkende held is klaar na 1/EXIT_PACE van de stap */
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
    if (d < -1) { return GROW * smooth((d + ANT) / (ANT - 1)); }
    if (d < -MORPH) { return GROW; }
    return GROW + (1 - GROW) * (1 + Math.min(0, d) / MORPH);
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
    var outs = [];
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
        /* rustig krimpen, in tweederde van de stap, maar nooit groter dan zijn plek
           toelaat (bij een lange run staat hij al verder weg) */
        exitX = clamp(1 - Math.max(cell.dTop * EXIT_PACE, d - 1) / DEP, 0, 1);
        e = exitX;
      } else {
        e = GROW * smooth(clamp(1 - d / DEP, 0, 1));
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
      if (e > 0) { outs.push(cell); } else {
        var pts0 = cell.shapeNow.outer.concat(cell.shapeNow.inner);
        place(cell, pts0, null);
        polys.push(pts0);
        meta.push({ id: k, s: mod(cell.s, Ltot), e: 0 });
        setFlags(cell, 0);
      }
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
    outs.forEach(function (c) {
      if (c.exitX >= 0) {
        c.po = exitShape(c.s, c.exitX);
        /* langs de knoppen krimpt de vertrekkende held op zijn eigen weg */
        if (!clearOf(c.po.pts, [capRes])) {
          var x = yieldOn(0, c.exitX, function (v) { return exitShape(c.s, v); }, [capRes]);
          c.exitX = c.e = x;
          c.po = exitShape(c.s, x);
        }
        c.give = 1 - c.exitX;
      } else {
        c.po = entryShape(c.s, c.e, c.swing, null);
        c.give = isFan(c) ? 1 : 1 - (c.e - GROW) / (1 - GROW);
      }
      c.pts = c.po.pts;
      if (!clearOf(c.pts, [capRes])) { c.pts = clipAway(c.pts, capRes); }
    });
    var raw = outs.map(function (c) { return c.pts; });
    seamLog = [];
    for (var ia = 0; ia < outs.length; ia++) {
      for (var ib = ia + 1; ib < outs.length; ib++) {
        if (raw[ia].length < 3 || raw[ib].length < 3 || clearOf(raw[ia], [raw[ib]])) { continue; }
        var A = outs[ia], B = outs[ib];
        var cutL = seamLine(raw[ia], raw[ib]);
        if (!cutL || cutL.o <= 0) { continue; }
        var gA = A.give, gB = B.give, wA = gA + gB > 1e-6 ? gA / (gA + gB) : .5;
        seamLog.push([A.id, B.id, Math.round(cutL.ang * 180 / Math.PI), Math.round(cutL.o), +wA.toFixed(2)]);
        A.pts = halfPlane(A.pts, -cutL.nx, -cutL.ny, -(cutL.hiA - cutL.o * wA));
        B.pts = halfPlane(B.pts, cutL.nx, cutL.ny, cutL.loB + cutL.o * (1 - wA));
      }
    }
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
      meta.push({ id: c.id, s: mod(c.s, Ltot), e: c.e, exit: c.exitX >= 0, hero: c.exitX >= 0 || c.e > GROW, give: c.give, cut: 1 - polyArea(pts) / Math.max(1, polyArea(po.pts)) });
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
      return { polys: polys, meta: meta, L1: L1, Ls: Ls, Ltot: Ltot, caption: [s.left - w.left, s.top - w.top, s.width, s.height], hub: [cx, cy, (rc - T / 2) * HUB_FILL], out: cells.length ? cells[mod(step, N)].e : 0, pos: beltPos, bottom: bottomPos, fellBack: fellBack, seams: seamLog };
    }
  };
})();
