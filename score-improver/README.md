# Smartschool Score Improver

Smartschool Score Improver is a free, open-source browser extension that changes how your scores look on the Smartschool results page ("Resultaten"). It only changes what your own screen shows. Your real scores in Smartschool stay the same.

[Chrome, Edge, Brave, Opera](https://chromewebstore.google.com/detail/conifdhgbdkogpjbmjielkbciclfekif) · [Firefox](https://addons.mozilla.org/firefox/addon/score-improver@davidtanasescu.com/)

![Smartschool Score Improver: geel en oranje worden groen](docs/screenshot-1.png)

## Nederlands

### Wat je krijgt

- Andere kleuren: geel en oranje worden groen, rood wordt zwart.
- Rode punten rood laten, als je de andere kleuren wel wil.
- 100%-modus: elke toets staat op het maximum, bijvoorbeeld 14/25 wordt 25/25.
- Realistische modus: elke toets krijgt een score tussen 80 en 100%. Dezelfde toets krijgt altijd dezelfde score, in de lijst en in de details.
- De kleuren van die scores volgen de kleuren van je school.

### Zo werkt het

1. Installeer de extensie.
2. Open Smartschool en ga naar Resultaten.
3. Klik op het icoon van de extensie om een modus te kiezen. Open tabbladen met je resultaten laden opnieuw.

### Veelgestelde vragen

**Veranderen mijn echte punten?**
Nee. De extensie past alleen aan wat je browser toont. Je school, je leerkrachten en je rapport zien je echte punten.

**Is het veilig?**
De extensie draait alleen op de resultatenpagina's van Smartschool en vraagt alleen opslag voor je instellingen. Je punten verlaten Smartschool niet: geen eigen servers, geen tracking, geen advertenties. Alle code staat in deze repository.

**Is het officieel?**
Nee. Smartschool Score Improver is gemaakt door een leerling en is niet verbonden aan Smartschool.

## English

Smartschool is the school platform used by most secondary schools in Flanders, Belgium. Score Improver recolors the results page (yellow and orange become green, red becomes black) and has a 100% mode and an 80 to 100% mode that rewrite the scores shown on your own screen. It runs only on Smartschool's results pages and sends no data anywhere.

## Development

```sh
bun install
bun run check   # tests, types, lint
bun run build   # dist/ and both store zips
```

Load the folder as an unpacked extension in Chrome, or `manifest.firefox.json` (renamed to `manifest.json`) in Firefox.

MIT license.
