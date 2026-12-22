# Zusatzanforderungen P8–P12: Exile Build PoE2

Stand: 17.12.2026. Ergänzt [HANDOFF.md](./HANDOFF.md) und [PROGRESS.md](./PROGRESS.md). Entstanden in einem Chat mit Maurice am 15. und 16.12.2026, nachdem P0 bis P7 fertig waren. Sprache im Chat: Deutsch, Du-Form. Code, Kommentare und Commits bleiben englisch.

**Für die nächste Session:** Zuerst HANDOFF.md und PROGRESS.md lesen, dann diese Datei. Die Pakete P8 bis P12 in PROGRESS.md (Paket-Tabelle und Aufgaben) und in HANDOFF.md (Status, Next steps) übernehmen, bevor die Arbeit beginnt. Erledigt am 17.12.2026: Die Pakete stehen in PROGRESS.md und HANDOFF.md; diese Datei bleibt als ausführliche Spezifikation erhalten (`docs/` ist in Upstreams .gitignore). Alle Regeln aus HANDOFF.md („Binding constraints“, „Do not“) gelten unverändert weiter.

## 1. Grundsatzentscheidung: kein Overwolf

Maurice hat Overwolf geprüft und sich am 16.12.2026 dagegen entschieden. Die App bleibt eine **freie Open-Source-Electron-App** (GPL-3.0-only), ohne Werbung und ohne Abo. Constraint 6 aus HANDOFF.md gilt damit dauerhaft, nicht nur „in this step“.

Gründe: Für ow-electron sind Werbung oder Tebex-Abos Pflicht, dazu kommen die Overlay-Regeln von Overwolf (kein dauerhaftes Overlay während des Spiels, nur auf Ladebildschirmen, Spiel-UI nicht verdecken), der Freigabe-Prozess und ein eigenes, kostenpflichtiges Code-Signing-Zertifikat.

Folgen für die Technik:

| Was Overwolf geliefert hätte | Ersatz in dieser App |
|---|---|
| Game Event `character_level` | Client.txt, ist schon da (P5) |
| `current_zone`, Ladebildschirm | Client.txt (`Generating level N area "<id>"` und `[SCENE] Set Source [...]`), ist schon da (P5) |
| `opened_page` (Passive Tree, Inventar, Stash offen) | Gibt es nicht. Stattdessen Hotkeys und eine Zwischenablage, die der Nutzer selbst füllt (P9) |
| Overlay im Spiel | Upstream-Overlay (Electron, immer im Vordergrund). Das Spiel muss im Fenster- oder randlosen Vollbildmodus laufen |
| Kostenloses Code-Signing | Prüfen, ob die App ein Programm für kostenlose Code-Signatur für Open-Source-Projekte nutzen kann (z. B. SignPath Foundation). Sonst unsigniert, mit Hinweis im README (P12) |

Weiterhin gilt: nur anzeigen. Keine simulierten Tasten oder Mausklicks, kein Lesen des Prozessspeichers, keine Bildschirmauswertung (OCR, Bilderkennung) des Spielbilds.

## 2. Übersicht der neuen Pakete

| Paket | Titel | Kern | Priorität |
|---|---|---|---|
| P8 | Nächster Passivpunkt | Den nächsten Punkt hervorheben: in der App blinkend, im Spiel über eine „Next“-`.build`-Datei, dazu Suchbegriff kopieren | 1 |
| P9 | Item-Check per Strg+C | Item-Text aus der Zwischenablage gegen die Anforderungen des Builds prüfen, passende Stats farbig bzw. blinkend markieren | 2 |
| P10 | Suchbegriffe für Stash und Händler | Aus den Anforderungen des Builds Suchtexte erzeugen, die das Spiel selbst hervorhebt | 3 |
| P11 | Zonen-Karten (Kampagnen-Pathing) | Eigene Layout-Daten pro Zone als JSON, eigene SVG-Darstellung, Anzeige beim Zonenwechsel | 4 |
| P12 | Release und Lizenzen | Code-Signing klären, Lizenzordner für Community-Daten, README | 5 |

Reihenfolge P8 → P12. Nach jedem Paket wie gehabt: `npm run typecheck` und `npm test` grün, PROGRESS.md im selben Commit aktualisieren.

## 3. P8 – Nächster Passivpunkt

### Ziel

