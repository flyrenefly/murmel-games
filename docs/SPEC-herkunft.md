# Spec: `herkunft` – von welchen Seiten Besucher kommen

Ziel: je Tag sehen, von welchen fremden Seiten Besucher zu Murmel kamen (z. B. „news.ycombinator.com:
37“) und über welche eigenen Kampagnen-Links (`?von=google`), ohne Tracking. Gleiches Muster wie die
Auswertung (`docs/SPEC-auswertung.md`). Stand 16.11.2026.

## Grenzen

- **Nur die Domain** aus `document.referrer` (Rechnername, ohne Pfad, Query, Port, Zugangsdaten) und der
  Kampagnen-Zusatz der eigenen Adresse. Der Server prüft und normalisiert beides und speichert nur Tag,
  Domain, Kampagne und Anzahl.
- **Keine Kennung, keine IP-Adresse, kein User-Agent, keine Rohzeilen.** Die IP-Adresse liegt nur für die
  Ratenbegrenzung im Arbeitsspeicher (`limit.ts`) und wird nicht protokolliert. Den User-Agent liest der
  Server nur, um eine grobe Browser-Kategorie zu bilden (siehe unten); gespeichert wird nur die Kategorie.
- **Einmal je Browser-Tab-Sitzung:** Ein Merker in `sessionStorage` (`murmel.herkunft`, Wert `1`,
  verschwindet mit dem Tab) verhindert, dass weitere Seiten oder ein Neuladen erneut zählen. Kein
  `localStorage`, kein Profil. Ohne `sessionStorage` wird nichts gesendet.
- **Abschaltbar wie die Spielstatistik:** Schalter „Anonyme Statistik senden“, „Do Not Track“,
  „Global Privacy Control“; in der Entwicklung (`localhost`) nie.
- **Aufbewahrung:** 13 Monate (Vergleich mit dem Vorjahresmonat möglich). Ältere Zeilen löscht der
  Server beim ersten Eintrag eines neuen Tages – derselbe Mechanismus wie bei der Auswertung.

## Kampagnen-Zusatz `?von=`

Eigene Links (Anzeigen, Beiträge) tragen einen Zusatz, z. B. `https://murmel.games/?von=google`,
`/en/?von=reddit`. So lassen sich Anzeigen- und normale Suchbesucher trennen (beide kämen sonst als
google.com an).

- **Client:** liest beim Laden `von` aus der Adresse (Kleinbuchstaben, nur `^[a-z0-9-]{1,32}$`, sonst
  ignoriert) und entfernt den Parameter **immer** per `history.replaceState` (andere Parameter und der
  Hash bleiben), damit er nicht geteilt oder als Lesezeichen gespeichert wird. Gezählt wird nur beim
  ersten Aufruf der Tab-Sitzung, im selben Beacon wie die Domain: `{domain?, von?}`. Ohne fremden
  Referrer, aber mit `von`, wird trotzdem gezählt.
- **Server:** gleiche Prüfung; Freigabeliste `google, reddit, mastodon, bluesky, hn, newsletter, presse`,
  jeder andere gültige Wert zählt als `sonstige` (kein Freitext in der Tabelle). Ungültiges `von` oder
  ungültige Domain → 400 für die ganze Meldung; mindestens eins von beiden muss da sein.
- **Tabelle:** Spalte `von` im Primärschlüssel `(day, domain, von)`; `''` heißt „nicht vorhanden“.
- **Bericht:** je Tag und im Zeitraum zusätzlich `kampagnen` (alle Werte, kein Schwellwert nötig, da nur
  Freigabeliste) und `ohneDomain` (Besuche nur mit Kampagne). Die Kreuzung Domain × Kampagne wird nicht
  angezeigt.

## Entscheidung: kein Zähler „direkt“

Leerer Referrer oder eigene Domain (und keine Kampagne) → **nichts senden.** Gründe: (1) Ein leerer
Referrer heißt nicht „direkt aufgerufen“ – Apps, Mailprogramme, Lesezeichen, `Referrer-Policy:
no-referrer` fremder Seiten und manche Browser liefern alle nichts; die Zahl wäre irreführend.
(2) Besucher je Tag zählt schon die Spielstatistik (`stat_day`); ein zweiter Besuchszähler wäre
zusätzliche Datenerhebung ohne neuen Nutzen. (3) Weniger Anfragen, weniger Daten.

## Client (`src/herkunft.ts`)

`herkunftMelden(browserHerkunft())` läuft beim Laden von Spiel (`main.ts`), Forum, Bestenliste,
Spieler-Levels, `ueber.html` und `presse.html` (beide über `src/herkunft-seite.ts`, auch die
englischen Fassungen) und auf allen Levelseiten (siehe unten). Ablauf: `von` aus der Adresse lesen und entfernen; schon gemerkt → Ende; merken
(scheitert → Ende); Statistik aus → Ende; Domain fremd und `http(s)` oder Kampagne vorhanden →
`sendBeacon('/api/herkunft', {"domain": "…", "von": "…"})` (nur die vorhandenen Felder). Nicht fremd:
eigener Rechnername, `murmel.games` und Unterdomains, `localhost`.

