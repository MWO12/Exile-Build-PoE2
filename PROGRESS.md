# Fortschritt: Exile Build PoE2

Quelle der Wahrheit für den Projektstand (auf Deutsch, weil der Eigentümer sie liest; Code und Commits bleiben englisch). Jede Session aktualisiert diese Datei im selben Commit, der ein Arbeitspaket oder eine Aufgabe abschließt. Das Dashboard auf claude.ai ist nur eine Ansicht davon. Hintergrund, Regeln und Plan stehen in [HANDOFF.md](./HANDOFF.md).

Stand: P2 und P3 abgenommen (Prüfung durch Claude in Maurices Auftrag). P4 ist fertig, in der laufenden App und im Spiel geprüft. P5 ist fertig, in der laufenden App und im Spiel geprüft. P6 ist fertig und in der laufenden App geprüft. P7 (.build-Dateien direkt importieren) kam auf Maurices Wunsch dazu, ist fertig und in der laufenden App geprüft. Am 17.12.2026 kamen die Pakete P8 bis P12 aus [ANFORDERUNGEN-P8-P12.md](./ANFORDERUNGEN-P8-P12.md) dazu (Entscheidung vom 16.12.2026: kein Overwolf, die App bleibt frei und quelloffen). P8 ist fertig, in der laufenden App und im Spiel geprüft (21.12.2026). P9 ist fertig, in der laufenden App und im Spiel geprüft (21.12.2026). P10 ist fertig, in der laufenden App und im Spiel geprüft (21.12.2026). P11 ist gebaut, in der laufenden App und im Spiel geprüft (22.12.2026); es fehlen nur echte Layout-Daten (Beobachtungen von Maurice oder die Erlaubnis vom Campaign Codex). P12 ist fertig, die Hotkeys sind unter Windows und im Spiel geprüft (22.12.2026); das erste Release löst Maurice aus.

Statuswerte: erledigt, in Arbeit, offen, blockiert.

## Kennzahlen

| Kennzahl | Wert | Hinweis |
|---|---|---|
| Tests grün | 890 | 52 Dateien; Baseline war 343 |
| Aktive Skill Gems | 314 | davon 18 Meta-Gems |
| Support Gems | 628 | davon 68 Lineage |
| Basistypen | 1594 | aus 26 PoB2-Dateien |
| Passive-Tree-Knoten | 5422 | Tree 1_0, 10 Klassen, 27 Ascendancies |

## Pakete

| Paket | Titel | Erledigt | Status |
|---|---|---|---|
| P0 | Setup | 5 / 5 | erledigt |
| P1 | Datenpipeline PoE2 | 9 / 9 | erledigt |
| P2 | Importer PoB2 | 6 / 6 | erledigt |
| P3 | UI-Minimum | 7 / 7 | erledigt |
| P4 | Export .build | 8 / 8 | erledigt |
| P5 | Client.txt-Tracking | 6 / 6 | erledigt |
| P6 | Passive-Tree-Canvas | 4 / 4 | erledigt |
| P7 | Import .build | 6 / 6 | erledigt |
| P8 | Nächster Passivpunkt | 10 / 10 | erledigt |
| P9 | Item-Check per Strg+C | 10 / 10 | erledigt |
| P10 | Suchbegriffe für Stash und Händler | 7 / 7 | erledigt |
| P11 | Zonen-Karten (Kampagnen-Pathing) | 10 / 10 | erledigt |
| P12 | Release und Lizenzen | 5 / 5 | erledigt |

## Aufgaben

### P0 Setup

| Aufgabe | Status | Notiz |
|---|---|---|
| Fork klonen, npm install, Typecheck + Tests (Baseline) | erledigt | Typecheck grün, 15 Testdateien / 343 Tests grün |
| Branch anlegen | erledigt | Lokal poe2, gepusht auf claude/beautiful-feynman-hn9msj (von der Umgebung vorgegeben) |
| package.json: name, productName, appId, homepage, repository, updater | erledigt | Version auf 0.1.0, Lockfile synchron |
| README, CHANGELOG, SECURITY, CI-Artefaktnamen, FUNDING.yml | erledigt | Upstream-Credit, GPL-3.0 unverändert |
| Commit und Push | erledigt | Commit 3dd8a02 |

### P1 Datenpipeline PoE2

| Aufgabe | Status | Notiz |
|---|---|---|
| Gemeinsame Lua-Bibliothek scripts/lib/pob2.mjs | erledigt | Gepinnter Commit 3d6df1a, sicherer Evaluator (luaparse als devDependency, führt nichts aus) |
| fetch-pob2-gems.mjs | erledigt | 314 aktive Skills, 628 Supports, Spirit-Kosten, Meta-Flag; zweimal gelaufen, identischer Hash |
| fetch-pob2-bases.mjs | erledigt | 1594 Bases aus 26 Dateien, Schlüssel = Metadata-Pfad; zweimal gelaufen, identischer Hash |
| convert-pob2-tree.mjs (1_0/tree.lua nach JSON) | erledigt | 5422 Knoten, 2046 Gruppen, 68 Jewel-Slots; Integritätsprüfung (Verbindungen, Gruppen) im Script, zweimal gelaufen, identischer Hash |
| Klassen und Ascendancies aus dem Tree generieren (classes-poe2.json) | erledigt | 10 Klassen, 27 Ascendancies. Neues Modul poe2-classes.ts; poe-classes.ts bleibt, weil Challenge Mode und PoE1-Importer daran hängen. Umstellung in P2 |
| poe.ninja: liefert es PoE2-Icon-Daten? | erledigt | Nur für handelbare Stapel (Currency, Uncut Gems, Lineage Supports, Runes, Soul Cores, Essences). Geschliffene Gems, Uniques, Basetypes: leer. Icons bleiben vorerst weg |
| npm-Scripts data:gems2, data:bases2, data:tree2, data:poe2 | erledigt | PoE1-Scripts bleiben unverändert, damit Upstream-Merges und Challenge Mode weiter laufen |
| Tests: Stichproben für die generierten JSONs und den Lua-Evaluator | erledigt | 21 neue Tests, insgesamt 364 grün |
| Commit und Push P1 | erledigt | Commit 1f6f761 |

### P2 Importer PoB2

