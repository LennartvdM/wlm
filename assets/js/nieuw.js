/* De gele draad van nieuw.html: van het portret, om het citaat, achter de Monitor en de naaf
   langs, om de foto heen, het contactvlak in. De route wordt uit de opmaak gemeten; scrollen
   tekent hem. Zonder JavaScript is er geen draad en mist er niets. */
(function () {
  'use strict';
  /* publicatiepagina: de naaf langs de rand toont het jaar waar je bent, de draad loopt tot daar */
  var years = document.querySelector('[data-years]');
  if (!years) { return; }
  var items = Array.prototype.slice.call(years.querySelectorAll('.pub'));
  var hub = years.querySelector('.year-lane__hub'), label = hub.querySelector('b'), thread = years.querySelector('.year-lane__thread');
  var head = document.querySelector('.page-head'), busy = 0, idle = 0;
  var update = function () {
    busy = 0;
    document.body.classList.toggle('is-top', window.scrollY < 24);
    var h = hub.getBoundingClientRect(), y = h.top + h.height / 2, year = '';
    var left = document.documentElement.scrollHeight - window.innerHeight - window.scrollY, rowTop = null, lastYear = '';
    items.forEach(function (li) {
      if (li.hidden) { return; }
      var t = li.getBoundingClientRect().top;
      lastYear = li.getAttribute('data-year');
      /* het eerste jaar van de rij waar de naaf naast staat */
      if (rowTop === null || (t <= y && t - rowTop > 4)) { rowTop = t; year = lastYear; }
    });
    if (left < 40) { year = lastYear; }
    if (year && label.textContent !== year) { label.textContent = year; }
    /* van het geel bovenaan tot de naaf; op het eind door tot in het geel onderaan */
    var box = years.getBoundingClientRect(), from = head.getBoundingClientRect().bottom - box.top;
    var to = y - box.top;
    if (left < 240) { to += (box.height - to) * (1 - Math.max(0, left) / 240); }
    thread.style.top = from + 'px';
    thread.style.height = Math.max(0, to - from) + 'px';
  };
  var ask = function () { if (!busy) { busy = requestAnimationFrame(update); } };
  window.addEventListener('scroll', function () {
    ask();
    years.classList.add('is-moving');
    clearTimeout(idle);
    idle = setTimeout(function () { years.classList.remove('is-moving'); }, 900);
  }, { passive: true });
  window.addEventListener('resize', ask);
  if (window.ResizeObserver) { new ResizeObserver(ask).observe(years); }
  update();
})();