Levelseiten (`/level/…`, `/en/level/…`: Level-, Paket- und Übersichtsseiten, `tools/levelseiten`):
jede lädt im `<head>` `<script type="module" src="…/level/herkunft.js">` (Module laufen verzögert,
blockieren das Rendern nicht). `tools/levelseiten/herkunft-skript.mjs` bündelt dafür
`src/herkunft-seite.ts` mit einem eigenen kleinen Vite-Build zu einer Datei ohne Importe (≈ 1,7 kB).
Gewählt statt einer Kopie oder eines importfreien Kerns: Die Regeln stehen nur in `src/herkunft.ts`
und `src/stats.ts`, das Spiel bleibt unverändert, und die Datei hängt nicht an einem Chunk des
Haupt-Builds (fester Name, kein Spielcode). Derselbe `sessionStorage`-Merker wie im Spiel: Wer von
einer Levelseite ins Spiel klickt, wird nicht noch einmal gezählt. `pruefen.mjs` verlangt das Skript
auf jeder Seite; `tools/levelseiten/herkunft-skript.test.mjs` führt die gebündelte Datei aus.

## Server (`server/src/herkunft*.ts`, Migration `018_herkunft.sql`)

- `POST /api/herkunft` `{ domain?, von? }`: fremde Felder werden verworfen. `normalizeDomain`: trimmen,
  Kleinbuchstaben, Schlusspunkt und führendes `www.` weg; erlaubt sind nur ASCII-Rechnernamen mit
  mindestens zwei Teilen (je 1–63 Zeichen `a-z0-9-`, nicht mit `-` am Rand), letzter Teil beginnt mit
  einem Buchstaben (keine IPv4-Adressen), höchstens 253 Zeichen; `murmel.games` und Unterdomains werden
  abgelehnt. `normalizeVon`: siehe oben. Ungültig → 400, sonst 204 (auch bei Datenbankfehler).
- Ratenbegrenzung: 60 Meldungen je IP-Adresse in 15 Minuten (429), nur im Arbeitsspeicher.
- Höchstens 500 verschiedene Zeilen (Domain × Kampagne) je Tag (Schutz vor Referrer-Spam); bekannte
  zählen weiter.
- Tabelle `herkunft_tag(day, domain, von, anzahl)`, Primärschlüssel `(day, domain, von)`.
- `GET /api/statistik/herkunft?tage=` (Admin oder `STATS_TOKEN`, wie die übrige Statistik): Bericht je
  Tag (neueste zuerst) und für den Zeitraum. Domains mit weniger als 3 Besuchern verlassen den Server nur
  als Summe („andere“: Anzahl Domains und Besucher).

## Anzeige (`statistik.html`)

Abschnitt „Herkunft“ nach „Wo Spieler hängen“: Tabelle „Im Zeitraum“ (Domain, Besucher, dazu „andere“
und „ohne fremde Seite (nur Kampagne)“), „Kampagne (von)“ und „Je Tag“ (Tag, Besucher, Herkunft,
Kampagne). Zeitraum aus der Auswahl der Seite (Standard 30 Tage).
Seit Migration 019 zusätzlich je Zeile die Spalte „Browser“ (Aufteilung je Domain, Kampagne, „andere“,
„alle“ und je Tag, z. B. „Headless 30 · YouTube-App 5 · Chrome Android 3“).

## Browser-Kategorie (Stand 11.12.2026, Migration `019_herkunft_browser.sql`)

Anlass: viele Besuche mit Herkunft youtube.com ohne einen einzigen Levelstart. Ziel: echte Browser von
automatischen Aufrufen (Headless-Browser, Crawler, Link-Vorschauen) unterscheiden.

- **Nur serverseitig:** `server/src/browser.ts` ordnet den `User-Agent`-Kopf von `POST /api/herkunft`
  einem Wort einer festen Liste zu: `chrome-android`, `chrome-desktop`, `chrome-ios`, `safari-ios`,
  `safari-mac`, `firefox`, `edge`, `samsung`, `youtube-app` (In-App-Browser der YouTube-App),
  `andere-app` (Facebook, Instagram, TikTok, Google-App, jede Android-WebView, iOS-Apps ohne „Safari/“),
  `headless` (HeadlessChrome, Puppeteer, Playwright, Lighthouse, WebPageTest), `bot` (Crawler,
  Link-Vorschauen, HTTP-Bibliotheken wie curl/python/Go, fehlender Kopf) und `sonstige`.
  `chrome-ios` ist gegenüber dem ersten Vorschlag ergänzt, damit Chrome auf dem iPhone nicht in
  „sonstige“ verschwindet.
- **Gespeichert wird nur das Wort**, nie der User-Agent, keine Version, kein Gerätename. Der Kopf wird
  nicht protokolliert (`LOG_OPTIONS` schreibt nur Methode und Pfad).
- **Grenze der Aussage:** Die YouTube-App unter Android öffnet Links oft in Chrome Custom Tabs; diese
  Besuche erscheinen als `chrome-android`. `youtube-app` erkennt nur die WebView der App
  (`com.google.android.youtube/…`, iOS `com.google.ios.youtube/…`). Playwright mit Geräteprofil sendet
  einen normalen Browser-User-Agent und ist nicht erkennbar.
- **Tabelle:** Spalte `browser` (Check auf die Liste), Primärschlüssel `(day, domain, von, browser)`.
  Zeilen von vor der Migration bekommen `unbekannt`, nicht `sonstige`: Sie wurden ohne Kategorie gezählt
  und dürfen sich nicht mit „gemessen, aber nicht einzuordnen“ mischen; sonst wären z. B. die 185
  youtube.com-Besuche vom 7.12. scheinbar „sonstige Browser“. Neue Zeilen ohne Angabe: `sonstige`.
  Die Obergrenze von 500 Zeilen je Tag zählt jetzt Domain × Kampagne × Browser. Aufbewahrung unverändert.
- **Bericht:** `browser` je Tag und Zeitraum, je Domain, je Kampagne und für „andere“ (nur als Summe
  über alle seltenen Domains).