| Aufgabe | Status | Notiz |
|---|---|---|
| PoB2-Exporte als Fixtures ablegen | erledigt | Fünf öffentliche Builds, von Maurice freigegeben: Lich, Stormweaver, Warbringer, Monk, Oracle |
| parsePobData / importer.ts auf PoB2-XML umstellen | erledigt | Alle fünf Fixtures stimmen mit dem XML überein; zusätzlich laufen 95 von 95 öffentlichen Builds lokal durch |
| TREE_VERSION_TO_LEAGUE für PoE2 (0_2 bis 1_0) | erledigt | Patchnamen statt Liganamen, weil eine Tree-Version mehrere Ligen umfassen kann |
| Link-Resolver in main.ts (pobb.in, poe2.ninja) | erledigt | Jetzt electron/pob-source.ts. Maxroll-Links werden mit Hinweis abgelehnt. Live geprüft: pobb.in und pob.codes |
| models.ts: PoE1-only-Typen entfernen oder optional machen | erledigt | Bleiben optional und sind als PoE1 markiert, weil Challenge Mode sie nutzt |
| Lab nach Trials umbenennen (Checklist-Typ, i18n-Keys) | erledigt | Neuer Typ trial; lab bleibt nur für den Challenge Mode |

### P3 UI-Minimum

| Aufgabe | Status | Notiz |
|---|---|---|
| Tabs overview, gems, gear, notes und Overlay mit PoE2-Daten | erledigt | Neue Ansichten in src/components/poe2/, Overlay nutzt dieselben Bausteine |
| Tab tree ausblenden oder Notable-Liste | erledigt | Liste aus Keystones, Ascendancy und Notables, „Neu“ gegenüber dem vorigen Loadout |
| Challenge Mode hinter Feature-Flag | erledigt | VITE_CHALLENGE_MODE=true blendet ihn ein; Code unverändert vorhanden |
| Asset-Extraktion (Content.ggpk) deaktivieren | erledigt | Schalter POE_ASSET_EXTRACTION_ENABLED in electron/main.ts |
| i18n: en und de pflegen, Rest fällt auf en zurück | erledigt |  |
| npm run dev und dist:win:portable bauen | erledigt | Portable EXE gebaut und gestartet; Overlay über dem laufenden Spiel testet Maurice |
| Checkliste folgt dem gewählten Loadout | erledigt | Bei der Abnahme gefunden und behoben; Häkchen gelten jetzt pro Loadout |

### P4 Export .build

| Aufgabe | Status | Notiz |
|---|---|---|
| build-planner-export.ts (.build-JSON nach Spezifikation) | erledigt | Eine Datei pro Loadout, wie PoB2 und alle 12 Referenzdateien |
| ID-Mapping PoB nach GGG (Passives, Gems, Inventories) | erledigt | Alle Gem-IDs der zwölf Fixture-Loadouts stehen in PoB2s Gems.lua; nicht Zuordenbares wird gemeldet |
| Level-Intervalle aus Tree-Specs, ItemSets, Skill-Sets | erledigt | Bewusst keine: laut PoB2-Entwicklern verschwinden Knoten im Spiel, sobald man über das Intervall hinauslevelt |
| IPC-Handler buildplanner:export | erledigt | Fragt vor dem Ersetzen: beide behalten, ersetzen, abbrechen |
| Buttons: An In-Game-Planner senden, Als Datei speichern | erledigt | Menü „Exportieren“ im Hauptfenster, auch für alle Loadouts auf einmal |
| Schema-Validierung per Test | erledigt | Feldprüfung von Hand, weil es kein offizielles Schema zum Herunterladen gibt |
| Prüfung in der laufenden App | erledigt | Mit eigenem Profil und Testordner: senden, alle senden, Konflikt (drei Antworten), speichern, Schreibfehler. Windows-Dialoge dabei automatisch beantwortet |
| Prüfung im Spiel | erledigt | Von Maurice am 15.12.2026: Export lädt, Charm wird mit Flask1 angezeigt. Charm 2 und 3 nicht geprüft, weil der Charakter nur einen Charm-Slot hat |

### P5 Client.txt-Tracking

| Aufgabe | Status | Notiz |
|---|---|---|
| Client.txt-Pfad konfigurierbar, Default-Kandidaten | erledigt | Findet das Spiel in allen Steam-Bibliotheken (libraryfolders.vdf), sonst Datei wählen. Standalone-Pfad ungeprüft |
| Datei tailen (nur lesen, Rotation, Truncation) | erledigt | Liest einmal pro Sekunde nur das Neue; beim Start die letzten 32 MB, um bekannte Charaktere zu finden |
| Level-up und Zonenwechsel erkennen | erledigt | Nur exakte Zeilenformen, Chat kann nichts vortäuschen. Nur englischer Client geprüft |
| Level automatisch setzen | erledigt | Pro Build ein Charakter. Level oder Loadout von Hand bleibt, bis ein Levelaufstieg etwas anderes verlangt |
| Prüfung in der laufenden App | erledigt | Mit eigenem Profil und nachgebautem Log: verknüpfen, Level-up, Mitspieler, Zone im Overlay, geleerte Datei, andere Datei, Neustart der Ansicht |
| Prüfung im Spiel | erledigt | Von Maurice am 15.12.2026: Level und Zone kommen richtig an |

### P6 Passive-Tree-Canvas

| Aufgabe | Status | Notiz |
|---|---|---|
| Tree-Konverter um Bögen, Warband-Wahl und Abyssal-Lich-Texte erweitern | erledigt | Zweimal gelaufen, identischer Hash. Die Liste zeigte für Abyssal Lich bisher die Namen des Lich |
| Canvas, Decoder, Encoder, Sprites auf PoE2-Geometrie | erledigt | Neue Module pob2-tree.ts und PassiveTree.tsx; PoE1-Dateien unverändert. Decoder und Encoder sind für PoB2 nicht nötig, statt Grafiken gibt es Formen |
| Attributknoten-Wahl und Waffenset-Passives darstellen | erledigt | Waffensets unterscheiden sich in Farbe und Linienart, Attributknoten in Farbe und Anfangsbuchstabe |
| Prüfung in der laufenden App | erledigt | Alle fünf Fixtures mit eigenem Profil: Zoom, Ziehen, Tastatur, Tooltips, Loadout-Wechsel, Overlay |

### P7 Import .build

