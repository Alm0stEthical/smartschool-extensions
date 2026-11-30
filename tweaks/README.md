# Smartschool Tweaks

Smartschool Tweaks is a free, open-source browser extension that changes the name, profile photo and unread message count that Smartschool shows you. It only changes your own screen. Nothing changes in Smartschool itself.

[Chrome, Edge, Brave, Opera](https://chromewebstore.google.com/detail/nkapofkpgbkekifieeadkdnfnkbjpkpk) · [Firefox](https://addons.mozilla.org/firefox/addon/tweaks@davidtanasescu.com/)

![Smartschool Tweaks: naam, foto en berichten op één plek](docs/screenshot-1.png)

## Nederlands

### Wat je krijgt

- Een andere naam bovenaan elke Smartschool-pagina.
- Een eigen profielfoto in de bovenbalk en het profielmenu. Kies een bestand of sleep het in de extensie.
- Een zelfgekozen getal bij Berichten.

### Zo werkt het

1. Installeer de extensie.
2. Klik op het icoon van de extensie en zet aan wat je wil.
3. Je Smartschool-tabblad laadt opnieuw met je aanpassingen.

### Veelgestelde vragen

**Ziet iemand anders mijn aanpassing?**
Nee. Alleen jouw browser toont de andere naam, foto of het andere getal. Leerkrachten en klasgenoten zien je echte profiel.

**Is het veilig?**
De extensie draait alleen op Smartschool en vraagt alleen opslag voor je instellingen. Je foto blijft in je browser: geen eigen servers, geen tracking, geen advertenties. Alle code staat in deze repository.

**Is het officieel?**
Nee. Smartschool Tweaks is gemaakt door een leerling en is niet verbonden aan Smartschool.

## English

Smartschool is the school platform used by most secondary schools in Flanders, Belgium. Smartschool Tweaks changes the name, profile photo and unread message count shown on your own screen. It runs only on smartschool.be and sends no data anywhere.

## Development

```sh
bun install
bun run check   # tests, types, lint
bun run build   # dist/ and both store zips
```

Load the folder as an unpacked extension in Chrome, or `manifest.firefox.json` (renamed to `manifest.json`) in Firefox.

MIT license.