Statt des ganzen Pfads soll **der eine Punkt, den Maurice als Nächstes setzen soll**, auffällig markiert sein, rot und blinkend. Direkt auf dem Knoten im Spielbaum geht das nicht: Das Overlay weiß nicht, wo ein Knoten auf dem Bildschirm liegt (verschieben, zoomen), und Bildschirmauswertung ist ausgeschlossen. Deshalb drei Wege, die sich ergänzen.

### Grundlage: Reihenfolge und Fortschritt

| Frage | Lösung |
|---|---|
| In welcher Reihenfolge? | `.build`-Import (P7): Reihenfolge aus `Allocation Step #N` (gibt es schon, `describeOrder`). PoB2-Import: Die XML hat keine Reihenfolge. Zwischen zwei Loadouts die neuen Knoten über den kürzesten Weg vom bereits zugewiesenen Teil des Baums ordnen (BFS auf `tree.json`, Waffensets getrennt). Den Algorithmus dokumentieren und testen. Wo keine eindeutige Reihenfolge ableitbar ist, das in der Ansicht sagen statt raten. |
| Wie viele Punkte hat Maurice schon gesetzt? | Die App weiß das nicht sicher. Erst prüfen, ob die Client.txt das Zuweisen von Passivpunkten protokolliert (echtes Log von Maurice, lokale Session). Falls nein: ein **Schrittzähler pro Build** (`UserProgress`), den Maurice per Klick oder Hotkey („Punkt gesetzt“, „zurück“) weiterschaltet. Ein Vorschlag aus dem Level ist nur ein Vorschlag (Level − 1 + Punkte aus Quests, Quest-Punkte konfigurierbar) und darf den Zähler nicht stillschweigend überschreiben. Gleiche Logik wie beim Level in P5: Werte, die von Hand gesetzt wurden, bleiben, bis ein neues Ereignis etwas anderes verlangt. |

### Weg A: „Next“-Datei für den Build Planner im Spiel

- Zusätzlich zum normalen Export eine eigene Datei pro Build, z. B. `<Build> - Next.build`. Sie enthält nur die nächsten N Passives (N einstellbar, Standard 1, maximal 5) und keine Skills, kein Gear.
- Neu geschrieben wird sie bei jedem Weiterschalten des Schrittzählers und bei jedem Level-up (P5).
- **Kein `level_interval`** (Entscheidung aus P4: Einträge verschwinden, sobald man darüber hinauslevelt).
- `additional_text` je Knoten: „Nächster Punkt (Schritt 12 von 87)“, farbig hervorgehoben. Die genaue Markup-Syntax für Farben an der GGG-Doku und an echten Dateien prüfen, nicht raten.
- **Prüfen:** Lädt das Spiel eine geänderte `.build`-Datei, während es läuft? Nach dem Schreiben auf `[BuildPlanner] Successfully loaded build '<file>'` in der Client.txt achten. Wie in HANDOFF.md notiert, beweist die Zeile nur das Laden, nicht den Inhalt, also zusätzlich ein Test im Spiel durch Maurice. Lädt das Spiel nicht neu: in der App darauf hinweisen („Build im Planner neu auswählen“). Testen, ob ein neuer Dateiname pro Schritt hilft, dann alte Next-Dateien aufräumen (nur eigene, am Namen erkennbar, und erst nach Rückfrage).
- Schreiben wie in P4 über `electron/build-planner.ts`. Bei der eigenen Next-Datei ohne Konfliktdialog überschreiben, aber nie eine fremde Datei.

### Weg B: Hinweiskarte und Suchbegriff

- Hotkey (Vorschlag `Ctrl+Shift+N`, einstellbar) zeigt im Overlay eine kleine Karte: Name und Typ des nächsten Knotens, Stats, Abstand in Punkten zum Ziel-Notable bzw. -Keystone, Waffenset.
- Button bzw. zweiter Hotkey **„Suchbegriff kopieren“**: Die App legt einen Suchtext in die Zwischenablage. Maurice drückt im Spiel selbst Strg+F und Strg+V, die Passive-Suche des Spiels hebt die Treffer hervor. Die App sendet keine Tasten.
- Problem: Kleine Knoten haben oft denselben Namen. Den Suchtext möglichst eindeutig bauen (z. B. über einen Stat-Text). Ist er nicht eindeutig, das auf der Karte sagen („trifft 6 Knoten, nimm den bei X“), mit dem nächstgelegenen Notable als Orientierung.
- Suchsyntax und Längengrenze der Passive-Suche im Spiel prüfen (siehe P10).