| Aufgabe | Status | Notiz |
|---|---|---|
| Format an echten Dateien prüfen | erledigt | Vier Dateien zum Minion Army Infernalist: alle Passives und Gems sind in den PoB2-Daten bekannt. Testweise in PoB2-XML umgewandelt, zehn Stufen in der App angezeigt |
| .build-Dateien einlesen, Stufen aus den Levelbereichen bilden | erledigt | Mehrere Dateien eines Builds werden ein Build; eine Stufe pro Level, an dem sich Passives, Skills oder Ausrüstung ändern |
| Dateiauswahl und Ablegen für mehrere .build-Dateien | erledigt | Alle Dateien eines Builds zusammen auswählen; .xml geht weiterhin |
| Reihenfolge der Passivpunkte anzeigen | erledigt | Liste unter dem Baum, Schrittnummern im Baum beim Hineinzoomen und im Tooltip; Waffensets getrennt |
| Tests | erledigt | 22 neue Tests, insgesamt 532 grün. Mit erfundenen Builds, weil die echten Dateien fremde Guide-Texte enthalten |
| Prüfung in der laufenden App | erledigt | Mit eigenem Profil: alle 12 echten Dateien ergeben 6 Builds, der Infernalist 11 Stufen. Dazu Overlay, kaputte Datei, erneuter Import und PoB-XML |

### P8 Nächster Passivpunkt

| Aufgabe | Status | Notiz |
|---|---|---|
| Reihenfolge der Passivpunkte ableiten | erledigt | Neues Modul passive-plan.ts. .build: Allocation Step. PoB2: zum nächstgelegenen Notable, Keystone oder Jewel-Slot auf kürzestem Weg (BFS), Loadout für Loadout; Spuren für Hauptbaum, Waffensets und Ascendancy. Wo mehrere Wege gleich kurz sind, steht „geschätzt“ (etwa 30 % der Schritte) |
| Klären: protokolliert die Client.txt das Setzen von Passivpunkten? | erledigt | Ja: jede Zuweisung und Rücknahme mit Knoten-ID, dazu Quest-Belohnungen. Der Zähler kann mitlaufen; Waffenset-Punkte sind im Log nicht unterscheidbar |
| Schrittzähler pro Build | erledigt | Pro Spur „Punkt gesetzt“ und „zurück“, Hotkeys Strg+Umschalt+. und +,. Läuft mit dem Log des verknüpften Charakters mit (setzen und zurücknehmen). Vorschlag aus Level und Quest-Punkten nur zum Übernehmen. Bleibt beim erneuten Import erhalten |
| Weg A: Next-Datei für den Build Planner | erledigt | Schalter und Anzahl (1–5) im Export-Menü. `<Build> - Next.build` mit den nächsten Passives jeder Spur, ohne level_interval, der nächste in Ember-Rot und fett. Schreibt über temporäre Datei und Umbenennen; fremde Dateien bleiben unberührt, Löschen nur nach Rückfrage |
| Klären: Farb-Markup in additional_text | erledigt | `<tag>{Text}`; belegt durch GGG-Doku und echte Dateien: `<b>`, `<i>`, `<s>`, `<m>` und `<rgb(R, G, B)>`, verschachtelbar. Geschweifte Klammern lassen sich nicht maskieren |
| Weg B: Hinweiskarte und Suchbegriff kopieren | erledigt | Karte im Passives-Tab und im Overlay (Strg+Umschalt+N, holt das Overlay hervor). Suchtext aus Stat-Zeilen in Anführungszeichen, sagt wie viele Knoten er trifft und nennt das nächste Notable. Strg+Umschalt+K kopiert, die App schreibt nur in die Zwischenablage |
| Weg C: nächsten Knoten im Baum markieren | erledigt | Nächster Punkt pulsiert in Ember-Rot, die folgenden gestrichelt, neue des Loadouts dezent (schließt den Rest aus P6). „Pulsieren“ abschaltbar, bei reduzierter Bewegung ein ruhiger Doppelring. „Zum nächsten Punkt“, Mini-Ausschnitt im Overlay |
| Tests | erledigt | 120 neue Tests, insgesamt 652 grün: Reihenfolge aller fünf Fixtures und erfundener .build-Builds, Zähler (weiter, zurück, Level-up, Neustart, Loadout-Wechsel, Log, erneuter Import), Next-Datei, Suchtext, Markierungen |
| Prüfung in der laufenden App | erledigt | Gebaute App mit eigenem Profil und nachgebautem Log: Karte, Kopieren, Zähler, Vorschlag, Markierung mit und ohne reduzierte Bewegung, alle vier Hotkeys, Log (setzen, zurücknehmen, Waffenset, Ascendancy, Neustart), Next-Datei (schreiben, fremde Datei, löschen), Overlay. Zwei Kleinigkeiten behoben; offen: im kleinen Overlay passt die Karte neben den Mini-Ausschnitt kaum |
| Prüfung im Spiel | erledigt | Maurice, 21.12.2026, Infernalist Level 34: Zähler folgt dem Log beim Setzen und Zurücknehmen; Suchtext trifft bei eigenen Knoten den richtigen, bei Attributknoten alle gleichen (erwartet, die Karte nennt dann den Nachbarn); Next-Datei mit Markup, das Spiel lädt sie im laufenden Betrieb selbst neu; alle vier Hotkeys über dem Spiel. Nebenbei: Strg+Umschalt+O, M und L belegt ein anderes Programm |

### P9 Item-Check per Strg+C

