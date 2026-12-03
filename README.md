# De Grote Kerstquiz

Live multiplayer-kerstquiz in Kahoot-stijl. Spelers hebben geen account nodig: QR-code scannen, naam invullen, spelen.
Een statische site (geen build-stap) die op GitHub Pages draait. De laptop aan de tv is de host en houdt de volledige spelstatus bij, en de telefoons verbinden rechtstreeks met de laptop via WebRTC (PeerJS).

*a Sakusei Studio production*

---

## Online zetten via GitHub Pages (eenmalig, ±5 minuten)

1. Maak op github.com een nieuwe **public** repository, bijvoorbeeld `kerstquiz`.
2. Upload alle bestanden uit deze map (sleep ze in het venster bij *Add file → Upload files*), inclusief de mappen `css`, `js`, `vendor` en `images`, en het lege bestand `.nojekyll`.
3. Ga naar **Settings → Pages**, kies bij *Source* "Deploy from a branch", kies branch `main` en map `/ (root)`, en klik op **Save**.
4. Na ongeveer een minuut staat de quiz op `https://JOUW-GEBRUIKERSNAAM.github.io/kerstquiz/`.

| Wat | Adres |
|---|---|
| Startscherm voor spelers | `…/kerstquiz/` |
| TV/host-scherm | `…/kerstquiz/?host` |
| Direct meedoen (via QR) | `…/kerstquiz/?join=ABCD` |

Na elke wijziging in `questions.js` of `images/` upload je het bestand opnieuw. GitHub Pages werkt de site binnen een minuut bij.

## Vragen aanpassen

Alle vragen staan in **`questions.js`**. Bovenaan dat bestand staat per vraagtype welke velden je nodig hebt. Kort overzicht:

| Type | Belangrijkste velden |
|---|---|
| `meerkeuze` | `antwoorden: [2–4 opties]`, `juist: 0` (of de tekst) |
| `waarnietwaar` | `juist: true / false` |
| `foto` | `afbeelding` + (`antwoorden` + `juist`) **of** `geaccepteerd` |
| `open` | `geaccepteerd: ["Rudolf", "Rudolph"]` |
| `schatting` | `juist: 1843`, `eenheid`, optioneel `marge` |
| `volgorde` | `items: [...]` in de juiste volgorde (de app husselt ze zelf) |
| `slider` | `min`, `max`, `juist`, optioneel `stap`, `eenheid`, `marge` |
| `wie` | alleen `vraag` |
| `onthulling` | `afbeelding` + (`antwoorden` + `juist`) **of** `geaccepteerd`, plus `effect`: `"wazig"`, `"zoom"` (met `zoomOp: [x, y]`), `"puzzel"` of `"blokjes"` |

Voor elke vraag kun je ook deze velden gebruiken: `tijd` (seconden), `dubbel: true`, `emoji`, `afbeelding`, `uitleg`.

Rondes en tussenstand: zet `ronde: "Naam"` bij de eerste vraag van een ronde (verschijnt op het introscherm) en `tussenstand: true` bij de vraag waarna de tussenstand moet komen. Meerdere goede antwoorden bij meerkeuze: `juist: "alle"` of `juist: [0, 2]`.

Je eigen foto's zet je in **`images/`**. Daarna verwijs je ernaar met bijvoorbeeld `afbeelding: "images/kerst-2019.jpg"`. Let op hoofdletters, want GitHub Pages is daar strikt in.

> Tip: open na een wijziging lokaal `index.html?host` in je browser. Als `questions.js` een fout bevat (vaak een vergeten komma), zie je dat meteen.

## Op de avond zelf

1. Zet de laptop en de tv op **hetzelfde wifi-netwerk** als de telefoons. WebRTC werkt het betrouwbaarst binnen één netwerk.
2. Open `…/kerstquiz/?host` op de laptop, klik op **Nieuw spel starten** en druk op **F** voor volledig scherm.
3. Spelers scannen de QR-code. Daarna druk je op **spatie** om te starten.

**Sneltoetsen (host)**

| Toets | Actie |
|---|---|
| `spatie` / `Enter` / `→` | volgende stap (timer stoppen, uitslag, volgende vraag, …) |
| `F` | volledig scherm |
| `M` | geluid aan/uit |
| `⋯` (knop rechtsonder) | menu: spelers verwijderen, vraag overslaan, direct naar de finale, nieuw spel |

De knoppen verdwijnen na een paar seconden zonder muisbeweging, zodat het beeld schoon blijft.

**Robuustheid**
- Ververst de laptop per ongeluk? Kies **Hervat spel**. De code, scores en spelers blijven bewaard, en telefoons verbinden automatisch opnieuw.
- Ging het scherm van een telefoon op slot? Bij terugkeer verbindt hij automatisch opnieuw, met dezelfde naam en score.
- Komt iemand te laat binnen? Die kan gewoon meedoen (de code staat tijdens het spel rechtsboven).

## Puntentelling

- **Goed antwoord:** 500 basispunten + tot 500 snelheidsbonus.
- **Foto-onthulling:** 200 basispunten + tot 800 snelheidsbonus. Wie sneller goed is, krijgt dus veel meer punten.
- **Reeksbonus:** +100 per goed antwoord op rij (vanaf 2 op rij, maximaal +500).
- **Schatting / slider:** tot 1000 punten, minder naarmate je verder van het antwoord zit (`marge` bepaalt hoe streng). Binnen 15% van de marge telt het als "goed" voor de reeks.
- **Volgorde:** helemaal goed = 500 + snelheidsbonus. Anders krijg je deelpunten per item op de juiste plek.
- **Wie van ons…?:** +250 als je met de meerderheid meestemde. Deze vraag heeft geen invloed op je reeks.
- **Dubbele punten:** alles ×2.

## Technisch

- Puur HTML/CSS/JS zonder build-stap. PeerJS, de QR-generator en confetti staan in `vendor/`, dus er is geen CDN nodig.
- Voor de signalering wordt de gratis publieke PeerJS-server (`0.peerjs.com`) gebruikt. Daarna loopt het verkeer rechtstreeks tussen de telefoon en de laptop.
- Lokaal testen met een eigen PeerJS-server: `?host&server=localhost:9000` (de QR-code neemt de parameter mee).
- Mocht een telefoon via 4G/5G niet kunnen verbinden: laat hem op de wifi. Voor netwerken die WebRTC blokkeren kun je in `questions.js` bij `instellingen` een eigen `iceServers`-lijst met een TURN-server opgeven.
