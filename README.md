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

Naast de tekst van "Mijn werk" staat een lopende band in de vorm van een stadion
(`assets/js/pub-disc.js`). Eén regel: **er overlapt nooit iets**.

- **De baan**: een halve cirkel naar de tekst gekeerd, met twee rechte stukken die rechts het scherm
  uit lopen. In het ronde eind staat de naaf met het jaar. Alleen het stuk rond de naaf is in beeld:
  de rechterrand van het scherm snijdt net door de naaf (70% van zijn straal blijft zichtbaar, het
  jaar past er nog in), de rechte stukken liggen grotendeels buiten beeld. Op een breed scherm staat
  het rad dus rechts tegen de rand, met ruimte tussen de tekst en de kaart. Het rad is zo groot als
  de hoogte van het vak toelaat: de band vult het vak van boven tot onder en draait om het midden
  van de kaart (de kaart met zijn tekst eronder moet passen). De cellen vullen de baan: rechthoeken op de
  rechte stukken, wiggen in de bocht, met een smalle naad. Elke cel is een vorm (`clip-path`) die per
  frame uit de baan wordt berekend; de omslag erin staat altijd rechtop.
- **De held** is de cel op de top van de bocht: in rust precies de kaart, zonder lip of trechter
  ervoor. De band en de naaf staan op dezelfde plek; de kaart is de bocht in geschoven (één naad
  plus een kleine marge van de band af). De grens met de buren loopt radiaal op de eigen naad van de
  opvolger tot de zijkant van de kaart en dan langs die zijkant naar de hoek: de opvolger houdt al
  zijn ruimte tot de kaart, er wijst geen punt de lege bocht in. Tijdens de stap loopt de lijn nog
  recht (dat stuk langs de kaart groeit pas mee als de held helemaal kaart is), en tussen twee
  kaarten blijft het één rechte naad. De rand van de binnenkomende held komt in één beweging op de
  lijn van de kaart aan en schiet er nooit voorbij (geen inzakken en terugveren), vooruit en achteruit. De hele omslag erop, jaar, soort, titel en auteurs eronder. Er blijft een gestippelde lege plek achter.
- **De band loopt met vaste snelheid**, zonder versnellen of uitlopen. Hoe ver een cel uit staat volgt
  alleen uit zijn plek op de band. De vormen buiten de band hebben rechte randen en staan in het
  assenstelsel van de cel zelf (de as is zijn straal), met twee wegen:
  - *naar de held* (de cel nadert de top): eerst een uitgeschoven wig (één stap voor de top is de
    volgende al helemaal uit). Een wig schuift uit tot de **buitenrand**: een ovaal, de cirkel van de
    band (zelfde middelpunt, zelfde hoogte) zo ver in de breedte uitgerekt dat hij door de hoek van de
    kaart van de held gaat (op 1440 px ongeveer 1,9 keer zo breed). Zo loopt de rand van de ronding van
    de band naar de hoek van de held; er steekt nooit iets voorbij. Zijn bovenkant is de eigen naad, recht doorgetrokken; zijn onderkant
    draait om de eigen binnenhoek naar de held toe, zodat hij de ruimte tot aan de held vult. Dan komt
    de binnenrand los als hals en groeit de kaart vanaf die cirkel naar buiten. Die laatste stap is
    één beweging: draaien naar recht, opschuiven naar links en uitgroeien gebeuren tegelijk, lineair
    met de band (geen fase wacht op een andere);
  - *van de held terug* (de top voorbij): één beweging, rechtstreeks van kaart naar cel. De kaart krimpt
    terwijl de hals de band in zakt, zonder omweg langs de uitgeschoven wig.
- **Naden zijn overal even breed** (6 px): in de bocht staan de zijkanten van de cellen evenwijdig aan de
  straal, niet erop.