| Aufgabe | Status | Notiz |
|---|---|---|
| Zwischenablage beobachten | erledigt | Main-Prozess liest alle 250 ms, nur solange „Zwischenablage beobachten“ an ist. Merkt sich nur einen Hash des letzten Textes; nichts wird gespeichert, geloggt oder gesendet. Was beim Einschalten schon in der Zwischenablage liegt, zählt nicht. Nur Texte, die wie ein Item aussehen, gehen an das Hauptfenster. Die App drückt nie selbst Strg+C |
| Echte Strg+C-Texte als Fixtures | erledigt | 13 Texte von Maurice unter `src/services/__tests__/fixtures/items`, mit README. Skill Gem und korrumpiertes Item fehlen noch |
| Lizenz des Parsers von Exiled Exchange 2 prüfen | erledigt | Nicht nötig: der Parser ist selbst geschrieben, aus den echten Texten; kein Code übernommen (Punkt 12) |
| Parser item-text.ts | erledigt | Klasse, Seltenheit, Name, Basistyp (auch bei Magic-Namen), Itemlevel, Anforderungen (1.0-Zeile und alte Form), Sockets, Implicits, Runes, Enchants, Explicits mit Prefix/Suffix und Tier, fractured, desecrated, korrumpiert, unidentifiziert. Liest die ausführliche und die einfache Fassung; Flavour-Text von Uniques fällt weg. Andere Sprachen werden erkannt und gemeldet |
| Stat-Prioritäten pro Slot und Stufe | erledigt | Im Ausrüstungs-Tab: pro Slot Stats mit Pflicht, Wunsch, egal und Mindestwert, für alle Loadouts oder nur das aktuelle. Die Mods des geplanten PoB2-Items stehen als Vorschläge zum Übernehmen da und zählen sonst als Wunsch; Notizen aus .build stehen beim Slot. Gespeichert in `UserProgress.statPriorities`, für P10 wiederverwendbar |
| Mod-Abgleich | erledigt | Zahlen als #, ein Stat ohne # trifft auch längere Zeilen; hybride Mods als Gruppe; Mindestwert über alle Zeilen summiert. Wählt den passenden Slot (Ringe, Waffen, Swap nur wenn im Build belegt), prüft Waffen- und Rüstungstyp gegen den Plan, Level gegen den Charakter, summiert Resistenzen |
| Popup-Fenster | erledigt | Kleines Fenster ohne Fokus: Pflicht grün (blinkt dreimal, abschaltbar, ruhig bei reduzierter Bewegung), Wunsch gelb, Fehlendes rot; Kopf mit Slot, Pflicht m/n, Wunsch m/n, Level und Typ. Position am Mauszeiger (Standard: zur Bildmitte hin) oder in einer Ecke. Schließt nach 8 s (3–60), bei Mausbewegung (abschaltbar), mit Esc oder ×. Strg+Umschalt+U zeigt das letzte Ergebnis noch einmal |
| Tests | erledigt | 55 neue Tests, insgesamt 712 grün: alle 13 echten Texte in beiden Fassungen, Abgleich (Pflicht, Wunsch, fehlend, Mindestwert, hybrid, Slotwahl, Typ, Level, Resistenzen), Beobachter und Position im Main-Prozess, Store und Popup |
| Prüfung in der laufenden App | erledigt | Gebaute App mit eigenem Profil, Texte selbst in die Zwischenablage gelegt: Item ergibt Popup, anderer Text und Currency nichts, gleicher Text zweimal kein zweites Popup, Hotkey zeigt es wieder, Esc nur solange das Popup offen ist, Mausbewegung und Zeit schließen, Abschalten stoppt das Lesen, Ecke, fremde Sprache, reduzierte Bewegung, deutsche Oberfläche. Kein Item-Text im Profil gespeichert |
| Prüfung im Spiel | erledigt | Maurice, 21.12.2026: Popup mit Pflicht grün, Wunsch gelb, Fehlendes rot; Position verdeckt den Tooltip nicht; Schließen nach Zeit, Mausbewegung und Esc; kein Popup bei anderem Text, Currency oder abgeschaltetem Beobachten; Slots richtig zugeordnet. Strg+Umschalt+U ließ sich nicht belegen, weil ein anderes Programm es hält (wie Strg+Umschalt+O, M, L); Lösung mit einstellbaren Hotkeys in P12 |

### P10 Suchbegriffe für Stash und Händler

| Aufgabe | Status | Notiz |
|---|---|---|
| Längengrenze und Syntax der Spielsuche klären | erledigt | 250 Zeichen seit Patch 0.5.0 (die „50“ der Spezifikation sind älter), deshalb eine Einstellung mit Standard 250, Bereich 20 bis 250. Syntax wie dokumentiert: Anführungszeichen, Leerzeichen als UND, `\|` als ODER, Teile von Regex. Das Verneinen mit `!` wird nicht verwendet, weil unklar ist, ob es innerhalb oder außerhalb der Anführungszeichen steht. Ob das Spiel die Texte so annimmt, prüft Maurice |
| Generator für Suchtexte | erledigt | `src/services/search-texts.ts`. Pro Slot aus den P9-Prioritäten (`effectivePriorities`): ein Text mit allen Pflicht-Stats, ein zweiter mit Pflicht plus „mindestens einer der Wunsch-Stats“; Basen der geplanten Waffen und Rüstung passend zum Level (Namen statt „bow“, das auch Crossbows träfe); fünf allgemeine Leveling-Muster. Zu lange ODER-Listen werden in nummerierte Teile geteilt, zu lange UND-Listen gekürzt und so markiert. Mindestwerte werden nicht gesucht |
| Liste im Gear-Tab und im Overlay | erledigt | Gear-Tab: Liste nach Herkunft gruppiert, je Text Beschreibung, Zeichenzahl, Kopieren; Overlay: Karte „Suchtexte“, die der Hotkey einblendet und die den zuletzt kopierten und den nächsten Text markiert. Hotkey `Strg+Umschalt+J` (nicht F, siehe HANDOFF) kopiert reihum, auch nach einem Klick auf Kopieren |
| Eigene Suchtexte speichern | erledigt | Eingabe im Gear-Tab, pro Build (`UserProgress.customSearches`) oder für alle (`AppState.searchTexts.custom`); bearbeiten, löschen, zu lange Texte werden markiert, nicht verändert. Bleiben erhalten, wenn der Build neu geladen wird |
| Tests | erledigt | 32 neue Tests, insgesamt 756 grün: Phrasen, Länge für mehrere Grenzen, Aufteilung ohne Verlust, Kürzen von UND-Gruppen, Escaping von Syntax in eigenen Stat-Zeilen, Determinismus, Reihenfolge, Hotkey-Reihum, Store (Einstellung, Speichern, Löschen, Obergrenze, Neu-Laden, alter Stand) |
| Prüfung in der laufenden App | erledigt | Gebaute App mit eigenem Profil (Zwischenablage nur vom Testskript gelesen): Build importiert, 24 Texte im Gear-Tab, `Strg+Umschalt+J` kopiert jeden Text der Reihe nach und beginnt nach dem letzten wieder vorn, Overlay-Karte zeigt den kopierten Text, eigenen Text speichern, im Hotkey-Ring wiederfinden und löschen |
| Prüfung im Spiel | erledigt | Maurice, 21.12.2026: mindestens 5 erzeugte Texte aller Arten in Stash und bei Händlern leuchten die richtigen Items auf; `\|` innerhalb einer Anführungsgruppe wirkt als ODER; ein Text mit 250 Zeichen wird beim Händler vollständig angenommen. `Strg+Umschalt+J` ließ sich nicht belegen (ein anderes Programm hält es), Maurice nutzte die Kopieren-Knöpfe. Dabei fiel auf: der Hinweis im Gear-Tab sagte das nicht, im Hotkey-Menü stand es; behoben, der Hinweis liest jetzt denselben Bindestatus (Test dazu). Für P12: einstellbare Hotkeys und sichtbare Warnung. Ein von Hand getippter Text „to Level of all Spell Skills“ verfehlte einen Wand mit „+1 to Level of all Chaos Spell Skills“ (Element dazwischen); das App-Muster „to Level of all“ trifft ihn, keine Änderung nötig |

