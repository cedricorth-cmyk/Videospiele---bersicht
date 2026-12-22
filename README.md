# Release-Radar

Alle Videospiel-Veröffentlichungen an einem Ort: Demnächst, neu erschienen,
deine Interessen mit Merkliste und die passenden Neuigkeiten. Der ursprüngliche
Bauauftrag steht in [PROMPT.md](PROMPT.md).

## Lokal starten

```bash
npm install
npm start        # http://localhost:3000
```

Beim ersten Start sammelt die App im Hintergrund. Das dauert bis zu einer
Stunde, weil Steam nur langsam abgefragt werden darf. Danach die Seite neu laden. Spätere
Läufe sind dank Zwischenspeicher schneller.

Weitere Befehle: `npm run scrape` (nur sammeln), `npm test`.

Einstellungen: `PORT` (3000), `HOST` (`127.0.0.1`; mit `0.0.0.0` auch im Heimnetz
erreichbar), `REFRESH_HOURS` (6).

## Online stellen (kostenlos, GitHub Pages)

1. Diesen Stand nach `main` übernehmen.
2. Auf GitHub unter **Settings → Pages → Source** den Punkt **GitHub Actions** wählen.
3. Unter **Actions** den Ablauf „Daten sammeln und veröffentlichen“ starten.

Danach sammelt er alle sechs Stunden von selbst. GitHub pausiert zeitgesteuerte
Abläufe, wenn 60 Tage lang nichts im Repository passiert.

## Auf den Home-Bildschirm

- **iPhone/iPad:** Seite in Safari öffnen → Teilen → „Zum Home-Bildschirm“.
- **Android:** Seite in Chrome öffnen → Menü → „App installieren“ bzw. „Zum Startbildschirm“.

Auf dem iPhone hat die App vom Home-Bildschirm einen eigenen Speicher. Trag
deine Interessen deshalb erst dort ein, nicht vorher in Safari.

Die Grafiken erzeugt `node tools/make-icons.cjs` aus eigenem SVG (braucht
Playwright mit Chromium). `ICON=neon` oder `ICON=sunset` wählt eine andere
Variante.

## Quellen

Steam, Nintendo eShop, Wikipedia-Releaselisten, PlayStation Blog, Xbox Wire,
Call-of-Duty-Blog, PLAY3, GamersGlobal, Mein-MMO, JPGames, Gematsu,
Nintendo Life, Push Square, Pure Xbox.

Eine weitere Nachrichtenseite ist eine Zeile in `src/sources/news.js`. Seiten,
die automatische Abrufe ablehnen oder in ihren Regeln verbieten, werden nicht
abgefragt: GameStar, GamePro, ntower, IGN, Eurogamer.de, GIGA, XboxDynasty.
Vor dem Ergänzen einer Seite deren `robots.txt` prüfen.

## Grenzen

- Bewertungen kommen von Steam und, wo Steam ihn nennt, von Metacritic. Beide
  beziehen sich auf die PC-Version. Reine Konsolenspiele haben meist keine Wertung.
- Nintendos und Steams Schnittstellen sowie die Seite von Call of Duty sind nicht
  als dauerhafte Schnittstellen zugesagt. Ändert sich dort etwas, fällt nur diese
  Quelle aus und wird unten auf der Seite genannt.
- Interessen und Merkliste liegen nur in deinem Browser.

## Lizenzhinweis

Die Daten aus Wikipedia stehen unter CC BY-SA 4.0. Meldungen werden nur mit
Überschrift, kurzem Anriss und Link gezeigt. Die App ist für den privaten
Gebrauch gedacht. Auf GitHub Pages ist die Seite für jeden mit dem Link
erreichbar; Suchmaschinen werden gebeten, sie nicht aufzunehmen.
