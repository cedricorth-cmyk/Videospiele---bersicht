# Bauauftrag: Release-Radar für Videospiele

## Ziel

Baue eine einfache, übersichtliche Webanwendung auf Deutsch, die
Videospiel-Veröffentlichungen aus vielen Quellen zusammenträgt. Man sieht auf
einen Blick, was erscheint und was neu ist, trägt ein, worauf man Lust hat, und
bekommt genau dazu Spiele, Bewertungen und Neuigkeiten.

## Quellen

| Quelle | Liefert |
| --- | --- |
| Steam Store | PC: kommende und neue Spiele, Preise, Genres, Bilder, Nutzerwertung, Metacritic |
| Nintendo eShop (Europa) | Switch und Switch 2: Termine, deutsche Titel, Bilder |
| Wikipedia-Releaselisten | Alle Plattformen, auch Konsolen-Exklusivtitel |
| PlayStation Blog, Xbox Wire | Offizielle Neuigkeiten |
| Call-of-Duty-Blog | Offizielle Neuigkeiten zur Reihe |
| PLAY3, GamersGlobal, Mein-MMO, JPGames, Gematsu, Nintendo Life, Push Square, Pure Xbox | Neuigkeiten von Fach- und Fanseiten |

Jede Quelle ist ein eigenes Modul. Eine neue Seite kommt als weiteres Modul oder
als Zeile in der Liste der RSS-Feeds dazu.

## Regeln fürs Sammeln

- Offene Schnittstellen und RSS-Feeds vor HTML-Auslesen.
- Seiten, die automatische Abrufe ablehnen oder verbieten, werden nicht abgefragt.
- Höflich abfragen: kurze Pausen, Zwischenspeicher, klare Kennung.
- Fällt eine Quelle aus, läuft der Rest weiter. Die App zeigt den Ausfall an.
- Nichts erfinden: Fehlt ein Datum oder eine Wertung, steht das so da. Jede
  Wertung nennt ihre Herkunft und verlinkt dorthin.
- Von Artikeln nur Überschrift, kurzer Anriss und Link.
- Keine Erotik-Titel.

## Funktionen

1. **Demnächst**: kommende Spiele nach Monat, mit Countdown.
2. **Neu erschienen**: die letzten Wochen, neueste zuerst.
3. **Für mich**: Interessen als Stichwörter (z. B. „Call of Duty“, „Zelda“),
   Plattformen und Genres. Dazu eine Merkliste per Stern.
4. **News**: alle Meldungen, auf Wunsch nur die zu den eigenen Interessen.
5. Suche und Filter nach Plattform und Genre.
6. Detailansicht: Beschreibung, Termin, Plattformen, Preis, Bewertungen,
   Store-Links und passende Meldungen.
7. Dasselbe Spiel aus mehreren Quellen erscheint nur einmal.

Interessen und Merkliste bleiben im Browser. Kein Konto, keine Datenbank.

## Technik

- Node.js ab Version 22, wenige Abhängigkeiten, kein Frontend-Framework.
- `npm run scrape` erzeugt JSON-Dateien, `npm start` zeigt die Seite lokal.
- GitHub Action: sammelt mehrmals täglich und veröffentlicht auf GitHub Pages.
  Liefert ein Lauf kaum Daten, bleibt der alte Stand online.
- Hell und dunkel, gut bedienbar auf dem Handy.

## Fertig, wenn

- Ein echter Sammellauf Daten aus den Quellen liefert.
- Tests für das Auslesen und Zusammenführen grün sind.
- Die Oberfläche im Browser auf Desktop und Handy geprüft ist.