### P11 Zonen-Karten (Kampagnen-Pathing)

| Aufgabe | Status | Notiz |
|---|---|---|
| Echte areaIds der Akt-1-Zonen aus dem Log | erledigt | G1_1 bis G1_15 (ohne G1_10), Stadt G1_town; Akt 2 teilweise. Tabelle in HANDOFF.md |
| Erlaubnis für Layout-Daten | erledigt | Laut Maurice am 22.12.2026 erteilt: Bilder dürfen verwendet werden, nachgezeichnet im Stil der App |
| Datenformat und Schema-Test | erledigt | `src/domain/zones.ts`, Dateien `src/data/poe2/zones/actN.json` (eigen) und `data/community/zones/` (fremde Lizenz). Test über alle Zonendateien: Pflichtfelder, gültige Richtungen und Formen, areaId eindeutig, Lizenzregeln |
| ZoneCard mit SVG | erledigt | `ZoneCard.tsx`: Kompass, Mini-Schema pro Variante, Regeln, Merkmale, Waypoint, Verlässlichkeit, Quelle, Plan-Loadout aus dem Level im Titel ("Level 45 · Campaign"); ohne Daten „Noch keine Daten“ |
| Auslöser | erledigt | Zonenwechsel aus der Client.txt (Dauer einstellbar, 3 bis 60 s, Standard 8), Hotkey `Strg+Umschalt+Z` zeigt oder versteckt, keine Karte in Stadt und Hideout, Schalter im Gear-Tab. Ein verweigerter Hotkey wird im Hotkey-Menü und im Einstellungsfeld gemeldet. Die Einstellung „Position“ aus der Spezifikation fehlt (die Karte steht bei den anderen Karten) |
| 2–3 Beispielzonen aus Akt 1 | erledigt | 8 Zonen mit 10 Karten (Clearfell, The Grelwood, The Grim Tangle, Cemetery of the Eternals, beide Gräber, Hunting Grounds, Freythorn) aus den freien Läufen von Alzucard (MIT-0), von Hand auf ein Raster von 10 × 7 Kästchen übertragen. Meist nur ein Lauf pro Zone, nicht im Spiel bestätigt, Verlässlichkeit niedrig. 7 Akt-1-Zonen sind noch leer. Nichts von Mobalytics oder Maxroll. Seit 22.12.2026 dazu 57 Zonen aus Akt 1 bis 4 nach Bildern von Dritten, mit Erlaubnis nachgezeichnet; von Maurice getestet, ohne Liste der einzelnen Zonen |
| Gezeichnete Karten und Formular | erledigt | Karte mit Weg und Zeichen in der ZoneCard, drehen und spiegeln, Auswahl bei mehreren Karten, bleibt stehen, solange die Maus darauf ist. Formular im Tab Ausrüstung: Fläche malen, Punkte, Weg und Namen setzen, speichern, bearbeiten, löschen, als Text kopieren (bis 6 eigene pro Zone). In einer Testkopie und von Maurice im Spiel geprüft. Texte auf Deutsch und Englisch, andere Sprachen zeigen Englisch |
| Button „Layout-Guide öffnen“ | erledigt | Link zur Mobalytics-Seite von Akt 1 (nur diese Adresse ist bekannt, für andere Akte kein geratener Link); öffnet im externen Browser, nichts eingebettet |
| Prüfung in der laufenden App | erledigt | Eigenes Profil, eigener Vite-Server (Port 5174), nachgebautes Log, Fenster außerhalb des Bildschirms: bekannte Zone ohne Notizen, Testzone mit drei Varianten, unbekannte Zone „Noch keine Daten“, Stadt ohne Karte, Ausblenden nach 8 s, Hotkey zeigt und versteckt, Anzeigedauer 4 s, Schalter aus (Hotkey geht weiter), verweigerter Hotkey mit Warnung im Einstellungsfeld. 28 neue Tests, insgesamt 787 grün |
| Prüfung im Spiel | erledigt | Maurice, 22.12.2026: Karte erscheint in Akt-1-Zonen, nicht in der Stadt, der Hotkey öffnet und schließt sie. Die Beobachtungen zu Layouts gehören zur Zeile „2–3 Beispielzonen“ |

### P12 Release und Lizenzen

| Aufgabe | Status | Notiz |
|---|---|---|
| Kostenloses Code-Signing prüfen | erledigt | Recherche 21.12.2026: kostenlos nur über die SignPath Foundation, und die verlangt ein schon veröffentlichtes Projekt. Also v0.1.0 unsigniert (SmartScreen-Hinweis steht in der README), danach bewerben. Entscheidung in HANDOFF.md |
| Ordner data/community mit LICENSE und SOURCES.md | erledigt | `LICENSE` ist der unveränderte Text der CC BY-NC-SA 3.0 (Unported) von creativecommons.org, `SOURCES.md` hat die Tabelle (Quelle, Autor, Lizenz, Datum, Änderungen pro Datei) noch ohne Einträge, weil es keine Community-Daten gibt. Ein Test schlägt an, wenn eine Datendatei dort fehlt |
| README | erledigt | Funktionen aus P8 bis P11 (mit dem Hinweis, dass noch keine Layout-Daten enthalten sind), alle 13 Hotkeys (ein Test vergleicht die Tabelle mit den Vorgaben im Code), Datenschutz zur Zwischenablage, nur Anzeige und keine Automation, zwei Lizenzen. SmartScreen-Hinweis bleibt |
| Hotkeys einstellbar und auf Konflikte geprüft | erledigt | Strg+C, Strg+F und Strg+V belegt die App nie, durchgesetzt im Main-Prozess, auch wenn eine vorhandene `hotkeys.json` sie enthält. Doppelbelegung: eine Änderung wird abgelehnt und nennt die andere Aktion; steht sie schon in der Datei, bleiben beide Einträge stehen und der zweite wird gemeldet. Während der Aufnahme gibt die App ihre eigenen Hotkeys frei (vorher löste ein belegtes Kürzel seine Aktion aus und kam nie in der Aufnahme an). Grund je Aktion im Hotkey-Menü, Hinweisleiste im Hauptfenster und Punkt am Tastatur-Symbol ohne Öffnen des Menüs, Hinweise bei Suchtexten (auch im Overlay), Zonenkarte, Item-Check und Hilfe. Geprüft in der echten App unter Linux (virtuelles Display, zweites Programm hielt O, M, L, U und J) |
| Endtest der Hotkeys unter Windows | erledigt | 22.12.2026: Aufnahme auf der deutschen Tastatur, Ablehnungen und Leiste von Claude in einer getrennten Kopie der App geprüft; neues Kürzel im Spiel von Maurice geprüft |