- **Alles buiten de band is één verdeling.** Tussen elke twee buren ligt één grens: buiten de band
  een radiale lijn (recht op het midden van de jaarcirkel af) naar een gedeeld buitenpunt (op het
  ovaal, of waar de kaart van de held begint); dwars door de band loopt hij schuin van de eigen
  naad naar die lijn. Een cel die nog in de band ligt naast een uitgetrokken buur, wordt langs
  die lijn bijgesneden (net als de opvolger boven de held): zo komt hij er zonder sprong uit. Elke vorm ligt tussen zijn twee grenzen, een halve naad ervan af,
  dus buren sluiten altijd met dezelfde naad op elkaar aan: geen happen, geen maskers, geen wiggen
  van lege ruimte. Een uitgeschoven cel is een wig tot het ovaal; een held is een hals (die naar rato van
  hoe ver hij held is van de band naar de hoeken van de kaart schuift), een trechter
  langs de grenzen en een kaart op de koorde tussen zijn buitenpunten, zo groot als die koorde. Hoe
  meer held, hoe meer zijn buitenpunten naar de hoeken van de kaart gaan; willen twee buren elk iets
  anders, dan wint wie het meest held is, en wie verdwijnt eist steeds minder op (`partition`).
  Twee vormen die allebei buiten de band staan (de opkomende en de vertrekkende held) delen
  ook in de band één naad, en hun kaartranden lopen allebei over dezelfde grens: één rechte
  naad tussen de twee, geen open spie. De vertrekkende held geeft toe (zijn hals wordt iets
  breder); pas als hij bijna weg is gaat de naad uiteen naar ieders eigen plek in de band.
- De volgende opvolger schuift de hele stap lang lineair uit de band, gelijk op met de held die
  opkomt en de held die vertrekt: één beweging, geen fases na elkaar.
- Tijdsvolgorde: omlaag is ouder, omhoog nieuwer; dezelfde stap terug brengt dezelfde publicatie terug.
  Een cel wisselt van publicatie op de terugweg van de band, rechts buiten beeld.
- **Twee banden, één tempo in rust.** Alles wat de top voorbij is (de onderste band) loopt op een
  eigen klok: tijdens een stap legt hij zijn ene cel 5× zo snel af (omlaag meteen, omhoog pas aan het
  eind) en wacht dan. Die snelheid opent een ruim gat in de onderste band (hooguit twee cellen). De
  vertrekkende held schuift dat gat in en krimpt intussen rustig, over de hele stap; hij krijgt alle
  ruimte en wordt nergens ingesnoerd.
- Buiten de band loopt alles op de klok van de bovenste band, zodat buren precies dezelfde naad
  delen; de vertrekkende held krimpt over de hele stap het gat in dat de onderste band opent, en is
  pas terug als de banden weer gelijk staan. Tijdens een stap is de tekst onder de held weg; dan
  blijven alleen de twee knoppen
  vrij. In rust staan de banden
  weer gelijk en zijn de naden overal even breed. Dat er achter de rechterrand een terugweg is, zie je
  niet; de onderste band hoeft daar niet op de bovenste te passen.
- Stappen kan met scrollen boven de band of de held, de knoppen, de pijltjestoetsen, een horizontale
  veeg, of een klik op een cel. Boven de tekst scrolt de pagina gewoon door.
- `window.PubDisc.debug()` geeft de vormen van het huidige frame; daarmee is getoetst dat er op geen
  enkel frame iets overlapt, dat de naden overal 6 px zijn en dat geen vorm verspringt.
- Zonder JavaScript is het een rij omslagen die je zijwaarts scrolt.

## De Monitor-scrollytell

De achtergrond van het stage is schermbreed. Op een breed scherm (vanaf 900px) staan koptekst,
fragment, foto's en "verder lezen" **links, vanaf een vaste marge op de schermrand**
(`--monitor-gutter`), en is het fragment nooit breder dan ruim de helft van het scherm. Alles rechts
ervan is een vrije strook (`--monitor-free`, gezet door `site.js`) waar de lezer veilig verder scrolt;
alleen boven het fragment zelf bladert de wheel door de dia's.

Let op: lijn het fragment niet uit op de gecentreerde `.wrap`. Die schuift op een breed scherm naar
het midden, en dan staat het fragment weer midden in beeld, precies waar de lezer scrolt.