### Weg C: Markierung in der App und im Overlay

- `PassiveTree.tsx`: Den nächsten Knoten rot (Ember-Rot aus `poe2.css`, das ist laut Designregel die „aktive Sache“) **blinkend bzw. pulsierend** markieren, die folgenden N−1 Knoten dezent. Die Karte springt auf Wunsch zum nächsten Knoten.
- Das schließt den Punkt aus P6 ab („Not done: highlighting passives that are new since the previous loadout on the map“): neue Knoten des Loadouts dezent, der nächste Knoten auffällig.
- Overlay: Mini-Ausschnitt des Baums um den nächsten Knoten (Container Queries, `condensed`).
- Barrierefreiheit: Blinken abschaltbar, `prefers-reduced-motion` beachten (dann statischer Rahmen statt Puls).

### Abnahme P8

- Reihenfolge für alle fünf PoB2-Fixtures und die `.build`-Testbuilds deterministisch, mit Tests.
- Schrittzähler: weiterschalten, zurück, Level-up, Neustart, Wechsel des Loadouts, alles mit Tests.
- Next-Datei wird geschrieben und vom Spiel geladen (Test im Spiel durch Maurice). Ergebnis zum Neuladen im laufenden Spiel in HANDOFF.md dokumentieren.
- In App und Overlay ist der nächste Knoten markiert, mit und ohne reduzierte Bewegung.

## 4. P9 – Item-Check per Strg+C

### Ziel

Maurice fährt im Spiel mit der Maus über ein Item und drückt **selbst** Strg+C. PoE2 kopiert dann den Item-Text in die Zwischenablage (so arbeiten Exiled Exchange 2 und PoE Overlay). Die App liest ihn, vergleicht ihn mit den Anforderungen des Builds für diesen Slot und zeigt ein kleines Popup. Stats, die zum Build passen, sind farbig bzw. blinkend markiert.

### Anforderungen

- **Zwischenablage beobachten:** `clipboard.readText()` im Main-Prozess in kurzem Intervall (z. B. 250 ms), nur solange die Funktion eingeschaltet ist (Schalter in den Einstellungen, Standard an) und nur Text, der wie ein PoE2-Item aussieht (Kopf `Item Class:` und `Rarity:`, Blöcke durch `--------` getrennt). Alles andere sofort verwerfen, nichts speichern oder loggen.
- **Keine Tasten senden:** Die App drückt nie selbst Strg+C.
- **Parser:** Eigenes Modul `src/services/item-text.ts` (ohne Electron, testbar). Erkennt Item-Klasse, Seltenheit, Basistyp (Abgleich mit `base-items.json`, Groß- und Kleinschreibung ignorieren), Itemlevel, Anforderungen, Implicits, Runes/Enchants, Explicits und Markierungen wie `(implicit)`, `(rune)`, `(crafted)`, `(desecrated)`, soweit vorhanden. Formate an **echten Strg+C-Texten** prüfen. Maurice liefert Beispiele (verschiedene Slots, Rare, Unique, Magic, Gem, Charm, Flask, Jewel). Als Referenz kann der Parser von Exiled Exchange 2 dienen. Vor Übernahme von Code die Lizenz prüfen (muss GPL-kompatibel sein, Hinweis übernehmen).
- **Anforderungen pro Slot**, Quellen in dieser Reihenfolge:
  1. Von Maurice gepflegte Stat-Prioritäten pro Slot und Stufe: „Pflicht“, „Wunsch“, „egal“, optional mit Mindestwert. Neue UI im Gear-Tab.
  2. Aus dem PoB2-Item des Loadouts: dessen Mods als „Wunsch“ vorschlagen (Zahlen als Richtwert, nicht als Pflicht).
  3. Aus `.build`-Dateien: `additional_text` der Slots als Notiz (keine Mods, siehe P7).
  4. Build-weite Ziele, z. B. Resistenzen auf dem Cap. Resistenzen über alle Slots aufsummieren geht erst, wenn das aktuell getragene Gear bekannt ist. Vorerst nur Hinweise pro Item.
