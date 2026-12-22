# Handoff: Exile Build PoE2

State as of 2026-12-17. Written so a fresh Claude Code session (local or cloud) can continue without the original conversation. The repository owner prefers German, informal ("Du"), in chat. Code, comments and commits stay in English, like upstream.

## Goal

Turn this fork of [Exile Build PoE](https://github.com/ElyelxD/Exile-Build-PoE) (PoE1 overlay, GPL-3.0-only; `package.json` of upstream names `IrugaDesu/Exile-Build-PoE`) into a Path of Exile 2 tool. The app should:

1. Import a build from Path of Building 2 (PoB code, pobb.in / poe2.ninja link, `.xml` file).
2. Show it in the desktop window and in the always-on-top overlay (overview, gems, gear, notes, level checklist).
3. Optionally export it as a `.build` file for the in-game Build Planner.
4. Later: read level and zone from `Client.txt`.

Working name: `exile-build-poe2` / "Exile Build PoE2". Do not use "Maxroll" in the name or logo.

## Binding constraints

1. Stay GPL-3.0-only. Keep `LICENSE` and copyright notices, credit upstream in README, document changes in CHANGELOG.
2. No Maxroll scraping: no internal Maxroll endpoints, no copied guide text. Builds come only from a PoB code, a public PoB hosting link, or a file the user supplies.
3. GGG third-party rules: the app only displays. No input automation, no simulated keys or mouse, no reading process memory. Reading `Client.txt` is fine.
4. Do not commit GGG assets (icons, tree graphics) where avoidable. Extract or fetch at runtime or by script, and gitignore them. (Generated JSON data under `src/data/poe2/` is data, not graphics, and is committed, like upstream's `tree-default.json`.)
5. Target platform: Windows (tested by the owner locally with PoE2). Linux is nice to have.
6. Standalone Electron app, no Overwolf, permanently (owner's decision of 2026-12-16: the app stays free and open source, without ads or subscriptions). Overwolf's game events are replaced by `Client.txt`, hotkeys and a clipboard the user fills.
7. Do not reformat upstream code broadly; later upstream merges must stay possible. Put PoE1-specific things behind flags or in separate modules.
8. No heavy new runtime dependencies without a reason. (`luaparse` is a devDependency for the data scripts only.)
9. Verify every assumption about the PoB2 XML format against real exports. Do not guess.

After each work package: `npm run typecheck` and `npm test` green, then commit.

## Status

| Package | State |
|---|---|
| P0 Setup (fork metadata, README, CHANGELOG, CI names) | done, commit `3dd8a02` |
| P1 Data pipeline PoE2 | done, commit `1f6f761` |
| P2 Importer PoB2 | done, accepted |
| P3 UI minimum | done, accepted; the owner still tests the overlay over the running game |
| P4 `.build` export | done; checked in the running app and in the game |
| P5 `Client.txt` tracking | done; checked in the running app and in the game |
| P6 Passive tree canvas | done; checked in the running app |
| P7 Import `.build` | done; checked in the running app |
| P8 Next passive point | done, 657 tests green; checked in the running app and in game (2026-12-21) |
| P9 Item check via Ctrl+C | done; checked in the running app and in game (2026-12-21) |
| P10 Search texts for stash and vendors | done; checked in the running app and in game (2026-12-21) |
| P11 Zone cards (campaign pathing) | built 2026-12-21, 787 tests green; checked in the running app; in game 2026-12-22; maps for 8 act 1 zones and a form for own maps since 2026-12-22 on `claude/zone-maps`, plus the redrawn community layouts of acts 1 to 4; 889 tests green, tested by the owner (see below) |
| P12 Release and licences | built 2026-12-21, 811 tests green; 816 after the app test; hotkeys checked on Linux, on the owner's Windows PC and in game (2026-12-22); code signing decided (unsigned v0.1.0, then SignPath); **v0.1.0 published 2026-12-22**. Every push to `main` deletes and rebuilds the release of the version in `package.json`, so raise the version before the next merge |

P8 to P12 were added on 2026-12-17. The full specification (German) is [ANFORDERUNGEN-P8-P12.md](./ANFORDERUNGEN-P8-P12.md); its rules extend "Do not" below.

Baseline before any change: typecheck green, 343 tests green. After P1: 364 tests green. After P2: 418 tests green. After P3: 459 tests green. With P4: 474. With P5: 494. With P6: 510. With P7: 532. With P8: 652, 657 after merging the review fixes of 2026-12-16. With P9: 712. With the link-import hardening: 724. With P10: 756, 759 with the hotkey hint test. With P11: 787. With P12: 811, 816 after the app test and 867 after the review fixes of 2026-12-22.

## What exists (P1)

Source of all PoE2 data: Path of Building Community PoE2, repo `PathOfBuildingCommunity/PathOfBuilding-PoE2`, **pinned commit `3d6df1a`** (master of 2026-12-14), constant in `scripts/lib/pob2.mjs`. Bump the constant and re-run to update; read the diff of `src/data/poe2/` first.

| npm script | Script | Output |
|---|---|---|
| `data:gems2` | `scripts/fetch-pob2-gems.mjs` | `src/data/poe2/gems.json` (314 active, 628 supports, 1243 names by game id) |
| `data:bases2` | `scripts/fetch-pob2-bases.mjs` | `src/data/poe2/base-items.json` (1594 bases) |
| `data:tree2` | `scripts/convert-pob2-tree.mjs [treeVersion]` | `src/data/poe2/tree.json` (5422 nodes), `src/data/poe2/classes-poe2.json` (10 classes, 27 ascendancies) |
| `data:poe2` | all three | |

The PoE1 scripts (`data:tree`, `data:bases`, `data:gems`, `data:icons`, `mine:poe-assets`) and their files are untouched; Challenge Mode still depends on them. Output is deterministic (verified by hashing two runs). Set `POB2_LOCAL_DIR` to a directory mirroring PoB2's `src/` to run offline.

Other additions:
- `scripts/lib/pob2.mjs`: data-only Lua evaluator on `luaparse` (nothing is executed; function calls evaluate to `undefined`), pinned-commit fetch, shared validators.
- `src/domain/poe2-classes.ts`: class and ascendancy tables derived from `classes-poe2.json`, same export names as `poe-classes.ts`, plus `resolveSpecClass()`, which the importer uses.
- Tests: `src/services/__tests__/pob2-lua.test.ts` (evaluator), `src/services/__tests__/poe2-data.test.ts` (spot checks, values pinned to commit `3d6df1a`).

### Data format notes

- `gems.json`: `actives[name] = { id, attr: str|dex|int|none, types[], spirit?, meta? }`; `supports[name] = { id, attr, requires[], excludes[], family?, lineage?, spirit? }`. `id` is PoB's skill id (e.g. `HeraldOfIcePlayer`). Meta gems are active skills with the `Meta` skill type and carry `meta: true`; the Build Planner rejects them. `spirit` is the highest Spirit reservation over all gem levels.
- `base-items.json`: `bases[] = { id (game metadata path), name, type, subType?, level, str?, dex?, int?, sockets?, armour?, weapon? }`. Hidden bases are skipped; free text (implicits) is not carried.
- `tree.json`: format is documented in the header of `scripts/convert-pob2-tree.mjs`. Short keys per node: `n` name, `sid` stringId, `g/o/oi` group/orbit/index, `c` connections, `co` how each connection is drawn (arc radius or straight), `s` stats, `k` kind, `a` ascendancy, plus `sw`, `v`, `op`, `mc`, `vr`, `free`, `unlock`. Not carried on purpose: icons, overlays and sprite coordinates (they only serve GGG's graphics) and flavour text.

## Decisions and deviations from the original brief

- New `*2` scripts and a separate `src/data/poe2/` instead of editing the PoE1 scripts, to keep upstream merges possible and Challenge Mode working.
- `poe-classes.ts` was **not** converted: Challenge Mode and the PoE1 importer use it, with tests. The importer uses `poe2-classes.ts` since P2; Challenge Mode goes behind a feature flag in P3.
- Cloud sessions are told to develop on branch `claude/beautiful-feynman-hn9msj`; locally it was called `poe2`. Use whatever branch the current environment prescribes.
- `.github/FUNDING.yml` (upstream sponsor config) was removed; README links upstream.
- Progress tracking: `PROGRESS.md` (German) is the source of truth; update it in the same commit that finishes a task or package. A private dashboard artifact on claude.ai (https://claude.ai/artifact/42PEjjncxysLQ8gsjDQZ4u, slug `187cdd1a-da29-480d-9daa-b576d74cf2fa`, type "Data", five CSV datasets: tasks, metrics, outputs, questions, log) shows the same data. It is not part of the repo and can only be updated by a session that has the artifact tools. If it is missing or you cannot reach it, rebuild it from `PROGRESS.md` or skip it.

## Gotchas found so far

- Lua tables keyed `[1]..[n]` become **0-based JS arrays** in the evaluator. Tables looked up by id (the tree's `groups`, keyed 1..2046 and referenced by `node.group`) must be re-keyed as `index + 1`. `convert-pob2-tree.mjs` does this and cross-checks every group's node list. Orbit tables (`orbitRadii`, `skillsPerOrbit`) are indexed by orbit number, 0-based, which fits.
- `luaparse` leaves `StringLiteral.value` null; strings are decoded by `unquote()` in `scripts/lib/pob2.mjs` (tree stat lines contain `\n`).
- Game metadata paths mix letter case (`Metadata/items/Weapons/...` for the Demigods bases). Any comparison with GGG ids must ignore case.
- Tree: a start-region node can be shared by two classes (e.g. Duelist and Mercenary) and then carries per-class variants with different ids in `v` (e.g. node 97: Duelist 15734, Mercenary 13874). Switchable ascendancy nodes (Lich / Abyssal Lich) carry `sw`. Attribute nodes (+5 Str/Dex/Int) share one option list in `attributeOptions`. Master at Arms has multiple-choice nodes (`mc`, `op`).
- poe.ninja (open item 6, answered): `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=<name>&type=<Type>` returns icon URLs (`assets.poe.ninja`) only for tradable stackables: Currency, UncutGems, LineageSupportGems, Runes, SoulCores, Essences, and similar. Cut skill/support gems, uniques and base types return empty results. The league must be a current one from `https://poe.ninja/poe2/api/data/index-state` (the PoE1 `/api/data/...` paths return 404). `poe.ninja/poe2/builds` sits behind a Cloudflare challenge; do not try to bypass it.
- The Build Planner needs GGG internal ids; see "Ids for `.build` files".
- `gems.json` only holds gems a player can socket. Skills granted by items, ascendancies and default attacks, and some hidden or retired supports, appear in real exports but not there (97 ids in 95 builds). The importer keeps them, without colour.
- `tree.json` is tree 1_0. About 3 % of the nodes in 0_5 and 4 % in 0_4 exports no longer exist there; never assume a node id resolves.
- Connections change between tree versions too. On tree 1_0 the path of a 0_4 or 0_5 build falls into several parts, although it is unbroken on its own tree (checked for all loadouts of the fixtures). This is not a drawing bug; the view says so.
- `npm run dev` uses a fixed port (5173). Two checkouts cannot run it at the same time; the second one stops with "Port 5173 is already in use".
- Electron allows one running copy per user data folder. For a second instance next to a running one, start only the renderer (`npx vite --port 5174`) or pass `--user-data-dir=<folder>` to the built app.
- In a plain browser the importer accepts raw XML only; codes and links need the desktop app.
- pobb.in answers HTTP 429 after roughly 40 downloads in a row.
- In Windows sessions, clone with `git -c core.longpaths=true`; some paths are too long otherwise.

## PoB2 XML format (verified)

Checked against 95 public exports (trees 0_4, 0_5, 1_0) and PoB2's own Lua source. Answers to the assumptions this file used to list:

1. **`classId` equals the class id: only from tree 0_5 on.** In 0_4 the numbering differs (Monk 8, Ranger 0, Sorceress 6). `classInternalId` is stable and equals the ids in `classes-poe2.json`. Exports without it (0_1 to 0_3) need the table in `poe2-classes.ts`, copied from PoB2's `PassiveSpec.lua`; no sample that old was available.
2. **`ascendClassId` is the 1-based index: confirmed**, but `ascendancyInternalId` (`Witch3`, `Monk1`, empty for none) is the safer field. Abyssal Lich did not occur in any sample.
3. **Tree `stringId` equals the GGG passive id: confirmed**, see below.
4. **Base keys equal the BaseItemTypes id: confirmed for gems.** `.build` files carry no base items, so it does not matter for them.
5. **`gemId` is the game id, `skillId` is the `id` in `gems.json`: confirmed.** Compare `gemId` without regard to case (`Metadata/items/...` occurs).
6. **Weapon sets and attribute choices: settled.** `<Spec>` has children `<WeaponSet1 nodes="..."/>`, `<WeaponSet2/>` (a third is possible); those nodes are also in `Spec@nodes`. Attribute choices are `<Overrides><AttributeOverride strNodes dexNodes intNodes/>`, multiple-choice nodes `<VariantOverride nodeId effectId/>`, node notes `<Notes><Note nodeId>`.

Other facts the importer relies on:

- The root element is `<PathOfBuilding2>`. `<PathOfBuilding>` is PoE1 and is rejected.
- `<Spec>` has no id; `Tree@activeSpec` is a 1-based position. `Build@ascendClassName` is `None` before the first ascendancy.
- `Build@mainSocketGroup` counts the groups of the active skill set without those marked `removed="true"`; `Skill@mainActiveSkill` counts the active skills inside the group.
- `Gem@nameSpec` is the display name. An active skill and a support can share it (Unleash), so read the kind from the ids. Attributes can be the string `nil`.
- `Skill@set1..set3` limit a group to weapon sets. Older exports lack `set3` or all three; a missing attribute means no limit. `Skill@source="Item:<id>:<name>"` marks a skill granted by an item.
- Item text: `Implicits: N` also counts the `{enchant}{rune}` lines. Up to six variants can be selected at once (`Selected Alt Variant Two: 5`).
- Loadouts are matched by title. Untitled sets are "Default". Authors mistype titles (the Monk fixture has a tree "INTERDULIO" and an item set "INTERLUDIO"), so matching can fail.

## Ids for `.build` files

Research for P4, compared with 12 `.build` files in the owner's `BuildPlanner` folder (all from one third-party planner, not committed):

- **Passives**: all 1331 entries equal a `sid` in `tree.json`. No mapping table is needed.
- **Per-class variants**: the files use the id of the base node, never a variant. PoB2 exports also save only the base node (95 builds), so variants matter for display only.
- **Skills and supports**: all 168 ids equal a `gameId` in PoB2's `Data/Gems.lua`, which is the `gemId` in the XML (`PobGem.gemId`). `gems.json` carries them since P7 as `items`, keyed by the last path segment, which is unique. None of the files contains a meta gem.
- **Ascendancy**: the internal id (`Mercenary2`, `Witch1`), as in `classes-poe2.json`.
- **Weapon sets**: `weapon_set` is 1 or 2 and absent for normal passives.
- **Levels**: `level_interval` is always a pair such as `[1, 100]`.
- **Slots**: `BodyArmour1`, `Helm1`, `Gloves1`, `Boots1`, `Belt1`, `Amulet1`, `Ring1`, `Ring2`, `Weapon1`, `Offhand1`, `Weapon2` and `Offhand2` (swap), flasks `Flask1` with `slot_x` 0 and 1. Charms are `Flask1` with `slot_x` 2 to 4, as in PoB2's `Data/InventorySlots.lua`; the files use `Trinket1`, which the game does not show (tested).
- PoB2 has its own exporter, `Modules/BuildExportPoE2.lua`; use it as the reference for P4.

## Open items

| # | Question | Who | State |
|---|---|---|---|
| 1 | Name, repo URL, icon of the fork | owner | answered: repo is `MWO12/Exile-Build-PoE2`, icon in `build/icon.png` (owner artwork without GGG logos) |
| 2 | 3-5 PoB2 codes (different classes, weapon-set passives, several tree specs / item sets) | owner | answered: five public builds approved, see `src/services/__tests__/fixtures/pob2/README.md` |
| 3 | Sample lines from PoE2 `Client.txt` (level up, zone change) | owner | answered, see P5 |
| 4 | Path of a standalone PoE2 install | owner | answered: the owner only has the Steam install, so the standalone path stays unverified |
| 5 | Origin of GGG ids for `.build` (PoB2 data vs poe2-build-forge mapping vs datamining) | Claude | answered: PoB2 data is enough, see "Ids for `.build` files" |
| 6 | Does poe.ninja serve PoE2 icons | Claude | answered, see gotchas |

Cloud sessions could not read the owner's PC (`BuildPlanner` folder not offered to cloud sessions). A local session can read `Documents\My Games\Path of Exile 2\BuildPlanner\` directly; the owner has put many builds there. Those `.build` files are the best reference for P4 (real GGG ids).

## Next steps

### P2 Importer PoB2 (done)

Files: `src/services/importer.ts`, `src/services/pob2-lookup.ts`, `src/services/pob-display.ts`, `src/domain/poe2-classes.ts`, `electron/pob-source.ts` (link resolver and code decoder, moved out of `main.ts`). Tests: `importer-pob2.test.ts` (needs the `jsdom` devDependency), `electron/__tests__/pob-source.test.ts`.

- PoE1-only model fields stay as optional and are commented as such, because Challenge Mode and the UI still read them. The importer no longer sets them.
- Checklist type `trial` is new; `lab` remains for Challenge Mode.
- Links: pobb.in, poe.ninja and poe2.ninja PoB links, pob.codes, poe2db.tw, pastebin, rentry. Addresses come from PoB2's `BuildSiteTools.lua`; only pobb.in and pob.codes were tried against the live site. Maxroll links are refused with a hint to paste the code.
- `TREE_VERSION_TO_LEAGUE` holds patch names, because one tree version can span several leagues.

### P3 UI minimum (done)

PoE2 views live beside the upstream ones, so upstream merges stay possible: `MainShell` and `OverlayPanel` pick `Poe2TabContent` or upstream's `BuildTabContent` through `isPoe2Build()`.

| File | Purpose |
|---|---|
| `src/services/pob2-view.ts` | what the views show, without React: skills, gear areas, passives and the difference to the previous loadout. Tests: `pob2-view.test.ts` |
| `src/services/build-tabs.ts` | which tabs a build has |
| `src/components/poe2/` | views, level stepper, loadout track and switch, import form |
| `src/styles/poe2.css` | colour and font tokens, all `eb-*` classes; loaded after upstream's `styles.css`, which is unchanged |
| `src/config/features.ts` | `CHALLENGE_MODE_ENABLED`, set with `VITE_CHALLENGE_MODE=true` at build time |

Stages, checklist, summary and character cards are data of the build, generated for the selected loadout. `selectPobTreeSpec()` in `app-store.tsx` regenerates them on every switch. With several loadouts the tree, skill and gear entries have ids with the spec id, so ticks count per loadout.

Design rules:
- Every view answers one question: what should my character have at this point?
- Ember red marks the active thing and the main action, nothing else. Rarity and gem attribute colours keep their game meaning.
- Two system fonts: Bahnschrift for the app's own words, Constantia for names from the game. No font downloads.
- The overlay uses the same components in one column (`condensed`); layout changes go through container queries, not window width.
- Skill and support icons are coloured shapes, because icon data is not available (open item 6).

Not done on purpose: `Content.ggpk` extraction is switched off (`POE_ASSET_EXTRACTION_ENABLED` in `electron/main.ts`), not removed. Passive names and stats always come from tree 1_0; for older builds the view says so and counts the passives that no longer exist. New strings are only in `en.ts` and `de.ts`.

### P4 Export `.build` (done)

Built: `src/services/build-planner-export.ts` (content), `electron/build-planner.ts` (files, conflicts), IPC `buildplanner:export`, `src/components/poe2/ExportMenu.tsx`.

Checked in the game on 2026-12-15 by the owner, with two files that differed only in the charm slot: `Flask1` with `slot_x` 2 shows the charm, `Trinket1` does not. `slot_x` 3 and 4 are untested, because the character had one charm slot. `Client.txt` logs `[BuildPlanner] Successfully loaded build '<file>'` for both files, so that line does not prove that the content is right.

Decisions:
- One file per loadout and no `level_interval`. PoB2's developers tried intervals across loadouts and dropped them (PR 2432): entries vanish once the character outlevels them.
- `weapon_set` 3, `Weapon3` and `Offhand3` follow PoB2's tests; the spec below still says 0-2. Unverified in game.
- Charm slots 4 to 6 (new in 1.0) are reported as skipped until PoB2 settles their ids (PR 2661).
- Meta gems are left out and reported, the skills inside them are exported. The game tags more skills `Meta` than the obvious ones (Pounce, Hand of Chayula, Ferocious Roar).
- To test the running app without touching the owner's data, start Electron with a wrapper script that calls `app.setPath("documents" / "userData")` and then requires `dist-electron/main.js`. While the screen is locked, add `--disable-features=CalculateNativeWinOcclusion`, otherwise Chromium drops simulated clicks.
- pathofexile.com answers scripts with HTTP 403; do not work around it.

Original plan:

Spec (GGG developer docs, "File Formats", Build Planner, PoE2 only, version 1, experimental):
- Folder (Windows): `C:\Users\<Name>\Documents\My Games\Path of Exile 2\BuildPlanner\`, extension `.build`, content JSON. The game watches the folder.
- `Build`: `name` (required), `author?`, `description?`, `ascendancy?`, `passives?` (string or `BuildPassive`)[], `skills?` (string or `BuildSkill`)[], `inventory_slots?` (`BuildInventorySlot`)[].
- `BuildPassive`: `id` (PassiveSkills id), `level_interval?` (uint or [uint, uint]), `weapon_set?` (0-2), `additional_text?`.
- `BuildSkill`: `id` (BaseItemTypes id, no meta gems), `level_interval?`, `additional_text?`, `support_skills?` (string or `BuildSupport`)[].
- `BuildSupport`: `id`, `level_interval?`, `additional_text?`.
- `BuildInventorySlot`: `inventory_id` (Inventories id), `slot_x?`, `slot_y?`, `level_interval?`, `unique_name?`, `additional_text?`.
- `additional_text` allows markup (fonts, colour names, `rgb(r, g, b)`).

Work: `src/services/build-planner-export.ts`; ID mapping PoB to GGG (log and skip what cannot be mapped, never guess); level intervals from multiple tree specs / item sets / skill sets; IPC handler `buildplanner:export` writing to `app.getPath("documents")/My Games/Path of Exile 2/BuildPlanner` (create the folder if missing, never overwrite existing files without asking); buttons "send to in-game planner" and "save as file"; schema validation test (Zod or JSON Schema). Reference implementation (MIT): `chesler410/poe2-build-forge` (PoB code to `.build`, PoB tree node ids to GGG passive ids). Check licence compatibility before taking code (MIT into GPL is fine, keep the notice).

### P5 `Client.txt` tracking (done)

Checked in the game on 2026-12-15 by the owner: level and zone arrive correctly.

| File | Purpose |
|---|---|
| `electron/client-log.ts` | finds the log, reads what is added, recognises the lines. Free of Electron. Tests: `electron/__tests__/client-log.test.ts` |
| `electron/main.ts`, `preload.ts` | `clientlog:get`, `clientlog:choose`, `clientlog:find`, event `clientlog:changed`; a chosen path is kept in `client-log.json` (user data) |
| `src/services/client-log.ts` | hook and zone text |
| `src/components/poe2/GameLogMenu.tsx` | menu next to the level: pick the character, pick the file |
| `src/store/app-store.tsx` | `link-character`, `sync-characters`. Tests: `character-link.test.ts` |

Real lines from the owner's Steam install (2026-12-15, character name replaced):

```
2026/12/15 10:55:30 8426734 3ef23181 [INFO Client 26012] : <CHAR> (Witch) is now level 18
2026/12/15 11:14:29 9565500 2caa05ff [DEBUG Client 26012] Generating level 32 area "G2_town" with seed 1
2026/12/15 11:14:29 9565578 775ae813 [INFO Client 26012] [SCENE] Set Source [The Ardura Caravan]
```


Facts from that log (7.7 MB, 2024 to 2026):
- Level-ups of party members use the same line. "`<CHAR>` has joined the area." is only logged for others (35 times for a party member, never for the owner's characters), so it marks party members. They are listed last, not hidden.
- The class was always the base class so far, up to level 27. The app shows it as logged and does not match it.
- The zone name follows in `[SCENE] Set Source [...]`. `(null)`, `(unknown)` and `Act N` (loading, world map) are not zones. Towns have a level in the log that says nothing (`G2_town` is 32), so it is not shown.
- The install was in a second Steam library, hence `libraryfolders.vdf`.
- The size in the folder entry can lag like the modification time, so the file is opened and measured through the handle.

Decisions:
- The character is linked per build (`UserProgress.character`) and picked by the user, never guessed.
- `character.level` is the last level taken over. Only a different one counts, so a level set by hand survives zone changes and restarts until the next level-up. A loadout chosen by hand stays until the level suggests another one than before.
- Only the main window applies levels (`LevelTracker` in `App.tsx`); it stays loaded in the tray. The overlay follows through `localStorage`.
- In the overlay the zone takes the place of the class.

Open: clients in other languages (their level-up line is unknown and will not match); the path of a standalone install. The loadout only follows the level when its title contains "level N" or "lvl N" (`extractLevelHint` in `pob-selectors.ts`, upstream).

### P6 Passive tree canvas (done)

Checked on 2026-12-15 with all five fixtures in the built app (own profile): import, wheel, drag, keyboard, tooltips, overlay.

| File | Purpose |
|---|---|
| `src/services/pob2-tree.ts` | positions, arcs, what a loadout allocates, which nodes are visible, hit testing. No drawing. Tests: `pob2-tree.test.ts` |
| `src/components/poe2/PassiveTree.tsx` | canvas, zoom and pan, legend, tooltip; sits above the lists in `PassivesView.tsx` |
| `scripts/convert-pob2-tree.mjs` | new fields `co` and `vr`, and `v` for Abyssal Lich |

Decisions:
- Upstream's `PassiveTreeCanvas.tsx` and `tree-*.ts` are untouched and only serve PoE1. There is no PoE2 decoder or encoder, because PoB2 exports list the node ids, and no sprites.
- No icons: no allowed source is known (open item 6), so kinds are shapes. Circle = small passive, hexagon = notable, diamond = keystone, square = jewel socket.
- Weapon sets differ in colour and in line style (`--set-1` to `--set-3` in `poe2.css`). Attribute passives are filled in the attribute colour, with its initial when zoomed in; the rim keeps the weapon set.
- The rules follow PoB2's `PassiveTree.lua` and `PassiveTreeView.lua`: the sign of a connection's orbit says on which side the centre of the arc lies; passives behind an `unlock` (Oracle) or an option (`vr`, warbands) are hidden until they are available. Unlike PoB2, the lines at a class start are drawn, because there is no artwork to cover the gap.
- Wheel zooms; fully zoomed out, it scrolls the page on to the lists. The map follows the loadout until the user moves it.

To check the app while the owner plays, replace `BrowserWindow` (hidden, `offscreen: true`) and `globalShortcut` in a wrapper script before requiring `dist-electron/main.js`. Nothing then appears over the game.

Not done: highlighting passives that are new since the previous loadout on the map (the tooltip and the lists mark them), jewel radii, a search.

### P7 Import `.build` (done)

Wanted by the owner, to see Maxroll builds in the app. Maxroll's planner only offers `.build` downloads; the user downloads the files, the app never contacts Maxroll. Checked on 2026-12-15 in the built app (own profile) with the owner's 12 files, which hold 6 builds. They are third-party guide content and not committed; the tests use invented builds and the app's own export.

| File | Purpose |
|---|---|
| `src/services/build-planner-import.ts` | groups the files by build and turns them into `PobData`. Tests: `build-planner-import.test.ts` |
| `src/services/importer.ts` | branches on `isPlannerSource()`; `pob.origin` is `planner` for these builds |
| `src/components/poe2/ImportForm.tsx` | several files at once, picked or dropped |
| `src/services/pob2-view.ts` (`describeOrder`), `PassivesView.tsx`, `PassiveTree.tsx` | order of the passives |

What the files look like, beyond "Ids for `.build` files" (seen in Maxroll's files, not documented anywhere):
- Files of one build share `link`; the stage is the part of `name` after the last ` - `. Names are cut off at 40 characters.
- Every passive has its step in `additional_text` (`Allocation Step #12`). Weapon sets count separately.
- The attribute an attribute passive is set to is given only by the colour of the word "Attribute". Other choices name the stat.
- Passives, skills and gear of one stage can start at different levels, and the intervals of skills differ inside a file. So there is one loadout per level at which anything changes, and each section keeps the previous stage until the new one starts.

Decisions:
- Loadouts are titled `Level 45 · Campaign`, because tree, skill set and item set are matched by title and the level is read from it. The track strips the level.
- Files with the same start level, such as the app's own export, are alternatives and become one loadout each.
- The files name no main skill, gem levels or item mods, so the app shows none. Item texts become notes in the gear tab.
- Ids missing in the bundled tree are counted and reported in the passives tab, not dropped silently.
- All files of a build have to be imported together; importing a later stage alone makes a second build.

### P8 to P12 (added 2026-12-17)

Spec: [ANFORDERUNGEN-P8-P12.md](./ANFORDERUNGEN-P8-P12.md). Order P8 to P12; after each: typecheck and tests green, PROGRESS.md in the same commit.

- **P8 Next passive point**: derive the allocation order (`.build`: `Allocation Step #N`; PoB2: BFS from the already allocated part between loadouts, weapon sets apart), a step counter per build in `UserProgress` (manual values win until a new event), and three ways to show the next node: A) an own `<Build> - Next.build` with the next N passives, B) a hint card on `Ctrl+Shift+N` plus a search text copied to the clipboard, C) a pulsing ember-red node in `PassiveTree.tsx` and a mini view in the overlay (respect `prefers-reduced-motion`).
- **P9 Item check via Ctrl+C**: the user presses Ctrl+C in game; the main process polls `clipboard.readText()` only for PoE2 item texts, `src/services/item-text.ts` parses them, mods are matched against per-slot stat priorities, a popup window shows the result.
  Item texts from the owner (2026-12-21): on the owner's game, plain Ctrl+C already copies the advanced form (`{ Prefix Modifier "Name" (Tier: N) — Tags }` before each mod, values as `+55(47-71)`, `Fractured`/`Desecrated`/`Implicit`/`Unique Modifier` headers, `(rune)` lines). The parser must read both the advanced and the plain form. Seen in real text: `8(10-8)%` (range written high to low for a reduced mod); CRLF line ends. Fixtures: `src/services/__tests__/fixtures/items` (13 texts, no skill gem and no corrupted item yet).
- **P10 Search texts**: generate in-game search strings (stash, vendor) from the priorities, split by the length limit (setting, default 250; the spec's 50 predates patch 0.5.0), copy by click or `Ctrl+Shift+J` (see "P10 Search texts" below for why not `F`).
- **P11 Zone cards**: own layout data per zone (JSON per act, keyed by the `areaId` from `Generating level N area`), an SVG `ZoneCard` in the overlay on zone change and `Ctrl+Shift+Z`. No Mobalytics or Campaign Codex content without written permission; links only.
- **P12 Release**: free code signing for open source (e.g. SignPath Foundation), `data/community/` with its own licence and `SOURCES.md`, README, configurable hotkeys that never take Ctrl+F, Ctrl+C or Ctrl+V.

### `Client.txt` facts for P8 and P11 (owner's log, 2026-12-17)

- Passive points are logged: `[INFO Client N] Successfully allocated passive skill id: <sid>, name: <Name>` and `... Successfully unallocated passive skill id: ...`. `<sid>` is the node's `sid` in `tree.json` (e.g. `spells18`, `energy_shield_recovery30__`; trailing underscores belong to it). Only the own character, only changes (nothing at login). Attribute passives can log the same id 2-3 times within seconds; de-duplicate. Weapon-set allocations look like normal ones. No ascendancy allocation was in the log.
- Quest rewards: `: You have received 2 Passive Skill Points.` and `: You have received 2 Weapon Set Passive Skill Points.`
- Build Planner: `[DEBUG Client N] [BuildPlanner] Successfully loaded build 'file:C:/Users/<USER>/Documents/My Games/Path of Exile 2/BuildPlanner/<name>.build'`. The game watches the folder: adding, renaming or deleting a file reloads every `.build` file, also while the game has no focus. An in-place edit is not yet proven to do the same.
- Act 1 area ids (level, name): G1_1 (1) The Riverbank, G1_2 (2) Clearfell, G1_3 (3) Mud Burrow, G1_4 (4) The Grelwood, G1_5 (5) The Red Vale, G1_6 (6) The Grim Tangle, G1_7 (7) Cemetery of the Eternals, G1_8 (9) Mausoleum of the Praetor, G1_9 (8-9) Tomb of the Consort, G1_11 (10) Hunting Grounds (no G1_10), G1_12 (11) Freythorn, G1_13_1 (12) Ogham Farmlands, G1_13_2 (13) Ogham Village, G1_14 (14) The Manor Ramparts, G1_15 (15) Ogham Manor; town G1_town Clearfell Encampment. Side areas `Conquerors_*` (ForestCamp, Village_Offense, NobleCemetery, Village_Defence, Prison, Caravan, FaridunGates). Act 2: G2_town The Ardura Caravan, G2_1 Vastiri Outskirts, G2_10_1 Mawdun Quarry, G2_10_2 Mawdun Mine, G2_2 Traitor's Passage, G2_3/G2_3a The Halani Gates, G2_4_1 Keth, G2_4_2 The Lost City, G2_4_3 Buried Shrines.

### P8 Next passive point (built 2026-12-17)

| File | Purpose |
|---|---|
| `src/services/passive-plan.ts` | the order of all passives of a build, one track per point pool (`main`, `set1`..`set3`, `asc`); algorithm in the module header. Tests: `passive-plan.test.ts` |
| `src/services/passive-progress.ts`, `src/store/app-store.tsx` | step counter (`UserProgress.passiveSteps`), log events, level suggestion. Tests: `src/store/__tests__/passive-steps.test.ts` |
| `electron/client-log.ts` | passive allocation and quest-point lines; `passiveEvents` and `questPoints` in the status |
| `src/components/poe2/PassiveStepControls.tsx` | counter per track, suggestion, quest points |
| `src/services/build-planner-export.ts` (`createNextPlannerFile`), `electron/build-planner.ts`, `src/components/poe2/NextFileSettings.tsx` | way A, the `<Build> - Next.build` file; IPC `buildplanner:write-next`, `buildplanner:remove-next` |
| `src/services/passive-search.ts`, `src/components/poe2/NextPassiveCard.tsx`, `src/services/clipboard.ts` | way B, hint card and search text; IPC `clipboard:write-text` (write only) |
| `src/services/passive-marks.ts`, `src/components/poe2/PassiveTree.tsx` | way C, marks on the map, pulse, mini map in the overlay |

Decisions:
- The plan spans every loadout of the class, so the counter does not depend on the loadout shown. PoB2 exports have no order: the plan walks to the nearest notable, keystone or jewel socket on a shortest path; ties are broken by node id and marked `guess` (about 30 % of the steps). Weapon-set tracks may pass through the loadout's main-tree passives. Oracle's `unlock` rule is not modelled.
- The log moves the counter of the build whose linked character levelled last: allocating step k sets the track to at least k, unallocating to at most k-1. Only events after app start count (`seq` persisted in `AppState.passiveLogSeq`, so both windows apply each event once). The log cannot tell weapon-set points apart; a node in a set track counts there. The level only suggests a step (level - 1 + quest points).
- Hotkeys: `Ctrl+Shift+N` card (brings up a hidden overlay), `Ctrl+Shift+.` / `Ctrl+Shift+,` step, `Ctrl+Shift+K` copy the search text. Step and copy run in the main window only.
- Next file: off by default; N 1 to 5; the first passive of each track in `<rgb(240, 87, 58)>{<b>{...}}`. Recognised as ours by `author: "Exile Build PoE2 (Next)"` plus the ` - Next` name; anything else is never overwritten. Written via temp file and rename, only when the content changes. A new file name per step was not built.
- Search text: quoted runs of words from the stat lines, cut at search-syntax characters, so nothing needs escaping; pairs of lines when one is not unique. Names only when no stat text is unique, because name matching is unverified. Default limit 250.

Checked on 2026-12-17 in the built app (own profile, fake log, offscreen windows): card, copy, counter, suggestion, marks with and without reduced motion, all four hotkeys, log events incl. weapon set, ascendancy and restart, Next file (write, foreign file, delete), overlay. Known: with the card open, the default overlay (450×540) leaves little room for the mini map; holding a step hotkey down (key repeat, 20 ms) lost steps before the hydrate fix, unverified after it.

In-game test by the owner on 2026-12-21 (Infernalist, level 34): the counter follows allocations and refunds from the log; quoted stat texts light up the right node, and every identical attribute node (expected; the card then names the neighbour); the game shows the Next file's markup and reloads the rewritten file by itself, without picking it again; all four hotkeys work over the game. Still unknown: whether the tree search matches node names. Another program on the owner's PC holds `Ctrl+Shift+O`, `M` and `L`, so those default hotkeys do not bind there (P12: configurable hotkeys).

### P9 Item check via Ctrl+C (built 2026-12-21)

| File | Purpose |
|---|---|
| `src/services/item-text.ts` | parser for Ctrl+C item texts, advanced and plain form; written from the owner's real texts, no code taken from other parsers (open item 12 not needed). Tests: `item-text.test.ts` |
| `src/services/item-check.ts` | slots per base type, effective priorities (`effectivePriorities`, meant for P10 too), matching, the result shown in the popup. Tests: `item-check.test.ts` |
| `src/domain/models.ts`, `src/store/app-store.tsx` | `UserProgress.statPriorities` (scope `all` or a tree spec id, then slot), `AppState.itemCheck` settings. Tests: `src/store/__tests__/item-check-store.test.ts` |
| `electron/item-clipboard.ts`, `electron/main.ts` | clipboard watcher (250 ms), popup placement, mouse-away check; popup window and IPC `itemcheck:*`. Tests: `electron/__tests__/item-clipboard.test.ts` |
| `src/components/poe2/ItemCheckBridge.tsx` | main window: receives item texts, checks them against the store, asks main to show the popup |
| `src/views/ItemCheckWindow.tsx` | popup route `#/item-check` (no store, only i18n) |
| `src/components/poe2/ItemCheckPanel.tsx` | priorities per slot and the settings, under the gear tab |

Decisions:
- Flow: main polls `clipboard.readText()` (a Promise in Electron 45) only while the setting is on, keeps a sha256 of the last text and nothing else, and sends texts that look like items to the main window only (`itemcheck:text`). The main window parses and matches with the store and calls `itemcheck:show`; main sends the result to the popup, which reports its height (`itemcheck:resize`) before main places it and shows it inactive. A `itemcheck:ready` handshake covers a popup that loads late. The clipboard content at the moment the watch starts is ignored.
- The same text twice gives no second popup (the clipboard did not change); `Ctrl+Shift+U` shows the last result again. The result lives only in the main window's memory.
- The popup cannot take focus (`focusable: false`). `Escape` is a global shortcut only while the popup is open, so Esc closes the popup and not a game panel during those seconds; released on close. Mouse move by more than 140 px away from where it opened closes it; the pointer inside keeps it open.
- Position `cursor` puts the popup on the side of the cursor away from the screen middle, on the guess that the game's tooltip opens towards the middle; the owner confirmed in game (2026-12-21) that it does not cover the tooltip. Other choices: left or right of the cursor, four corners.
- Priorities: entries of the loadout's scope first, then `all`, then the explicit mods of the planned PoB2 item as `wanted`; the first source of a stat wins, so `ignore` silences a PoB mod. Stats compare as templates (numbers to `#`, no leading `+`, lower case); a stat without `#` matches any line containing it. A minimum compares the sum of all matching lines (a range `# to #` counts its middle).
- Slot choice: candidates from the base type (swap slots and ring 3 only when the build uses them), best score wins: same type as the planned item, then required met, then wanted met. Weapons must match the planned type; armour must share a defence.
- Only the English client: a text with item layout but without `Rarity:` gets the "not English" message.

Checked on 2026-12-21 in the built app with an own profile (`userData` and documents in a temp folder, offscreen windows, a fake `globalShortcut`, item texts written to the clipboard by the test, never via the game): popup for items, nothing for other text and currency, no second popup for the same text, `Ctrl+Shift+U`, Escape grabbed and released, mouse move and timeout close, watch off stops reading, corner position, foreign text, reduced motion, German UI. No item text ended up in the profile. Not checked: real game tooltips, real multi-monitor setups.


In-game test by the owner on 2026-12-21: popup colours, position, closing (timeout, mouse move, Esc), no popup for other text, currency or with watching off, slot choice for rings and weapon swap all as intended. `Ctrl+Shift+U` did not bind on the owner's PC: another program already holds it, like `Ctrl+Shift+O`, `M` and `L` (P12: configurable hotkeys, and tell the user which ones failed to bind).
### P10 Search texts for stash and vendors (built 2026-12-21)

| File | Purpose |
|---|---|
| `src/services/search-texts.ts` | the generator: phrases, grouping, length fitting, the ordered list, the hotkey cursor. Free of React and i18n. Tests: `search-texts.test.ts` |
| `src/domain/models.ts`, `src/store/app-store.tsx` | `AppState.searchTexts` (`maxLength`, global `custom` texts, `lastId`), `UserProgress.customSearches`; actions `set-search-length`, `save-custom-search`, `delete-custom-search`, `set-search-cursor`. Tests: `src/store/__tests__/search-store.test.ts` |
| `src/components/poe2/SearchTexts.tsx` | list with copy buttons, panel in the gear tab (length setting, saving own texts), overlay card, `SearchTextsHotkey` |
| `src/services/passive-search.ts` | only `SYNTAX` is exported now, so both generators cut stat lines at the same characters |
| `electron/main.ts`, `preload.ts`, `src/vite-env.d.ts`, `MainShell.tsx` | action `copy-search-text`, listed in the hotkey settings |

Decisions:
- **Limit**: setting `searchTexts.maxLength`, default 250, range 20 to 250. The spec said "default 50", from a guide of May 2026; patch 0.5.0 raised it to 250 (HANDOFF research above). Whoever finds the game still cutting at 50 sets it in the gear tab's search settings.
- **Hotkey `Ctrl+Shift+J`**, not the spec's `Ctrl+Shift+F`: editors, browsers and Discord-like tools use `Ctrl+Shift+F` and it sits next to the game's own `Ctrl+F`. Taken so far: `Ctrl+Shift+` O, M, L, U (other program on the owner's PC), N, K, `.`, `,`, `[`, `]`, P. J is unused as far as known; whether it binds on the owner's PC is untested (settings show a conflict, and it can be rebound).
- **What is generated**, in this order: per slot from `effectivePriorities` (so the P9 priorities, then the planned PoB2 item's mods as wanted) one `required` text, all required stats as quoted groups separated by a space (AND), and one `wanted` text, the required groups plus one group of alternatives with `|` (OR). Ignored stats never appear. Slots with the same text share one entry. Then per planned weapon, off-hand and armour base type the names of the bases that fit the character's level (level minus 14 to plus 2, no "Runeforged" ones, at most 24), because a short word like "bow" also hits crossbows. Then five general patterns (movement speed, skill levels, Spirit, all elemental resistances, maximum life). Then the player's texts, build first, then global. At most 40 texts come from priorities.
- **Phrase from a stat line** (`statPhrase`): cut at numbers (`#`, `%`, digits) and the search syntax characters, longest run wins. `+# to maximum Life` gives `to maximum Life`, which leaves out `increased maximum Life`. Nothing inside a quoted phrase is syntax, so nothing needs escaping; a line the player typed with syntax characters is cut there.
- **Length**: an OR list is split into numbered parts (each at most `maxLength`; the player runs them one after another and gets the union). An AND list cannot be split without changing what it finds, so later groups are left out and the entry shows "shortened". An alternative that does not fit even alone is dropped. A saved text is never changed, only flagged when it is longer than the limit.
- **Minimum values** of priorities are not searched for: whether the game's search sees a value next to its range (`+55(47-71)`) is unknown, and a regex on digits would depend on it. The text finds the stat; the popup of P9 judges the value.
- **Hotkey flow**: the main window (`SearchTextsHotkey`, mounted like the P8 copy hotkey) copies `nextEntry(entries, lastId)` and stores its id in `searchTexts.lastId`; clicking a copy button stores the id too, so the hotkey continues from there. The id is stable (kind, slots, part, hash of the stats), so a changed list moves on from where the old entry stood or starts again at the top. The overlay shows its card on the hotkey and marks the entry copied last and the one that comes next. The `NOT` form (`!`) is not used: whether it goes inside or outside the quotes is unverified.
- Not built: the optional extra from the spec (the P8 passive-tree text through this list); that text stays on its own card and `Ctrl+Shift+K`.

Checked on 2026-12-21 in the built app with an own profile (own `userData` and documents, offscreen windows, fake `globalShortcut`, clipboard read by the test wrapper only): import of a build, the list in the gear tab (24 texts for the Stormweaver fixture), copy of every text with the hotkey around the whole list and back to the first, overlay card, saving, editing and deleting a text of your own. Not checked there: the game itself.

In-game test by the owner on 2026-12-21: generated texts of every kind light up the right items in the stash and at vendors; `|` inside one quoted group works as OR; a 250-character text is accepted in full at the vendor (so the default of 250 is right). `Ctrl+Shift+J` did not bind on his PC (another program holds it, like O, M, L and U); he used the copy buttons. The hint in the gear tab did not say so while the Hotkeys menu did; it now reads the same bind status (`src/services/hotkey-state.ts`, published by the menu on every change, test `hotkey-hint.test.ts`). For P12: configurable hotkeys are there already, but the bind warning should be visible wherever a hotkey is named.

Search-wording fact: a hand-written `"to Level of all Spell Skills"` missed a wand with `+1 to Level of all Chaos Spell Skills`, because the element sits in between. Stat phrases must stop before such variable words; the levelling pattern `"to Level of all"` covers it.

### P11 Zone cards (built 2026-12-21)

| File | Purpose |
|---|---|
| `src/domain/zones.ts` | the types and `validateZone` / `validateZoneFile` (required fields, directions, shapes, unique ids, licence rules) |
| `src/data/poe2/zones/act1.json`, `index.ts` | own data; `index.ts` collects own files, `data/community/zones/*.json` and, with `VITE_ZONE_FIXTURES=true` at build time only, the invented test zone; invalid files are skipped with a warning |
| `data/community/zones/README.md` | community data goes here with its own licence; `act1-runs.json` holds 8 zones (`LICENSE` and `SOURCES.md` one level up, see P12) |
| `src/services/zones.ts` | lookup, `isSafeArea` (town, hideout), act from the id, the guide link, `plannedLoadoutFor` (loadout title level against zone level) |
| `src/components/poe2/ZoneCard.tsx` | `ZoneCardView`, SVG schemas and compass, `useZoneCard` (trigger and timer), settings panel in the gear tab, hotkey hint |
| `src/services/zone-map.ts` | map geometry without React: turning, outline, label places, directions; `normalizeZoneNotes` for the player's own maps |
| `src/components/poe2/ZoneMap.tsx`, `ZoneRecorder.tsx` | the drawn map with legend and choice; the form in the gear tab |
| `src/views/OverlayWindow.tsx`, `electron/main.ts` | hotkey `zone-card` (default `Ctrl+Shift+Z`, free as far as known; brings up a hidden overlay) |
| `src/services/__tests__/zones.test.ts`, `zone-card.test.ts`, `fixtures/zones/test-fixture.json` | 28 tests: schema over all zone files, helpers, card, trigger, hotkey hint |

Decisions:
- **Maps (2026-12-22).** A variant can carry `map`: `area` (7 rows of 10 cells), `points` (entry, exit, side, boss, waypoint, landmark) and `paths`, north up. Direction and goal come from the points; a dead end has a `boss` instead of an exit. Turning applies after mirroring and changes the display only.
- **Layout data.** `data/community/zones/act1-runs.json` was read by hand from 11 recorded runs of `Alzucard/poe2-layout-runs` (MIT-0): mostly one run per zone, no game version stated, so `confidence: "low"` and `inGame: false`. Whether zones really turn or mirror per instance is unknown except for Freythorn. The boss in Freythorn is presumed from a round arena. Seven act 1 zones stay empty in `act1.json`; `collectZones` lets an entry with data replace an empty one. The PoE2 wiki is behind a bot check, which is not bypassed; Mobalytics (redrawing included), Maxroll and the Campaign Codex are not used without written permission.
- **Community layouts** (2026-12-22): `data/community/zones/act1-layouts.json` to `act4-layouts.json`, 60 area ids. Maurice got the pictures from their authors with permission to use them; it is a community project the owner contributed to, and it does not need to be named (asked on 2026-12-22), so add no name; they stay outside the repository. Outlines were traced to simplified polygons, points, ways and names entered by hand. A map can have `outline` (polygons, inner ones are holes) with its own `size` instead of the 10 x 7 `area`; points can be `maybe` (one of several places); `checkpoint` is a new point type. Area ids and levels come from the log and from `WorldAreas.lua` of Path of Building PoE2. `collectZones` merges zones that two sources describe; added layouts carry a `credit`, shown only where the licence asks for it (`needsCredit`); the owner wants no source notes in the app and README. Not in the pictures and therefore assumed: the start in Vastiri Outskirts and Sandswept Marsh, the exit in Kedge Bay, and that both parts of the Dreadnought share `G2_12`.
- **Own maps** live in the app state as `zoneNotes` (area id to variants, at most 6 per zone), are validated on load and come before the shipped ones. Export is JSON to the clipboard; there is no import yet. The new texts are German and English, the other languages fall back to English.
- Data format as in the spec, plus `level`, `sourceUrl`, `author` (community data must name them and must not use the GPL licence), directions N/NE/E/SE/S/SW/W/NW, shapes `straight`, `u`, `l`, `unknown`. Rules and tells are German and English text.
- Trigger: the card appears on a change of the area id after the first status (so starting the overlay in a zone shows nothing), goes after `zoneCards.seconds` (3 to 60, default 8), a town or hideout removes it. Re-entering the very same id gives no change in the log status, so no card then; the hotkey shows it. The hotkey shows a card nobody could see (hidden or collapsed overlay) and otherwise toggles. With the switch off the hotkey still works. The position setting of the spec is not built (the card sits with the other cards).
- Build link: the loadout with the highest level in its title that is not above the zone level, else the lowest; builds whose titles carry no level (PoB exports without "Level N") get "no plan". Titles like `Level 45 · Campaign` (P7) work.
- Layout guide button: a plain link to `https://mobalytics.gg/poe-2/guides/campaign-layout-act-1` for act 1 only (the one address known to exist); the main process hands it to the external browser. No other act gets a guessed link.
- The hotkey warning for a refused bind shows in the Hotkeys menu (generic) and in the zone card settings (`ZoneHotkeyHint`, test).

Checked on 2026-12-21 in the app (own profile, own vite server on port 5174, fake `Client.txt`, offscreen windows, fake `globalShortcut`): known zone without notes, invented zone with three variants, unknown zone, town (no card), auto-hide after 8 s, hotkey show and hide, hotkey in a town, display time 4 s, switch off (no card by itself, hotkey works), refused bind (warning in the panel), English layout. German layout only by test.

What Maurice should write down in game, per zone (G1_1 to G1_15, no G1_10; own words): entry and exit side as a compass direction (up is north on the map), for each different layout you meet: its shape (straight, L, U), how to tell it from the others in the first screen, where the waypoint is relative to the entry; and whether the exit is always opposite the entry. Start with G1_1, G1_2, G1_3.

### Markup and in-game search (research 2026-12-17)

- `additional_text` markup: `<tag>{text}`. GGG's docs list font tags `<r> <b> <i> <u> <s> <m> <l>`, named colours (`red orange yellow green blue indigo violet black white grey bronze silver gold unique`) and `<rgb(R, G, B)>`. Real files (12, all from one planner) only use `<b> <i> <s> <m>` and `<rgb(R, G, B)>` with comma and space, nested up to three levels. There is no escape for `{` `}`; PoB2 strips braces from item text. Export only the proven forms.
- Search boxes (stash, vendor, passive tree): 250 characters since patch 0.5.0 (50 before; guides from May 2026 predate the patch). Case-insensitive; quotes group a phrase, a space between groups is AND, `|` is OR inside a group, `!` at the start negates, a regex subset works (`.`, `\d`, `[a-z]`, `( | )`, `?`, `\(`). Tree search matches stat text; whether it matches node names is unverified (test in game).

### Link import hardening (2026-12-21)

Fixes the findings of the security review of 2026-12-16. `electron/pob-download.ts` downloads share links: `https:` only, only the hosts the resolver in `electron/pob-source.ts` knows (`POB_DOWNLOAD_HOSTS`: the sharing sites plus their raw-code hosts), redirects followed by hand (`redirect: "manual"`, at most 5 hops, every hop checked), one 30 s deadline for request, redirects and body, body cap 5 MB (by `Content-Length` and while streaming). `normalizePobLink` now refuses unknown hosts instead of fetching them as they are; the README says so. CSP in `index.html` adds `object-src 'none'; base-uri 'self'; form-action 'none'` (checked: import form, main window, overlay and item-check window show no violation). Reviewed without findings: `.build` export, `Client.txt` reading. Still open, small: `will-navigate` only intercepts http(s) and does not block other schemes; whether `mainBounds` is clamped to a visible screen area on load was not checked.

### P12 code signing decision (2026-12-21)

Free signing is possible only through the SignPath Foundation open-source programme (GPL-3.0-only qualifies; the certificate is issued to SignPath Foundation, which appears as publisher; each release needs manual approval in SignPath; GitHub-hosted runners are required for origin verification). The programme expects an already released, actively maintained project, so v0.1.0 ships unsigned and the README keeps the SmartScreen note ("More info" → "Run anyway"). After release the owner applies at signpath.org/apply (MFA on GitHub and SignPath, a published "Code signing policy" page with the SignPath attribution). Azure Artifact Signing is not an option: individuals qualify only in the US/Canada, and it is paid. Certum Open Source (EUR 49/year, individuals only, SimplySign cloud) is the paid fallback but is probably not usable unattended in CI. Switching to SignPath requires a workflow change: build with `--publish never`, upload the unsigned artifact, submit it via `signpath/github-action-submit-signing-request`, then regenerate `latest.yml`/`.blockmap` (the installer hash changes after signing) and upload release assets with `gh`. SmartScreen reputation is not instant even when signed. `CODE_SIGNING.md` is the policy page (2026-12-22); keep its privacy table in step with every new network connection. Risks for the application, from the terms read on 2026-12-22: the repository is a GitHub fork and upstream publishes no signed builds; the zone layouts are used with permission and have no OSI licence; the project is new and has no verifiable reputation. Lead time for approval is not published; unconfirmed estimates are 1–2 weeks. Whether the NSIS auto-updater accepts unsigned updates without `publisherName` is unconfirmed: test with a release before switching.

### P12 community data and licences (built 2026-12-21)

`data/community/LICENSE` is the unchanged text of CC BY-NC-SA 3.0 Unported, downloaded from `https://creativecommons.org/licenses/by-nc-sa/3.0/legalcode.txt`. `data/community/SOURCES.md` has one row per data file (source, author, licence, date, changes) and is still empty, because no third-party data is used. A source under another version than 3.0 brings its own licence text as `LICENSE-<name>`. `src/services/__tests__/community-data.test.ts` fails when a data file has no row.

### P12 hotkeys (built 2026-12-21)

| File | Purpose |
|---|---|
| `electron/hotkeys.ts` | the rules, free of Electron: actions, `DEFAULT_HOTKEYS` (moved out of `main.ts`), one spelling per combination, reserved keys, double use, `bindHotkeys`. Tests: `electron/__tests__/hotkeys.test.ts` |
| `electron/main.ts`, `preload.ts` | `registerShortcuts`, IPC `hotkeys:set` (may answer with `rejected`), `hotkeys:record`, event `hotkeys:changed` to both windows |
| `src/services/hotkey-state.ts` | shared state of the window, texts for a problem, `acceleratorFromKey` for the recording |
| `src/components/poe2/HotkeyNotes.tsx` | `HotkeyNote` (names a hotkey or says why it does nothing) and `HotkeyBanner`. Tests: `src/services/__tests__/hotkey-problems.test.ts` |

Decisions:
- `HotkeyState.failed` still lists every action without a working hotkey; `problems` adds the reason: `refused` (another program), `invalid`, `reserved`, `duplicate` (with the other action).
- Ctrl+C, Ctrl+F and Ctrl+V (only these, not with Shift) are never bound. A change to one is turned down; an entry in an existing `hotkeys.json` stays in the file, is not bound and is reported.
- Double use: a change is turned down and nothing is lost. In an existing file the first action keeps the key; one from the file goes before a default, because an update may bring a default the player already uses. For that reason `hotkeys:set` saves only what was in the file plus the change, not all defaults.
- A key another program holds is still saved (as before) and reported.
- While recording, `globalShortcut.setSuspended(true)`: otherwise pressing one of the app's own hotkeys triggers its action and never reaches the window, so double use could not even be tried. The recording ends on Escape, when the menu closes and when the window loses the focus; main also resumes on `blur` by itself.
- The recording uses the key code for digits and punctuation, because `key` is the character of the layout (German Shift+2 is `"`, which Electron binds to another key). The menu shows such keys by their US name, as the defaults do (`[` is the ß key).
- A program that holds a key usually swallows it, so nothing happens while recording; the menu says so.

Checked on 2026-12-21 in the built app on Linux (Electron 45.7.0, Xvfb, own profile, keys sent by `xdotool`, a second Electron app holding Ctrl+Shift+O, M, L, U and J): banner and reasons, reserved and doubled entries from the file, both kinds of rejected change, recording of an own hotkey without triggering it, a new key works at once and reaches the overlay window, losing the focus ends the recording. The final test on Windows is below.

Checked on 2026-12-22 on the owner's Windows PC with real key presses in a separate copy of the app: recording digits, umlauts, ß and punctuation on the German keyboard works. `isBindableAccelerator` holds the list of keys Electron can bind, because Electron skips words it does not know (`Nonsense+X` binds the bare X). The number pad is recorded as `num0` to `numdiv`; the key beside the left Shift (`<`) cannot be bound and is turned down. A newly set hotkey works in game (owner, 2026-12-22).

### Review fixes (2026-12-22)

- **Stored state:** `loadStoredState` normalises every build on its own. Before the app writes over text it could not read completely, a copy goes to `exile-build-poe.state.v1.backup` (`.2` and `.3` hold later losses). There is no UI to restore a copy. If no copy fits, the app does not save in that session.
- **`ErrorBoundary`** sits outside the store. In the main window it lists the stored builds with a delete button and works on localStorage alone.
- **Lookups by imported text** need `Object.hasOwn`: `table["__proto__"]` finds `Object.prototype`.
- **`electron/window-guard.ts`:** windows may only navigate to the app's own page; saved bounds count only if the title bar can be reached.
- **Hotkeys:** without Ctrl, Alt or Win only F keys, volume and media keys are allowed (reason `bare`). The Windows key is recorded as `Super`.
- **Staves:** quarterstaves and caster staves share the type `Staff` in the data; use `isSameType` and `baseTypeLabel` from `item-check.ts`.
- **`NumberField`** instead of a bare number input with a range: limiting on every key press made 15 impossible to type.
- Not confirmed in game: the line "+#% to Fire and Chaos Resistances". Known and left: a mana flask matches a planned life flask.

### P12 README (2026-12-21)

Covers P8 to P11, privacy and the two licences. The hotkey table is compared with `DEFAULT_HOTKEYS` by a test, so a new action needs a row. When zone layouts are added, change the "no layout data yet" sentence in "What It Does"; when community data is added, also the last sentence under "License".

## Do not

- Call Maxroll APIs or scrape the site.
- Automate input, or build overlays that show information the game does not show.
- Commit GGG graphics.
- Reformat upstream code widely.
- Send keys or clicks to the game, not even Ctrl+C, Ctrl+F or Ctrl+V; read the screen (OCR, image recognition); store, log or send clipboard contents; build in Overwolf.
- Use content from Mobalytics, Maxroll or the Campaign Codex without written permission. Linking is fine.

## Windows test routine (owner)

1. `git pull`, `npm install`, `npm run dev`.
2. Paste a PoB2 code, check overview, gems, gear.
3. Overlay via hotkey (default `Ctrl+Shift+O`) over PoE2 in windowed or borderless mode.
4. `.build` export: in game open the passive tree (`P`), Build Planner icon at the top left, pick the build.
5. Report bugs with screenshot and PoB code.

## References

- Upstream: https://github.com/ElyelxD/Exile-Build-PoE
- PoB2: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2
- GGG developer docs (build format): https://www.pathofexile.com/developer/docs/game
- PoB to `.build` converter (MIT): https://github.com/chesler410/poe2-build-forge
- poe.ninja `.build` export prototype: https://poe.ninja/posts/poe2-build-planner-prototype
- Path of Levelling 2 (`Client.txt` tracking): https://kami-guru.github.io/path-of-levelling-2
