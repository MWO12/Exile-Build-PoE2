# Handoff: Exile Build PoE2

State as of 2026-12-15. Written so a fresh Claude Code session (local or cloud) can continue without the original conversation. The repository owner prefers German, informal ("Du"), in chat. Code, comments and commits stay in English, like upstream.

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
6. Standalone Electron app, no Overwolf in this step.
7. Do not reformat upstream code broadly; later upstream merges must stay possible. Put PoE1-specific things behind flags or in separate modules.
8. No heavy new runtime dependencies without a reason. (`luaparse` is a devDependency for the data scripts only.)
9. Verify every assumption about the PoB2 XML format against real exports. Do not guess.

After each work package: `npm run typecheck` and `npm test` green, then commit.

## Status

| Package | State |
|---|---|
| P0 Setup (fork metadata, README, CHANGELOG, CI names) | done, commit `3dd8a02` |
| P1 Data pipeline PoE2 | done, commit `1f6f761` |
| P2 Importer PoB2 | blocked: needs real PoB2 exports as fixtures |
| P3 UI minimum | not started |
| P4 `.build` export | not started |
| P5 `Client.txt` tracking | not started (needs sample lines) |
| P6 Passive tree canvas | later |

Baseline before any change: typecheck green, 343 tests green. After P1: 364 tests green.

## What exists (P1)

Source of all PoE2 data: Path of Building Community PoE2, repo `PathOfBuildingCommunity/PathOfBuilding-PoE2`, **pinned commit `3d6df1a`** (master of 2026-12-14), constant in `scripts/lib/pob2.mjs`. Bump the constant and re-run to update; read the diff of `src/data/poe2/` first.

| npm script | Script | Output |
|---|---|---|
| `data:gems2` | `scripts/fetch-pob2-gems.mjs` | `src/data/poe2/gems.json` (314 active, 628 supports) |
| `data:bases2` | `scripts/fetch-pob2-bases.mjs` | `src/data/poe2/base-items.json` (1594 bases) |
| `data:tree2` | `scripts/convert-pob2-tree.mjs [treeVersion]` | `src/data/poe2/tree.json` (5422 nodes), `src/data/poe2/classes-poe2.json` (10 classes, 27 ascendancies) |
| `data:poe2` | all three | |

The PoE1 scripts (`data:tree`, `data:bases`, `data:gems`, `data:icons`, `mine:poe-assets`) and their files are untouched; Challenge Mode still depends on them. Output is deterministic (verified by hashing two runs). Set `POB2_LOCAL_DIR` to a directory mirroring PoB2's `src/` to run offline.

Other additions:
- `scripts/lib/pob2.mjs`: data-only Lua evaluator on `luaparse` (nothing is executed; function calls evaluate to `undefined`), pinned-commit fetch, shared validators.
- `src/domain/poe2-classes.ts`: class and ascendancy tables derived from `classes-poe2.json`, same export names as `poe-classes.ts`. **Not wired into the importer yet.**
- Tests: `src/services/__tests__/pob2-lua.test.ts` (evaluator), `src/services/__tests__/poe2-data.test.ts` (spot checks, values pinned to commit `3d6df1a`).

### Data format notes

- `gems.json`: `actives[name] = { id, attr: str|dex|int|none, types[], spirit?, meta? }`; `supports[name] = { id, attr, requires[], excludes[], family?, lineage?, spirit? }`. `id` is PoB's skill id (e.g. `HeraldOfIcePlayer`). Meta gems are active skills with the `Meta` skill type and carry `meta: true`; the Build Planner rejects them. `spirit` is the highest Spirit reservation over all gem levels.
- `base-items.json`: `bases[] = { id (game metadata path), name, type, subType?, level, str?, dex?, int?, sockets?, armour?, weapon? }`. Hidden bases are skipped; free text (implicits) is not carried.
- `tree.json`: format is documented in the header of `scripts/convert-pob2-tree.mjs`. Short keys per node: `n` name, `sid` stringId, `g/o/oi` group/orbit/index, `c` connections, `s` stats, `k` kind, `a` ascendancy, plus `sw`, `v`, `op`, `mc`, `free`, `unlock`. Not carried yet (needed for P6): icons, connection arcs, overlays, sprite coordinates, flavour text.

## Decisions and deviations from the original brief

