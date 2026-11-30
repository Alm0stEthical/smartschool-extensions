# Smartschool Grid

Smartschool Grid is a free, open-source browser extension that shows your percentage per course and your overall total in the Smartschool results table ("Resultaten > Tabel"). More than 20,000 people use it every week, mostly secondary-school students in Flanders.

[Chrome, Edge, Brave, Opera](https://chromewebstore.google.com/detail/epjdekbdhhhpkpkclookegeabjkpblch) · [Firefox](https://addons.mozilla.org/firefox/addon/smartschool-grid-percentages/)

![Smartschool Grid: percentages per vak in de Smartschool puntenlijst](docs/screenshot-1.png)

## Nederlands

Smartschool Grid zet je punten om in percentages, recht in je Smartschool puntenlijst. Per vak, per periode en voor je hele schooljaar. Geen rekenmachine, geen account, niets in te stellen.

### Wat je krijgt

- Een percentage naast elk vak, in de kleuren van Smartschool.
- Een TOTAALPERCENTAGE met je punten en het aantal evaluaties.
- Uitleg bij elk percentage: wijs het aan en je ziet de som, bijvoorbeeld (87,5 + 65,9) / (132 + 98) = 66,7%.
- Snel kiezen in de schooljaarkiezer: 2de tot 6de middelbaar, een graad of alle jaren samen.
- Een totaal per jaar als je meerdere jaren bekijkt.
- Een overzicht per periode: DW1, EX1, DW2 en EX2 naast elkaar.
- Exporteren naar Excel (.xlsx) of CSV.
- Toetsen die volgens Smartschool niet meetellen, tellen ook hier niet mee.
- Werkt samen met Smartschool++ en volgt het thema dat je daar kiest.
- Een totaal van je gefilterde lijst op de pagina Resultaten.

### Zo werkt het

1. Installeer de extensie.
2. Open Smartschool, ga naar Resultaten en kies Tabel.
3. Je percentages staan naast elk vak. Klik op het icoon van de extensie om onderdelen aan of uit te zetten.

### Veelgestelde vragen

**Hoe wordt mijn percentage berekend?**
Alle punten opgeteld en gedeeld door het totale maximum. Een toets op 40 weegt dus meer dan een toets op 5. Je school kan op je rapport anders wegen.

**Is het veilig?**
De extensie draait alleen op de resultatenpagina's van Smartschool en vraagt verder alleen opslag voor je instellingen. Je punten verlaten Smartschool niet: geen eigen servers, geen tracking, geen advertenties. Alle code staat in deze repository.

**Ik gebruikte Smarter Smartschool. Kan ik overstappen?**
Ja. Je krijgt percentages per vak en een totaal, plus uitleg bij elke berekening, snel wisselen tussen schooljaren, een overzicht per periode en export naar Excel.

**Werkt het met Smartschool++?**
Ja. Alles wat Smartschool Grid toont, neemt de kleuren van je Smartschool++-thema over, ook het donkere thema.

**Is het officieel?**
Nee. Smartschool Grid is gemaakt door een leerling en is niet verbonden aan Smartschool.

## English

Smartschool is the school platform used by most secondary schools in Flanders, Belgium. Its results table shows each test score but no percentage per course. Smartschool Grid adds those percentages, an overall total, a tooltip that shows how every number was calculated, one-click school-year presets, a per-period overview, Excel/CSV export, and support for Smartschool++ themes. It runs only on Smartschool's results pages and sends no data anywhere.

## Development

```sh
bun install
bun run check   # tests, types, lint
bun run build   # dist/ and both store zips
```

Load the folder as an unpacked extension in Chrome, or `manifest.firefox.json` (renamed to `manifest.json`) in Firefox.

MIT license.
