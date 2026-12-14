# murmel.games – Spezifikation (Entwurf)

Ein neues, eigenständiges Murmel-Rätselspiel für den Browser, inspiriert vom
Spielgefühl der Atari-ST-Klassiker der 90er. Eigener Name, eigene Grafik, eigene
Levels, eigener Code. Kein Code, keine Grafik und keine Levels aus Oxyd oder Enigma.

## Spielprinzip

- Der Spieler steuert eine Murmel über ein Spielfeld aus Kacheln (Draufsicht).
- Ziel jedes Levels: alle **Signalsteine** paarweise aufdecken. Anstoßen öffnet
  einen Stein und zeigt sein Symbol; passt das zweite geöffnete Symbol nicht,
  schließen sich beide wieder (Memory-Prinzip).
- Hindernisse und Werkzeuge kommen schrittweise dazu: Abgründe, Wasser, Eis,
  Rampen, Schalter, Türen, Schlüssel, bewegliche Blöcke, Teleporter.
- Physik ist das Herz: Trägheit, Rollen, Abprallen, Gefälle.

## Zielplattformen und Steuerung

| Gerät | Steuerung |
|---|---|
| PC/Laptop | Maus mit Pointer Lock (Mausbewegung = Beschleunigung) |
| Handy/Tablet | Neigen (Bewegungssensor), alternativ virtueller Stick |
| Controller | Gamepad-API, linker Stick |

Installierbar als App (PWA), offline spielbar.

**Offline (ab 13.11.2026):** Service Worker `sw.js`, beim Build vom Plugin `murmel-offline` in
`vite.config.ts` aus `src/sw-template.js` erzeugt (Version = Hash über Vorlage und Dateien). Spiel, Grafik,
Klänge und eingebaute Levels (rund 4 MB) werden bei der Installation vorab gespeichert, Seitenaufrufe
kommen zuerst aus dem Netz (neue Versionen sofort), offline aus dem Speicher. Enigma-Pakete
(`levels/enigma/*.json`, 12 MB) werden beim ersten Öffnen gespeichert und im Hintergrund
aufgefrischt. `sw.js` wird ohne HTTP-Cache ausgeliefert (`.htaccess`).

## Technik

| Bereich | Wahl | Grund |
|---|---|---|
| Sprache/Build | TypeScript, Vite | Stand der Technik, schneller Build, statische Ausgabe |
| Darstellung | Three.js (WebGL 2, WebGPU wo verfügbar) | Echte Spiegelung/Glanz der Murmel, Schatten, Licht; Kamera von oben mit leichter Perspektive |
| Physik | Eigene kleine Physik (Kreis gegen Kachelraster), feste 120-Hz-Schritte mit Interpolation | Rapier wäre 1,3 MB (gzip) groß gewesen; die eigene Lösung hat wenige KB und rechnet schneller |
| Flüssigkeit | Instancing (wenige Draw-Calls), Schattenfleck statt Schattenkarten, Bloom nur im Neon-Stil, adaptive Auflösung, Texturen zur Laufzeit gezeichnet (keine Bilddownloads) | Schneller Start, stabile Bildrate auch auf Handys |
| Ton | Web Audio API | Geringe Latenz |
| Levels | JSON-Dateien, später Leveleditor im Browser | Einfach zu erstellen und zu teilen |
| Speicherung | IndexedDB (lokal); Phase 2 optional Server-API | Kein Konto nötig |
| Tests | Vitest (Spiellogik), Playwright (Ende-zu-Ende) | Automatisch in CI |
| Hosting | IONOS-Webspace, Upload per GitHub Actions (SFTP) | Rein statische Dateien |

## Phase 1 – spielbarer Kern (Abnahme)

- [ ] Seite lädt unter https://murmel.games in unter 3 s (schnelle Verbindung), Startbildschirm erscheint.
- [ ] Murmel rollt physikalisch glaubwürdig, Steuerung per Maus und per Neigen am Handy.
- [ ] Signalsteine mit Paar-Logik, Abgrund (Leben verloren, Neustart am Startpunkt), Wände.
- [ ] 10 eigene Levels mit steigender Schwierigkeit, Levelauswahl, Fortschritt bleibt nach Neuladen erhalten.
- [ ] Ton und Musik nach erster Interaktion.
- [ ] 60 fps auf aktuellem Mittelklasse-Handy.
- [ ] Automatischer Build, Tests und Upload per GitHub Actions.

## Später (nicht Phase 1)

- Weitere Elemente (Eis, Wasser, Schalter, Türen, Teleporter, Blöcke).
- Leveleditor im Browser, Levels teilen.
- Bestenliste und geräteübergreifender Fortschritt (kleine Server-API).
- Kooperativ zu zweit (zwei Murmeln, WebRTC).

## Grafikstile (umschaltbar)

Zwei Stile, jederzeit im Spiel umschaltbar (Knopf und Taste `T`), Wahl wird
gespeichert. Spiellogik und Physik sind vom Stil völlig getrennt; ein Stil ist
nur eine Sammlung aus Materialien, Licht, Hintergrund und Nachbearbeitung.

| Stil | Aussehen |
|---|---|
| **Glas und Stein** | Glänzende, spiegelnde Glasmurmel, helle Stein-/Marmorkacheln, weiches Licht mit Schatten |
| **Retro-modern** | Dunkler Hintergrund, leuchtende Neonkanten, Glüheffekt (Bloom), klare Formen |

Weitere Stile lassen sich später ohne Änderung der Spiellogik ergänzen.

## Enigma-Levels übernehmen – Umsetzung (ab 11.11.2026)

Statt Enigmas Lua-/C++-Levelschnittstelle nachzubauen, lädt **Enigma selbst** jedes
Level und exportiert den fertigen Weltzustand:

1. Fork `flyrenefly/enigma-web`, Branch `level-export`: `--makepreview` mit
   `ENIGMA_EXPORT_JSON=<dir>` schreibt je Level Böden, Steine, Gegenstände (Art und
   Attribute) und Akteure als JSON. GitHub Actions baut Enigma unter Linux und lädt
   den Export als Artefakt `enigma-levels-json` hoch.
2. `tools/import-enigma.mjs <export> <enigma>/data` übersetzt in Murmel-Levelpakete
   (`public/levels/enigma/`), kopiert die benötigten Grafiken und schreibt
   `tools/import-report.md` mit den Gründen für nicht übernommene Levels.
3. Ein Level wird übernommen, wenn Lizenz passt (GPL, gespendet, gemeinfrei), genau
   eine schwarze Murmel, keine Gegenstände und nur bereits unterstützte Böden/Steine
   vorkommen. Mit jedem neuen Objekt in Murmel steigt die Zahl automatisch.
4. Oxyd-Farben ohne feste Vorgabe werden wie in Enigma bei jedem Levelstart neu
   gemischt (`?` im Levelformat).

## Enigma-Objekte nachbauen – Stufe 1 (ab 11.11.2026)

Nutzerentscheidung 11.11.2026: Objekte einzeln nachbauen (statt Enigma als WebAssembly).
Erster Konverterlauf: 7 von 1322 Levels; fast jedes Level braucht mehrere Objekte.
Stufe 1 deckt die häufigsten Mechanik-Bausteine ab, Vorlage ist der Enigma-Quelltext:

- **Levelformat:** neben `map`/`legend` eine Liste `objects` (`{x, y, k, a}`: Zelle,
  Enigma-Art, Attribute). Interaktive Steine und alle Gegenstände stehen dort.
- **Nachrichten** (`Object::performAction`, `StateObject::message`): Ziel = Name,
  `#id` oder `name#*`; Aktion `toggle` (Standard), `signal` (Wert 0/1), `open`/`on`,
  `close`/`off`; `target_N`/`action_N` je Zustand; `inverse` kehrt den Wert um.
  Lua-Rückrufe (`callback`) werden nicht nachgebaut – solche Levels bleiben draußen.
- **it_trigger:** gedrückt, solange der Murmel-Mittelpunkt auf dem Feld liegt;
  sendet `true` beim Drücken, `false` beim Loslassen; `invisible` = unsichtbar.
- **st_switch** (auch `_black`/`_white`, `instant`): kippt beim Treffer, Animation
  3 × 60 ms, Aktion mit neuem Zustand nach der Animation (sofort bei `instant`);
  farbige Schalter reagieren nur auf die gleichfarbige Murmel.
- **st_door_a/b/c/d:** geschlossen massiv, offen durchlässig, Öffnen/Schließen mit
  Animation (60 ms je Bild), während der Bewegung massiv; schließt eine Tür über der
  Murmel, zerspringt sie. `st_door_d` sperrt nur die beiden Seiten aus `faces`
  (`$connections`: W=1, S=2, O=4, N=8).
- **st_grate_cross/framed:** für die rollende Murmel durchlässig.
- **it_document:** beim Überrollen erscheint der Text (aus `el:string` des Levels,
  deutsch falls übersetzt); Abweichung: kein Inventar, der Zettel verschwindet sofort.
  Ebenso zeigt `wo:add(YIN, {"it_document", text = …})` während des Spiels (ab 15.11.2026) den
  Text sofort, statt den Zettel ins Inventar zu legen. Freigeschaltet: more is not less (devnull23_1).
- **st_box_wood/hay/rock** (`BoxStone.cc`, `maybe_push_stone`): trifft die Murmel eine
  Seite (nicht die Ecke) mit mehr als 4 Feldern/s, rückt die Kiste ein Feld weiter,
  wenn dort kein Stein ist; schiebt sie sich auf die Murmel, zerspringt diese. Auf
  Abgrund, Wasser oder Sumpf wird sie zum Boden (`fl_wood_framed_h/_v`, Heu, Fels).
  Kisten drücken Trigger. Noch nicht: mit Drähten verbundene Kisten, Axt.

- **st_timer** (`TimerStone.cc`): sendet alle `interval` s (Standard 1) abwechselnd
  true/false, beginnend mit true; `loop=false` einmal; `on`/`off`/`signal` starten/stoppen.
- **st_quake** (`QuakeStone.cc`): sieht aus wie ein geschlossener Oxyd-Stein; Treffer,
  `toggle` oder `signal` mit true lassen ihn beben (800 ms) und schließen **alle**
  Oxyd-Steine, auch gelöste Paare.
- **st_death** (`DeathStone.cc`): jede Berührung, auch eine sanfte, zerschmettert die
  Murmel; Pulsanimation 3 × 140 ms; `st_death_invisible` unsichtbar. Noch nicht: beweglich.
- **st_oneway** (`OneWayStone.cc`): Durchgang nur in Pfeilrichtung (sperrt die Pfeilseite
  von außen); `signal`/`flip` drehen um; weiße sperren die schwarze Murmel ganz.
- **st_puzzle** (`PuzzleStone.cc`, Enigma-Modus): Steine mit Verbindungen (`$connections`)
  bilden Fragmente; vollständig = keine offene Verbindung. *Gelb:* Treffer auf eine Seite
  rotiert die Reihe gleichfarbiger Steine von der Murmel weg (letzter rückt an den Anfang),
  ein einzelner Stein wird bei kräftigem Stoß wie eine Kiste geschoben, ein vollständiges
  Puzzle ohne weitere Nachbarn explodiert Stein für Stein (0,2 s Zündverzögerung, die
  Explosion zerschmettert die Murmel). *Blau:* kräftiger Stoß schiebt das ganze Fragment,
  wenn alle Zielfelder frei sind; über Wasser immer, über Abgrund nur vollständig wird es
  zu Boden (`fl_gray`). Puzzlesteine drücken Trigger. Noch nicht: hohle Steine, Zauberstab,
  Laser, `FallenPuzzle`.
- **it_wormhole** (`WormHole.cc`): zieht die Murmel an (Kraft 0,6·strength/Abstand, Standard
  strength 30, range 10, unabhängig vom Boden) und versetzt sie, sobald ihr Mittelpunkt
  näher als 0,125 an der Lochmitte ist, ans Ziel (Tempo 0); `interval` sperrt danach.
  Das Ziel (Objektname, `#id` oder Position) löst der Konverter in Koordinaten auf; bei
  mehreren Zielen gilt das erste (`getDestinationByIndex(0)`), eine Lua-Position „x,y“ wird
  unverändert genommen (Value::POSITION, keine Zentrierung).
  `on`/`off` schalten nur den Sog.
- **it_magnet_on / _off** (`Magnet.cc`): zieht wie das Wurmloch (0,6·strength/d² · Abstand,
  ab d² ≥ 0,04, Reichweite `range`), nur eingeschaltet; Standard aus `wo["MagnetForce"]` (30)
  und `wo["MagnetRange"]` (10), die der Konverter in die Magnete schreibt. on/off/toggle/signal
  schalten. Bilder: aus `it_magnet_off`, an 5 × 100 ms Schleife. Wird nicht aufgehoben.
- **it_springboard** (`SimpleItems.cc` Springboard): Eine Murmel am Boden höchstens 0,3 (je
  Achse) von der Mitte entfernt springt („_jump“, wie die Feder); Bild 2 → 1 je 120 ms.
- **st_stoneimpulse_movable** (`StoneImpulse.cc` OBJBIT_MOVABLE): ein Stoß auf eine Seite schiebt
  ihn und lässt ihn in Stoßrichtung pulsieren, eine leichte Berührung pulst nur; ein Impuls von
  einem Nachbarn verschiebt ihn ebenfalls. Offen: Zauberstab-Ausnahme, verzögerte Weitergabe.
- **st_stoneimpulse** (`StoneImpulse.cc`): schon ein leichter Treffer oder `signal` true startet
  ihn: 220 ms Ausdehnen, dann Impuls an alle vier Nachbarn (Impulssteine pulsieren weiter,
  Kisten werden geschoben, blaue/gelbe Puzzle-Fragmente verschoben), 275 ms Zusammenziehen
  (länger, damit kein Hin und Her entsteht). Hohl: durchlässig, nur aktiv massiv, Murmel
  darin zerspringt. Noch nicht: beweglich, laserempfindlich (steady), verbunden.
- **st_invisible**: massiver, nicht gezeichneter Stein.
- **fl_inverse** (weiß/grau): Haftung −2 – Mausbewegung wirkt umgekehrt.
- **fl_space**: Reibung und Haftung 0 (Murmel lässt sich nicht beschleunigen). Böden mit
  `force_x/force_y` bleiben vorerst draußen.
- **fl_swamp** (`Swamp::get_sink_speed`, `BasicBall::sink`): die Murmel sinkt mit Tempo
  4 · (1 − v/6) ein (schneller als 6 Felder/s steigt sie wieder), bei Tiefe 7 ist sie
  versunken (Klang „swamped“, unsichtbar bis zum Neustart). Gezeichnet mit den 7
  Sink-Bildern; außerhalb des Sumpfs ist die Tiefe sofort 0. Nebenbei: das Murmelbild
  wechselt wie in Enigma je nach Pixelposition zwischen zwei Glanzbildern.
- **fl_hay** (und die anderen FloodStream-Böden): gewöhnlicher Boden. Levels mit
  flutendem Wasser (Zustand FLOODING, `fl_water_source`) bleiben draußen.