- **Mod-Abgleich:** Mod-Texte normalisieren (Zahlen durch Platzhalter ersetzen, z. B. `+# to maximum Life`) und gegen die Anforderungen abgleichen. Mehrere Zeilen, die zum selben Stat gehören (z. B. hybride Mods), sauber behandeln. Nur der englische Client wird unterstützt; andere Sprachen erkennen und das sagen.
- **Popup** (eigenes Overlay-Fenster, klickt nicht durch, schließt sich nach X Sekunden oder per Esc bzw. Mausbewegung):
  - Pflicht-Stat vorhanden: grün und **kurz blinkend**; Mindestwert erfüllt bzw. verfehlt mit Zahl
  - Wunsch-Stat vorhanden: gelb
  - Pflicht-Stat fehlt: rot, als eigene Zeile
  - Kopf: Slot, Basistyp, Passt-Wert (z. B. „3 von 4 Pflicht, 2 von 5 Wunsch“), Anforderungen (Level, Attribute) gegen das aktuelle Level aus P5
  - Bei Waffen bzw. Basistypen: passt der Typ zum Build (z. B. Zauberstab vs. Bogen)?
- Position: in der Nähe des Mauszeigers, aber nicht über dem Item-Tooltip des Spiels. Die Position einstellbar machen.
- Blinken abschaltbar, `prefers-reduced-motion` beachten.

### Abnahme P9

- Parser-Tests mit echten Strg+C-Texten von Maurice (als Fixtures, ohne Charakter- oder Account-Namen).
- Abgleich-Tests: Pflicht, Wunsch, fehlend, Mindestwert, hybride Mods.
- In der laufenden App: Text in die Zwischenablage legen ergibt das Popup. Nicht-Item-Text ergibt nichts.
- Im Spiel durch Maurice: Strg+C auf echte Items.

## 5. P10 – Suchbegriffe für Stash und Händler

### Ziel

Das Spiel hebt in Stash, Händlerfenster und Passive Tree selbst hervor, was auf einen Suchtext passt (Strg+F, dann Text). Die App erzeugt aus den Anforderungen des Builds passende Suchtexte. Maurice kopiert sie per Klick oder Hotkey und fügt sie selbst ein. So „leuchten“ passende Items auf, ohne dass die App ins Spiel eingreift.

### Anforderungen

- Erzeugen aus den Stat-Prioritäten von P9 (Pflicht vor Wunsch), aus Basistypen bzw. Waffenarten des Builds und aus allgemeinen Leveling-Mustern (z. B. Movement Speed auf Stiefeln, + Level von Zaubern auf Zauberstäben). Nur so viel wie sinnvoll, pro Stufe bzw. Loadout.
- **Längengrenze:** Laut einem Guide von Mai 2026 50 Zeichen pro Suche, eine spätere Anhebung (wie in PoE1 auf 250) ist möglich. Die Grenze als Einstellung, Standard 50. Im Spiel prüfen und in HANDOFF.md festhalten. Längere Suchen auf mehrere Suchtexte aufteilen und nummerieren.
- Syntax der Spielsuche: Anführungszeichen, `|` als Oder, `!` als Nicht, Regex-Eigenheiten. Jeden erzeugten Text **im Spiel prüfen**, Beispiele als Fixtures. Bekannte Eigenheit: Kurze Teilwörter treffen mehr als gedacht (z. B. trifft „bow“ auch Crossbows). Möglichst eindeutige Teilstrings wählen.
- UI: Liste der Suchtexte im Gear-Tab und im Overlay, je mit Kopieren-Button und Beschreibung („hebt Stiefel mit Movement Speed hervor“). Hotkey (Vorschlag `Ctrl+Shift+F`) kopiert den nächsten Suchtext der Liste reihum.
- Eigene Suchtexte von Maurice speicherbar (pro Build und global).
- Optional, falls klein: den Suchtext für den nächsten Passivknoten aus P8 (Weg B) über denselben Mechanismus anbieten.

### Abnahme P10

- Generator-Tests (Länge, Aufteilung, Escaping, Determinismus).
- In der laufenden App: kopieren und Hotkey reihum.
- Im Spiel durch Maurice: mindestens 5 erzeugte Suchtexte in Stash und bei Händlern, Treffer wie erwartet.

## 6. P11 – Zonen-Karten (Kampagnen-Pathing)

### Ziel