## Erzeugte Dateien

| Datei | Script | Einträge | KB | Reproduzierbar |
|---|---|---|---|---|
| `src/data/poe2/gems.json` | `scripts/fetch-pob2-gems.mjs` | 942 | 240 | ja |
| `src/data/poe2/base-items.json` | `scripts/fetch-pob2-bases.mjs` | 1594 | 338 | ja |
| `src/data/poe2/tree.json` | `scripts/convert-pob2-tree.mjs` | 5422 | 980 | ja |
| `src/data/poe2/classes-poe2.json` | `scripts/convert-pob2-tree.mjs` | 10 | 5 | ja |

Reproduzierbar heißt: zweimal ausgeführt, identischer SHA-256 der Ausgabe. Alle Daten stammen aus PoB2 Commit `3d6df1a`.

## Offene Punkte

| Nr. | Frage | Wer | Stand | Notiz |
|---|---|---|---|---|
| 1 | Name, Repo-URL und Icon des Forks | Maurice | beantwortet | Repo MWO12/Exile-Build-PoE2, Icon aus Maurices Vorlage (ohne GGG-Logos) |
| 2 | Testcodes PoB2 (3–5 Builds) | Maurice | beantwortet | Fünf Builds freigegeben am 15.12.2026 |
| 3 | Beispielzeilen aus der PoE2-Client.txt | Maurice | beantwortet | Datei lokal gefunden, Zeilenformat in HANDOFF.md |
| 4 | Pfad der Standalone-Installation von PoE2 | Maurice | beantwortet | Auf diesem PC gibt es nur die Steam-Installation |
| 5 | Herkunft der GGG-IDs für .build | Claude Code | beantwortet | Die PoB2-Daten reichen: 1331 von 1331 Passiv-IDs und 168 von 168 Skill-IDs stimmen überein. Slot der Charms: siehe Punkt 7 |
| 6 | Liefert poe.ninja PoE2-Icon-Daten? | Claude Code | beantwortet | Nur für Stapel-Items, nicht für geschliffene Gems, Uniques, Basetypen. Icons vorerst Platzhalter |
| 7 | Zeigt das Spiel Charms aus Flask1 (slot_x 2 bis 4) an? | Maurice | beantwortet | Ja. Vergleich im Spiel: mit Flask1 erscheint der Charm, mit Trinket1 (so machen es andere Planner) nicht |
| 8 | Protokolliert die Client.txt das Zuweisen von Passivpunkten? | Claude Code | beantwortet | Ja: „Successfully allocated/unallocated passive skill id: <id>, name: <Name>“ (88 bzw. 5 Mal), nur für den eigenen Charakter, nur Änderungen, kein Stand beim Einloggen |
| 9 | Lädt das Spiel eine geänderte .build-Datei, während es läuft? | Claude Code baut, Maurice testet | beantwortet | Ja. Das Spiel beobachtet den Ordner und lädt bei jeder Änderung alle Dateien neu, auch ohne Fokus. Im Spiel geprüft am 21.12.2026: die neu geschriebene Next-Datei erscheint ohne neue Auswahl im Planner |
| 10 | Farb-Markup in additional_text: genaue Syntax | Claude Code | beantwortet | `<b>{…}`, `<i>`, `<s>`, `<m>`, `<rgb(R, G, B)>{…}`; benannte Farben nur dokumentiert, in echten Dateien nicht gesehen |
| 11 | Echte Strg+C-Texte verschiedener Item-Arten | Maurice | beantwortet | Geliefert am 21.12.2026, 13 verschiedene Texte: 6 Rares (Schild, Zepter, Fokus, Robe mit fractured und desecrated Mod, Gürtel, Jewel), 1 Unique, 3 Magic (Fokus, Charm, Flask), 1 ungeschliffene Support Gem, 2 Currency. Bei Maurice kopiert auch Strg+C die ausführliche Fassung mit `{ Prefix Modifier … }` und Wertebereichen; der Parser muss beide Fassungen lesen. Fehlen: Skill Gem, korrumpiertes Item (hatte Maurice gerade nicht) |
| 12 | Lizenz des Parsers von Exiled Exchange 2 | Claude Code | beantwortet | Nicht nötig: für P9 wurde kein Code übernommen, der Parser ist selbst geschrieben |
| 13 | Längengrenze und Syntax der Suche in Stash, Händler und Passive Tree (1.0) | Maurice testet, Claude Code dokumentiert | in Arbeit | Dokumentiert: 250 Zeichen seit 0.5.0, keine Groß-/Kleinschreibung, `|`, `!`, Anführungszeichen, Teile von Regex. Im Spiel bestätigt (21.12.2026): Stat-Texte in Anführungszeichen treffen die richtigen Knoten. Offen: Trifft die Baumsuche auch Knotennamen? Im Spiel bestätigt (21.12.2026, P10): `\|` innerhalb der Anführungszeichen wirkt als ODER, 250 Zeichen werden beim Händler vollständig angenommen |
| 14 | Erlaubnis für Layout-Daten | Maurice | beantwortet | Erteilt am 22.12.2026. Es ist ein Gemeinschaftsprojekt, an dem Maurice mitgearbeitet hat; eine Nennung ist laut Rückfrage nicht nötig. Laut Maurice umfasst sie auch die Weitergabe im öffentlichen Repo |
| 15 | Echte areaIds der Akt-1-Zonen aus dem Log | Claude Code | beantwortet | Akt 1 vollständig, Akt 2 teilweise; Tabelle in HANDOFF.md |
| 16 | Kostenloses Code-Signing für Open Source möglich? | Claude Code | beantwortet | Ja, über die SignPath Foundation, aber erst nach dem ersten Release. Maurice: 2FA bei GitHub, Seite „Code signing policy“, Antrag auf signpath.org/apply; danach Release-Workflow umbauen. Azure nur für Einzelpersonen in USA/Kanada, Certum kostet 49 €/Jahr |

## Verlauf