- **it_meditation_*** (`Meditation.cc`): Mulden (caldera −3, hollow −2, dent −1) ziehen,
  Hügel (bump 1, hill 2, volcano 3) stoßen ab: Kraft 90 · (Akteur − Feldmitte) im Radius
  0,5 (dent/bump 0,3), der Vulkan hat innen (< 0,3) einen Krater. Gilt für alle Akteure.
  Nachrichten flip, signal, toggle, shovel; ein daraufgeschobener Stein schaufelt sie eine
  Stufe flacher. **Meditieren** (`Meditation::actor_hit`, `ChangeMeditation`): Eine Perle
  (ac_pearl_*), die näher als 0,24 an der Mitte liegt (bei Mulden/Kalderen und Hügeln/Vulkanen
  0,4), belegt die Mulde; nach 1 s gilt sie als eingenommen. Sie verlässt sie beim Wegrollen,
  Springen, Sterben oder Versetzen. Sind alle Perlen eingenommen und alle Mulden mit
  `essential=1` belegt, ist das Level gelöst – auch in Levels mit Oxyd-Steinen. Levels ohne
  Oxyd-Steine sind erlaubt, wenn sie Perlen und Mulden haben; die Statuszeile zeigt dann
  „Perlen eingenommen/gesamt“. Seit 15.11.2026 (Runde 4) genügen statt der Mulden auch
  Gegenstände, die eine hinterlassen (`Explosion::animcb`: it_dynamite, it_landmine →
  it_explosion_hollow → it_meditation_hollow; ein zerbrechender st_spitter; st_dispenser_dynamite):
  Riverside, Turbulencia und Meditation IV sprengen ihre Mulden selbst. Die Regel für ungerade
  Oxyd-Farben (nur Meditationslevel mit echten Mulden dürfen eine einzelne Farbe haben) bleibt.
- **it_landmine** (`Landmine.cc`): explodiert, wenn ein Akteur näher als 0,3 an die Mitte
  kommt oder ein Stein daraufgeschoben wird (Klang explosion2). Die Explosion (50 ms)
  zerschmettert Murmeln im Feld und hinterlässt eine Mulde (it_meditation_hollow), außer
  auf Abgrund, Wasser und Sumpf.
- Gegenstände (Auslöser, Zettel, Wurmloch, Mulde, Mine, Samen) halten Steine nicht mehr auf.
- **it_seed_wood** (`SeedItem.cc`) und **Inventar** (`player.cc`, `Inventory`): Die Murmel
  hebt einen ruhenden Samen auf, wenn ihre Mitte näher als 0,2 an der Feldmitte ist (höchstens
  12 Gegenstände, neue vorn). Linksklick oder Leertaste legt den ersten Gegenstand in das Feld
  der Murmel, wenn dort kein Gegenstand liegt; ohne Gegenstände wechselt der Klick wie bisher
  die Murmel (Yin-Yang). Auf Touchgeräten gibt es den Knopf „Ablegen“. Ein abgelegter Samen,
  ein daraufgeschobener Stein oder die Nachricht grow/signal lässt ihn wachsen: 13 Bilder à
  120 ms, dann st_box_wood_growing (3 × 130 ms; berührte Murmeln zerspringen, ein Stein im
  Feld wird ersetzt), danach eine normale Holzkiste – auf Abgrund, Wasser und Sumpf
  sofort nach den 13 Bildern eine Brücke, ohne erst auszuwachsen (`BoxStone::on_floor_change` fragt nicht
  nach dem Zustand; ab 12.12.2026, vorher 390 ms zu spät). Die übrigen Samen (greenbrown, volcano, hay) und die Oxyd-Sonderregel (Samen auf
  Gitter wird Holzboden) fehlen noch.
- **st_brownie und *_movable** (`StandardStones.cc`, `GlassStones.cc`): einfache Steine mit
  MOVABLE_STANDARD – geschoben wie eine Holzkiste, versinken aber nicht und bauen keine
  Brücke (das kann nur `BoxStone`). Gebaut: st_brownie, st_granite/camouflage/redbrown/
  invisible_movable, st_rawglass/lightglass/darkglass_movable; Schatten nach models-2d.lua
  (sh_round, sh_rawglass, sonst sh_solid). Seit 12.11. auch st_greenbrown_movable (flat siehe
  unten). Offen: plaster, death, stoneimpulse und rotator in der _movable-Form.
- **st_*_hollow** (StandardStone, GreenBrownStone, Plaster-, Flat-, Glassteine mit
  OBJBIT_HOLLOW): sehen aus wie der Grundstein, Akteure rollen hindurch (`STONE_PASS`); für
  andere Steine bleiben sie ein Stein. Der Konverter setzt `hollow` in der Legende, die Physik
  macht das Feld nicht fest. Brillen (it_glasses, die hohle Steine ausblenden) fehlen.
  Seit 14.11. auch zur Laufzeit (Lua `wo[pos] = {"st_lightglass_hollow"}`): der Importer trägt
  das Grundbild als Art ein, der Lua-Host macht das Feld hohl, weil der Artname auf `_hollow`
  endet; ein später gesetzter fester Stein hebt das wieder auf (Psycho Pushing, One Way Ticket).
- **st_boulder** (`BoulderStone.cc`): rollt in seine Richtung (Standard Nord), gesteuert vom
  Ende jedes Animationsdurchlaufs (3 × 120 ms): frei → ein Feld weiter (Murmel im Zielfeld
  zerspringt), sonst warten. Beim Ankommen und beim Drehen erhält der Stein davor einen
  Auslöser – ein Oxyd-Stein öffnet sich dann wie bei einem Treffer. Auf einem Abgrund
  stürzt er ab (Sturzanimation, dann weg), Wasser hält ihn nicht auf. Die Murmel kann ihn
  nicht schieben; Impulssteine bewegen ihn. Nachrichten turn, turnback, flip
  (counterclock). Der Zauberstab kehrt ihn um. Der Impuls eines Rotators dreht ihn erst in die
  Stoßrichtung und schiebt ihn dann (`BoulderStone::on_impulse`, ab 12.12.2026); vorher rollte er zurück.
  Offen: Licht (Laser).
- **it_magicwand** und Inventardrehung (`SimpleItems.cc`, `player.cc`): gewöhnlicher
  Gegenstand (Aufheben unter 0,3 zur Feldmitte, bei jedem Schritt – wie in Enigma wird ein
  abgelegter Gegenstand nahe der Mitte sofort wieder aufgehoben). Er wirkt, wenn er vorn
  liegt (`WieldedItemIs`): Ein Treffer dreht Felsbrocken und farblose Einbahnsteine um;
  blaue Puzzlesteine explodieren zuerst als Cluster, sonst verschieben sie sich, sonst
  rotiert die Reihe. Rechtsklick, Tab oder „Drehen“ rotiert das Inventar
  (`Inventory::rotate_left`). Die Leiste zeigt „Hand: …“ und den Rest.
- **Hohle Puzzlesteine** (`PuzzleStone.cc`, OBJBIT_HOLLOW): Die Murmel rollt hindurch, ein
  Treffer bewirkt nichts, beim Verschieben zerdrücken sie keine Murmel; mit ihrem Cluster
  bewegen, rotieren und explodieren sie wie andere. Bilder `st_puzzle_*_hollow`, Schatten
  `sh_puzzle_hollow`. Der Export (enigma-web 0d6063b4, Lauf 43209170049) schreibt dafür
  `$hollow` (das Flag steht in Enigma nicht in der Attributliste). Hinweis: Jeder Export hält
  Enigmas Zufall eines Ladevorgangs fest (Oxyd-Farben, Zufallsstarts, gemischte Puzzles); ein
  neuer Export ändert diese Varianten.
- **st_oxyd_e** (`OxydStone.cc` setClosedModel, models-2d.lua): Geschmack „e“ benutzt Bilder,
  Animationen und Schatten von „b“; geschlossen sieht er zuerst aus wie „b“, nach dem ersten
  Öffnen zeigt er seine Farbe durch ein Guckloch (b-offen + Farbpunkt + Maske `st_oxyde`).
  `st_fake_oxyde` wird wie `st_fake_oxydb` gezeichnet.
- **Nachrichten an Oxyd-Steine** (`OxydStone.cc`, `StateObject.cc`): Benannte Oxyd-Steine
  bekommen einen unsichtbaren Stellvertreter `st_oxyd_ref` (Ziel für Auslöser, Schalter,
  Lua). open/on/signal 1 öffnen wie ein Treffer (`tryOpen`), close/off/signal 0 schließen
  einen einzeln offenen Stein, toggle wechselt, closeall schließt alle, shuffle mischt die
  Farben aller geschlossenen Steine neu (gleichverteilt; Enigmas Mischregeln aus
  `wo:shuffleOxyd` bleiben unberücksichtigt). `oxydcolor` „%3“ gilt wie in `Value::toInt`
  als 3.
- **it_spring / it_spring_keep / it_spring_drop** (`SimpleItems.cc` Spring, `Balls.cc`
  JUMPING): aufhebbar (Radius 0,3). Klick/Leertaste mit der Feder vorn: Die Murmel springt
  (`keep` bleibt im Inventar, `drop` wird abgelegt – nur wo kein Gegenstand liegt). Ein
  Sprung dauert so lange wie die Animation (Ping-Pong aus 4 Bildern à 70 ms = 0,56 s). Im
  Flug (`World::get_local_force`, `Actor::think`): keine Maus-, Boden- oder Gegenstandskraft,
  keine Reibung, kein Bodenkontakt (Abgrund, Wasser, Sumpf wirken erst nach der Landung),
  keine Auslöser, Minen oder Aufheben, keine Zusammenstöße mit Gegnern; globale Kräfte,
  Wurmlöcher und Steine wirken weiter. Klang `boink`.
- **st_chameleon** (`ChameleonStone.cc`): zeigt das Bild des Bodens darunter (verdeckt
  Gegenstände dort), Akteure rollen hindurch (`STONE_PASS`), andere Steine können nicht
  hinein.
- **Leben und it_extralife** (`player.cc`, Nutzerentscheidung 12.11.: Enigmas Regel für die
  Enigma-Levels, Murmels eigene Levels behalten unbegrenzte Leben): Ein neues Spiel
  (Levelauswahl, Neustart) beginnt mit zwei Extraleben im Inventar (`ProvideExtralifes`,
  sonst keine); nach einem gewonnenen Level werden die übrigen ins nächste mitgenommen
  (`PrepareLevel`). Jeder Tod kostet eins (außer `InfiniteReincarnation`). Ohne Extraleben
  beginnt das Level als neues Spiel. Bei `ConserveLevel = false` startet nach einem Tod das
  ganze Level neu (das Leben ist verbraucht). Extraleben sind Gegenstände: aufheben,
  ablegen (Klick, wenn eines vorn liegt), drehen. Mit zwei Murmeln liegt der Yin-Yang
  als Gegenstand vorn im Inventar (`AddYinYang`), ein Klick damit wechselt die Murmel.
  Der Importer übernimmt `ConserveLevel`, `ProvideExtralifes`, `InfiniteReincarnation`
  (bei API-1-Levels per Textsuche). Offen: Ist eine von zwei Murmeln ohne Leben tot,
  wechselt Enigma zur anderen statt neu zu starten.
- **ac_pearl_white / ac_pearl_black** (`Balls.cc` Pearl): weitere Kugeln des Spielers
  (Radius 13/64, Masse 0,7, `adhesion` 1, `controllers` 3 – sie folgen immer der Maus, der
  Yin-Yang wechselt nur zwischen den Murmeln). Sonst wie Murmeln: fallen, zerspringen,
  sinken, lösen Auslöser aus, heben Gegenstände auf, kosten beim Tod ein Extraleben;
  Gummibänder und `velocity_x/_y` aus dem Level gelten. Bilder `ac_pearl_*`, `sh_pearl`,
  Fallanimation 70 65 60 55 50 ms. In Murmels Physik sind sie Einträge in `marbles` mit
  `pearl: true`. Levels ganz ohne schwarze Murmel (meist Meditation): Der Konverter macht die
  erste Perle zur Hauptkugel (`mainPearl`, Start, Akteurindex 0 für Gummibänder); sie bleibt
  eine Perle und wird im klassischen Stil als Perle gezeichnet (die 3D-Ansicht zeigt die
  aktuelle Kugel weiter im Themenstil). Weitere schwarze Murmeln gehören wie in Enigma Spieler 1
  und folgen der Maus zusammen mit der aktuellen schwarzen Kugel (`follow`); der Yin-Yang
  wechselt nicht zu ihnen.
- **Weiße Murmel ohne Yin-Yang** (Levels ohne `el:network`): Sie gehört Spieler 2
  (`controllers` 2) und ist im Einzelspiel eine passive Kugel ohne Mauskraft; der Yin-Yang
  fehlt. Sie hat eigene zwei Extraleben (Spieler 2); ohne Leben bleibt sie liegen, außer
  sie ist `essential` – dann beginnt das Level neu. Mehrere weiße Murmeln (ohne Netzwerkspiel)
  sind ebenso alle passiv; mit Netzwerkspiel werden sie weiter abgelehnt.
- **Steuerung und Besitzer** (`controllers`, `owner`; `tools/lib/steuerung.mjs`): Der Import schreibt
  beides nur, wo es von den Regeln oben abweicht. `controllers` ist eine Bitmaske: 1 = rollt, wenn
  Spieler 1 am Zug ist, 2 = Spieler 2, 3 = immer, 0 = nie (Perlen und Killer, die nicht mitrollen:
  Step gently!). Hauptkugel ist eine, die Spieler 1 steuert (- Snow White -: die weiße Murmel, nicht
  die Perle). Hat Spieler 2 nur Perlen (More Gaps I), wechselt das Yin-Yang zu dessen erster Perle.
- **Yin-Yang ohne Netzspiel:** Liegt es im Export in einem Startinventar (Step gently!, Cross Mail),
  bleibt es dort; sonst gibt es nur in Levels mit `el:network` eines von Murmel.
- **Auslöser unter Steinen** (`Trigger::updateIState`): Jeder Stein drückt, der nicht schwebt
  (`Stone::is_floating`: Türen, Gitter, Einbahn- und Durchlasssteine, hohle Steine).
- **Gegenstand in der Hand** (`player::WieldedItemIs`): Es zählt der des Spielers, dessen Murmel den Stein
  trifft, nicht der der gesteuerten. Den Gummibandstein schiebt nur der Zauberstab; das Band geht mit.
- **Rotoren `attacknearest` / `prefercurrent`** (`RotorBase::think`): nur die nächste Kugel
  jagen; alle 0,8–1,6 s mit Wahrscheinlichkeit `prefercurrent` nur die gesteuerte Murmel.
  (Wurde vorher vom Importer weggelassen; außer Persecution Mania nutzt kein Level es.)
- **st_passage_black / st_passage_white** (`PassageStone.cc`): Nur ein Akteur der eigenen
  Farbe kommt durch (Murmeln, Perlen, Killer); Rotoren und Kreisel prallen ab, Kisten
  können nicht hinein. signal/toggle und der Auslöser eines Felsbrockens wechseln die
  Farbe, open/on → weiß, close/off → schwarz. Form (square, slash, cross, frame,
  backslash) liefert der Export seit enigma-web 701939f7 als `$flavor` (Lauf 43234502499;
  neuer Export = neue Zufallsvarianten). `blockAt` kennt dafür die Farbe des Akteurs.