Beim Betreten einer Kampagnenzone zeigt das Overlay eine kleine Karte: in welche Richtung der Ausgang wahrscheinlich liegt, welche Varianten es gibt, woran man sie erkennt, wo Waypoint bzw. wichtige Punkte liegen, und was der Build hier laut Plan können sollte (z. B. erwartetes Level, Gem-Wechsel).

Hintergrund: Die Kampagnenzonen in PoE2 sind halb zufällig. Pro Zone gibt es mehrere Layouts, oft gedreht oder gespiegelt, mit Ein- und Ausgang vertauscht. Welche Variante gerade läuft, steht nicht im Log. Die Karte muss deshalb alle Varianten und deren Erkennungsmerkmale zeigen.

### Inhalt und Rechte (verbindlich)

- **Keine Bilder oder Texte von Mobalytics** (z. B. `mobalytics.gg/poe-2/guides/campaign-layout-act-1`) übernehmen, auch nicht nachgezeichnet. Die Nutzungsbedingungen erlauben nur persönliche, nicht-kommerzielle Nutzung und verbieten das Anzeigen auf anderen Plattformen ohne schriftliche Erlaubnis. Die Layout-Bilder dort stammen zudem vom Campaign-Codex-Team.
- Erlaubt: **Tatsachen in eigenen Worten und eigener Grafik**, etwa „Ausgang liegt an der Wand gegenüber dem Eingang“. Eigene Beobachtungen von Maurice. Inhalte unter **CC BY-NC-SA** (z. B. PoE2-Wiki), weil die App nicht kommerziell ist, aber nur mit Quellenangabe, und bearbeitete Fassungen müssen unter derselben Lizenz stehen. Solche Daten in einen eigenen Ordner mit eigener LICENSE (siehe P12), nicht in den GPL-Code.
- Ein Button „Layout-Guide öffnen“ darf die Mobalytics-Seite der jeweiligen Akte im externen Browser öffnen (`shell.openExternal`). Ein Link ist erlaubt, Einbetten nicht.
- Maurice fragt beim Campaign Codex (Discord) nach einer Erlaubnis für ihre Daten. Bis dahin nichts davon verwenden.

### Datenformat

Eine JSON-Datei pro Akt, z. B. `src/data/poe2/zones/act1.json` (eigene Inhalte) bzw. `data/community/zones/...` (CC-Inhalte). Schema in TypeScript und als Test:

```json
{
  "areaId": "G1_2",
  "name": "Ogham Farmlands",
  "act": 1,
  "gameVersion": "1.0",
  "confidence": "high",
  "variants": [
    { "id": "A", "entry": "S", "exit": "N", "shape": "straight", "note_de": "" }
  ],
  "rules": [
    { "type": "exit_opposite_entry", "text_de": "Ausgang liegt an der Wand gegenüber dem Eingang", "text_en": "" }
  ],
  "tells": [ { "text_de": "", "text_en": "" } ],
  "pois": [ { "type": "waypoint", "hint_de": "", "hint_en": "" } ],
  "source": "own",
  "license": "GPL-3.0-only",
  "verified": { "by": "Maurice", "date": "2026-12", "inGame": false }
}
```

- `areaId` = die interne ID aus `Generating level N area "<id>"` in der Client.txt (siehe P5). Die oben ist ein Platzhalter, echte IDs aus Maurices Log nehmen. Der Name aus `[SCENE] Set Source [...]` ist nur zur Anzeige.
- `source`: `own` oder `community` (mit Quelle und Lizenz).
- `confidence`: `high`, `average`, `low`. Unbestätigte Zonen als solche zeigen.
- Keine erfundenen Inhalte: Wo nichts bekannt ist, bleibt die Zone leer und die Karte sagt „noch keine Daten“.

### Darstellung

- Eigene React-Komponente `ZoneCard` mit SVG: Kompass (N/O/S/W = oben/rechts/unten/links), pro Variante ein Mini-Schema (Eingang → Ausgang als Pfeil, Form gerade / U / L), 2–3 Stichpunkte mit Regeln und Erkennungsmerkmalen, Verlässlichkeit, Quelle. Optik nach den Designregeln aus P3 (Farben aus `poe2.css`, Bahnschrift / Constantia).
- Build-Bezug: Aus den Loadouts das erwartete Level bzw. die nächste Stufe für diese Zone zeigen, falls ableitbar (z. B. Loadout-Titel mit Level, P7 „Level 45 · Campaign“). Sonst weglassen.

