#!/usr/bin/env node
/**
 * Generate publicaties/index.html from publicaties/publicaties.json + publicaties/pdf-meta.json.
 *
 *   node scripts/build-publicaties.mjs
 *
 * The page stays plain HTML (no framework at runtime): a grid of cards with the cover,
 * year, type, title and file facts, newest first. Search and the theme/type filters are
 * progressive enhancement in assets/js/site.js; without JavaScript the full list shows.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(ROOT, 'publicaties', 'publicaties.json'), 'utf8'));
const meta = JSON.parse(readFileSync(join(ROOT, 'publicaties', 'pdf-meta.json'), 'utf8'));

/* zelfde stylesheet-versie als de homepagina, zodat deze pagina nooit een oude laadt */
const cssV = readFileSync(join(ROOT, 'index.html'), 'utf8').match(/style\.css\?v=([\w-]+)/)[1];
// a chapter in a larger book ("page" in publicaties.json): open the PDF there and say so
const atPage = (p) => (p.page ? `#page=${p.page}` : '');
const pageFact = (p, m) => m?.pages && (p.page ? `p.\u00a0${p.page} van\u00a0${m.pages}` : `${m.pages} p.`);
const jsV = readFileSync(join(ROOT, 'index.html'), 'utf8').match(/site\.js\?v=([\w-]+)/)[1];