- **wo["FallenPuzzle"]** (`PuzzleStone.cc`, `server::FallenPuzzle`): Boden, den ein in Wasser
  oder Abgrund versunkener Puzzlestein hinterlässt (Standard fl_gray). Ein Bodenname gilt
  direkt; „=key“ heißt `enigma.settile(ti[key])` – der Importer löst die Kachel über die
  Lua-Schicht auf (`__describetile`). Gegenstände dort (it_strip, it_pipe) fehlen noch.
- **it_yinyang als Gegenstand, Inventar je Spieler** (`SimpleItems.cc` Yinyang,
  `player.cc`): Jeder Spieler hat ein eigenes Inventar mit eigenen Extraleben; was eine
  Kugel aufhebt, gehört ihrem Besitzer (weiße Murmel = Spieler 2, schwarze Murmel und
  Perlen = Spieler 1). Ein Yin-Yang im Inventar wechselt per Klick zum anderen Spieler
  (`SwapPlayers`), auch zu einer sonst passiven weißen Murmel; angezeigt wird das
  Inventar des aktuellen Spielers. Netzwerk-Levels geben beiden Spielern zu Beginn einen
  Yin-Yang (`AddYinYang`). Hat Spieler 2 keine Leben mehr, bleibt die weiße Murmel liegen
  und die Steuerung geht an Spieler 1 zurück.
- **st_swap** (`SwapStone.cc`): Ein kräftiger Stoß (oder ein Impuls) lässt ihn mit dem Stein
  dahinter den Platz tauschen – Objektsteine wie Mauern der Karte; ohne Stein dahinter
  passiert nichts. 0,1 s Richtungsbild (st_swap_n/s/e/w). Abweichung: Mit Oxyd-Steinen
  tauscht er in Murmel nicht (deren Platz ist dort fest mit der Paarlogik verbunden).
- **st_blocker / it_blocker** (`BlockerStone.cc`, `BlockerItem.cc`): eine Objektklasse mit
  Phasen. Als Stein (fest; beim Wachsen blockiert er, Kugeln darin zerspringen außer mit
  `autoclose`) schrumpft er auf open/signal 1/Felsbrocken-Auslöser in 3 × 60 ms zum Gegenstand
  (Aktion true), als Gegenstand wächst er auf close/signal 0 wieder (Aktion false). Der
  Gegenstand merkt sich Steine darauf: Ein Felsbrocken auf einem frisch geschrumpften Blocker
  (0,5 s) sperrt ihn (bleibt offen), auf einem ruhenden entsperrt er ihn (wächst, sobald der
  Felsbrocken weg ist); andere Steine sperren. `autoclose` schließt hinter einer Kugel.
  `isItem()` zählt offene Blocker als Gegenstand, sonst als Stein.
- **st_rotator_cw/_ccw(_movable)** (`RotatorStone.cc`): dreht sich ständig (8 Bilder à 70 ms);
  nach jeder Umdrehung merkt er sich die vier Nachbarsteine und stößt 0,1 s später jeden, der noch
  dort liegt, um sich herum (im Uhrzeigersinn: West → Nord …; gegen: umgekehrt) – mit Stone
  ::send_impulse wie ein Impulsstein. Neues Licht kehrt die Drehrichtung um, der Schraubenschlüssel
  auch; bewegliche werden geschoben (auch bewegliche Spiegel nehmen jetzt Impulse an).
- **st_pull** (`PullStone.cc`): wie st_swap, aber entgegen dem Stoß – er kommt zur Kugel, auch auf
  freien Boden (nicht aus dem Level). Kugeln im Zielfeld werden ins alte Feld versetzt (auf
  dessen Ränder 0,01–0,99 begrenzt, ohne Tempo). Lichtdurchlässig. Bilder st_pull, Schatten
  sh_rawglass bzw. sh_pull1–4 während der 0,1 s Bewegung.
- **st_fourswitch** (`FourSwitch.cc`): Jeder Treffer dreht ihn eine Richtung weiter (im
  Uhrzeigersinn, `counterclock` umgekehrt); auch signal (ungerader Wert, API 1 jeder),
  toggle und ein fallender Felsbrocken-Auslöser. Mit `target_0`…`target_3` erhält die alte
  Richtung false (nicht beim ersten Drehen), die neue true; mit `target` geht die neue
  Richtung als Zahl an das Ziel (`orientate` an Felsbrocken, Zahl an Lua-Rückrufe; API 1:
  true für West/Ost). Nachrichten tragen dafür optional einen Zahlenwert.
- **Lua-Ergänzungen:** Gruppen sind als Iterator aufrufbar (`for o in group do`); setzt ein
  Rückruf Kacheln, nimmt der Importer die unterstützten Arten aller `ti`-Einträge auf
  (Kacheln in eigenen Tabellen wie `floors[dir]`).
- **st_redfiber, st_lightglass, st_darkglass** (`GlassStones.cc`): feste Steine; sie lassen
  nur Laser bzw. unsichtbare Akteure durch, beides gibt es in Murmel nicht.
- **st_flat_movable** (`FlatStone.cc`): wie eine Kiste geschoben; auf Abgrund, Wasser oder Sumpf
  verschwindet er ohne Brücke (on_floor_change). **st_plop** (`SimpleStones.cc` PlopStone,
  Bild st_plop_slate) ebenso.
- **st_chess_black / st_chess_white** (`ChessStone.cc`): Eine Murmel seiner Farbe, die eine Seite
  kräftig trifft (GetPushDirection) und dabei quer schneller als 1,5 rollt, lässt ihn wie einen
  Springer ziehen (2 in Stoß-, 1 in Querrichtung; 5 × 120 ms Verschwinden/Erscheinen). Ein
  Schachstein der anderen Farbe am Ziel wird geschlagen (20 Versuche à 0,1 s), andere Steine
  blockieren. Abgrund: fällt, Sumpf: versinkt (5 × 500 ms). Zauberstab, flip und signal
  wechseln die Farbe. Die Physik gibt dafür die Geschwindigkeit der Murmel weiter.
- **st_blur_straight / _cross / _magic** (`SimpleStones.cc` BlurStone): Ein Treffer einer Murmel
  macht ihn zum Durchlass-Stein – „straight“ in ihrer Farbe, „cross“ in der anderen; „magic“
  (sieht aus wie cross) nur mit dem Zauberstab (Pinsel fehlt noch).
- **it_vortex_open / _closed** (`Vortex.cc`): Ein offener Strudel verschluckt eine Murmel,
  deren Mitte näher als 0,25 an seiner Mitte ist, und gibt sie nach 0,4 s aus. Ziele
  (`destination`, alle Einträge) löst der Konverter in Punkte auf: Ziel ist ein Strudel unter
  einem Stein → nach 0,8 s das nächste Ziel; offener Strudel → dort heraus; geschlossener →
  er öffnet sich (4 × 100 ms), dann heraus; belegter oder kein (weiteres) Ziel → zurück aus
  dem eigenen Strudel; kein Strudel am Ziel → die Murmel erscheint dort. Aus einem Strudel
  springt die Murmel heraus (RISING_VORTEX → JUMPING) und wird daher nicht sofort wieder
  verschluckt. `autoopen` öffnet bei Annäherung, `autoclose` schließt nach dem Durchgang;
  open/close/toggle/signal schalten. `scissor` (Standard ab Kompatibilität 1.10) zerschneidet
  die Gummibänder der Murmel; das Wurmloch schneidet nur mit `scissor=true`. Der Strudel
  deckt den Boden bis 0,25 um seine Mitte ab (`covers_floor`).
- **it_ring** (`SimpleItems.cc` Ring): Benutzen tauscht die Plätze mit der Murmel der anderen
  Farbe (`ExchangeMarbles`), sonst kommt die Murmel neu ins Spiel (`RespawnActor`: an der
  Fahne, sonst am Start). **it_spoon**: Benutzen lässt die Murmel zerspringen (`_suicide`); sie
  kommt an der Fahne oder am Start wieder (`inplaceRespawn` wirkt nur mit Fahne oder
  AutoRespawn) und kostet nach Enigma-Regel ein Leben. Beide werden danach abgelegt, wenn dort
  kein Gegenstand liegt (`ITEM_DROP`).
- **it_flag / _black / _white** (`SimpleItems.cc` FlagItem): Ablegen setzt den
  Wiedereinstiegspunkt aller Murmeln seiner Farbe auf die Feldmitte (`SetRespawnPositions`),
  Aufheben löscht ihn; im Level liegende Fahnen wirken erst nach dem Ablegen. Wie in Enigma hebt
  die Murmel die Fahne beim Wiedereinstieg auf ihrer Mitte gleich wieder auf.
- **Aufhebesperre** (`client.cc` → `player::InhibitPickup`): Solange die linke oder rechte
  Maustaste gedrückt ist (in Murmel auch Leertaste und Ablege-Knopf), hebt der aktuelle
  Spieler nichts auf – sonst läge ein abgelegter Gegenstand gleich wieder im Inventar.
- **fl_slope_*** (`SlopeFloor.cc`): konstante Bodenkraft auf Murmeln und Akteure am Boden
  (nicht im Sprung) – Richtung aus der Form (pw/ps/pe/pn gerade, i…/o… Ecken diagonal,
  t… Röhren), normiert, mal `strength` oder `wo["SlopeStrength"]` (WorldProxy → server::SlopeForce,
  Standard 25; bis 15.11.2026 las der Import fälschlich `SlopeForce` und nahm in rund 50 Levels 25;
  API 1 `enigma.SlopeForce` wirkt auch in Enigma nicht); `slope` setzt
  die Richtung, `force_x`/`force_y` ersetzen alles. Der Konverter legt die Kraft je Feld ab
  (`force` in der Legende); jeder andere Boden mit `force_x`/`force_y` wirkt ebenso. Bild aus
  dem 6 × 4-Bogen `fl_slope` (DefSubimages spaltenweise). Wechselt der Boden zur Laufzeit,
  entfällt die Kraft – außer der neue Boden hat selbst eine: Seit 15.11.2026 (Runde 4) zieht ein
  Gefälle, das Lua während des Spiels legt, wie eines der Karte (Form bzw. `slope`, `strength`
  oder der aktuelle `SlopeStrength`; `force_x`/`force_y` jedes Bodens ebenso; `floorForce` in
  `luahost.ts`). Vorher hatten solche Gefälle keine Kraft – das ändert das Spiel in allen Levels,
  deren Rückrufe Gefälle legen (Liste im PR zu Runde 4). API 1 `fl-gradient` mit `type` aus
  einer Variablen (Tilt Board: `{type = gdir}`) darf jede Form setzen. Die 3D-Ansicht zeigt Gefälle nicht.
  `wo["SlopeStrength"] = …` während des Spiels (ab 15.11.2026) skaliert die Kraft aller Gefälle
  vom alten auf den neuen Wert. Abweichung: Gefälle mit eigener `strength` behielte Enigma bei;
  solche Levels lehnt der Import ab, wenn ein Rückruf die Stärke ändert. Ein Gefälle bei Stärke 0
  kann Murmel nicht hochskalieren. (Pipes and Plumbing, andreas27_2, das es nutzt, bleibt gesperrt:
  seine Rohrpost-Banane fehlt im Export, siehe „Bekannt kaputte Levels“.)
- **st_actorimpulse / _invisible** (`ActorImpulseStone.cc`): fester Stein; berührt ihn eine
  Murmel (auf ihn zu), bekommt sie einen Stoß weg von seiner Mitte: `distortedVelocity`
  (Richtung × `hit_strength` bzw. `strength`, Standard BumperForce 200, Verzerrung
  `hit_distortion_xx/xy/yx/yy`), wirksam als forceacc × 6 für einen Physiktakt. Danach pulsiert
  er 180 ms (PingPong über 3 Bilder à 30 ms) und stößt solange nicht. Der unsichtbare zeigt sich
  nur beim Pulsieren (Brille und Pinsel fehlen). Ein Felsbrocken, der auf ihn zurollt, kehrt um.
  Enigmas Klangsatz hat keine Datei „bumper“, daher stumm. Andere Akteure prallen noch nicht ab.
- **fl_bridge(_gc/bw/bs/be/bn)** (`BridgeFloor.cc`): Bodenart `fl_bridge_<gc|bw>_open/closed`
  (bs/be/bn mit den bw-Bildern) plus ein Objekt `fl_bridge` außerhalb des Zellrasters. Offen und
  während des Öffnens/Schließens (gc 10, sonst 9 Bilder à 70 ms) fällt jede Kugel hinein
  (`isDeadly`); ein nicht hohler Stein schließt sie, ohne Stein öffnet sie sich wieder, außer sie
  wurde ausdrücklich geschlossen. open/on/close/off/signal/toggle; eine laufende Animation kehrt
  um. Standard offen. Zur Laufzeit (ab 15.11.2026, `wo[pos] = {"fl_bridge_bw", "name", state = …}`)
  legt der Lua-Host Boden und Objekt genauso an (Name am Objekt, `state` CLOSED/OPEN); setzt Lua
  einen anderen Boden auf die Zelle, verschwindet das Brückenobjekt mit. Freigeschaltet: Bizarro
  World (duffy73_3, Fallen wechseln zwischen Brücke und Scheinabgrund).
- **fl_scales_*** (`ScalesFloor.cc`): Der Konverter legt den Grundboden des Geschmacks
  (brick, bridgewood, concrete, darkgray, gray, platinum) und ein Objekt `fl_scales` an, das nicht
  im Zellraster steht (weder Stein noch Gegenstand). Gedrückt, wenn ein nicht hohler Stein darauf
  liegt oder die Masse der Kugeln im Feld (Murmel 1, Perle 0,7, nicht im Sprung) `min`
  (Standard 1,8) erreicht – eine Murmel allein reicht nicht. Wechsel: Aktion true/false und
  Klang wie beim Auslöser; der Anfangszustand löst nichts aus. Bild `fl_scales` 0/1 über dem
  Grundboden. Gegner, die nicht springen, zählen mit ihrer Masse
  mit und drücken auch Auslöser (it_trigger), wie jede Kugel in Enigma (ab 12.12.2026).
- **it_crack_i/s/m/l(_water)** (`Crack.cc`): Betritt eine Kugel (nicht im Sprung) das Feld,
  wächst der Riss mit Wahrscheinlichkeit `fragility` (Standard `wo["Fragility"]` 1; unsichtbare
  auch mit `spreading`) eine Stufe; bis „groß“ bekommen die vier Nachbarböden (nicht Abgrund,
  Wasser, Sumpf) mit `spreading` (Standard `wo["CrackSpreading"]` 0,5) einen unsichtbaren Riss
  bzw. reißen weiter (nicht bei Wasserrissen). Aus „groß“ zerfällt der Boden in 5 × 120 ms zu
  Abgrund (Wasserriss: Wasser). Nachrichten crack/ignite. Enigmas Klänge dafür sind leer.
  Offen: Trümmer bei Explosionen, Bodenattribut `fragility`.