- New `*2` scripts and a separate `src/data/poe2/` instead of editing the PoE1 scripts, to keep upstream merges possible and Challenge Mode working.
- `poe-classes.ts` was **not** converted: Challenge Mode and the PoE1 importer use it, with tests. The importer switches to `poe2-classes.ts` in P2; Challenge Mode goes behind a feature flag in P3.
- Cloud sessions are told to develop on branch `claude/beautiful-feynman-hn9msj`; locally it was called `poe2`. Use whatever branch the current environment prescribes.
- `.github/FUNDING.yml` (upstream sponsor config) was removed; README links upstream.
- Progress tracking: `PROGRESS.md` (German) is the source of truth; update it in the same commit that finishes a task or package. A private dashboard artifact on claude.ai (https://claude.ai/artifact/42PEjjncxysLQ8gsjDQZ4u, slug `187cdd1a-da29-480d-9daa-b576d74cf2fa`, type "Data", five CSV datasets: tasks, metrics, outputs, questions, log) shows the same data. It is not part of the repo and can only be updated by a session that has the artifact tools. If it is missing or you cannot reach it, rebuild it from `PROGRESS.md` or skip it.

## Gotchas found so far

- Lua tables keyed `[1]..[n]` become **0-based JS arrays** in the evaluator. Tables looked up by id (the tree's `groups`, keyed 1..2046 and referenced by `node.group`) must be re-keyed as `index + 1`. `convert-pob2-tree.mjs` does this and cross-checks every group's node list. Orbit tables (`orbitRadii`, `skillsPerOrbit`) are indexed by orbit number, 0-based, which fits.
- `luaparse` leaves `StringLiteral.value` null; strings are decoded by `unquote()` in `scripts/lib/pob2.mjs` (tree stat lines contain `\n`).
- Game metadata paths mix letter case (`Metadata/items/Weapons/...` for the Demigods bases). Any comparison with GGG ids must ignore case.
- Tree: a start-region node can be shared by two classes (e.g. Duelist and Mercenary) and then carries per-class variants with different ids in `v` (e.g. node 97: Duelist 15734, Mercenary 13874). Switchable ascendancy nodes (Lich / Abyssal Lich) carry `sw`. Attribute nodes (+5 Str/Dex/Int) share one option list in `attributeOptions`. Master at Arms has multiple-choice nodes (`mc`, `op`).
- poe.ninja (open item 6, answered): `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=<name>&type=<Type>` returns icon URLs (`assets.poe.ninja`) only for tradable stackables: Currency, UncutGems, LineageSupportGems, Runes, SoulCores, Essences, and similar. Cut skill/support gems, uniques and base types return empty results. The league must be a current one from `https://poe.ninja/poe2/api/data/index-state` (the PoE1 `/api/data/...` paths return 404). `poe.ninja/poe2/builds` sits behind a Cloudflare challenge; do not try to bypass it.
- The Build Planner needs GGG internal ids; see "Unverified assumptions".

## Unverified assumptions (check against real exports)

1. `classId` in a PoB2 `<Spec>` equals the class `id` in `classes-poe2.json` (note: id 5 does not exist; ids are 1,2,3,4,6,7,8,9,10,11).
2. `ascendClassId` equals the 1-based `index` of the ascendancy in its class, including replacement entries (Abyssal Lich is index 4 of Witch).
3. Tree node `stringId` might be, or map to, the GGG `PassiveSkills` id used by `.build` files. Not verified.
4. PoB2 base keys (`Metadata/Items/...`) might equal the `BaseItemTypes` id used by `.build` files. Not verified.
5. PoB2 XML gems may carry `gemId` / `skillId` that map to those ids. Not verified.
6. How weapon-set passives and attribute-node choices appear in the PoB2 XML.

## Open items

| # | Question | Who | State |
|---|---|---|---|
| 1 | Name, repo URL, icon of the fork | owner | answered: repo is `MWO12/Exile-Build-PoE2`, icon in `build/icon.png` (cropped, the full artwork contains GGG logos and stays local) |
| 2 | 3-5 PoB2 codes (different classes, weapon-set passives, several tree specs / item sets) | owner | open, blocks P2 |
| 3 | Sample lines from PoE2 `Client.txt` (level up, zone change) | owner | open, blocks P5 |
| 4 | Path of a standalone PoE2 install | owner | open, blocks P5 |
| 5 | Origin of GGG ids for `.build` (PoB2 data vs poe2-build-forge mapping vs datamining) | Claude | hints above, nothing verified |
| 6 | Does poe.ninja serve PoE2 icons | Claude | answered, see gotchas |

Cloud sessions could not read the owner's PC (`BuildPlanner` folder not offered to cloud sessions). A local session can read `Documents\My Games\Path of Exile 2\BuildPlanner\` directly; the owner has put many builds there. Those `.build` files are the best reference for P4 (real GGG ids).

## Next steps

### P2 Importer PoB2 (start here once fixtures exist)

1. Put 3-5 real PoB2 exports (and, if available, the matching `.build` files) into `src/services/__tests__/fixtures/`.
2. Inspect the real XML first; resolve unverified assumptions 1, 2, 5 and 6 and record the answers here.
3. Adapt `parsePobData` / `src/services/importer.ts`: gems with supports inside the gem, weapon sets, tree version, items without links.
4. `TREE_VERSION_TO_LEAGUE` for `0_2` ... `1_0`.
5. Link resolver in `electron/main.ts` (`pob:resolve-source`, around line 502): check pobb.in, add poe2.ninja PoB links. Public PoB hosting endpoints only.
6. `src/domain/models.ts`: remove or make optional PoE1-only types (`ItemInfluence`, gem colours, cluster sockets).
7. Lab becomes Ascendancy Trials (checklist type `lab`, i18n keys, regexes near lines ~190 and ~247 of `importer.ts`).
8. Switch the importer from `poe-classes.ts` to `poe2-classes.ts`.

Acceptance: every fixture imports without error; class, ascendancy, gems with supports, items and notes match PoB2 (tests).

### P3 UI minimum

Tabs `overview`, `gems`, `gear`, `notes` and the overlay work with PoE2 data. Hide the `tree` tab or show a notable list. Challenge Mode behind a feature flag (do not delete). Disable `Content.ggpk` asset extraction and update the UI status. i18n: maintain `en` and `de`, other locales fall back to `en`. Acceptance: `npm run dev` starts, importing a fixture shows plausible content, `npm run dist:win:portable` builds.

### P4 Export `.build`

Spec (GGG developer docs, "File Formats", Build Planner, PoE2 only, version 1, experimental):
- Folder (Windows): `C:\Users\<Name>\Documents\My Games\Path of Exile 2\BuildPlanner\`, extension `.build`, content JSON. The game watches the folder.
- `Build`: `name` (required), `author?`, `description?`, `ascendancy?`, `passives?` (string or `BuildPassive`)[], `skills?` (string or `BuildSkill`)[], `inventory_slots?` (`BuildInventorySlot`)[].
- `BuildPassive`: `id` (PassiveSkills id), `level_interval?` (uint or [uint, uint]), `weapon_set?` (0-2), `additional_text?`.
- `BuildSkill`: `id` (BaseItemTypes id, no meta gems), `level_interval?`, `additional_text?`, `support_skills?` (string or `BuildSupport`)[].
- `BuildSupport`: `id`, `level_interval?`, `additional_text?`.
- `BuildInventorySlot`: `inventory_id` (Inventories id), `slot_x?`, `slot_y?`, `level_interval?`, `unique_name?`, `additional_text?`.
- `additional_text` allows markup (fonts, colour names, `rgb(r, g, b)`).

Work: `src/services/build-planner-export.ts`; ID mapping PoB to GGG (log and skip what cannot be mapped, never guess); level intervals from multiple tree specs / item sets / skill sets; IPC handler `buildplanner:export` writing to `app.getPath("documents")/My Games/Path of Exile 2/BuildPlanner` (create the folder if missing, never overwrite existing files without asking); buttons "send to in-game planner" and "save as file"; schema validation test (Zod or JSON Schema). Reference implementation (MIT): `chesler410/poe2-build-forge` (PoB code to `.build`, PoB tree node ids to GGG passive ids). Check licence compatibility before taking code (MIT into GPL is fine, keep the notice).

### P5 `Client.txt` tracking (optional)

Configurable path (Steam: `...\steamapps\common\Path of Exile 2\logs\Client.txt`; verify the standalone path), tail read-only from the end of file, handle rotation and truncation, detect level-up and zone-change lines (verify the regexes against real PoE2 lines), then set the level automatically via `getSuggestedPobTreeSpecForLevel` and friends. Reference: Path of Levelling 2.

### P6 Passive tree canvas (later)

Port `PassiveTreeCanvas.tsx`, `tree-decoder.ts`, `tree-encoder.ts`, `tree-sprites.ts` to PoE2 geometry; show attribute-node choices and weapon-set passives. Extend the converter with the fields listed under "Not carried yet".

## Do not

- Call Maxroll APIs or scrape the site.
- Automate input, or build overlays that show information the game does not show.
- Commit GGG graphics.
- Reformat upstream code widely.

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
