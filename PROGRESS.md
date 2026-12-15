# Fortschritt: Exile Build PoE2

Quelle der Wahrheit für den Projektstand (auf Deutsch, weil der Eigentümer sie liest; Code und Commits bleiben englisch). Jede Session aktualisiert diese Datei im selben Commit, der ein Arbeitspaket oder eine Aufgabe abschließt. Das Dashboard auf claude.ai ist nur eine Ansicht davon. Hintergrund, Regeln und Plan stehen in [HANDOFF.md](./HANDOFF.md).

Stand: nach P1, Commit `1f6f761` (Daten) und `ce26cf6` (HANDOFF.md).

Statuswerte: erledigt, in Arbeit, offen, blockiert.

## Kennzahlen

| Kennzahl | Wert | Hinweis |
|---|---|---|
| Tests grün | 364 | 17 Dateien; Baseline war 343 |
| Aktive Skill Gems | 314 | davon 18 Meta-Gems |
| Support Gems | 628 | davon 68 Lineage |
| Basistypen | 1594 | aus 26 PoB2-Dateien |
| Passive-Tree-Knoten | 5422 | Tree 1_0, 10 Klassen, 27 Ascendancies |

## Pakete

| Paket | Titel | Erledigt | Status |
|---|---|---|---|
| P0 | Setup | 5 / 5 | erledigt |
| P1 | Datenpipeline PoE2 | 9 / 9 | erledigt |
| P2 | Importer PoB2 | 0 / 6 | in Arbeit |
| P3 | UI-Minimum | 0 / 6 | offen |
| P4 | Export .build | 0 / 6 | offen |
| P5 | Client.txt-Tracking | 0 / 4 | offen |
| P6 | Passive-Tree-Canvas | 0 / 2 | offen |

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
| PoB2-Exporte als Fixtures ablegen | in Arbeit | Fünf öffentliche Builds aus PoB2-Fehlerberichten, von Maurice freigegeben |
| parsePobData / importer.ts auf PoB2-XML umstellen | offen | Gems mit Supports, Waffensets, Tree-Version, Items ohne Links |
| TREE_VERSION_TO_LEAGUE für PoE2 (0_2 bis 1_0) | offen |  |
| Link-Resolver in main.ts (pobb.in, poe2.ninja) | offen | Nur öffentliche PoB-Hosting-Endpunkte |
| models.ts: PoE1-only-Typen entfernen oder optional machen | offen | ItemInfluence, Gem-Farben, Cluster-Sockets |
| Lab nach Trials umbenennen (Checklist-Typ, i18n-Keys) | offen |  |

### P3 UI-Minimum

| Aufgabe | Status | Notiz |
|---|---|---|
| Tabs overview, gems, gear, notes und Overlay mit PoE2-Daten | offen |  |
| Tab tree ausblenden oder Notable-Liste | offen |  |
| Challenge Mode hinter Feature-Flag | offen | Nicht löschen |
| Asset-Extraktion (Content.ggpk) deaktivieren | offen |  |
| i18n: en und de pflegen, Rest fällt auf en zurück | offen |  |
| npm run dev und dist:win:portable bauen | offen | Windows-Build testet Maurice lokal |

### P4 Export .build

| Aufgabe | Status | Notiz |
|---|---|---|
| build-planner-export.ts (.build-JSON nach Spezifikation) | offen |  |
| ID-Mapping PoB nach GGG (Passives, Gems, Inventories) | offen | Offener Punkt 5 |
| Level-Intervalle aus Tree-Specs, ItemSets, Skill-Sets | offen |  |
| IPC-Handler buildplanner:export | offen | Keine Dateien ohne Rückfrage überschreiben |
| Buttons: An In-Game-Planner senden, Als Datei speichern | offen |  |
| Schema-Validierung per Test | offen |  |

### P5 Client.txt-Tracking

| Aufgabe | Status | Notiz |
|---|---|---|
| Client.txt-Pfad konfigurierbar, Default-Kandidaten | offen | Wartet auf Standalone-Pfad von Maurice |
| Datei tailen (nur lesen, Rotation, Truncation) | offen |  |
| Level-up und Zonenwechsel erkennen | offen | Wartet auf Beispielzeilen von Maurice |
| Level automatisch setzen | offen |  |

### P6 Passive-Tree-Canvas

| Aufgabe | Status | Notiz |
|---|---|---|
| Canvas, Decoder, Encoder, Sprites auf PoE2-Geometrie | offen | Später |
| Attributknoten-Wahl und Waffenset-Passives darstellen | offen | Später |

## Erzeugte Dateien

| Datei | Script | Einträge | KB | Reproduzierbar |
|---|---|---|---|---|
| `src/data/poe2/gems.json` | `scripts/fetch-pob2-gems.mjs` | 942 | 156 | ja |
| `src/data/poe2/base-items.json` | `scripts/fetch-pob2-bases.mjs` | 1594 | 338 | ja |
| `src/data/poe2/tree.json` | `scripts/convert-pob2-tree.mjs` | 5422 | 960 | ja |
| `src/data/poe2/classes-poe2.json` | `scripts/convert-pob2-tree.mjs` | 10 | 5 | ja |

Reproduzierbar heißt: zweimal ausgeführt, identischer SHA-256 der Ausgabe. Alle Daten stammen aus PoB2 Commit `3d6df1a`.

## Offene Punkte

| Nr. | Frage | Wer | Stand | Notiz |
|---|---|---|---|---|
| 1 | Name, Repo-URL und Icon des Forks | Maurice | beantwortet | Repo MWO12/Exile-Build-PoE2, Icon aus Maurices Vorlage (Ausschnitt ohne GGG-Logos) |
| 2 | Testcodes PoB2 (3–5 Builds) | Maurice | beantwortet | Fünf Builds freigegeben am 15.12.2026 |
| 3 | Beispielzeilen aus der PoE2-Client.txt | Maurice | beantwortet | Datei lokal gefunden, Zeilenformat in HANDOFF.md |
| 4 | Pfad der Standalone-Installation von PoE2 | Maurice | beantwortet | Auf diesem PC gibt es nur die Steam-Installation |
| 5 | Herkunft der GGG-IDs für .build | Claude Code | in Arbeit | Hinweise, nicht verifiziert: Bases sind in PoB2 nach Metadata-Pfad geschlüsselt (Groß-/Kleinschreibung uneinheitlich), Tree-Knoten tragen eine stringId, Start-Region-Knoten haben pro Klasse eigene IDs. Abgleich mit realen Exporten und poe2-build-forge steht aus |
| 6 | Liefert poe.ninja PoE2-Icon-Daten? | Claude Code | beantwortet | Nur für Stapel-Items, nicht für geschliffene Gems, Uniques, Basetypen. Icons vorerst Platzhalter |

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