- **Laser** (`laser.cc`, `LaserStone.cc`, `MirrorStone.cc`): `st_laser(_n/e/s/w)` strahlt
  eingeschaltet in seine Richtung (Standard Ost; on/off/toggle/signal, orientate/turn/turnback).
  Alle 10 ms (Enigmas Tick) werden die Strahlen neu berechnet: feldweise, Steine halten auf
  (durchsichtig: hohle Steine, Glas außer dunklem Glas und Perlen, Gitter, Durchlass-Steine,
  offene Türen, hohle Puzzles, bewegliches Roh-/Hellglas), jeder Gegenstand stoppt den Strahl.
  Spiegel (`st_mirror_slab/triangle/sheets` mit Richtung, `t` durchscheinend, `m` beweglich,
  `c` gegen den Uhrzeigersinn) lenken nach Enigmas Tabelle `emissionDirections` um; ein Treffer
  dreht sie (bewegliche werden vorher geschoben), Felsbrocken-Auslöser und `signal` 1 auch.
  Eine Kugel näher als 0,21 an der Strahlachse zerspringt (`_laserhit`). Neues Licht öffnet
  Oxyd-Steine, dreht Felsbrocken um und startet Impulssteine; die erste Berechnung löst nichts
  aus. Auf Strahlfelder kann nichts abgelegt werden. Klänge st-laser, st-mirrorturn.
  **Beweglich per Attribut** (ab 13.11.2026): `movable = true` setzt in Enigma nur das Flag
  `OBJBIT_MOVABLE`; der Export (enigma-web `level-export` 420a9755) liefert es als `$movable`. Der
  Konverter macht daraus `movable = true` (Spiegel, Rotatoren, Todessteine) bzw. für gewöhnliche Steine
  die `_movable`-Art (z. B. st_rawglass → st_rawglass_movable). Ältere Exporte ohne `$movable`
  ergeben feste Spiegel.
  **st_laserswitch** (`LaserSwitch.cc`): an, solange Licht auf ihn fällt (Aktion true), sonst
  aus (false); der Anfangszustand löst nichts aus. Bild aus = st_oxydb, an = st_quake pendelnd
  à 50 ms; Treffer klingen metallisch.
  **st_lightpassenger(_on/_off)** (`LightPassengerStone.cc`): eingeschaltet und beleuchtet rutscht er
  alle `interval` (0,05 s) ein Feld in Laufrichtung des Lichts; blockiert stößt er beim nächsten Mal
  den Stein davor an; bei Licht aus beiden Achsen bleibt er bei seiner Richtung, ohne Richtung
  blinkt er – dann zerschlägt ihn der Hammer. Unbeleuchtet oder aus nimmt er Impulse an.
  on/off/toggle/signal. Offen: Kreuz (it_cross), Pinsel, friction/gradient.
  Offen: Brille; die 3D-Ansicht
  zeichnet keine Strahlen.
- **fl_fake / fl_fake_abyss** (`SimpleFloors.cc` FakeFloor): sieht aus wie Abgrund, trägt aber
  (Reibung 3, Haftung 2). Die 3D-Ansicht zeigt ihn als normalen Boden. fl_fake_trigger fehlt.
- **st_dispenser_bombblack/_bombwhite/_dynamite/_extralife** (`DispenserStone.cc`): ein Treffer legt
  einen Gegenstand ins Inventar (Vorrat `stock`, Standard 1000). Eine Explosion zerbricht ihn
  (7 × 50 ms); danach zerbrechen benachbarte Spender, der Gegenstand im Feld wird gezündet, sonst
  bleibt eine leere Explosion. Axt-Spender fehlt.
- **st_turnstile(_red/_green) + st_turnstilearm_n/e/s/w** (`Turnstile.cc`): Ein Stoß auf einen Arm
  dreht den Drehpunkt (Richtung nach Enigmas Tabelle aus Armseite und Stoßrichtung; grün mit
  Schraubenschlüssel umgekehrt), wenn die überstrichenen Felder frei sind; Arme ohne Drehpunkt werden
  geschoben. Gegenstände im Schwenkbereich werden getroffen, die übrigen Arme stoßen die Steine
  dahinter an, Aktion mit !uhrzeigersinn. Kugeln: Rot nimmt nur die anstoßende Kugel mit, andere im
  Schwenkbereich zerspringen; grün nimmt alle im Schwenkbereich mit (Versatz um 90° gedreht).
  signal/turn/turnback drehen. Arme als blaue Puzzlesteine (st_puzzle1/2/4/8), Klang st-move.
- **st_ice** (`IceBlock.cc`): wie eine Kiste schiebbar, lichtdurchlässig; auf Wasser friert der Boden
  zu Eis und der Block bleibt stehen. Explosion/Zünden: Bruch (5 × 50 ms), dann Eisboden im Kreuz
  (nicht auf Abgrund; Risse und Mulden dort verschwinden). Offen: Mitnehmen gefrorener Gegenstände,
  Schmelzen durch Hitze.
- **st_shogun_* + it_shogun_s/m/l** (`ShogunStone.cc`, `ShogunDot.cc`): Ein Stapel ist ein Objekt mit
  Lochbits (s 4, m 8, l 16). Ein Stoß bewegt den innersten (kleinsten) Ring auf ein freies Feld oder
  in einen Stapel aus nur größeren Ringen; Kugeln dort zerspringen. Ein Shogun-Punkt ist aktiv, wenn
  genau sein Stapel darauf steht (s; s+m; s+m+l), und meldet Wechsel (der Anfangszustand nicht).
  Bild st_shogun nach Lochbits, Schatten des kleinsten Rings. Offen: Löcher n/t/g/u.
