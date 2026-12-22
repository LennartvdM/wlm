# wilmahenderikse.nl

Persoonlijke website van Wilma Henderikse — maatschappelijk ondernemer, onderzoeker, auteur.

Volledig statische site, geen framework en geen build voor de pagina's zelf. De homepage is
een scrolly in hoofdstukken (`assets/js/site.js`), met daarin, inline en op volle breedte,
een levend fragment van de *Monitor Talent naar de Top 2025*.

## Structuur

```
index.html                   Homepage: hero, Monitor-fragment, mijn werk + publicatieschijf,
                             citaat, over Wilma, contact
404.html                     Voor elk adres dat niet bestaat; paden vanaf de root
robots.txt, sitemap.xml      Voor zoekmachines; een nieuwe pagina hoort in de sitemap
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
assets/img/                  Portret, lepelaars, favicon, deelbeeld (1200x630, voor linkvoorbeelden)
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

Stylesheet of `site.js` aangepast? Hoog `?v=` op in `index.html` en draai stap 4: de generator neemt die
versie over in `publicaties/index.html` en `404.html`, en stopt als er een accolade te veel of te weinig staat
(de browser slaat dan stil een heel blok over).

Titels tot ongeveer 100 tekens passen op de voorpagina onder de omslag; langere worden daar afgekapt.

Is een stuk een hoofdstuk uit een groter boek, zet dan `"page": 135` (de bladzijde in de PDF) bij de
publicatie: de link opent daar en de lijst noemt de bladzijde.

De filters op de publicatiepagina staan in het adres en zijn dus door te sturen, bijvoorbeeld
`/publicaties/?thema=top&soort=rapport` of `/publicaties/?q=bedrijvenmonitor`.

Printen kan ook: de lijst komt compact op papier, en een gefilterde lijst print gefilterd.

## Portret vervangen

Het portret staat er in twee maten (640 en 1000 px breed), elk als `.avif` en `.webp`, plus
`wilma-portret.jpg` als origineel. Vervang ze samen, anders ziet de ene browser het oude beeld.

## Schermgrenzen

Het Monitorfragment kent drie standen: naast elkaar op desktop (vanaf 821 px), gestapeld op telefoon en
tablet, en naast elkaar op een telefoon op zijn kant. De grenzen staan in `style.css` én `site.js`
(`lowLandscape`); wijzig ze samen.

Reken voor hoogtes met `100svh` (in `site.js`: `stableHeight()`), niet met `window.innerHeight`: dat
verandert op een telefoon zodra de adresbalk schuift.

## Toetsenbord

De voorpagina scrollt per hoofdstuk. Een nieuwe link of knop hoort daarom binnen een blok met
`data-site-snap` te staan: met Tab gaat de pagina naar dat blok, zodat de link in beeld is.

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
  plus een kleine marge van de band af). De opvolger is een wig die tot de **buitenrand** Γ' reikt:
  de rechte lijn een naad naast de kaart, en boven en onder de hoek van de kaart een kwart ellips
  die recht uit die lijn komt en vlak op de hoogte van de band uitkomt (Γ' heeft geen knik). De
  onderkant van de opvolger is de straal door het midden van de naaf die precies door de bovenhoek
  van de kaart gaat (een halve naad opzij): held en opvolger delen één as. Daarom staan de naden
  vlak bij de top niet op gelijke afstand: de plek van de held loopt van hoek tot hoek, de twee
  buren zijn wat smaller, vanaf tweeënhalve cel is alles weer gewoon (`bendU`, per stuk lineair).
  Er blijft een gestippelde lege plek achter.
- **Elke grens tussen twee buren is één rechte lijn door het midden van de naaf** (de naad), in de
  band en daarbuiten, en ieder houdt er een halve naad van af. Er zijn geen grenzen met een knik
  meer: geen bochten in een rand, geen hap uit een kaart, geen deuk. De vormen zijn bol en hebben
  alleen rechte randen, plus de ronding van de band en van Γ'.
- **Een stap** (de band loopt met vaste snelheid, de vormen volgen alleen uit de plek op de band;
  terug is precies dezelfde film achterstevoren). De nieuwe held (van boven) en de oude (naar
  onder) delen de hele stap één grens: een straal door het midden van de naaf die als een
  ruitenwisser met vaste snelheid van de bovenhoek naar de onderhoek van de kaart veegt. Alles van
  de kaart boven die straal is van de nieuwe, alles eronder van de oude, vanaf het eerste frame;
  er is geen moment waarop de een op de ander wacht.
  - De nieuwe held ligt tussen de veeg-straal en de naad met de cel erboven. Zijn hals schuift van
    de binnenrand van de band naar de rand van de kaart (en wordt recht), zijn buitenrand is een
    afgeronde rechthoek die lineair van Γ' naar de kaart gaat (linkerrand, bovenrand en ronde hoek
    tegelijk). Zijn linkerrand ligt nooit rechts van waar de straal de bovenrand van de kaart
    snijdt, dus tussen de twee helden valt geen gat.
  - De vertrekkende held (de band onder in) is geen gespiegelde intrede en wordt onderweg niet
    gemaskeerd: hij zakt als één hele omslag, een rechthoek met de verhouding van de kaart, nergens
    geknipt en nergens bijgesneden, en hij blijft groot. De veeg-straal duwt hem voor zich uit
    langs een vast pad: eerst op volle grootte omlaag (`EXIT_SLIDE`, de helft van zijn hoogte) en
    opzij (`DX`), tot zijn rechterkant tegen de onderste band aan ligt; dan krimpt hij naar 80%
    (`PARK`) tot direct onder de nieuwe held, een naad naast de kaart, met zijn rechterkant steeds
    tegen de band: het krimpen is rechts verankerd, de band schuift precies mee. Hij
    ligt steeds zo ver op dat pad dat hij net onder de straal blijft; dat volgt de straal, niet de
    klok van de stap, dus het klopt ook bij een run van meer stappen (een veeg op een trackpad).
  - Hij heeft voorrang op de band en houdt zijn vaart: na de stap glijdt hij op zijn eigen klok
    (`SETTLE_MS`, los van de stap) zonder te stoppen door, vooruit en schuin naar de naaf, zijn
    cel in (eerst snel, dan uitlopend). Die cel is breed (1 + `beltE` plekken, zie hieronder), dus
    hij blijft groot. Ook daar blijft zijn rechterkant tegen de band; hij krimpt naar rechts toe,
    zijn voorkant gaat nooit terug. Waar hij de rij voor hem raakt of te dicht bij de
    naaf komt, sluit de vorm van zijn cel zich daar al om hem heen; vanaf `QA` helemaal
    (binnenrand en buitenrand). Hij mag al die tijd buiten de band en onder de rand van het element
    uitsteken. Omhoog is dezelfde film achterstevoren (`exitShape`). Komt er een stap bij terwijl
    hij nog onderweg is, dan maakt hij dat gewoon af (`leaving`, `q`).
  - De tekst onder de held komt pas terug als de vertrekkende held helemaal uit die kolom is (`colOut`).
  - Waar de straal een rand van de kaart onder een kleine hoek snijdt (het begin en eind van de
    veeg), krijgt de hoek een ronding die aan beide randen raakt, zodat een rechte rand nooit
    zichtbaar knikt.
- **Naden zijn overal even breed** (6 px): in de bocht staan de zijkanten van de cellen evenwijdig aan de
  straal, niet erop. Een cel die nog in de band ligt naast een uitgetrokken buur, wordt langs hun naad
  bijgesneden (`partition`).
- De volgende opvolger schuift de hele stap lang lineair uit de band, gelijk op met de held die
  opkomt en de held die vertrekt: één beweging, geen fases na elkaar.
- Tijdsvolgorde: omlaag is ouder, omhoog nieuwer; dezelfde stap terug brengt dezelfde publicatie terug.
  Een cel wisselt van publicatie op de terugweg van de band, rechts buiten beeld.
- **De onderste band is een starre ketting die geduwd wordt.** Alles wat de top voorbij is staat
  los van de bovenste band en heeft geen eigen motor: de cellen staan 1 + `beltE` plekken uit elkaar
  (ruimer dan boven, dus de oude helden blijven groot). Bij een stap staat de ketting stil tot de
  omslag van de oude held hem raakt; dan duwt die omslag de hele ketting in één keer 1 + `beltE`
  plekken vooruit (bij 1440 breed: 297 px, tegen 155 px voor de bovenste band), en de ketting
  ligt al die tijd tegen hem aan (`lowSeam`, `rigid`). `beltNeed` is hoe ver de omslag onderweg
  reikt; `beltE` is precies wat hij aan het eind van de stap vraagt (`beltLead`, hooguit `E_MAX`). Geen naad van de onderste band gaat
  ooit terug, en een wig die in een run de top passeert reikt nooit voorbij de naad van de ketting.
  Pas achter de rechterrand, aan het eind van het rechte stuk (`beltSe`), loopt de ketting weer in
  op de bovenste band, waar je het niet ziet. Wordt een wig midden in een run alsnog het doel, dan
  loopt zijn film in een paar frames terug in plaats van te verspringen (`HOLD_MS`).
- Buiten de band loopt alles op de klok van de bovenste band, zodat buren precies dezelfde naad
  delen. Tijdens een stap is de tekst onder de held weg; dan
  blijven alleen de twee knoppen vrij, en het hele vak pas weer als de vertrekkende held terug in de
  bocht is (vlak voor de tekst verschijnt). In rust zijn de naden overal even breed. Dat er achter
  de rechterrand een terugweg is, zie je niet; de onderste band hoeft daar niet op de bovenste te
  passen.
- **Dimmen.** Alleen de held staat op volle sterkte; de andere omslagen staan op 75% (ze zakken
  weg in het papier), zodat er minder om de aandacht vecht. Hoe ver een cel held is, volgt uit zijn
  vorm: een held die komt of gaat, licht op of dimt gelijk met zijn groei. De cel onder de muis komt
  helemaal terug.
- **Hover.** Het hele rad onder de muis: de band komt een tikje los van het papier (schaduw) en de
  naaf zwelt iets op; de hint naast de tekst wordt groen. De cel onder de muis **groeit**, en de
  keten maakt plaats: rond die cel schuiven de naden uit elkaar (een vergrootglas op de band),
  de buren worden smaller, verder weg verandert niets. Elke naad blijft één naad tussen twee
  buren, dus er overlapt niets en de naden blijven 6 px. De cel wordt ook dikker, naar de naaf
  en naar buiten, langs zijn eigen naden. De naaf toont dan het jaar van die cel. De held groeit
  om zijn hoek rechtsonder (naar links en naar boven: rechts ligt Γ', onder de tekst), met een
  diepere schaduw, en zijn titel eronder licht op. Aan en uit in 180 ms; tijdens een stap gaat
  het vergrootglas in de eerste 30% uit. Alleen de vorm zelf vangt de muis, niet het vak eromheen.
- Stappen kan met scrollen boven de band of de held, de knoppen, de pijltjestoetsen, een horizontale
  veeg, of een klik op een cel. Boven de tekst scrolt de pagina gewoon door.
- `window.PubDisc.debug()` geeft de vormen van het huidige frame; daarmee is getoetst dat er op geen
  enkel frame iets overlapt, dat de naden overal 6 px zijn en dat geen vorm verspringt.
- Komt de schijf in beeld, dan staat hij al stil op de held: geen aanloop. Wie er al scrollend
  aankomt, is nog met de pagina bezig: die beweging (ook de uitloop van een trackpad of een
  doordraaiend wiel) laat de band niet draaien. De band luistert pas als de pagina stil staat en het
  wiel even (`QUIET_MS`, 220 ms) heeft gezwegen; tot dan slikt hij het wiel in.
- Zonder JavaScript is het een rij omslagen die je zijwaarts scrolt.

## De Monitor-scrollytell

De achtergrond van het stage is schermbreed. Op een breed scherm (vanaf 900px) staan koptekst,
fragment, foto's en "verder lezen" **links, vanaf een vaste marge op de schermrand**
(`--monitor-gutter`), en is het fragment nooit breder dan ruim de helft van het scherm. Alles rechts
ervan is een vrije strook (`--monitor-free`, gezet door `site.js`) waar de lezer veilig verder scrolt;
alleen boven het fragment zelf bladert de wheel door de dia's.

Let op: lijn het fragment niet uit op de gecentreerde `.wrap`. Die schuift op een breed scherm naar
het midden, en dan staat het fragment weer midden in beeld, precies waar de lezer scrolt.

**Telefoon en tablet staand (tot 820 px, dezelfde grens als de deck).** De figuur staat vast bovenaan
het fragment en de tekst schuift in de ruimte eronder; `site.js` leest de onderkant van de figuur en
legt de leeslijn midden in die ruimte. Bij aanraken valt het einde van de scrollruimte samen met de
laatste tekst: alleen dan geeft de browser de volgende veeg door aan de pagina. "Verder lezen" staat
daar onder de laatste tekst, want de overgang met de wheel bestaat er niet. Na een veeg rust de pagina
zo dat de titel erboven vrij onder de kop ligt; op een breed scherm staat het fragment precies in het midden.

## Nieuw ontwerp (voorstel): `nieuw.html`

Staat naast de huidige voorpagina, met `noindex`. Zelfde opmaak-haken en scripts (`site.js`, `pub-disc.js`),
met `assets/css/nieuw.css` en `assets/js/nieuw.js` (de gele draad) erbovenop. De teksten zijn die van Wilma;
`node scripts/build-publicaties.mjs` houdt ook hier de publicaties en versienummers bij. Pas je `nieuw.css`
of `nieuw.js` aan, verhoog dan het nummer achter `?v=` in `nieuw.html`.

`publicaties/nieuw.html` hoort erbij en wordt door hetzelfde script gemaakt: niet met de hand bewerken, en
draai het script ook na een nieuw `?v=`-nummer in `nieuw.html`.

De schijf beweegt hier anders dan op de huidige pagina (`FLOW` in `pub-disc.js`, alleen bij `body.nieuw`): de band zet aan en loopt uit,
de oude omslag blijft heel terwijl hij zakt (`FLOW_CROP`) en de celvorm sluit zich daarna geleidelijk; plaats en vorm komen samen tot rust.
Zolang de celvorm nog open is, houdt `flowCov` de omslag onder de binnenkomende held.
Omdat de beweging verschilt, heeft `pub-disc.js` in `nieuw.html` een eigen `?v=`: verhoog die met de hand.
Foto's blijven rechthoekig en lopen tot de schermrand: geen cirkelmaskers.
De kop boven de Monitor is met opzet geen eigen rustpunt (`data-site-snap`): hij komt met het fragment mee.
Boven 1920 x 1080 schaalt het geheel via de lettergrootte van `html`; gebruik dus `rem` voor maximummaten.
Op een tablet (rechtop) bepaalt de hoogte van `.pub-disc` waar de grote omslag staat: 81.3vw zet hem op de kantlijn.
Past "Over Wilma" niet op het scherm, dan zet `nieuw.js` de rustpunten uit zolang men leest.
Scrollytell: vanaf 600 px breed vult elk hoofdstuk het scherm onder de kop, op een randje van het volgende na (`--rand`).
De draad loopt van de naaf naar de knop "Publicaties" en in de kantlijn omlaag; op een telefoon blijft hij rechts.
Het contactvlak vult ook op een telefoon het hele scherm (`100lvh`) en is het spiegelbeeld van de opening: recht geel vlak, zelfde kantlijn, gele kop (vlak en kop overlappen 5 px, tegen een kiertje).

De overgang tussen de twee pagina's is een view transition (`naaf` in `nieuw.css`); browsers die dat niet
kennen, openen de pagina gewoon.

`404-nieuw.html` is de bijbehorende "pagina niet gevonden"; die vervangt bij goedkeuring `404.html`.

Goedgekeurd? Dan wordt `nieuw.html` de `index.html` (zonder de `robots`-regel, woordmerk weer naar `/`).