/* een losse accolade laat de browser stil het volgende blok overslaan: dan liever hier stoppen */
{
  const css = readFileSync(join(ROOT, 'assets', 'css', 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  let depth = 0;
  css.split('\n').forEach((line, i) => {
    for (const c of line) {
      if (c === '{') depth++;
      if (c === '}' && --depth < 0) throw new Error(`style.css:${i + 1}: accolade te veel`);
    }
  });
  if (depth) throw new Error(`style.css: ${depth} accolade(s) niet gesloten`);
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const size = (bytes) => {
  const mb = bytes / 1024 / 1024;
  return mb >= 1 ? `${mb.toLocaleString('nl-NL', { maximumFractionDigits: 1 })}\u00a0MB` : `${Math.max(1, Math.round(bytes / 1024))}\u00a0kB`;
};

const items = [...data.items].sort((a, b) => b.year - a.year || a.title.localeCompare(b.title, 'nl'));
const years = items.map((i) => i.year);
const first = Math.min(...years);
const last = Math.max(...years);

const card = (p) => {
  const m = p.file ? meta[p.file] : null;
  if (p.file && !m) { console.error(`geen metadata voor ${p.file} — draai scripts/make-covers.py`); process.exit(1); }
  if (p.file && !existsSync(join(ROOT, 'publicaties', 'pdf', p.file))) { console.error(`pdf ontbreekt: ${p.file}`); process.exit(1); }
  const href = p.file ? `pdf/${encodeURIComponent(p.file)}${atPage(p)}` : p.url;
  const external = !p.file;
  const cover = m && !m.cover.plain
    ? `<span class="cover"><img src="covers/${encodeURIComponent(p.file.replace(/\.pdf$/i, ''))}.webp" width="${m.cover.w}" height="${m.cover.h}" alt="" loading="lazy" decoding="async"></span>`
    : `<span class="cover cover--set cover--${p.themes[0]}" aria-hidden="true"><span class="cover__type">${esc(p.type)}</span><span class="cover__title">${esc(p.title)}</span><span class="cover__year">${p.year}</span></span>`;
  const facts = [external ? 'Externe link' : 'PDF', pageFact(p, m), m && size(m.bytes)].filter(Boolean).join(' · ');
  return `      <li class="pub" data-year="${p.year}" data-type="${esc(p.type)}" data-themes="${p.themes.join(' ')}">
        <a class="pub__link" href="${esc(href)}"${external ? ' rel="noopener"' : ''}>
          ${cover}
          <span class="pub__body">
            <span class="pub__kicker"><span>${p.year}</span><span aria-hidden="true">·</span><span>${esc(p.type)}</span></span>
            <span class="pub__title">${esc(p.title)}</span>
            ${p.authors ? `<span class="pub__authors">${esc(p.authors)}</span>` : ''}
            <span class="pub__facts"><span class="pub__download" aria-hidden="true">${external ? '↗' : '↓'}</span>${facts}</span>
          </span>
        </a>
      </li>`;
};

const chips = (name, label, options) => `
      <div class="chips" role="group" aria-label="${label}">
        <button type="button" class="chip is-active" data-${name}="" aria-pressed="true">Alle${name === 'theme' ? ' thema’s' : ' soorten'}</button>
${options.map(([v, l]) => `        <button type="button" class="chip" data-${name}="${esc(v)}" aria-pressed="false">${esc(l)}</button>`).join('\n')}
      </div>`;

const html = `<!DOCTYPE html>
<!-- GEGENEREERD door scripts/build-publicaties.mjs uit publicaties/publicaties.json — niet met de hand bewerken. -->
<html lang="nl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Publicaties | Wilma Henderikse</title>
  <meta name="description" content="Publicaties van Wilma Henderikse, ${first}–${last}: monitors, rapporten, artikelen en handreikingen over gender, diversiteit, leeftijd en de combinatie van werk en zorg.">
  <link rel="canonical" href="https://wilmahenderikse.nl/publicaties/">
  <link rel="icon" type="image/svg+xml" href="../assets/img/favicon.svg?v=2">
  <link rel="apple-touch-icon" href="../assets/img/apple-touch-icon.png">
  <link rel="stylesheet" href="../assets/css/style.css?v=${cssV}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="nl_NL">
  <meta property="og:title" content="Publicaties | Wilma Henderikse">
  <meta property="og:description" content="Monitors, rapporten, artikelen en handreikingen over gender, diversiteit, leeftijd en de combinatie van werk en zorg, ${first}–${last}.">
  <meta property="og:url" content="https://wilmahenderikse.nl/publicaties/">
  <meta property="og:image" content="https://wilmahenderikse.nl/assets/img/deelbeeld.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Portret van Wilma Henderikse">
  <meta name="twitter:card" content="summary_large_image">
</head>
<body>

<a class="skip-link" href="#lijst">Naar de lijst</a>
<header class="site-header">
  <div class="wrap">
    <a class="wordmark" href="../">Wilma Henderikse<span class="dot">.</span></a>
    <nav class="site-nav" aria-label="Hoofdmenu">
      <a href="../#werk">Mijn werk</a>
      <a href="./" aria-current="page">Publicaties</a>
      <a href="../#over">Over Wilma</a>
      <a href="../#contact">Contact</a>
    </nav>
  </div>
</header>

<main>

  <div class="page-head">
    <div class="wrap">
      <h1>Publicaties</h1>
      <p class="intro">Monitors, rapporten, artikelen en handreikingen over gender, diversiteit, leeftijd en de combinatie van werk en zorg, ${first}–${last}. Alle documenten zijn als PDF te openen en te downloaden.</p>
    </div>
  </div>

  <div class="pub-toolbar">
    <div class="wrap">
      <label class="search">
        <span class="visually-hidden">Zoeken in publicaties</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" id="pub-filter" placeholder="Zoek op titel, auteur of jaar" autocomplete="off" aria-label="Zoeken in publicaties">
      </label>
${chips('theme', 'Thema', Object.entries(data.themes))}
${chips('type', 'Soort publicatie', data.types.map((t) => [t, t]))}
      <span class="result-count" aria-live="polite"></span>
    </div>
  </div>

  <section class="pub-section">
    <div class="wrap">
      <ul class="pub-list grid" id="lijst" tabindex="-1">
${items.map(card).join('\n')}
      </ul>
    </div>
  </section>

  <div class="wrap no-results">
    <p>Geen publicaties gevonden. Probeer een andere zoekterm of thema.</p>
    <button type="button" class="btn" data-filter-reset>Toon alle publicaties</button>
  </div>

</main>

<footer class="site-footer">
  <div class="wrap">
    <span>© <span id="jaar">${new Date().getFullYear()}</span> Wilma Henderikse</span>
    <span><a href="../">Home</a> · <a href="https://www.researchgate.net/profile/Wilma_Henderikse" rel="noopener">ResearchGate</a></span>
  </div>
</footer>

<script src="../assets/js/site.js?v=${jsV}" defer></script>
<script>document.getElementById('jaar').textContent = new Date().getFullYear();</script>
</body>
</html>
`;
writeFileSync(join(ROOT, 'publicaties', 'index.html'), html);
console.log(`publicaties/index.html: ${items.length} publicaties, ${first}–${last}`);

// ── the publication disc on the homepage: every publication (newest first) as a card in a
//    plain list. assets/js/pub-disc.js packs a round bento wheel of tiles next to the
//    "Mijn werk" text and fills it from this list in order; the publication at nine
//    o'clock is the hero, shown large with its year, type and title.
//    Without JavaScript the list is a plain row of covers you scroll sideways. ──
const discCard = (p) => {
  const m = p.file ? meta[p.file] : null;
  const href = p.file ? `publicaties/pdf/${encodeURIComponent(p.file)}${atPage(p)}` : p.url;
  const visual = m && !m.cover.plain
    ? `<img src="publicaties/covers/${encodeURIComponent(p.file.replace(/\.pdf$/i, ''))}.webp" width="${m.cover.w}" height="${m.cover.h}" alt="" loading="lazy" decoding="async">`
    : `<span class="cover cover--set cover--${p.themes[0]}" aria-hidden="true"><span class="cover__type">${esc(p.type)}</span><span class="cover__title">${esc(p.title)}</span><span class="cover__year">${p.year}</span></span>`;
  // year, type, authors and file facts ride along for the hero card of the disc
  const facts = [p.file ? 'PDF' : 'Externe link', pageFact(p, m), m && size(m.bytes)].filter(Boolean).join(' · ');
  const data = ` data-year="${p.year}" data-type="${esc(p.type)}" data-facts="${esc(facts)}"${p.authors ? ` data-authors="${esc(p.authors)}"` : ''}`;
  return `        <li><a href="${esc(href)}"${p.file ? '' : ' rel="noopener"'}${data}>${visual}<span class="card-title">${esc(p.title)}</span></a></li>`;
};
const disc = `    <!-- pubdisc:start — GEGENEREERD door scripts/build-publicaties.mjs -->
      <ul class="pub-disc__pool" aria-label="Publicaties">
${items.map(discCard).join('\n')}
      </ul>
    <!-- pubdisc:end -->`;
const homePath = join(ROOT, 'index.html');
const home = readFileSync(homePath, 'utf8');
const re = /    <!-- pubdisc:start[\s\S]*?<!-- pubdisc:end -->/;
if (!re.test(home)) { console.error('pubdisc markers not found in index.html'); process.exit(1); }
writeFileSync(homePath, home.replace(re, disc));
console.log(`index.html: publicatieschijf met ${items.length} publicaties`);

/* de publicatiepagina in het nieuwe ontwerp: zelfde lijst en filters, andere aankleding */
if (existsSync(join(ROOT, 'nieuw.html'))) {
  const nieuw = readFileSync(join(ROOT, 'nieuw.html'), 'utf8');
  const version = (file) => nieuw.match(new RegExp(`${file.replace('.', '\\.')}\\?v=([\\w-]+)`))[1];
  const swap = (text, from, to) => {
    if (!text.includes(from)) { console.error(`publicaties/nieuw.html: niet gevonden: ${from}`); process.exit(1); }
    return text.replaceAll(from, () => to);
  };
  let page = html;
  page = swap(page, '  <link rel="canonical"', '  <meta name="robots" content="noindex">\n  <link rel="canonical"');
  page = swap(page, `style.css?v=${cssV}">`, `style.css?v=${cssV}">\n  <link rel="stylesheet" href="../assets/css/nieuw.css?v=${version('nieuw.css')}">`);
  page = swap(page, '<body>', '<body class="nieuw nieuw-pubs is-top">');
  page = swap(page, 'href="../"', 'href="../nieuw.html"');
  page = swap(page, 'href="../#', 'href="../nieuw.html#');
  page = swap(page, 'href="./"', 'href="nieuw.html"');
  page = page.replace(/\n      <p class="intro">[^\n]*/, '');
  page = swap(page, '  <section class="pub-section">', `  <section class="pub-section" data-years>
    <div class="year-lane" aria-hidden="true"><i class="year-lane__thread"></i><span class="year-lane__hub"><b>${last}</b></span></div>`);
  page = swap(page, '<script>document', `<script src="../assets/js/nieuw.js?v=${version('nieuw.js')}" defer></script>\n<script>document`);
  writeFileSync(join(ROOT, 'publicaties', 'nieuw.html'), page);
  console.log('publicaties/nieuw.html: bijgewerkt');
}

/* het nieuwe ontwerp (nieuw.html) krijgt dezelfde schijf en dezelfde versies */
const newPath = join(ROOT, 'nieuw.html');
if (existsSync(newPath)) {
  const discV = home.match(/pub-disc\.js\?v=([\w-]+)/)[1];
  writeFileSync(newPath, readFileSync(newPath, 'utf8').replace(re, () => disc)
    .replace(/style\.css\?v=[\w-]+/, `style.css?v=${cssV}`)
    .replace(/site\.js\?v=[\w-]+/, `site.js?v=${jsV}`)
    .replace(/pub-disc\.js\?v=[\w-]+/, `pub-disc.js?v=${discV}`));
  const lostPath = join(ROOT, '404-nieuw.html');
  writeFileSync(lostPath, readFileSync(lostPath, 'utf8').replace(/style\.css\?v=[\w-]+/, `style.css?v=${cssV}`)
    .replace(/nieuw\.css\?v=[\w-]+/, readFileSync(newPath, 'utf8').match(/nieuw\.css\?v=[\w-]+/)[0]));
  console.log('nieuw.html en 404-nieuw.html: bijgewerkt');
}

/* de 404-pagina staat los, maar gebruikt dezelfde stylesheet-versie */
const nfPath = join(ROOT, '404.html');
writeFileSync(nfPath, readFileSync(nfPath, 'utf8').replace(/style\.css\?v=[\w-]+/, `style.css?v=${cssV}`));
