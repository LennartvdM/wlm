/* De gele draad van nieuw.html: uit het geel van de opening, langs het citaat, achter de Monitor,
   van de omslagenband naar de knop en in de kantlijn omlaag het contactvlak in. De route wordt uit de opmaak gemeten; scrollen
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
      var r = Math.min(b[2] || radius, inLen / 2, outLen / 2);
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
    var Y = box(document.querySelector('.hero'));
    var Q = box(document.querySelector('[data-thread="citaat"]'));
    var F = box(document.querySelector('[data-thread="foto"]'));
    var C = box(document.querySelector('.contact'));
    /* staat er tekst onder de foto (telefoon), dan blijft de draad langs de rand */
    var beside = box(document.querySelector('.about p:last-of-type')).t < F.b;
    var N = box(document.querySelector('.pub-disc__hub'));
    var K = box(document.querySelector('.pub-disc__hero-title'));
    var B = box(document.querySelector('.pub-disc-text .btn'));
    var T = { r: 0 };
    document.querySelectorAll('.pub-disc-text .intro, .pub-disc-text a').forEach(function (el) { T.r = Math.max(T.r, box(el).r); });
    var slides = ['.pub-disc-section', '.about'].map(function (q) { return box(document.querySelector(q)); });
    var key = [W, H, Y.b, Q.l, Q.t, Q.b, F.cx, F.cy, F.w, C.t, beside, N.cy, K.l, K.r, B.t, T.r].map(Math.round).join();
    if (key === lastKey) { return; }
    lastKey = key;
    var width = parseFloat(getComputedStyle(path).strokeWidth);
    var gut = parseFloat(getComputedStyle(document.querySelector('.hero-text')).paddingLeft);
    var left = gut + width / 2;
    var down = W - Math.max(width, gut * .42);              /* langs de rechterrand, achter de naaf en de foto */
    /* van de omslagenband naar de knop "Publicaties" en dan omlaag, in de kantlijn langs "Over Wilma" */
    var margin = Math.max(width, gut * .42), end = C.t + width * 2, tail;
    if (N.w && K.l > margin + width) {
      var gap = K.l - T.r, turn = B.l - margin;                                 /* ruimte tussen de tekst en de grote omslag */
      tail = gap > width * 4 && N.cy < C.t
        ? [[down, N.cy], [T.r + gap / 2, N.cy], [T.r + gap / 2, B.cy], [margin, B.cy, turn], [margin, end]]
        : [[down, B.cy], [margin, B.cy, turn], [margin, end]];
    } else {
      /* telefoon: links is geen ruimte naast het bijschrift, dus langs de rechterrand door */
      tail = beside ? [[down, F.cy], [F.cx, F.cy], [F.cx, end]] : [[down, end]];
    }
    var under = Q.b + Math.max(34, (box(document.querySelector('.monitor-intro')).t - Q.b) * .42);
    var bend = Math.min(150, (under - Q.cy) * .8);
    var lengthOf = function (part) { path.setAttribute('d', part); return path.getTotalLength(); };
    /* uit het geel van de opening omlaag langs het citaat, eronderdoor naar rechts */
    var d = 'M' + left + ' ' + (Y.b - 6);
    var loopEnd = lengthOf(d + route([[left, Y.b - 6], [left, under], [down, under]], bend)) - bend;
    /* achter de foto langs recht het contactvlak in */
    d += route([[left, Y.b - 6], [left, under], [down, under]].concat(tail), bend);
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    path.setAttribute('d', d);
    /* het begin hangt er altijd al: het geel loopt over in de draad */
    start = window.innerHeight * .06;
    total = path.getTotalLength();
    path.style.strokeDasharray = total + ' ' + total;
    table = [];
    var top = 0;
    for (var s = 0; s <= total; s += 24) {
      var y = path.getPointAtLength(s).y;
      /* de lijn langs het citaat maakt zichzelf af zodra je ervoor staat */
      if (s > start && s <= loopEnd) { y = Math.min(y, Q.cy); }
      /* staat een hoofdstuk stil in beeld, dan loopt de lijn er tot de onderrand door */
      slides.forEach(function (S) { if (S.h < window.innerHeight && y > S.cy && y < S.b) { y = S.cy; } });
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
    /* rustig inhalen, maar het laatste stukje niet laten kruipen */
    var move = Math.max(3, Math.abs(gap) * .085);
    shown = still.matches || Math.abs(gap) <= move ? to : shown + (gap > 0 ? move : -move);
    path.style.strokeDashoffset = (total - shown).toFixed(1);
    if (shown !== to) { draw(); }
  };
  window.addEventListener('scroll', draw, { passive: true });
  if (window.ResizeObserver) { new ResizeObserver(measure).observe(main); }
  window.addEventListener('resize', measure);
  window.addEventListener('load', measure);
  measure();
})();

/* Past "Over Wilma" niet op het scherm (telefoon), dan leest men het rustig uit: zolang de tekst
   nog in beeld is, trekt de pagina niet door naar het volgende of terug naar het vorige rustpunt. */
(function () {
  'use strict';
  var text = document.querySelector('.about [data-site-snap]'), next = document.querySelector('.contact [data-site-snap]');
  var header = document.querySelector('.site-header');
  if (!text || !next || !header) { return; }
  window.addEventListener('scroll', function () {
    var r = text.getBoundingClientRect(), top = header.getBoundingClientRect().bottom;
    var reading = r.height > window.innerHeight - top && r.top < top - 12 && r.bottom > window.innerHeight * .55;
    text.toggleAttribute('data-site-snap-free', reading);
    next.toggleAttribute('data-site-snap-free', reading);
  }, { passive: true });
})();