### Auslöser

| Auslöser | Verhalten |
|---|---|
| Zonenwechsel (Client.txt) | Karte erscheint im Overlay für X Sekunden (einstellbar, Standard 8), dann ausblenden |
| Stadt / Hideout | Keine Karte. Optional: Übersicht der nächsten Zonen des Akts |
| Hotkey (Vorschlag `Ctrl+Shift+Z`) | Karte der aktuellen Zone wieder zeigen bzw. ausblenden |
| Einstellungen | Zonen-Karten an/aus, Dauer, Position |

### Abnahme P11

- Schema-Test für alle Zonendateien (Pflichtfelder, gültige Richtungen, `areaId` eindeutig).
- Renderer mit 2–3 Beispielzonen aus Akt 1. Die Inhalte schreibt Maurice bzw. die Session in eigenen Worten, als `verified.inGame: false` markiert.
- In der laufenden App: Zonenwechsel aus einem nachgebauten Log zeigt die richtige Karte, unbekannte Zone zeigt „noch keine Daten“, Hotkey funktioniert.
- Im Spiel durch Maurice: Karte erscheint beim Betreten der Beispielzonen.

## 7. P12 – Release und Lizenzen

- **Code-Signing:** Prüfen, ob ein kostenloses Programm für Open-Source-Projekte passt (z. B. SignPath Foundation: Bedingungen, Aufwand, CI-Anbindung an GitHub Actions). Ergebnis als Entscheidung in HANDOFF.md. Ohne Signatur: README-Abschnitt zur Windows-SmartScreen-Warnung.
- **Community-Daten:** Ordner `data/community/` mit eigener `LICENSE` (CC BY-NC-SA 3.0 bzw. die jeweilige Lizenz der Quelle) und `SOURCES.md` (Quelle, Autor, Lizenz, Datum pro Datei). README erklärt die zwei Lizenzen: Code GPL-3.0-only, Community-Daten CC BY-NC-SA.
- **README:** neue Funktionen (P8–P11), Hotkeys, Datenschutz-Hinweis zur Zwischenablage (nur Item-Texte, nichts gespeichert, abschaltbar), Hinweis „nur Anzeige, keine Automation“.
- **Einstellungen:** Alle neuen Hotkeys einstellbar und auf Konflikte mit Spiel-Hotkeys geprüft (z. B. nicht Strg+F, Strg+C, Strg+V belegen).

## 8. Offene Punkte (neu)

| Nr. | Frage | Wer | Für |
|---|---|---|---|
| 8 | Protokolliert die Client.txt das Zuweisen von Passivpunkten? | Claude Code (lokale Session, Maurices Log) | P8 |
| 9 | Lädt das Spiel eine geänderte `.build`-Datei, während es läuft? | Claude Code baut, Maurice testet im Spiel | P8 |
| 10 | Farb-Markup in `additional_text`: genaue Syntax | Claude Code (GGG-Doku, echte Dateien) | P8 |
| 11 | Echte Strg+C-Texte verschiedener Item-Arten | Maurice | P9 |
| 12 | Lizenz des Parsers von Exiled Exchange 2 (falls Code übernommen wird) | Claude Code | P9 |
| 13 | Längengrenze und Syntax der Suche in Stash, Händler und Passive Tree (Stand 1.0) | Maurice testet, Claude Code dokumentiert | P8, P10 |
| 14 | Erlaubnis vom Campaign Codex für Layout-Daten | Maurice | P11 |
| 15 | Echte `areaId`s der Akt-1-Zonen aus dem Log | Claude Code (lokale Session) | P11 |
| 16 | Kostenloses Code-Signing für Open Source möglich? | Claude Code | P12 |

## 9. Nicht tun (zusätzlich zu HANDOFF.md)

- Keine Tasten oder Mausklicks im Spiel auslösen, auch nicht Strg+C, Strg+F oder Strg+V.
- Kein Bildschirm- bzw. Spielbild-Mitlesen (OCR, Bilderkennung), auch nicht, um Knoten im Spielbaum zu finden.
- Keine Inhalte von Mobalytics, Maxroll oder dem Campaign Codex ohne schriftliche Erlaubnis übernehmen. Verlinken ist okay.
- Zwischenablage-Inhalte nicht speichern, loggen oder versenden.
- Overwolf nicht einbauen.