(function () {
  'use strict';
  var svg = document.querySelector('[data-thread-svg]');
  if (!svg) { return; }
  var main = svg.parentElement, path = svg.querySelector('path');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var total = 0, table = [], shown = 0, start = 0, raf = 0, lastKey = '';

  var box = function (el) {
    var r = el.getBoundingClientRect(), m = main.getBoundingClientRect();
    return { l: r.left - m.left, t: r.top - m.top, w: r.width, h: r.height, r: r.right - m.left, b: r.bottom - m.top, cx: r.left - m.left + r.width / 2, cy: r.top - m.top + r.height / 2 };
  };
  /* rechte stukken met ronde hoeken */
  var route = function (pts, radius) {
    var d = '';
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], c = pts[i + 1];
      if (!c) { d += 'L' + b[0] + ' ' + b[1]; break; }
      var inLen = Math.hypot(b[0] - a[0], b[1] - a[1]), outLen = Math.hypot(c[0] - b[0], c[1] - b[1]);
      var r = Math.min(radius, inLen / 2, outLen / 2);
      if (r < 1) { continue; }
      var p = [b[0] + (a[0] - b[0]) / inLen * r, b[1] + (a[1] - b[1]) / inLen * r];
      var q = [b[0] + (c[0] - b[0]) / outLen * r, b[1] + (c[1] - b[1]) / outLen * r];
      var side = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0 ? 1 : 0;
      d += 'L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + 'A' + r + ' ' + r + ' 0 0 ' + side + ' ' + q[0].toFixed(1) + ' ' + q[1].toFixed(1);
    }
    return d;
  };

  var measure = function () {
    var W = main.clientWidth, H = main.offsetHeight;
    var P = box(document.querySelector('[data-thread="portret"]'));
    var Q = box(document.querySelector('[data-thread="citaat"]'));
    var F = box(document.querySelector('[data-thread="foto"]'));
    var C = box(document.querySelector('.contact'));
    var hub = document.querySelector('.pub-disc__hub');
    var D = hub ? box(hub) : F;
    var key = [W, H, P.cx, P.b, Q.t, Q.b, D.cx, F.cx, F.cy, F.w, C.t].map(Math.round).join();
    if (key === lastKey) { return; }
    lastKey = key;
    var width = parseFloat(getComputedStyle(path).strokeWidth);
    var gut = parseFloat(getComputedStyle(document.querySelector('.hero-text')).paddingLeft);
    var ring = P.w / 2 + width * 1.6, fr = F.w / 2 + width * 1.9;
    var left = Math.max(width, Math.min(gut, Q.l - width * 3));
    var down = F.cx + fr;                                   /* de rechterkant van de fotoring */
    var above = P.cy + ring, under = Q.b + Math.max(34, (box(document.querySelector('.monitor-intro')).t - Q.b) * .42);
    var bend = Math.min(150, (under - above) / 2);
    /* halve ring om het portret, dan linksaf */
    var d = 'M' + (P.cx + ring) + ' ' + P.cy + 'A' + ring + ' ' + ring + ' 0 0 1 ' + P.cx + ' ' + above;
    var lengthOf = function (part) { path.setAttribute('d', part); return path.getTotalLength(); };
    var loopEnd = lengthOf(d + route([[P.cx, above], [left, above], [left, under], [down, under]], bend)) - bend;
    d += route([[P.cx, above], [left, above], [left, under], [down, under], [down, F.cy]], bend);
    var ringStart = lengthOf(d);
    /* om de foto en naar het midden van het contactvlak */
    d += 'A' + fr + ' ' + fr + ' 0 1 1 ' + F.cx + ' ' + (F.cy - fr) + 'A' + fr + ' ' + fr + ' 0 0 1 ' + (F.cx + fr) + ' ' + F.cy;
    d += 'A' + fr + ' ' + fr + ' 0 0 1 ' + F.cx + ' ' + (F.cy + fr);
    var ringEnd = lengthOf(d);
    d += route([[F.cx, F.cy + fr], [W / 2, F.cy + fr], [W / 2, C.t + width * 2]], bend);
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    path.setAttribute('d', d);
    /* het begin van de ring staat er altijd: het geel komt onder het portret vandaan */
    start = ring * Math.PI * .47;
    total = path.getTotalLength();
    path.style.strokeDasharray = total + ' ' + total;
    table = [];
    var top = 0;
    for (var s = 0; s <= total; s += 24) {
      var y = path.getPointAtLength(s).y;
      /* de lus om het citaat en de ring om de foto maken zichzelf af zodra je ervoor staat */
      if (s > start && s <= loopEnd) { y = Math.min(y, Q.cy); }
      if (s > ringStart && s <= ringEnd) { y = F.cy; }
      top = Math.max(top, y);
      table.push(top);
    }
    shown = Math.min(shown, total);
    draw();
  };
  var wanted = function () {
    if (still.matches) { return total; }
    var line = window.scrollY + window.innerHeight * .74;
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4) { return total; }
    var a = 0, b = table.length;
    while (a < b) { var m = (a + b) >> 1; if (table[m] <= line) { a = m + 1; } else { b = m; } }
    return Math.min(total, Math.max(start, a * 24));
  };
  var draw = function () {
    if (!raf) { raf = requestAnimationFrame(step); }
  };
  var step = function () {
    raf = 0;
    var to = wanted(), gap = to - shown;
    shown = still.matches || Math.abs(gap) < 1 ? to : shown + gap * .085;
    path.style.strokeDashoffset = (total - shown).toFixed(1);
    if (shown !== to) { draw(); }
  };
  window.addEventListener('scroll', draw, { passive: true });
  if (window.ResizeObserver) { new ResizeObserver(measure).observe(main); }
  window.addEventListener('resize', measure);
  window.addEventListener('load', measure);
  measure();
})();