- **st_knight + it_sword** (`KnightStone.cc`): Ein Treffer ohne Schwert lässt die Kugel zerspringen; mit
  Schwert in der Hand nimmt der Ritter einen Schaden (Bild st_knight 1–5), nach vier ist er passierbar
  und lichtdurchlässig (Text „All right, we'll call it a draw“). Das Schwert ist sonst ein gewöhnlicher
  Gegenstand (Licht verwandelt es in Enigma in einen Hammer – fehlt).
- **it_seed_hay / it_seed_greenbrown** (`SeedItem.cc`): wachsen wie Holzsamen zu einer Heukiste bzw.
  einem festen Grünbraunstein (Wachstumsbilder 4, 3, 2 ihres Bogens à 130 ms). Heukisten werden jetzt
  mit dem ersten Bild ihres Bogens gezeichnet (vorher der ganze Bogen). it_seed_volcano fehlt.
- **it_umbrella** (`Umbrella.cc`, `Balls.cc` Schild): Benutzen gibt allen Kugeln des Besitzers 10 s
  Schutz (aufaddiert): kein Zerspringen, Fallen oder Versinken; Halo (2 Bilder à 30 ms), in den letzten
  3 s blinkend, Perlen mit kleinem Halo. Licht macht den Schirm in Enigma zur Explosion – fehlt.
  **it_death** (`SimpleItems.cc` DeathItem): zerschmettert jede Kugel in seinem Feld (Bild 4 × 100 ms).
- **it_puller_n/e/s/w** (`PullerItem.cc`): abgelegt dreht er sich 1,6 s (4 × 4 Bilder à 100 ms), dann
  bekommt der Stein auf der Gegenseite einen Impuls in seine Richtung, und er verpufft als leere
  Explosion (Klang explosion2). Offen: Fenster-Innenzug.
- **it_strip_*** (`StripItem.cc`): Steg über Abgrund/Wasser: deckt den Boden in der Feldmitte und zu den
  verbundenen Seiten ab (halbe Breite 0,183 + Tempo/400, höchstens +0,125), dort fällt keine Kugel.
  Bild it_strip nach Verbindungsbits. Offen: friction/adhesion-Attribute, Versinken im Sumpf.
- **st_thief** (`ThiefStone.cc`): Schon eine Berührung lässt ihn auftauchen (7 × 80 ms, Bild
  st_bluegray + thief_template); dann nimmt er einen zufälligen Gegenstand aus dem Inventar des
  Besitzers der Kugel in seinen Beutel und zieht sich zurück. Ein Springer (st_chess), der auf ihn
  zieht, fängt ihn (12 × 80 ms); der Beutel (it_bag) mit der Beute bleibt liegen, Aufheben gibt die
  Gegenstände zurück. Abweichungen: Beutel als Gegenstand im Inventar, Flasche/Betrunkenheit,
  fl_thief fehlen; Enigmas Klang „thief“ fehlt auch dort.
- **st_coinslot(_instant) + it_coin_s/m/l** (`CoinSlot.cc`, `Coin.cc`): Liegt eine Münze vorn
  im Inventar, nimmt der Schlitz sie beim Treffer (Einwurf 18 × 20 ms) und ist dann für
  `interval_s/_m/_l` Sekunden (3/6/12; -2 lehnt ab) an: Aktion true beim Einschalten, false am
  Ende; weitere Münzen verlängern. `instant` zählt die Zeit sofort und nimmt Münzen auch während
  des Einwurfs. Ein daraufgeschobener Stein macht eine Münze größer. Offen: Licht verwandelt
  Münzen (Schirm/Hammer/Extraleben), coin_value in API 1.
- **Explosionen** (`world.cc` SendExplosionEffect/explosion, `Dynamite.cc`, `Bomb.cc`,
  `SimpleItems.cc` Explosion/Debris): `it_dynamite` wird aufgehoben, brennt nach dem Ablegen
  (oder durch Zünden/Licht) 15 × 100 ms und zündet dann das 3 × 3-Feld (Bruchsteine brechen,
  Dynamit/Bomben brennen, Risse reißen); zurück bleibt eine Mulde (auf Eis ein Wasserriss).
  `it_bomb_black/_white` (fest) brennt 9 × 100 ms bzw. explodiert sofort bei Licht oder 10 ms
  nach einem daraufgeschobenen Stein; schwarz: Explosion in Mitte und 4 Nachbarn, Diagonalen
  zünden; weiß: alle 8 Nachbarn mit Trümmern. Explosionsfelder zerstören gewöhnliche Gegenstände
  (stärkere gewinnen), brechen Fensterscheiben zur Explosion hin und lassen Kugeln zerspringen;
  nach 50 ms bleibt je nach Stärke nichts, eine Mulde, ein Wasserriss oder Trümmer (8 × 50 ms,
  Kugeln fallen hinein, danach Abgrund/Wasser). Klänge explosion2 (Dynamit), explosion1 (Bomben).
  Offen: Feuer, Kanonenkugeln, Spender.
- **st_break_* + it_hammer** (`BreakStone.cc`, `Hammer.cc`): Mit dem Hammer in der Hand zerschlägt
  ein Treffer plain, oxydc und boulder, black/white nur mit einer Kugel dieser Farbe; ein
  Felsbrocken zerbricht st_break_boulder, Laserlicht alle außer bug. Bruchanimation 10 × 50 ms
  (laser/bug: st_flat_break 6 × 50 ms), Klang explosion0. Der Hammer ist sonst ein gewöhnlicher
  Gegenstand. Offen: Hammer im Licht wird zum Schwert, ac_bug.
- **st_window(_n/e/s/w…)** (`WindowStone.cc`): Scheiben (3/32 dick) an den Seiten aus
  `$connections` bzw. der Endung; sie halten Kugeln von beiden Seiten auf (`blockAt` mit Flag
  `PANES`). Treffer: Impuls = Tempo zur Scheibe × Masse; > 35 zerspringt die Kugel, > 22
  (mit Hammer 15) bricht die getroffene Scheibe, ohne Scheiben verschwindet der Stein; `secure`
  (grün) bricht nie. Bild st_window_blue/_green nach Seitenbits, Schatten sh_window je Seite.
  Offen: Kratzer (Ring), Verschieben mit dem Schraubenschlüssel, Bruchanimation, Explosionen.
- **st_key + it_key** (`KeySwitch.cc`, `SimpleItems.cc` Key): Ist der Schalter aus und liegt
  der Schlüssel mit gleichem `code` vorn im Inventar des Besitzers der Kugel, nimmt ein Treffer
  ihn und schaltet ein (Aktion mit true); eingeschaltet gibt ein Treffer den Schlüssel zurück
  (wenn Platz ist) und schaltet aus. `secure` (ab 1.10): nichts, solange die Kugel auf einem
  Zielfeld steht. Schlüssel mit Code heißen im Inventar `it_key_<code>`; Bilder `st_key_on/off`
  (Bild = Code 1–8, außer `invisible`), am Boden immer `it_key`.
  **st_floppy + it_floppy** (`FloppySwitch.cc`): derselbe Ablauf mit der Diskette (ohne Code);
  Bilder st_floppy_on/off.
- **it_sensor / _inverse / _exit / _filter0 / _filter1** (`Sensor.cc`): Betritt eine Kugel
  sein Feld, führt er seine Aktion mit `true` aus (inverse: `false`); der Ausgangssensor beim
  Verlassen. Ein Sprung auf derselben Stelle und der Tod lösen nichts aus. Bild 2 × 300 ms,
  dreimal; `invisible` und die Filter werden nicht gezeichnet. Filter geben `signal` 1 weiter.
  Abweichungen: Gegner lösen Sensoren nicht aus; Lua-Rückrufe bekommen `true` statt des
  Akteurs; über einen Sensor springende Kugeln lösen ihn nicht aus.
- **st_fake_quake** (`FakeStone.cc`): sieht aus wie ein Bebenstein und wackelt beim Treffer
  (Klang „st-fakeoxyd“), schließt aber keine Oxyd-Steine und kennt keine Nachrichten.
- **API 1** (Enigma-Kompatibilität < 1.10): Nachrichten werden wie in `api1init.lua`
  umbenannt (ganze MessageRenaming-Tabelle: openclose, onoff, trigger, direction je Empfänger, z. B. onoff am
  Laser → toggle, trigger am Oxyd → open). Aktion `ignite` zündet brennbare Böden, Dynamit, Bomben, Risse. Aktionen `turn` und
  `turnback` gehen an Spiegel (mit `counterclock`), Laser, Felsbrocken und Drehkreuze.
  Auslöser, die schon beim Start gedrückt sind, führen unter 1.10 ihre Aktion aus (`Trigger::message`
  „_init“, zeilenweise). Der Export entsteht genau dann. Türen und Brücken in Bewegung stehen dort
  mit Ausgangszustand (`$state`) und Endzustand (`$settled`, enigma-web 5598408f); der Import nimmt
  den Endzustand, auch für Türen, die ein Lua-Init öffnet. `ObjectWorld.startTriggers` holt nur die
  Lua-Aufrufe nach (Variablen) und lässt Türen und Brücken, wie sie sind. Betrifft
  Khun Phan, Map It Out, Cannonball, No way out?, Step gently!, Quadropolis und Parish Fair.
- **Attribute in Lua:** `color` ist bei Durchlass- und Schachsteinen der Zustand (lesen und setzen,
  Involution). Attribute laufen als Text; `ti[9]` findet deshalb auch die Kachel `ti["9"]` (Cross Mail).
- **ot_wire / `fellows`** (`Wire.cc`, `Stone::propagateImpulse`): Verdrahtete Steine bekommen
  denselben Stoß, nachdem der gestoßene Stein sich bewegt hat; weitergereicht wird er nicht.
  Gezeichnet als lila Linien (Wire::postAddition). `selection` (Überraschung) fehlt noch.
- **Feuer: it_burnable_* , it_extinguisher** (`floors.cc` Fire Handling, `BurnableItem.cc`,
  `Extinguisher.cc`, Enigma-Modus): Feuer (ignited, dann burning, je 8 × 100 ms) lässt Steine darauf
  brennen (Holz-/Heukisten), erhitzt die vier Nachbarn (mit 70 % Gegenstand/Stein, Dynamit und Bomben
  zünden, Risse brechen, st_box_rock blockt; Eis → Wasser → Sumpf → Dünen mit 8 × 240 ms
  Heizanimation) und zündet brennbare Böden (Holz, Heu, Rasen, Samba, Planke … oder it_burnable/Öl,
  Bodenattribut `burnable`) nach dem Feuerzähler. Danach brennt es mit 70 % weiter (`eternal`: immer),
  sonst wird der Boden umgewandelt (Holz/Bast/Planke/Samba/Brücke → Abgrund, Rasen → Dünen) und Asche
  bleibt (nicht auf noash-Böden). Feuer zerschmettert Kugeln. Feuerfeste Gegenstände (Asche, Schaum,
  Dynamit, Bomben, Risse, Mulden, Strudel, Falle) verbrennen nicht, andere werden ersetzt. Der Löscher
  (voll 13, halb 5 Felder) macht Feuer zu Schaum und legt Schaum auf freie Felder; leer fällt er ab.
  Abweichungen: kein Nicht-Enigma-Modus; Türen blocken nur geschlossen; `initfire` wird beim Import
  als brennender Gegenstand gesetzt; Lua-Bodennachrichten (setfire, stopfire, heat) fehlen.
- **Ungerade Zahl Oxyd-Steine** (`OxydStone::initColors`): Zufallssteine ("?") ergänzen zuerst feste
  Farben ohne Partner, dann paarweise freie Farben; ein übriger wird ein Schein-Oxyd (FAKE): Er geht
  nie auf, schließt einen einzeln offenen Stein und zählt nicht zu den Paaren. Bleibt eine feste Farbe ohne
  Partner, lässt Enigma sie stehen; das Level ist dann nur als Meditationslevel (Perlen in Mulden) lösbar
  und wird nur dann übernommen (ab 13.11.2026).
- **Lua: random, obj:is, obj:kind, peepall** (api2init.lua, KindDescriptor::isKind, OxydStone):
  `random` = `math.random`; `is` prüft die Art oder eine Oberart (hier per Präfix: st_oneway passt auf
  st_oneway_black); `peepall` im Levelstart zeigt bei Oxyd-Sorte e die Farben aller Steine außer Schein-Oxyden.
- **Lua wo:add während des Spiels**: `wo:add(YIN/YANG, {"it_…"})` legt einen Gegenstand ins Inventar (it_pipe mit
  `connections` als passendes Rohrstück), `wo:add({"ot_rubberband", anchor1=Kugel, anchor2=Stein/Kugel, …})`
  spannt ein Gummiband (bewegliche Steine werden verfolgt). Andere Objekte zur Laufzeit fehlen.
- **Lua obj:orientate(dir) / obj:turnback()** (auch auf Gruppen): die Richtung reist als Zahl mit (Einbahnsteine,
  Spiegel, Laser, Felsbrocken, Drehkreuzarme).
- **Lua wo:drawMap / drawRect / drawBorder während des Spiels** (api2init.lua): mit einfachen Kacheltabellen (ti) als
  Auflöser; Kartenobjekte, Leserichtungen und res.*-Auflöser fehlen. Der Import erkennt die gesetzten Kacheln an den
  Kartenzeichen und Variablen der Aufrufe. Seit 13.11. (Pentomino, siehe dort) auch mit Auflöser-Ketten
  (`res.autotile`, `res.pento`), Leserichtungen und Karten aus `wo:newMap`.
- **Lua: closeall/peepall/shuffle zur Laufzeit, lib.math.permutation, wo["ConserveLevel"] während des Spiels.**
- **Lua obj:set{…}, wo:fl/st/it(pos), Bodenkraft (force_x/force_y) zur Laufzeit; Puzzlesteine "push_rotate"/"pull_rotate"** (`PuzzleStone.cc`): drehen die Reihe gleicher Farbe in der Richtung vor bzw. zurück.
- **Feuer- und Flutnachrichten an unbenannte Böden** (Lua `fl(pos):setfire()` usw.; bis 15.11.2026
  kannte der Shim `setfire/forcefire/stopfire/heat/ignite` nur an Gruppen, an einem einzelnen Objekt
  brach der Aufruf ab – betraf Double play und Sanssouci) und **wo["ElectricStrength"]** (Standard 15, auch beim Levelstart und während des Spiels).
- **Lua-Tabellen als Attributwerte** (`target = {"a#*", "b#*"}`, `action_3 = {"open", "close"}`): werden zu Tokenlisten „a#*,b#*“ (ot_counter/ot_timer aus wo:add).
- **it_surprise mit "=Taste"**: Der Import löst die Kachel ti[Taste] des Levelskripts auf (Tasten mit Leerzeichen am Ende inklusive); eine Überraschung in der eigenen Auswahl bleibt Überraschung mit derselben Auswahl. Levels, die hohle Puzzlesteine erst zur Laufzeit setzen, werden nicht mehr als „alter Export“ abgelehnt.
- **Nur eine weiße Kugel**: Hat ein Level keine schwarze Kugel und keine Perlen, aber genau eine weiße, ist sie die
  Hauptkugel (Spieler 2, sein Inventar).
- **st_stoneimpulse_steady**: pulsiert immer wieder, solange Laserlicht darauf fällt. **it_explosion(_nil/…)** als
  Gegenstände im Level oder per Skript. Wurmlöcher ohne Ziel werden nur abgelehnt, wenn ein Skript eines setzt.
- **st_flat_breakable / _cracked / _burnable / _breaking, st_plaster_breakable / _movable** (`FlatStone.cc`,
  `PlasterStone.cc`): als Bruchsteine mit der st_flat_break-Animation (6 × 50 ms). Hammer bricht
  breakable und cracked; Laser bricht breakable; Explosion/Zünden bricht breakable und cracked; Feuer
  ("_fire" auf dem Feld, "heat" daneben) bricht burnable. Bilder st_flat, st_flat_cracked, st_flat_fire,
  st_plaster. st_plaster_movable wird wie eine Kiste geschoben. Abweichungen: Stift/Pinsel (brennbar
  machen) und Laser auf feste st_flat (werden rissig) fehlen; st_flat_moveburnable fehlt.
- **Einfache Gegenstände** (`SimpleItems.cc`, `CrossItem.cc`, `Balls.cc`): it_coffee (Tasse, 4 × 150 ms,
  wird nur abgelegt); it_banana (wird abgelegt); it_spade schickt "shovel" an den Gegenstand unter der
  Kugel (Meditationsmulden), ohne Gegenstand fällt er ab; it_brush entfernt Asche, Schaum, zerquetschte
  Kirschen und Kreuze und fällt dann ab; it_cherry macht die Kugel 8 s unsichtbar (mehrfach addiert,
  Tod beendet es): nicht gezeichnet, Rotoren jagen sie nicht, sie geht durch Roh-, Hell- und
  Dunkelglas, Perlensteine, blaue Fenster und bewegliches Rohglas; abgelegt oder von einem Stein
  getroffen wird sie (wie die Banane) zu it_squashed. it_cross: bleibt eine Kugel `interval` (10 s)
  darauf, führt es seine Aktion mit true aus; Verlassen bricht ab. Abweichungen: Banane wird unter
  Laserlicht zur Kirsche (Banana::processLight); it_weight fehlt.
- **fl_yinyang_yin / _yang (_invisible)** (`SimpleFloors.cc` YinyangFloor): Reibung 5,2, Haftung 2,0; die Maus
  wirkt nur, solange der passende Spieler am Zug ist (Yin = schwarze, Yang = weiße Kugel). Bild aus dem
  2er-Blatt (sichtbar, unsichtbar).
- **st_polarswitch** (`PolarSwitchStone.cc`): Glas, das beim Anstoßen (und per on/off/toggle/signal)
  zwischen hell (an, laserdurchlässig) und dunkel wechselt und dabei seine Aktion ausführt; unsichtbare
  Kugeln gehen hindurch.
- **st_barrier** (`BarrierStone.cc`): Kugeln, die den Gegenstand der Sorte (`flavor`, Art oder Oberart) bei
  sich tragen, prallen ab, alle anderen fahren hindurch; "all" hält jede Kugel mit Gegenständen auf;
  it_umbrella gilt auch mit Schutzschild, it_cherry auch unsichtbar. Gezeichnet als st_barrier mit dem
  Gegenstand darauf. Abweichung: it_drop gegen Rotoren fehlt (Gegner fahren immer durch).
- **st_magic_brick / _oxyda / _oxydc** (`MagicStone.cc`): sehen aus wie Ziegel bzw. geschlossene
  Oxyd-Steine; angestoßen wird oxyda zu beweglichem Hellglas, oxydc zu beweglichem Rohglas, brick mit
  Zauberstab zu festem Rohglas.
- **st_ghost_purplemarble / _greenbrown / _break** (`GhostStone.cc`): unsichtbare feste Steine; mit Pinsel
  werden sie zu st_purplemarble bzw. st_break_oxydc, mit Zauberstab greenbrown zu st_greenbrown. Laser
  geht durch (außer purplemarble).
- **st_disco_light / _medium / _dark** (`DiscoStone.cc`): durchfahrbare Abdunklung (Bilder st_disco0..2),
  Nachrichten lighten, darken (alte Levels um 2), signal (1 heller, 0 dunkler um 2).
- **ac_bug** (`BugActor.cc`): kleiner Akteur ohne eigenen Antrieb (Radius 12/64, Masse 0,7), nur
  Bodenkräfte und Stöße bewegen ihn; er schadet der Kugel nicht und zerbricht st_break_bug.
- **st_monoflop** (`MonoFlopStone.cc`): Anstoßen oder on/signal 1 schaltet ihn an (Aktion true, Bild
  st_monoflop_anim 2 × 180 ms); nach `interval` (1,8 s) geht er aus (Aktion false), erneutes Anstoßen
  startet die Zeit neu. st_laserflop(_on) bleibt zudem an, solange Laserlicht darauf fällt (Aktion beim
  Einschalten), und startet die Zeit, wenn das Licht geht; _on beginnt eingeschaltet mit laufender Zeit.
- **st_flash** (`SimpleStones.cc` FlashStone): Anstoßen gibt der Kugel der anderen Farbe die Kraft
  distortedVelocity(Geschwindigkeit, 20) und blitzt (5 Bilder à 50 ms).
- **st_scissors** (`ScissorsStone.cc`): Anstoßen schneidet alle Gummibänder der Kugel; nur wenn eines
  riss, führt die Schere ihre Aktion aus. Bild 130 ms Schnipp. Die vier Nachbarsteine und die `fellows`
  bekommen „_scissors“ (ein st_document zerbricht).
- **st_document / st_pebble** (`SimpleStones.cc` DocumentStone, PebbleStone, ab 13.11.2026): Schere, Stein, Papier.
  Anstoßen zeigt beim Dokument dessen `text` und schickt den vier Nachbarsteinen und den `fellows`
  „_paper“, beim Kiesel „_pebble“. Schere zerschneidet Papier, Papier wickelt den Kiesel ein, der Kiesel
  zerbricht die Schere: der getroffene Stein zerbricht (st_break_plain, 10 × 50 ms) und ist dann weg;
  ein zerbrechender Stein reagiert auf nichts mehr.
- **st_ref** (ab 13.11.2026): ein benannter gewöhnlicher Kartenstein, den eine Aktion mit „kill“ trifft
  (z. B. st_rawglass als Tür in „Bodyguard“), bekommt dieses Bezugsobjekt; „kill“ nimmt den Stein aus der
  Karte, andere Nachrichten wirken nicht.
- **st_rubberband** (`RubberbandStone.cc`): Anstoßen spannt ein Gummiband von der Kugel zur Steinmitte
  (strength, length, threshold, max), falls noch keins zu diesem Stein besteht; `scissor` (Vorgabe true)
  schneidet vorher die anderen Bänder. Abweichung: mit Zauberstab verschieben fehlt.
- **it_rubberband** (`RubberbandItem.cc`): benutzt spannt es ein Band zu `anchor2` (eine Kugel, ein benanntes
  Objekt, "@@Muster" das nächste passende; `scissor` schneidet vorher die anderen) und ist verbraucht; ohne
  Anker oder bei schon bestehendem Band wird es abgelegt. Seine Attribute reisen im Inventar mit.
- **it_drop** (`Drop.cc`): benutzt wird die Kugel für 5 s zu einem steuerbaren Rotor (Radius 22/64): ihre Gummibänder
  reißen, sie fliegt über Abgrund, Wasser, Feuer und Gegenstände, Gegner zerschmettern sie nicht, Schranken mit
  it_drop halten sie auf.
- **st_spitter, ot_cannonball** (`SpitterStone.cc`, `CannonBall.cc`): stößt eine Kugel mit Extraleben an, lädt er
  (550 ms) und schießt eine Kanonenkugel mit ihrer Geschwindigkeit vor dem Abprall (höchstens range/0,56); sie
  fliegt 0,56 s. Beim Aufschlag: Stein → "_cannonball" (Oxyd öffnet, Kanonenstein zerbricht zu einer Mulde
  außer secure, Eis bricht, Impulsstein stößt, Puzzle explodiert, Braunpyramide verschwindet); sonst ein
  zerstörbarer Gegenstand oder Boden → Explosion mit Bruch; Dynamit/Bomben explodieren, Risse brechen;
  auf festem Boden zerschellen Kugeln dort. Nachricht "spit" fehlt.
- **st_yinyang (_instant/_active/_inactive)** (`SimpleStones.cc` YinyangStone): Anstoßen (oder eine Kanonenkugel)
  dreht ein ruhendes (6 × 140 ms), dann wechselt die gesteuerte Kugel (instant: sofort) und es führt seine
  Aktion aus; danach ist es inaktiv, mit `loop` wieder ruhend.
- **st_jamb_black / _white** (`JambStone.cc`): fester Türpfosten; ein "signal" von einem Stein gibt er an die
  Nachbarsteine weiter: in der Zeile (bzw. Spalte) des Absenders mit 1, an die beiden anderen mit 0.
  Hat ein angestoßener Stein die Aktion "hit", reagiert der Pfosten nur auf eine Kugel seiner Farbe.
  Abweichung: Signale von Gegenständen mit Akteur-Farbe (Sensoren) fehlen.
- **Fenster "inner_pull"** (`WindowStone::tryMoveWindowFace`, Aktion z. B. eines Vierfachschalters mit Richtung):
  die gegenüberliegende Scheibe wandert auf die gezogene Seite, falls dort keine ist und kein Hindernis daneben;
  ein aufnehmbarer Gegenstand im Feld rutscht mit (oder wird zerquetscht). Abweichung: Kugeln werden nicht mitgeschoben.
- **Benannte Böden als Ziele** (fl_ref): Aktionen forcefire, setfire, stopfire, heat, ignite an Böden; toggle/on/signal
  startet die Flut auf Wasser- und gerahmten Böden. **Aktion kill**: das Zielobjekt verschwindet.
- **it_bottle_idle / _broken** (`Bottle.cc`, `world.cc` drunkenMouseforce): Trinken macht 5 s betrunken (die
  Steuerkraft dreht sich um π·(0,3·b1 + 0,15·b2), wechselnd jede Sekunde bzw. Fünftelsekunde), dann wird die
  Flasche abgelegt. Ein Stein darauf zerbricht sie; zerbrochen zerschmettert sie Kugeln auf dem Boden, ist
  nicht aufnehmbar, der Pinsel entfernt sie. Flaschen mit Text (Botschaft) fehlen noch.
- **it_pin** (`actors.cc` spikes): wer die Nadel trägt, hat Reibung + 7.
- **it_glasses / _broken** (`GlassesItem.cc`): trägt der aktuelle Spieler eine Brille, sieht er unsichtbare
  Todessteine, und hohle Glas-, Grünbraun-, Gips- und Flachsteine verschwinden. Ein Stein darauf zerbricht
  sie. Abweichung: versteckte Lichtpassagiere werden noch nicht sichtbar.
- **ac_horse** (`HorseActor.cc`): Radius 24/64, Masse 1,2, schadet nicht, kann an Gummibändern hängen. Mit Zielen
  (`destination`, seit Export ef0a1ce6 als $destination) reitet es mit Kraft `strength` (10) eines nach dem anderen
  an; näher als 0,2 (`steady` false: 0,1, bremst rechtzeitig) gilt das Ziel als erreicht, mit `loop` von vorn.
  Ab 15.11.2026 (`Horse::updateTarget`): am erreichten Ziel ruft das Pferd seine Aktion – nur eine
  Lua-Funktion als `target` (Aktion leer oder `callback`), Absender ist das Pferd –, erst danach zählt
  es zum nächsten Ziel weiter, genau wie Enigma (setzt der Rückruf neue Ziele, beginnt der Zähler bei 0
  und wird noch erhöht; ohne `loop` hält das Pferd danach an, bis Lua wieder Ziele setzt). Lua darf
  `destination` (Position, Namen, Liste oder nil), `destidx`, `strength`, `steady` und `loop` ändern.
  Jedes Ziel liegt wie bei `getDestinationByIndex` in der Zellmitte (`centeredPos`), auch im Export;
  Namen, die nichts benennen, fallen weg. Exportierte Ziellisten trennt der Export mit „;“ (eine
  Position selbst ist „x,y“; bis 15.11. zerlegte der Import sie am Komma und lehnte Ariadne ab).
  Prallt das Pferd vom Stein im Zielfeld ab, gilt das Ziel als erreicht (`Horse::afterStoneBounce`, ab
  12.12.2026). Ein Pferd mit `owner` benutzt beim Anstoßen den Gegenstand in der Hand dieses Spielers
  (Enignimm: es dreht Felsbrocken mit seinem Zauberstab), eines ohne Besitzer keinen. Pferde mit
  anderer Aktion werden weiter abgelehnt. Freigeschaltet: Ariadne
  (andreas40_2), Pairs II (ssch02_1), Rainbow~Meditation II (mecke72_1, Ziel „ho2“ gibt es nicht).
- **st_portal_horse / _pearl** (`PortalStone.cc`): schwebender Stein, nur das Pferd (bzw. die weiße Perle)
  fährt hindurch, alle anderen prallen ab.
- **Gummibänder an beweglichen Steinen** (Kisten, Felsbrocken, Puzzle …): das Bandende folgt dem
  Steinobjekt (über seine $id); ist der Stein weg, bleibt es an der letzten Stelle.
- **Flut** (`FloodStream.cc`): fl_water_source und flutende Wasser-/gerahmte Holz-, Heu- und Felsböden
  versuchen nach `interval` (0,2 s) einmal, ihre vier Nachbarn zu fluten (soweit der Stein darauf es
  zulässt; Kisten ja, feste Steine nein): Wasser und gerahmte Böden fluten mit, Böden mit `floodable`
  werden zu flutendem Wasser (Risse und Brennbares darauf verschwinden, eine Kiste sinkt und wird zur
  Brücke, die weiterleitet). Bewegt sich ein Stein, prüfen flutende Nachbarn erneut.
- **st_mail_n/e/s/w, it_pipe_*** (`MailStone.cc`, `PipeItem.cc`): Rohrstücke sind aufnehmbare
  Gegenstände. Stößt eine Kugel mit Gegenständen an einen Briefstein, folgt der erste Gegenstand den
  Rohren ab der Steinrichtung und fällt im ersten Feld ohne passendes Rohr ab (wie abgelegt, mit
  dessen Wirkung), falls dort nichts liegt; kaputte oder kreisförmige Rohre schicken nichts.
- **st_volcano / _active, it_seed_volcano** (`VolcanoStone.cc`): Ein Vulkansamen wächst (13 × 120 ms, noch
  durchfahrbar), dann wächst der Stein (3 × 80 ms, zerschmettert Kugeln) und bebt aktiv (16 × 50 ms je
  Zyklus). Je Zyklus breitet er sich mit je 30 % in freie Nachbarfelder aus und erlischt mit 5 % zu einem
  flachen Stein (`secure`: erst wenn alle freien Nachbarn versorgt sind). Kugeln in aktiven, wachsenden
  oder brechenden Vulkanen zerschellen; der Hammer bricht einen aktiven. Inaktive wachen mit toggle auf.
- **st_brake / it_brake** (`BrakeStone.cc`, `BrakeItem.cc`): durchfahrbarer Stein, der rollende/geschobene
  Steine aufhält; eine Kugel näher als 0,3 an der Mitte nimmt ihn auf, abgelegt wird er wieder ein
  Stein (nur wo kein Stein ist). Laserlicht und Explosionen sprengen ihn.
- **fl_thief** (`ThiefFloor.cc`): fl_bluegray mit Dieb. Betritt eine Kugel das Feld, taucht er auf (7 × 80 ms),
  stiehlt einen zufälligen Gegenstand ihres Besitzers und einen aufnehmbaren Gegenstand auf dem Feld und
  verschwindet wieder. Steht ein Schachstein darauf, wird er gefangen (12 × 80 ms): Die Beute fällt als
  Sack heraus, danach ist es ein gewöhnlicher Boden. Abweichung: der betrunkene Dieb (Flasche) fehlt.
- **it_bag** (`BagItem.cc`, `Inventory.cc`): Beim Aufnehmen nimmt das Inventar zuerst die Gegenstände des Sacks,
  dann den Sack selbst (leer nicht in ein volles Inventar oder hinter einen anderen Sack). Liegt ein nicht
  voller Sack (13) vorne, wandern neue Gegenstände hinein; abgelegt behält er seinen Inhalt.
- **st_charge_plus / _minus / _zero** (`SimpleStones.cc` ChargeStone, `world.cc`): Anstoßen gibt der Kugel
  die Ladung des Steins (+1, −1, 0, oder Attribut `charge`). Geladene Akteure ziehen sich an oder stoßen
  sich ab: Kraft ElectricForce (15) · q1 · q2 / Abstand entlang ihrer Verbindungslinie.
- **it_weight** (`SimpleItems.cc` Weight): jedes Gewicht im Inventar macht die Kugel 10 schwerer (träger, stärker
  bei Stößen, schwerer auf Waagen); es lässt sich nicht ablegen (ITEM_KEEP).
- **it_surprise** (`SurpriseItem.cc`): abgelegt führt es seine Aktion aus und wird zu einem zufälligen
  Gegenstand aus `selection` (Vorgabe Schirm, Feder, Dynamit, Kaffee, Hammer; ohne dessen Ablegewirkung).
  Ziel und Auswahl reisen im Inventar mit. "=Taste": siehe **it_surprise mit "=Taste"**.
- **fl_forward** (`ForwardFloor.cc`, ab 13.11.2026): Förderband. Der Konverter legt den Grundboden des
  Geschmacks (darkgray, platinum, rough, bright, bridgewood) und ein Objekt `fl_forward` an; Zustand =
  Richtung (W 0, S 1, E 2, N 3). Alle `interval` s (Vorgabe 0,6; 0 = aus) merkt es sich den Stein darauf
  und gibt ihm 0,08 s später einen Impuls in seine Richtung, wenn er noch dort liegt (bewegliche Steine
  rücken weiter). „signal“ und „flip“ drehen die Richtung um, „orientate“ setzt sie. Bild: Pfeile aus
  `fl_forward` (4 Richtungen × 6 Bilder, 110/90 ms) über dem Grundboden.
- **it_pencil** (`SimpleItems.cc` Pencil): zeichnet ein Kreuz (it_cross) unter die Kugel, auf Eis einen kleinen
  Wasserriss, und ist verbraucht; liegt dort etwas oder ist es Abgrund, Wasser, Sumpf oder Brücke, bleibt
  er; im Sprung fällt er herunter.
- **it_trap** (`TrapItem.cc`): unsichtbare Falle; eine Kugel auf dem Boden fällt hinein, die Falle öffnet sich
  (8 Bilder) und bleibt sichtbar. **fl_adhesionless**: Boden ohne Haftung (die Maus wirkt nicht).
- **st_death_movable** (`DeathStone.cc`): Todesstein, den Stöße anderer Steine (Impulse) verschieben.
  Abweichung: Kugeln mit Schutzschild schieben ihn noch nicht.
- **st_surprise** (`SurpriseStone.cc`): Anstoßen führt seine Aktion aus, dann wird er zu einem zufälligen Stein aus
  `selection` (Vorgabe: Gitter, Todesstein, Überraschung, hohles Hellglas, Ritter, Dieb, Flach- und
  zerbrechender Flachstein, gelbes Puzzle); eine Kugel darin zerschellt (außer bei hohlen Steinen).

### Weitere Akteure (`src/game/actors.ts`)

- **ac_rotor / ac_top** (`Rotors.cc`): Radius 22/64 bzw. 16/64, Masse 0,8. Liegt die Murmel
  näher als `range` (Vorgabe 5), zieht die Kraft `strength` (Vorgabe 10) zu ihr, sonst mit
  `gohome` zurück zur Startposition. Rollen mit Bodenreibung, prallen an Steinen ab, lösen
  aber keine Steine aus.
- **ac_killer** (`KillerActor.cc`): sieht aus wie eine Perle (Radius 13/64, Masse 0,7) und
  folgt der Maus wie die Murmel, mit doppelter Mauskraft (Attribut adhesion 2; seit 15.11.2026
  wirkt ein eigener Wert, Tutoxyd's Pyramid setzt Skorpione mit kleinerem).
- **Akteure zur Laufzeit** (ab 15.11.2026, `lua.cc` setObjectByTable → AddActor): `wo[pos] =
  {"ac_rotor", dx, dy, …}` setzt Rotoren, Kreisel, Killer und Käfer genau an `pos` (Zahlen an
  Stelle 2 und 3 verschieben), `{"#ac_…"}` in die Zellmitte, außerhalb des Levels nichts; API 1
  `set_actor` ebenso. Der neue Akteur hängt an `level.actors` und `physics.enemies` an, ist
  per Name (`a:<n>`) erreichbar, und beide Ansichten zeichnen ihn. Der Import erlaubt diese
  Arten als Laufzeitart `actor` (mit Bildern). Murmeln, Perlen und Pferde zur Laufzeit fehlen
  weiter (Encased, Rotor Guards). Freigeschaltet: Out of Hand, Tutoxyd's Pyramid; Road to Eden
  (Rotoren aus einem Auslöser) brach vorher beim ersten Rotor ab.
- Berührt einer davon die Murmel, zerspringt sie. Akteure prallen elastisch voneinander ab
  (`World::handle_actor_contact`, reduzierte Masse, Rückprall 1).
- Gegner lösen Steine aus wie die Murmel (Oxyd-Steine öffnen sich für jeden Akteur,
  `OxydStone::actor_hit`), berühren sie aber nicht (keine Todessteine). Farbige Schalter
  reagieren nur auf den Killer der passenden Farbe.
- **ac_marble_white** (zweite Murmel): nur in Levels mit Netzwerkmodus, denn nur dort gibt
  Enigma im Einzelspiel das Yin-Yang aus (`player::LevelLoaded`). Klick, Leertaste oder der
  Knopf „Murmel wechseln“ steuert die andere Murmel (`SwapPlayers`); nur die gesteuerte
  spürt die Maus. Beide öffnen Oxyd-Steine, drücken Auslöser, fallen und starten an ihrem
  eigenen Startpunkt neu. `essential` und `AutoRespawn` werden nicht nachgebildet.
- **ac_marble_glass** (`Balls.cc`, ab 13.11.2026): Glasmurmel (Farbe 2, Masse 0,5, Besitzer YIN), nur als
  einzige Hauptkugel (ohne schwarze Murmel und Perlen). Sie versinkt nicht im Sumpf, Laserlicht geht
  durch sie hindurch. Sie zerspringt, wenn sie eine Steinfläche mit mehr als 4 auf den Stein zu trifft
  (`GetPushDirection`), eine Steinecke mit einem Geschwindigkeitsquadrat über 3
  (`beforeStoneBounce`) oder einen anderen Akteur mit einem Quadrat der Relativgeschwindigkeit über 16
  (`on_collision`).
- **Gummibänder** (`ot_rubberband`, `src/game/rubber.ts`, nach `Rubberband::applyForces`):
  Feder zwischen zwei Akteuren oder einem Akteur und einer Steinmitte. Länger als `length`
  zieht sie mit `strength · (len − length)` (negativ: stößt ab), kürzer als `threshold`
  drückt sie; `min`/`max` wirken als harte Grenze (Seil/Stange). Der Physikschritt sammelt
  dafür erst alle Kräfte, wendet dann die Bänder an und bewegt danach (Reihenfolge wie
  `World::move_actors`). Enigmas Code weist im Federzweig die zweite `ActorInfo` per
  Referenz zu (kopiert sie also); nachgebaut ist die beabsichtigte Gegenkraft.
  Der Export (enigma-web `level-export`) liefert die Bänder als `rubberbands`; Bänder an
  beweglichen Steinen (Kisten, Puzzles …) bleiben vorerst draußen. Gezeichnet als 2 px
  breite orange Linie (240, 140, 20).

### Lua-Rückrufe (ab 12.11.2026, `src/lua/`, `src/game/luahost.ts`)

Viele Enigma-Levels lassen Auslöser, Schalter oder Timer eine Lua-Funktion des Levels aufrufen
(`Object::performAction`: Ziel ohne Objekt und Aktion „callback“ oder leer → `lua::CallFunc`
mit `(value, sender)`). Nutzerentscheidung 12.11.: Lua-Interpreter statt Nachbau je Level.

- **Interpreter:** fengari (Lua 5.3 in JavaScript, MIT), im Browser `fengari-web` (das
  Paket `fengari` hält den Vite-Entwicklungsserver wegen dessen `process`-Objekt für Node),
  in Node (Importer, Tests) `fengari`. Wird nur in Lua-Levels nachgeladen (ca. 68 KB gzip).
- **API-Schicht `src/lua/enigma.lua`:** Teil von Enigmas API 2 – `po`, Positionslisten,
  `no[]`, `st/it/fl`, Gruppen (`+ - *`, `g[obj]`, `g[-1]`, `:sub`, `:sort`, `:shuffle`, `:nearest`,
  Nachrichten an alle), Objekte (Attribute, `:open/:close/:toggle/:message/:kill/:exists`),
  `ti`, `wo[pos] = Kachel`, `wo["GlobalForce"]`, `wo["FrictionStrength"]`, `cond`,
  Konstanten aus `api2init.lua`. Lua-5.1-Ausgleich (`unpack`, `table.getn` …; ganze
  Koordinaten bleiben Ganzzahlen, weil 5.3 sonst „8.0“ statt „8“ schreibt).
- **Init-Modus:** Das Levelskript läuft beim Start einmal; Weltaufbau (`wo(...)`,
  `wo[...] = …`, `wo:shuffleOxyd`, Objektänderungen) wird übersprungen, weil der Export ihn
  schon enthält. Weltwerte zählen (der Export enthält sie nicht).
- **Brücke `luahost.ts`:** Referenzen `o:<id>` (Objekte), `c:fl|st:x:y` (Böden, einfache
  Steine), `a:<n>` (Akteure). Neue Steine/Böden zur Laufzeit ändern `level.cells`, die
  Physik (`setSolid`) und zeichnen die statische Ebene neu; Objekte (Türen, Gitter …)
  entstehen über `ObjectWorld.create`. Namen auf „#“ werden wie in Enigma durchnummeriert.
- **Weltwerte auch ohne Rückrufe:** Der Importer führt jedes Levelskript einmal auf dem
  Export aus und übernimmt `GlobalForce` und `FrictionStrength` (`world`). Vorher ignoriert:
  Good Luck!, Parabola (Schwerkraft), Friction Nightmare, Worse Nightmare (Reibung).
  Reibung nach `world.cc`: Faktor auf die Bodenreibung, negativ beschleunigend.
- **ot_timer** (`TimerGadget.cc`): Der Importer zeichnet `wo:add`-Aufrufe im Init-Modus auf;
  Timer werden Objekte ohne Feld (x = −1), Logik wie `st_timer`, standardmäßig an.
  **ot_counter** (`CounterGadget.cc`, seit 12.11.) ebenso: `signal` true zählt hoch, false
  herunter; gibt es `target_<n>`/`action_<n>` für den neuen Stand, führt er seine Aktion aus.
  Andere `ot_`-Objekte führen zur Ablehnung. Levels, die ot_timer nutzten,
  waren vorher ohne Timer im Spiel (Inverse Maze II und Kaleidoscope fielen deshalb heraus:
  `lib.maze` bzw. `wo:drawRect` mit Resolver im Rückruf fehlen).
- **API 1 (`src/lua/api1.lua`, ab 13.11.):** Levels mit Enigma-Kompatibilität < 1.10 laufen
  zusätzlich durch eine eigene Schicht nach `api1init.lua`/`compat.lua`: `create_world`,
  `set_stone/item/floor`, `fill_*`, `draw_*`, `oxyd`, `doorh/v`, `puzzle`, `gradient` …,
  `enigma.MakeObject/Get*/SetAttrib/GetAttrib/GetKind/SendMessage/KillStone/AddRubberBand/
  AddConstantForce`, `SendMessage`, `SetAttrib(s)`, Lua-4-Globale (`strlen`, `getn`,
  `tinsert`, Winkelfunktionen in Grad …), `TRUE/FALSE`, `PUZ_*`, `SLOPE_*`. Alte Artnamen
  („st-rock1“) über Enigmas Umbenennungstabelle (`RenamingObjectsNew2Old`) samt Sonderfällen
  (Schlüssel, Türen, Schalter `instant`, Gefälle `type` → `fl_slope_<form>`), alte
  Attributnamen (`keycode`, `on`, `dir`, Flags 0/1 …). Im Init-Modus liefert `set_stone`
  das exportierte Objekt dieses Felds (der Level darf es sich merken), zur Laufzeit setzt es
  eine Kachel. `enigma.ConserveLevel = FALSE` wird zum Weltwert. Quelltextausgleich für
  Lua 5.0/5.1 (`runtime.ts` `api1Source`): `arg` in Vararg-Funktionen, unbekannte
  Escapes wie `"\("`. Bibliotheken mit `el:preload="true"` (`lib/ant`, `lib/natmaze`,
  `lib/ralf` …, rekursiv, nur mit freier Lizenz) stellt der Importer vor den Levelcode.
  Nicht nachgebaut: `AddSignal` während des Spiels. Seit 15.11.2026 (Runde 4): `set_actor`
  während des Spiels (siehe „Akteure zur Laufzeit“); `targetx`/`targety` eines liegenden
  Wurmlochs ändern eine Koordinate seines Ziels `dest` (Designed with love); `document(x, y,
  "text1")` als Alias von `Document` zählt beim Import mit (Khun Phan: Hinweise nach 3 und 6
  Minuten), und der Import legt die Dokumenttexte bei, sobald Lua `it_document` setzen darf.
- **Init-Grenze:** Die Init läuft auf der fertigen Welt; ein Level, das würfelt, bis es ein
  von seinem eigenen Aufbau noch freies Feld findet, endet dort nie. Nach 50 Mio.
  Lua-Anweisungen bricht `LuaLevel` die Init ab („Level-Init läuft endlos“).
- **Importprüfung (`tools/lua-check.mjs`):** Rückrufe dürfen nur bekannte Funktionen,
  Methoden und Arten setzen; bei API 1 zählen nur die Funktionen, die die Rückrufe der
  Levelobjekte erreichen (Aufbaufunktionen laufen nur in der Init), samt alter Artnamen in
  Literalen und in Globalen wie `mainstone = "st-rock1"`. Abgelehnt werden API 1 nur noch
  bei Levels ab 1.10 (`set_stone`, `enigma.*` …),
  Bibliotheken (`lib.*`, `res.*` im Spiel), Murmeln, Perlen und Pferde zur Laufzeit (Rotoren,
  Kreisel, Killer und Käfer seit 15.11.2026 nicht mehr), unbekannte Kachelarten,
  Fehler beim Init. Ziele, die nichts benennen, ignoriert Enigma – der Importer auch
  (außer bei Bibliotheken oder Namen, die im Skript vorkommen). Seit 14.11.: ein Muster
  („bridge%b#*“), das kein Objekt trifft, ist eine leere Gruppe und wird ignoriert, solange
  keine Funktion des Levels die Welt ändert (`callbacksBuild`: `wo[…]`, `wo(…)`,
  `wo:draw…/add`) – auch wenn das Muster im Skript steht (ZigZag, Red Cave, 2 + 2).
  Auflöser, die der Shim baut (`res.autotile`, `res.random`, `res.pento`), sind in Rückrufen
  erlaubt; Zeichenkettenliterale, die selbst Arten sind (`{"it_cross"}`), zählen beim Sammeln
  der Laufzeit-Arten nicht mehr als Kartenschlüssel (Gaps).
  Seit 15.11.2026 (Runde 4, gefunden mit der Laufprobe, s. u.):
  - eingerückte Funktionen zählen (4 - 8 - 4 rückt alle um ein Leerzeichen ein; vorher fehlten
    seine Laufzeitarten, `blockE` brach mit „st_yellow“ ab);
  - Akteure als `"#ac_…"` und in `ti`-Einträgen;
  - „API 1“ nur bei echten API-1-Aufrufen: nicht bei eigenen Funktionen wie `draw_line()`
    (Sunrise Sunset) und nicht bei `enigma.random`, das API 2 auch hat (`RegisterFuncs`, Panic
    Room; der Shim bietet es an);
  - `cond(wo["CreatingPreview"], vorschau, spiel)` zählt nur mit dem Spielzweig (Murmel macht keine
    Vorschau), und der Ignorierschlüssel von `wo:drawMap` ist kein gesetzter Schlüssel (Sunrise Sunset);
  - API 1: setzt ein Rückruf Steine oder Gegenstände einer Art aus einer Variablen
    (`set_stone(tab.face, …)`, The Turtle), darf er jede unterstützte Stein- bzw. Gegenstandsart, die
    der Code nennt; nicht unterstützte überspringt der Import (wie bei API-1-Böden), lehnt also nicht ab.
- **`pos:xy()`** (`lua.cc`, ab 15.11.2026): beide Koordinaten einer Position (libmap
  `lib.map.set`, Styles Change).
- **Akteure aus Lua ansprechen** (ab 15.11.2026): `a:<n>` führt zur Kugel in der Reihenfolge der
  Physik (Hauptkugel, dann schwarze und weiße Murmeln von `level.actors`, dann die Perlen). Vorher
  kannte Lua nur die erste weiße Murmel; ein Gummiband zur zweiten (The Pilgrim's Progress:
  Christian ↔ Hopeful/Faithful) brach ab, Positionen von Perlen las Lua falsch.
  `wo:add({"ot_rubberband", …})` spannt jetzt auch Bänder zwischen zwei anderen Akteuren und von
  einer Murmel zu einem Rotor o. Ä. (4 - 8 - 4 bindet zwei Käfer aneinander; vorher brach `rbK2I`
  vor dem Öffnen der Tür ab).
- **Akteur-Attribut `adhesion`** (ab 15.11.2026, `Actor::getAttr/setAttr`, `MouseForce::get_force`):
  Lua liest und setzt es an Murmeln (Standard 1,0) und Killern (2,0); die Mauskraft wird damit
  multipliziert, ein negativer Wert kehrt sie um (Tutoxyd's Pyramid: „verfluchte Beine“).
- **Reibung und Haftung je Feld** (ab 11.12.2026, Nutzerentscheidung „Variante A“; `Floor::get_friction`,
  `get_adhesion` lesen das Attribut des Bodens): Der Import übernimmt `friction`/`adhesion`, die ein Level
  an einzelnen Böden setzt, als `friction`/`adhesion` der Legende (nur wo sie vom Wert der Bodensorte
  abweichen); Lua setzt und liest sie zur Laufzeit (`fl(p).friction = …`, `wo[p] = {kind, friction = …}`),
  ein neuer Boden löscht sie. 105 Levels spielen sich dadurch wie im Original (z. B. Forays: Reibung −3
  beschleunigt); ihre Levelhashes ändern sich, auf dem Server gab es für keines Bestzeiten oder Lösungen.
  Die Autopilot-Lösung von Forays galt nur mit der alten Reibung und ist entfernt.
- **Akteurposition in Lua** (ab 11.12.2026, `lua.cc` xyObject, `obj.x`, `po(obj)`): für Akteure die
  Feldposition `GridPos(a->getPos())`, nicht die genaue Lage (Nabokos' Roboter steuert danach).
- **Zustand benannter Oxyd-Steine** (ab 11.12.2026, `OxydStone` iState): `no["name"].state` liefert
  CLOSED 0, OPEN_PAIR 1, OPEN_SINGLE 4 nach dem Spielbrett (Nabokos wartet auf den unteren Oxyd).
  Nabokos (ais12_1) ist damit spielbar; `tools/import-enigma.mjs` erlaubt dort zusätzlich `fl_wood_framed`
  als zurückgesetzten Boden (versunkene Kiste).
- **Sinkzeiten je Level** (ab 11.12.2026, Nutzerentscheidung „wie im Original je Level“; `WorldProxy`
  SwampSinkTime/WaterSinkTime, `Swamp`/`FloodStream::get_sink_speed`): Der Import übernimmt die Werte,
  die das Lua-Init setzt, in `world`; Lua setzt sie auch im Spiel und liest sie wie Enigma (ohne eigenen
  Wert 1,75 und 0; Inkblot 1 rechnet damit). Sumpf: Sinkgeschwindigkeit 7 / t. Wasser ertrinkt ohne
  eigenen Wert sofort (WaterSinkSpeed 10000); mit WaterSinkTime versinkt die Murmel darin wie im Sumpf
  (Steiggeschwindigkeit 1000, Gegenstände, die den Boden decken, schützen). 16 Levels betroffen, z. B.
  Alaska (Sumpf 8 s), Humid Maze (Sumpf 13,5 s, Wasser 46,5 s), Diving (Wasser 40 s); keine Bestzeiten.
- **Lua-Zufall fest je Level** (ab 11.12.2026, Nutzerentscheidung „fest je Level“): `math.random`,
  `random` und `enigma.random` ziehen aus einem eigenen Generator je Lua-Instanz (mulberry32), Startwert
  FNV-1a der Level-ID (`levelSeed`). Ein Skript nimmt damit in jedem Lauf, beim Nachspielen auf dem
  Server und im Geist denselben Verlauf; Bestzeiten bleiben vergleichbar. Vorher nutzte fengari
  `Math.random` mit einem Zustand für alle Lua-Instanzen. `math.randomseed` setzt nur den eigenen
  Generator neu; der Import nutzt Startwert 0. 78 Levels nutzen Lua-Zufall, keines hatte Bestzeiten.
- **Startinventar** (ab 11.12.2026, Nutzerentscheidung „nachrüsten“; `GridObject::setOwner` hält einen
  Gegenstand bei (−1, Spieler)): Was ein Spieler zu Levelbeginn trägt – beim Erzeugen eines Akteurs
  aufgehoben (Everhungry: die Feder unter der Murmel) oder vom Init gegeben (`wo:add(YIN, {"it_spoon"})`) –,
  steht als Objekt mit x −1, y = Spieler am Ende von `objects`. Die Session legt es vor die zwei
  Extraleben in dieses Inventar (Enigmas Reihenfolge); Lua findet es wie einen aufgehobenen Gegenstand.
  Dokumente werden zu Beginn gelesen statt getragen. Extraleben und Yin-Yang verteilt die Session selbst,
  Gegenstände ohne Murmel-Gegenstück (`it_remote` der Opal-Dance-Unknowns) bleiben weg. Das Lua-Init
  fügt beim Spielstart nichts hinzu (`wo:add` wirkt erst im Spiel), also nichts doppelt. 53 Levels sind
  betroffen; auf dem Server gab es für keines Bestzeiten oder Lösungen.
- **Laufprobe** (Werkzeug außerhalb des Repos, Runden 3 und 4): Session mit 60 s Zufallssteuerung,
  danach jede Rückruf-Funktion der Levelobjekte einmal mit wahr/falsch. Rückrufe ohne echten
  Sender (`sender._color`, `sender["_marble"]`) ergeben dabei Fehlalarme.
- **fl_inverse zur Laufzeit** (seit 14.11.): schlichtes `fl_inverse` ist die Sorte weiß
  (`SimpleFloors.cc`), wie der Export es benennt → `fl_inverse_white` (Kaleidoscope,
  Wildflowers Party, Waste).
- **API 1 `options.Difficulty`** (seit 14.11., `lua.cc` InitLevel): 2 (schwer), passend zu
  `difficult = true` (How Many Spirals?).
- **Offen:** 3D-Stil zeichnet zur Laufzeit gesetzte Steine/Böden nicht neu; `postinit`
  wird nicht aufgerufen (der Export ist nach `postinit` entstanden); Akteur in einem neu
  gesetzten Stein ungeprüft.

### Pentomino-Levels (ab 13.11.2026, `src/lua/lib/libpento.lua`)

Die Pentomino-Levels (Paket pentomino_i und Pentomino II–V in enigma_ii) bauen ihr Rätsel mit
Enigmas Bibliothek `lib/libpento`: Schalter zeigen die zwölf Pentomino-Formen nacheinander als
blaue Puzzlesteine im 5×5-Quellfeld (`pento.next`), ein Vierfachschalter dreht (`pento.rotate`),
ein Schalter spiegelt (`pento.mirror`). Liegen alle 60 Zielfelder voll, macht ein `ot_timer`
(`check`) aus zwölf Randsteinen Oxyd-Steine und mischt ihre Farben.

- **Bibliotheken:** `libpento` liegt unverändert (GPL v2+, Ronald Lamprecht) in
  `src/lua/lib/`; der Importer trägt sie aus `el:dependency` als `lua.libs` ein, Murmel führt sie
  vor dem Levelskript als eigenen Chunk aus (wie Enigmas `preload`). Ebenso unverändert (ab
  13.11.2026): `liblua`, `libmath` (lädt `liblua` vorher), `natmaze` und `libmap` (siehe Karten).
  Die Importprüfung kennt die Funktionen geladener Bibliotheken und die Methoden, die sie in
  Tabellen legen (`maze.can_go_east`). `libmaze`, `libpuzzle`, `libtrain`, `libsoko` fehlen.
- **Auflöser (api2init.lua):** echte Auflöser-Kontexte `{Implementierung, Finalisierer, Unterauflöser, …}`
  mit `evaluateKey`-Kette (ti, Funktion, Kontext), `res.metatable`, `is_resolver`,
  `assert_bool`/`assert_type`, `res.autotile` (Bereichs- und Präfixregeln, `%%` im Muster) und
  `tile:_declaration()`. Unbekannte `res.*` geben ihr Argument weiter wie bisher.
  `wo(resolver, …)` im Init-Modus ruft nur die Finalisierer (so kennt `res.pento` Quell- und
  Zielfeld aus dem Export); `wo:drawMap` während des Spiels zeichnet mit Leserichtung und ruft
  danach die Finalisierer.
- **Karten (Teil von libmap):** `wo:newMap(key, zeilen | b, h)` mit `width`, `height`,
  `defaultkey`, `keylength`, `map[{x, y}]`; `map ^ transformation` (`lib.map.transform`);
  `MAP_IDENT … MAP_FLIP_VERTICAL`, `MAP_ALL`, Verknüpfung `*`, Potenz `^`, Umkehrung `-` nach
  `lib.map.transformation_compose`. Levels mit `lib/libmap` laden stattdessen die ganze Bibliothek
  (`"k" * map`, `map .. map`, `map:sub/paste/replace` …); dafür kennt der Shim `wo:_register`,
  `usertype`, Typnamen aus `_type` und `pos:grid()`/`obj:grid()`.
- **Zeichnen in Rückrufen:** `wo:drawMap/drawRect/drawBorder` prüft der Import je Aufruf: Auflöser
  `ti`, `res.autotile`, `res.random` (nachgebaut), `res.pento` oder Karten; bei reinem `ti` muss
  jeder gezeichnete Schlüssel einen Eintrag haben. Andere Auflöser im Init stören nicht mehr.
- **`wo:add` in Rückrufen:** außer Inventar-Gegenständen und Gummibändern auch `ot_timer` und
  `ot_counter` (Objekte ohne Zelle, wie aus dem Init). Die Art eines Inventar-Gegenstands darf
  aus einem eigenen Attribut kommen (`wo:add(YIN, {sender["_type"]})`, ab 15.11.2026), wenn jede
  Zuweisung dieses Attributs im Level ein Gegenstand ist; der Import nimmt diese Arten mit.
  Freigeschaltet: Puzzle Shift (zephyr01_1).
- **`ot_wire` zur Laufzeit** (ab 15.11.2026; `wo:add({"ot_wire", name?, anchor1, anchor2})`): beide
  Steine werden gegenseitig `fellows` wie bei Drähten aus dem Export – Stöße wandern mit
  (`Stone::propagateImpulse`), der klassische Renderer zeichnet die Linie. Anker sind Namen oder
  Objekte; Objekte, die erst während des Spiels entstehen, verweist Murmel über ihre Laufzeitkennung
  (`#new<n>`). Ein benannter Draht ist für Lua auffindbar (`no["wire…"]`, `-no[…]`) und mit `kill()`
  wieder lösbar. Abweichung: Murmel kann nur Objekte verbinden (schlichte Steine ohne Objekt lehnt
  es zur Laufzeit ab), und ein Draht hat außer Name und Art keine Attribute. Freigeschaltet:
  Scarlett's Necklace (ral30_1), Wired Strips (ral38_1), Do it (devnull17_1).
- **Rückrufe mit Punkt:** Ziele wie `pento.next` werden wie `lua::CallFunc` über Tabellen
  aufgelöst; der Importer fragt nach dem Init, ob das Ziel eine Funktion ist.
- **Puzzlesteine zur Laufzeit** (`PuzzleStone::on_creation` → `Stone::autoJoinCluster`): ein neuer
  Stein mit `cluster` verbindet sich mit Nachbarn gleichen Clusters (und gleicher Farbe) und
  trennt sich von anderen; ohne `cluster` passt er geclusterte Nachbarn an. `obj:get_cluster()`
  liefert das Fragment. Eigene Attribute (`_transform`) bleiben am Stein.
  Ab 15.11.2026 auch Arten mit Farbe, Verbindungen und Hohlheit im Namen (`st_puzzle_yellow_es`,
  `st_puzzle_blue_nesw_hollow`, API 1 `st-puzzle-e`) oder dem Attribut `connections = "nw"`: Murmel
  legt sie als `st_puzzle` (blau, Farbe 4) bzw. `st_puzzle_yellow` (Farbe 3) mit `$connections`
  (W 1, S 2, E 4, N 8) an, wie der Export. Schlichtes `st_puzzle` ohne beides bleibt wie bisher
  ohne Farbangabe (Pentomino). Freigeschaltet: Print 23 (richi07_1), Sanssouci (mecke05_1).
- **Oxyd-Steine zur Laufzeit** (`wo[…] = {"st_oxyd"}`): ein neuer geschlossener Stein (Geschmack a,
  Physik, Paarbrett, Renderer); Farben bekommen sie wie bei `OxydStone::initColors` paarweise,
  sobald `wo:shuffleOxyd()` läuft oder der erste getroffen wird. Levels ohne Oxyd-Steine, deren
  Skript welche setzen kann, werden übernommen; die Paaranzeige bleibt bis dahin leer. Die Sorte
  kommt aus der Art (`{"st_oxyd_d"}`) oder dem Attribut `flavor`, eine feste Farbe aus `oxydcolor`
  (`OXYD_BLUE` = 0 → Symbol A wie beim Import). `noshuffle` und die Pseudofarben
  (`OXYD_FAKE/QUAKE/BOLD/AUTO`, negative Zahlen) an Laufzeit-Steinen lehnt der Import ab.
- **Oxyd-Steine zur Laufzeit entfernen oder ersetzen** (ab 15.11.2026; `OxydStone::dispose`: der
  Stein verlässt `levelOxyds`): `kill()`, `wo[pos] = {"st_nil"}` oder ein anderer Stein auf einem
  Oxyd-Stein nimmt ihn aus dem Spiel – Zelle leer bzw. neuer Stein, Physik frei, Paarbrett zählt ihn
  nicht mehr (Paare, Levelende, Mischen, `closeall`), beide Renderer zeichnen ihn nicht mehr
  (der Index bleibt belegt, sein Platz in den Listen auch). Ein neuer Oxyd-Stein auf derselben Zelle
  ist ein eigener, geschlossener Stein. War der entfernte Stein der einzelne offene, wartet keiner
  mehr auf einen Partner. Abweichungen: Fehlt einer Farbe nach dem Entfernen der Partner, bricht
  Enigma ohne `wo["AllowSingleOxyds"]` mit einem Fehler ab; Murmel spielt weiter (dann ist das
  Level unlösbar, wie in Enigma mit der Erlaubnis). Das Levelende prüft Murmel wie Enigma nur beim
  Öffnen eines Paares, nicht beim Entfernen. Umfärben vorhandener Steine (`obj.oxydcolor = …`)
  ist nicht gebaut. Freigeschaltet: be quick or be dead (illmind12_2, Oxyd-Steine wandern im
  Takt), Multi-lane (devnull03_1). Tinker, Tailor (andreas46_4) bleibt gesperrt: es liest
  `sender["rubbers"]`/`["fellows"]` als Objektlisten (siehe unten).
- **`pos:exists()`** (ab 15.11.2026, lua.cc existsPosition): wahr, wenn die abgerundete Zelle im
  Level liegt.
- **Laufzeit-Arten, Korrekturen vom 15.11.2026:** `ti`-Verweise aus Rückrufen folgen auch den
  Einträgen, auf denen sie aufbauen (`ti[";"] = {…} .. ti["l"]`; vorher fehlte `fl_lawn` in Bizarro
  World), und API-1-Namen mit Richtungszeichen (`"st-mirror-3>"`, `"st-mirror-3<t"`) zählen mit
  (vorher fehlten die Spiegel in Print 23).
- **Abgelehnt: Gummibänder und Drähte eines Objekts als Lua-Objekte** (`sender["rubbers"]:kill()`,
  `sender["fellows"][1]`): Murmel hat dafür keine Objekte (Tinker, Tailor).
- **Bekannt kaputte Levels** (`KNOWN_BROKEN` im Importer, ab 15.11.2026): Levels, die alle Prüfungen
  bestehen, aber nachweislich nicht richtig spielen, mit Grund. Bisher nur Pipes and Plumbing
  (andreas27_2): die Banane „pipe_exit“ fehlt im Export, die Flut beginnt in Murmel nie.
- **`pos:grid()` in Rückrufen** (ab 15.11.2026): der Shim konnte es schon (abrunden auf die
  Zelle), die Importprüfung kennt es jetzt als Methode. Freigeschaltet: Lissajous (andreas01_2,
  Todessteine laufen auf einer Lissajous-Kurve um die Oxyd-Steine).
- **`wo:shuffleOxyd()` während des Spiels** mischt die Farben der geschlossenen Steine (wie
  die Nachricht `shuffle`).
- **`po["name"]`** (lua.cc dispatchPositionsReadAccess): benannte Position oder Position des
  benannten Objekts, mit `*`/`?` eine Positionsliste; `po["name"] = pos` benennt eine Position.
  `#pos` und `#objekt` sind die Mitte des Feldes (lua.cc `centerPosition`, ab 12.12.2026).
- **Benannte Oxyd-Steine** behalten ihre eigenen `_`-Attribute (`_kind`) für Lua.
- **Karten in Variablen** (`wo:drawMap(ti, pos, karte ^ drehung)`): der Import nimmt alle
  `ti`-Arten des Levels als mögliche Laufzeitkacheln (unbekannte führen zur Ablehnung).
- **`sender.state = OFF`** an einem `ot_timer` hält ihn an (TimerGadget::setState).
- **Pentomino I** (enigma_ii/ralf16, ab 13.11.): läuft über die API-1-Schicht mit den
  Enigma-Bibliotheken `lib/ralf_pento` → `lib/ralf` → `lib/ant` (unverändert vor den Code gestellt).
  Dafür neu:
  - `st_box_wood_growing`/`st_box_hay_growing` per Skript: wächst wie eine Kiste aus einem Samen.
  - Wird der Boden unter einer Kiste zu Abgrund, Wasser oder Sumpf (`set_floor`), sinkt sie und
    wird zum Rahmenboden (`BoxStone::on_floor_change`).
  - Aufgehobene Gegenstände bleiben für Lua per Name auffindbar, an ihrem letzten Feld
    (Enigma: der Gegenstand lebt im Inventar weiter; `picked_up("doc")`). Wird so ein Gegenstand
    wieder abgelegt, findet Lua ihn unter dem alten Namen noch am alten Feld (Abweichung).
  - `oxyd_shuffle()` während des Spiels wie `wo:shuffleOxyd()`. API-1-`oxyd()` setzt Form b; feste
    Farben aus `oxyd(x, y, flavor, color)` übernimmt Murmel nicht, die Paare werden gemischt.
  - Test `src/game/pento1.test.ts` spielt alle zwölf Formen bis zu den echten Oxyd-Steinen.

## Auffindbarkeit (SEO, ab 11.11.2026)

Nutzerwunsch: bei der Suche nach „Enigma“ oder „Oxyd“ gefunden werden.
- Startseite: Titel/Beschreibung mit Oxyd, Enigma, Murmelspiel, Browser, kostenlos;
  canonical, Open Graph/Twitter mit `og-image.png` (1200×630), JSON-LD `WebSite` +
  `VideoGame` (isBasedOn Enigma), noscript-Text.
- Inhaltsseite `ueber.html`: Spielprinzip, Steuerung, Oxyd-Geschichte, Enigma, Levels,
  FAQ mit `FAQPage`-JSON-LD. Oxyd nur als Bezug („in der Tradition von“), mit Hinweis,
  dass Murmel unabhängig ist und keine Originalinhalte enthält.
- `robots.txt`, `sitemap.xml`, `manifest.webmanifest`, `favicon.svg`.
- Offen beim Nutzer: Google Search Console (Domain bestätigen, Sitemap einreichen).

## Enigma-Levels übernehmen (Phase 2)

Analyse am 11.11.2026 über die Leveldateien von Enigma (Stand Repo master):

- 1335 Levels ohne Nachbauten der Original-Oxyd/Esprit-Levels und ohne
  Experimente; davon 1197 unter GPL v2+, 45 „an Enigma gespendet“, 89 ohne
  Lizenzangabe (nicht übernehmen, solange ungeklärt).
- **Nicht übernommen:** `enigma_oxyd`, `enigma_oxydextra`, `enigma_oxydmagnum`,
  `enigma_peroxyd`, `enigma_esprit` – das sind Nachbauten der Originallevels.
- Levels sind Lua-Skripte mit Kachelkarten; 601 verschiedene Objektarten, viele
  davon nur optische Varianten. 878 Levels ohne eigene Lua-Funktionen.
- Weg: Konverter zur Build-Zeit führt das Level-Lua mit nachgebildeter
  Enigma-API aus und erzeugt unser JSON-Format. Ein Level wird freigeschaltet,
  sobald unser Spiel alle darin benutzten Objektarten kann.
- Das Levelformat bekommt deshalb von Anfang an drei Ebenen pro Kachel:
  Boden, Stein, Gegenstand (wie Enigma), plus Akteure.
- GPL-Levels bleiben GPL; Quellenangabe und Autoren je Level werden angezeigt.

## Original-Gefühl: Grafik und Steuerung nach Enigma (umgesetzt 11.11.2026)

Nutzerwunsch: Grafik und Steuerung sollen dem Original entsprechen. Umsetzung mit
Enigma (GPL) als Vorlage, nicht mit den Dongleware-Originalgrafiken (Rechte ungeklärt):

- Stil **Klassisch** (Standard) und **Klassisch (Retro)**: 2D-Canvas, Enigma-Grafiken
  32 px (`public/enigma/`), 640×416 Spielfeld + Statusleiste, ganzzahlig skaliert,
  Bildsprung zwischen 20×13-Ausschnitten (Raster 19×12 wie Enigma), Schatten,
  Öffnungs-/Blink-/Paar-Animationen der Oxyd-Steine, Fallanimation der Murmel.
- Physik nach `src/world.cc`: Maus = Kraft (MouseSpeed × Pixel × Haftung) für einen
  10-ms-Takt, Reibung ∝ v^0,8 je Boden (fl_gray 5,0/3,0), Höchstgeschwindigkeit 70,
  vollelastischer Steinkontakt, Schritt 2,5 ms, Treffer erst ab 0,3 Kacheln/s.
  Abweichung: Bei Dauerkraft (Tasten/Neigen) prallen langsame Stöße nicht ab.
- Paarregel nach `OxydStone.cc` (Enigma-Modus).

## Entscheidungen

- Arbeitstitel „Murmel“, Domain murmel.games.
- Weg B (Nutzer 11.11.2026): eigene Engine mit Enigma-Grafik und -Physik statt Enigma-Port.
- Beide Grafikstile umschaltbar (Nutzerwunsch 11.11.2026).
- Repo: privates Repo `flyrenefly/murmel-games` (kein GitHub Pages nötig).
