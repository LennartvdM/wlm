# wilmahenderikse.nl

Persoonlijke website van Wilma Henderikse — maatschappelijk ondernemer, onderzoeker, auteur.

Volledig statische site, geen framework en geen build voor de pagina's zelf. De homepage is
een scrolly in hoofdstukken (`assets/js/site.js`), met daarin, inline en op volle breedte,
een levend fragment van de *Monitor Talent naar de Top 2025*.

## Structuur

```
index.html                   Homepage: hero, Monitor-fragment, mijn werk + publicatieschijf,
                             citaat, over Wilma, contact
publicaties/index.html       GEGENEREERD uit publicaties/publicaties.json (zie hieronder)
publicaties/publicaties.json De publicatielijst: titel (letterlijk, zoals op de oude site),
                             jaar, soort, thema's, auteurs, bestand
publicaties/pdf/             De publicaties als pdf, met leesbare bestandsnamen
publicaties/covers/          GEGENEREERD: de voorkant van elke pdf als webp
publicaties/pdf-meta.json    GEGENEREERD: paginatelling en bestandsgrootte per pdf
monitor-sample/              GESYNCHRONISEERD: snapshot van de Monitor-deck (zie VERSION)
assets/css/style.css         Eén stylesheet; tokens bovenaan, het Monitor-blok apart
assets/js/site.js            Scrolly, e-mail-onthulling, publicatiefilter
assets/js/pub-disc.js        Publicatieschijf: rad van omslagen dat draait als je erboven scrolt
assets/fonts/                Montserrat (woff2, gesubset, zelf gehost)
assets/img/                  Portret, lepelaars, favicon
scripts/                     De drie generatoren (hieronder)
_reference/                  Screenshots van de oorspronkelijke WordPress-site
```

## Uitgangspunten

- **De teksten zijn van Wilma zelf.** Rollen, de zin over haar werk, de bio, het citaat en de
  publicatietitels staan letterlijk zoals op de oorspronkelijke site. De enige toegevoegde
  tekst zijn labels ("Mijn werk", "Contact") en de inleiding op de publicatiepagina.
- **Palet en opzet van de oorspronkelijke site.** Warm geel (hero, contact), diep groen (over
  Wilma), warm papier; portret tegen de rand; gecentreerd citaat. Montserrat, zelf gehost.
  Geen decoratie die niets doet: geen cirkels, geen scheve foto's; één typografische schaal.
- **Geen externe requests.** Lettertype zelf gehost, geen Google Fonts, geen analytics.
- **E-mailadres niet in de DOM**: pas na een klik samengesteld uit tekencodes.
- **Zonder JavaScript blijft alles bruikbaar**: de publicatielijst staat er compleet, het
  filter en de e-mailknop zijn extra's.

## Lokaal bekijken

```
python3 -m http.server 8000
```

## Publicatie toevoegen

1. Zet de pdf in `publicaties/pdf/` (korte, leesbare bestandsnaam, geen rare tekens).
2. Voeg een regel toe aan `publicaties/publicaties.json` (de velden staan bovenin uitgelegd).
3. `python3 scripts/make-covers.py` — rendert de voorkant en legt paginatelling en grootte
   vast (vereist poppler en Pillow). Heeft de pdf geen echte kaft, dan tekent de pagina zelf een
   typografische cover.
4. `node scripts/build-publicaties.mjs` — schrijft `publicaties/index.html` en de lijst voor de
   publicatieschijf op de homepage (tussen de `pubdisc`-markers in `index.html`).
5. Commit pdf, json, cover, meta en de gegenereerde pagina.

## De Monitor bijwerken

De deck wordt gebouwd in de repo van monitortalent.nl (`Vragenlijst-Executive-Search`,
`factsheet-deck/`). Bij een nieuwe versie:

```
node scripts/sync-monitor.mjs --from ../Vragenlijst-Executive-Search          # versie uit deck.json
node scripts/sync-monitor.mjs --from ../Vragenlijst-Executive-Search --rev c272
```

Dit kopieert de snapshot naar `monitor-sample/` en haalt uit de deck-bron het figuurscript en
de stijlen van de Inleiding (`monitor-sample/p02.js`, `p02.css`): de trap, de drie niveaus en
de vrouwtjes die van overal het scherm op springen. `site.js` knipt `#p02` en `#p05` uit de
snapshot en draait er zijn eigen pager over; het figuurscript draait op de homepage zelf, zodat
de vrouwtjes niet door het stage worden afgeknipt. Bewerk `monitor-sample/` niet met de hand.

## De publicatieschijf

Naast de tekst van "Mijn werk" staat een lopende band van omslagen (`assets/js/pub-disc.js`).
Eén regel: **er overlapt nooit iets**.

- **De naaf** (de binnencirkel) toont het jaar. Daaromheen loopt **de band**: rechtopstaande
  omslagkaarten in drie maten die als gondels een cirkel volgen. Hun afstand is zo gekozen dat hun
  omschreven cirkels elkaar niet raken, dus ze kunnen elkaar nergens op de cirkel raken. Rechts van de
  naaf loopt de band het scherm uit.
- **De held** is de kaart op negen uur. Die schuift de band uit de lege ruimte ernaast in en groeit dan
  pas uit tot de hele omslag, met jaar, soort, titel en auteurs eronder. Het is de kaart zelf, geen kopie.
- **Een stap gaat strikt na elkaar**: de held trekt in, de band loopt door, de volgende kaart schuift
  uit. De band loopt nooit terwijl er een kaart uit staat.
- De band loopt in tijdsvolgorde: omlaag is ouder, omhoog nieuwer; dezelfde stap terug brengt dezelfde
  publicatie terug. Een kaart wisselt van publicatie op drie uur, rechts buiten beeld.
- Stappen kan met scrollen boven de band of de held, de knoppen onder de held, de pijltjestoetsen, een
  horizontale veeg, of een klik op een kaart. Boven de tekst scrolt de pagina gewoon door.
- De generator geeft elke publicatie `data-year`, `data-type`, `data-authors` en `data-facts` mee.
- Zonder JavaScript is het een rij omslagen die je zijwaarts scrolt.

## De Monitor-scrollytell

De achtergrond van het stage is schermbreed. Op een breed scherm (vanaf 900px) staan koptekst,
fragment, foto's en "verder lezen" **links, vanaf een vaste marge op de schermrand**
(`--monitor-gutter`), en is het fragment nooit breder dan ruim de helft van het scherm. Alles rechts
ervan is een vrije strook (`--monitor-free`, gezet door `site.js`) waar de lezer veilig verder scrolt;
alleen boven het fragment zelf bladert de wheel door de dia's.

Let op: lijn het fragment niet uit op de gecentreerde `.wrap`. Die schuift op een breed scherm naar
het midden, en dan staat het fragment weer midden in beeld, precies waar de lezer scrolt.