| Schritt | Paket | Ereignis |
|---|---|---|
| 1 | P0 | Baseline: Typecheck grün, 343 Tests grün |
| 2 | P0 | Fork-Metadaten, README, CHANGELOG, CI angepasst, Commit 3dd8a02 gepusht |
| 3 | P1 | PoB2-Rohdaten über gepinnten Commit 3d6df1a erreichbar (Gems, Bases, tree.lua) |
| 4 | P1 | Lua-Bibliothek mit sicherem Evaluator fertig |
| 5 | P1 | Gem-Script: 314 aktive Skills, 628 Supports, deterministisch |
| 6 | P1 | Base-Script: 1594 Bases, deterministisch |
| 7 | P1 | Tree-Konverter begonnen: tree.lua analysiert |
| 8 | P1 | Fehler im eigenen Evaluator gefunden und behoben: Lua-Escapes (\n) blieben literal, 1-basierte Gruppen-IDs waren um eins verschoben. Gem- und Base-Ausgaben blieben dabei identisch |
| 9 | P1 | Tree-Konverter fertig: 5422 Knoten, Gegenprobe der Gruppenzuordnung bestanden |
| 10 | P1 | poe.ninja geprüft: PoE2-Icons nur für Stapel-Items |
| 11 | P1 | P1 abgeschlossen: Typecheck grün, 364 Tests grün, Commit 1f6f761 gepusht |
| 12 | P2 | App-Icon des Forks eingebaut (Maurices Vorlage) |
| 13 | P2 | Fünf PoB2-Builds als Fixtures abgelegt, XML-Format an 95 Builds geprüft |
| 14 | P2 | Annahme widerlegt: classId gilt erst ab Tree 0_5, davor andere Nummern. Importer nutzt classInternalId |
| 15 | P2 | Importer, Link-Resolver und Trials umgestellt |
| 16 | P2 | IDs für .build geklärt: Passives und Skills kommen direkt aus PoB2 |
| 17 | P2 | P2 fertig: Typecheck grün, 418 Tests grün, Abnahme offen |
| 18 | P2 | Erster Start auf Windows: leeres Fenster behoben (Dev-Server lauschte nur auf ::1) |
| 19 | P2 | Rückmeldung aus dem Test: „Default“ entfällt bei Builds ohne benannte Loadouts |
| 20 | P3 | Design festgelegt: Leitfrage „Was soll mein Charakter auf diesem Stand haben?“, Farben aus dem App-Icon, Loadout-Weg als Navigation |
| 21 | P3 | Hauptfenster, Overlay und PoE2-Ansichten gebaut, mit allen fünf Fixtures im Browser geprüft |
| 22 | P3 | P3 fertig: Typecheck grün, 438 Tests grün, portable EXE gebaut, Abnahme offen |
| 23 | P2 | P2 in der laufenden App geprüft (Code, pobb.in-Link, Ablehnungen, 9 Loadouts, Overlay); Fehlermeldungen ohne technischen Vorsatz |
| 24 | P2 | P2 abgenommen: fünf Fixtures mit zwölf Loadouts gegen das Roh-XML verglichen, keine Abweichung |
| 25 | P3 | Abnahme P3: Ansichten, Overlay und Import in Ordnung; Checkliste bleibt beim Loadout-Wechsel stehen, Fix beauftragt |
| 26 | P3 | Checkliste folgt dem Loadout, 20 neue Tests; in der Oberfläche an allen neun Loadouts von Monk und Warbringer geprüft |
| 27 | P3 | P3 abgenommen: Typecheck grün, 459 Tests grün, Build in Ordnung |
| 28 | P4 | Export gebaut: 474 Tests grün, Typecheck und Build in Ordnung; Prüfung in App und Spiel offen |
| 29 | P4 | Export in der laufenden App geprüft; überlaufender Fehlertext und doppelt gezählte Passives behoben. Offen: Test im Spiel |
| 30 | P4 | P4 abgenommen: Maurice hat den Export im Spiel geladen, Charms gehören in Flask1 |
| 31 | P5 | Echtes Log ausgewertet: Level-ups von Mitspielern sehen gleich aus, „has joined the area“ kommt nur bei Mitspielern |
| 32 | P5 | Tracking gebaut und in der laufenden App geprüft: Typecheck grün, 494 Tests grün. Offen: Test im Spiel |
| 33 | P5 | P5 abgenommen: Maurice hat Level und Zone im Spiel geprüft |
| 34 | P6 | Baum gebaut und mit allen fünf Fixtures in der App geprüft: Typecheck grün, 510 Tests grün |
| 35 | P6 | Lücken im Weg bei Builds aus 0.4 und 0.5 geklärt: GGG hat Verbindungen geändert, im eigenen Baum hängen die Builds zusammen. Die Ansicht sagt das dazu |
| 36 | P7 | Maurice möchte Builds von Maxroll in der App sehen. Maxroll bietet nur .build-Dateien an, also lernt die App, sie zu importieren |
| 37 | P7 | Import gebaut und mit 12 echten Dateien in der App geprüft: Typecheck grün, 532 Tests grün |
| 38 | PR | Pull Request 1 gegen main eröffnet. Zusatzprüfungen: Build, Lockfile, npm audit (13 Meldungen, identisch zu main), keine Geheimnisse, keine GGG-Grafiken, Daten neu erzeugt ohne Unterschied |
| 39 | PR | CodeQL meldete einen hohen Alert in der Markup-Entfernung des .build-Imports (nur Text, kein HTML-Sink). Behoben, Test ergänzt: 533 Tests grün |
| 40 | PR | README, CONTRIBUTING, SECURITY und Release-Titel auf PoE2 angepasst. Ein Merge nach main veröffentlicht automatisch das Release v0.1.0 |
| 41 | PR | Security-Review in der Cloud: Link-Import (kein Timeout und kein Größenlimit für den Antwort-Body, beliebige Hosts und Schemata), Export, Client.txt, Fenster-Einstellungen, CSP. README-Aussage zu den Link-Hosts war falsch und ist korrigiert. Maßnahmen offen, siehe Antwort an Maurice |
| 42 | P8 | Pakete P8 bis P12 aus den Zusatzanforderungen übernommen (kein Overwolf, App bleibt frei und quelloffen); P8 begonnen |
| 43 | P8 | Maurices Client.txt ausgewertet: Passivpunkte werden protokolliert, das Spiel lädt den Build-Planner-Ordner bei Änderungen neu, Akt-1-Zonen-IDs gefunden |
| 44 | P8 | Markup für .build-Texte und Syntax der Spielsuche recherchiert; fünf Agents bauen P8 parallel (Reihenfolge, Zähler, Next-Datei, Hinweiskarte, Markierung im Baum) |
| 45 | P8 | P8 gebaut und zusammengeführt: Reihenfolge, Zähler mit Log, Next-Datei, Hinweiskarte, Markierung im Baum. Typecheck grün, 652 Tests grün; im Browser geprüft |
| 46 | P8 | P8 in der gebauten App geprüft; Karte bleibt beim Aufklappen des minimierten Overlays sichtbar, Zustand aus dem anderen Fenster wird unverändert übernommen. Offen: Test im Spiel |
| 47 | P8 | Maurice hat P8 im Spiel geprüft: Zähler, Suchtext, Next-Datei mit Markup und Neuladen, Hotkeys. P8 abgeschlossen |
| 48 | P9 | P9 gebaut: Zwischenablage beobachten, Parser, Stat-Prioritäten, Abgleich, Popup, Einstellungen, Hotkey Strg+Umschalt+U. Typecheck grün, 712 Tests grün; in der gebauten App geprüft. Offen: Test im Spiel |
| 49 | PR | Link-Import gehärtet (Befunde der Security-Review vom 16.12.): nur https und nur die Seiten aus der README, auch nach Weiterleitungen; 30 s für den ganzen Download, höchstens 5 MB; strengere CSP. In eigener Session gebaut, nach P9 zusammengeführt. Typecheck grün, 724 Tests grün; Import und alle Fenster ohne CSP-Fehler |
| 50 | P12 | Code-Signing recherchiert: kostenlos nur über die SignPath Foundation nach dem ersten Release; v0.1.0 bleibt unsigniert |
| 51 | P9 | Maurice hat P9 im Spiel geprüft: Popup, Farben, Position, Schließen, Filter und Slots in Ordnung. Strg+Umschalt+U belegt auf seinem PC ein anderes Programm. P9 abgeschlossen |
| 52 | P10 | P10 gebaut: Generator für Suchtexte (Prioritäten, Basen nach Level, Leveling-Muster, eigene Texte), Liste im Gear-Tab, Overlay-Karte, Hotkey Strg+Umschalt+J reihum, Längengrenze als Einstellung (Standard 250). Typecheck grün, 756 Tests grün; in der gebauten App geprüft. Offen: Test im Spiel |
| 53 | P10 | Maurice hat P10 im Spiel geprüft: Texte in Stash und bei Händlern treffen, ODER und 250 Zeichen funktionieren. Strg+Umschalt+J belegt auf seinem PC ein anderes Programm; der Hinweis im Gear-Tab zeigt das jetzt wie das Hotkey-Menü. P10 abgeschlossen. Typecheck grün, Tests grün |
| 54 | P11 | P11 gebaut: Datenformat mit Schema-Test, ZoneCard mit SVG, Auslöser (Zonenwechsel, Hotkey Strg+Umschalt+Z, Anzeigedauer, Schalter), Link zum Layout-Guide von Akt 1. Layout-Daten fehlen noch: freie Quelle gesperrt (Wiki-Bot-Prüfung), Campaign Codex ohne Antwort; `act1.json` hat die 15 Zonen ohne Layout, die Karte sagt „Noch keine Daten“. Typecheck grün, 787 Tests grün; in der gebauten App geprüft. Offen: Beobachtungen und Test im Spiel |
| 55 | P12 | `data/community/` mit LICENSE (CC BY-NC-SA 3.0) und SOURCES.md, dazu ein Test, der jede Datendatei in SOURCES.md verlangt. Keine Daten übernommen |
| 56 | P12 | Hotkeys: Strg+C, Strg+F, Strg+V gesperrt, Doppelbelegung erkannt, Warnung überall wo ein Hotkey genannt wird und als Leiste im Hauptfenster. In der App unter Linux geprüft. Offen: Endtest unter Windows |
| 57 | P12 | README auf den Stand von P11 gebracht: Funktionen, 13 Hotkeys, Datenschutz, zwei Lizenzen. Typecheck, Build und 811 Tests grün |
| 58 | P12 | Ganze App unter Windows in einer getrennten Kopie durchgetestet (eigenes Profil, simulierte Client.txt und Zwischenablage, echte Tastendrücke auf der deutschen Tastatur, gepackte App). Fünf Fehler behoben: Ausrüstungs-Tab scrollte ins Leere; Ziffernblock und `<` wurden als andere Taste aufgenommen; Zeichenfehler im Passive-Baum beim Tabwechsel; Update-Menü meldete „aktuell“ trotz fehlgeschlagener Prüfung; ungültige Einträge in `hotkeys.json` belegten eine einzelne Taste. Typecheck und 816 Tests grün, in der App nachgeprüft. Offen: Test im Spiel |
| 59 | P11, P12 | Maurice hat Zonenkarte und neue Hotkeys im Spiel geprüft, alles bestanden. P12 abgeschlossen. Bei P11 fehlen nur noch Layout-Daten |
| 60 | P12 | Code-Review und Security-Review vor dem Release: nichts Kritisches oder Hohes, 4 mittlere und 9 niedrige Befunde, alle behoben. Wichtigste: Ein präparierter Build konnte die App dauerhaft leer lassen, ein defekter Build alle gespeicherten Builds löschen (jetzt Einzelprüfung, Sicherungskopie, Absturzseite). Außerdem Basis-Suchtexte bei hohem Level, Quarterstaff und Zauberstab getrennt, einzelne Tasten als Hotkey gesperrt, Win-Taste richtig aufgenommen. Typecheck, 867 Tests und Build grün, in einer Testkopie der App nachgeprüft |
| 61 | P11 | Zonenkarten gebaut (Branch `claude/zone-maps`): gezeichnete Karten mit Drehen und Spiegeln, Formular für eigene Karten, 8 Akt-1-Zonen aus freien Läufen (MIT-0). 881 Tests grün, in der Testkopie geprüft, im Spiel noch nicht |
| 62 | P11 | Maurice hat die Zonenkarten aus den freien Läufen und das Formular im Spiel geprüft, alles hat gepasst. Danach 76 Karten für 56 Zonen aus Akt 1 bis 4 nach Bildern von Dritten nachgezeichnet (mit Erlaubnis, laut Maurice). 889 Tests grün, alle Zonen in der Testkopie angezeigt, 12 mit den Vorlagen verglichen |
| 63 | P11 | Maurice hat auch die nachgezeichneten Karten getestet, alles hat geklappt. P11 abgeschlossen. Eine Liste der getesteten Zonen gibt es nicht, deshalb bleiben die Daten auf „nicht im Spiel geprüft“ |
| 64 | P12 | v0.1.0 am 22.12.2026 veröffentlicht: PR #1 per Squash and merge nach main übernommen, Installer und Update-Datei liegen im Release. Noch unsigniert, nächster Schritt ist der Antrag bei SignPath |
