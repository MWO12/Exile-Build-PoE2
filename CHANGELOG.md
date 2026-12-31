# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-12-31

### Added

- Code signing policy with team roles and a privacy policy (`CODE_SIGNING.md`).
- Second maps for The Azak Bog, The Drowned City, Apex of Filth, Temple of Kopec, Utzaal, Aggorat and The Black Chambers, traced from own recorded runs (not yet confirmed).
- A first map for The Molten Vault, traced from an own recorded run (not yet confirmed).
- A second map for Journey's End (act 4), traced from an own recorded run (not yet confirmed).

### Fixed

- Closing the app with "Close" left a process without a window running in the background.

## [0.1.0] - 2026-12-22

### Added

- Zone maps for acts 1 to 4. Maps can have real
  outlines, checkpoints and places that are only possible.

### Changed

- README: next passive point, "Next" file, item check, search texts and zone cards, all 13 hotkeys, what
  happens with the clipboard, and the two licences (code GPL-3.0-only, community data CC BY-NC-SA).
- New interface for PoE2 builds in the desktop window and the overlay. The overview shows what
  the character should have at this point; skills list their supports by name; gear is grouped by
  weapon set, armour and jewellery, with runes; passives are a list of keystones, ascendancy
  passives and notables that marks what is new since the previous loadout. Builds with several
  loadouts get a track to switch between them.
- Link, code and file import share one field, which also takes dropped `.xml` and `.build` files. Deleting a
  build asks for confirmation.
- Challenge Mode still runs on PoE1 data and is hidden. Build with `VITE_CHALLENGE_MODE=true` to
  show it.
- The app no longer looks for `Content.ggpk` or extracts PoE1 graphics from it
  (`POE_ASSET_EXTRACTION_ENABLED` in `electron/main.ts`).
- The Trials tab is hidden for PoE2 builds; trials appear in the checklist.
- Forked from Exile Build PoE 1.3.0 (upstream: IrugaDesu/Exile-Build-PoE, GPL-3.0-only)
  to build a Path of Exile 2 version. Package name, product name, appId, updater and
  CI artifact names now point to MWO12/Exile-Build-PoE2. Version reset to 0.1.0.
- The importer reads Path of Building 2 exports: classes and ascendancies of PoE2, supports
  inside the skill gem, weapon-set passives, attribute choices, rune sockets and runes, rune /
  desecrated / fractured mods, several selected variants, and the active tree, item set and
  skill set. PoE1 exports are rejected with a message.
- Ascendancy notes become `trial` checklist entries; the Labs tab is called Trials.
- Builds without named loadouts no longer show "Default" in objectives and stage names.
- Tab names are translated (English and German; other languages fall back to English).
- New app icon.
- README, CONTRIBUTING and SECURITY describe the PoE2 fork (supported versions 0.1.x), and the
  release workflow titles its releases "Exile Build PoE2 v<version>".
- Removed the upstream `FUNDING.yml`; the README credits and links the upstream project.

### Fixed

- One broken stored build no longer deletes all builds. The app keeps a copy of what it could not read, and a crash
  screen lets you delete the build at fault.
- Base search texts were missing for high-level characters.
- Quarterstaves and caster staves counted as the same type in the item check and the search texts.
- Seconds and search length can be typed normally.
- A single key such as A or Enter can no longer be taken as a hotkey, and the Windows key is recorded as itself.
- The item popup no longer appears twice when the clipboard was busy for a moment.
- A custom search text is no longer lost when the list it is moved to is full.
- The zone card does not appear at the first log status, and the compass uses the language of the app.
- A window saved on a screen that is gone opens on one that is there.
- Gear tab: the whole window could be scrolled into empty space.
- Hotkeys: the number pad and the `<` key were recorded as another key; an invalid entry in `hotkeys.json`
  could take a single key away from the game. Both are now bound correctly or reported.
- The passive tree no longer throws an error when its tab closes while the next passive pulses.
- The update menu says when the check failed instead of "You're up to date!".
- Hotkeys: Ctrl+C, Ctrl+F and Ctrl+V are never bound, also when an existing `hotkeys.json` asks for it. A
  key that another action already has is turned down with a message, and both actions keep their
  hotkeys; before, the second one silently did nothing or was blamed on another app.
- Recording a hotkey no longer triggers the app's own hotkeys, stops when the menu closes or the window
  loses the focus, and takes digits and punctuation by key, not by the character of the keyboard layout.
- Removing the game's markup from `.build` texts now repeats until nothing changes, also for
  tags that were cut off. Removing one open tag could leave another one behind. CodeQL reported
  this as "incomplete multi-character sanitization"; the text is only ever shown as plain text.
- Passives that Abyssal Lich has in place of Lich are listed with their own names and stats.
- The checklist follows the selected loadout: switching it updates the tree, main skill and gear
  entries at once, and each loadout keeps its own ticks.
- The copy button in the build list shows its check mark again.
- Import errors show only the message, without Electron's "Error invoking remote method" prefix.
- `npm run dev` on Windows: the dev server listens on `127.0.0.1`, where Electron looks for it.
  It could end up on `::1` only, which left the app window empty.

### Security

- A crafted build code could leave the app empty on every start.
- Very long item texts, item names and notes no longer freeze the app.
- Windows cannot navigate away from the app's own page; only http(s) links open, in the browser.
- Link import only contacts the build-sharing sites listed in the README, over https, also after
  redirects (each hop is checked); links to other sites are refused. A download must finish within
  30 seconds and may be at most 5 MB. The content security policy also sets `object-src 'none'`,
  `base-uri 'self'` and `form-action 'none'`.

### Added

- Zone cards show drawn maps with the way, entry, exits, boss, waypoint and landmarks, which can be turned
  and mirrored. Eight act 1 zones come with maps, not confirmed in the game. In the Gear tab you can draw, name, edit and copy maps of your own;
  they come first in the card. The card stays while the pointer is on it.
- Hotkeys that do nothing are named in a banner in the main window, with a dot on the keyboard icon, and
  wherever the app mentions a hotkey (search texts, zone cards, item check, help). The Hotkeys menu
  gives the reason per action: held by another program, used twice, reserved for the game, or not a
  valid combination.
- `data/community/` has its own licence (CC BY-NC-SA 3.0) and a `SOURCES.md` that names source,
  author, licence and date of every third-party data file. There is no such file yet.
- Zone cards (P11): on entering a campaign zone the overlay shows a card with the layout variants (entry
  and exit per variant, drawn as small SVG schemas with a compass), rules, recognition tells, the
  waypoint and which loadout of your build fits the zone level. The zone comes from `Client.txt`
  (the area id of `Generating level N area`). A zone without notes says "No data yet"; towns and
  hideouts show no card. `Ctrl+Shift+Z` shows or hides the card (rebindable; a refused bind is
  reported in the Hotkeys menu and in the zone card settings), and the gear tab has a switch and the
  display time (default 8 s). Zone data lives in `src/data/poe2/zones/` (own facts, GPL) and
  `data/community/zones/` (third-party data under its own licence); a schema test checks every
  file. The act 1 file lists the 15 zones with id, name and level from the game log and no layout
  yet. A button opens a layout guide in the external browser (link only).

- Search texts for the game's stash and vendor search (Ctrl+F in game, then paste): the gear tab lists
  texts made from your stat priorities (one with every required stat, one that adds "any wanted stat"),
  from the bases of your planned weapons and armour that fit your level, and from general levelling
  patterns (movement speed, skill levels, Spirit, resistances, life). Each has a copy button and a
  sentence on what it highlights. `Ctrl+Shift+J` copies the next text of the list, one after the other,
  and brings up the list in the overlay; the gear tab says so when another program already holds the hotkey. Texts longer than the limit are split into numbered parts.
  The limit is a setting (250 characters since patch 0.5.0). You can save texts of your own, per
  build or for all builds. The app only fills the clipboard; you paste yourself.
- Item check: press Ctrl+C on an item in game and a small window shows how it fits the build: required
  stats in green (blinking briefly), wanted ones in yellow, missing required stats in red, with
  slot, item level requirement and weapon or armour type against the plan. Priorities are set per
  slot in the gear tab (required, wanted, ignore, minimum value), for all loadouts or one; the mods
  of the planned PoB2 item are offered as suggestions. The window closes after a few seconds, on
  mouse move or with Esc; `Ctrl+Shift+U` shows the last result again. The app only reads the
  clipboard while the option is on, ignores anything that is not an item, keeps nothing of it, and
  never sends keys to the game. English game client only.
- Next passive point: the app orders the passives of a build (the author's steps from `.build`
  files, otherwise the shortest way to the next notable), counts the points taken per tree, weapon
  set and ascendancy, and follows the allocations in `Client.txt`. The next passive pulses on the
  map and in the overlay (still with reduced motion), a card names it with a search text to paste
  into the game's passive tree search (`Ctrl+Shift+N` shows the card, `Ctrl+Shift+K` copies the
  text, `Ctrl+Shift+.` and `Ctrl+Shift+,` move the counter), and an optional `<Build> - Next.build`
  file shows the next passives in the in-game Build Planner. The app only writes to the
  clipboard and never sends keys to the game.
- Import of `.build` files, the format of the in-game Build Planner, which sites such as Maxroll
  offer for download. Several files can be picked or dropped at once; the files of one build
  become one entry, with a loadout for each level at which passives, skills or gear change.
- Order of the passives for imported `.build` files: a list below the tree, step numbers on the
  tree when zoomed in, and the step in the tooltip.
- Interactive passive tree for PoE2 builds, in the desktop window and the overlay: zoom, move,
  hover for names and stats. It shows the passives of the selected loadout, what attribute
  passives are set to, socketed jewels, and the passives of each weapon set in their own colour
  and line style. Nodes are plain shapes, no game graphics. The list of keystones and notables
  stays below the tree.
- Level from the game: link a build to a character, and its level-ups in the game's `Client.txt`
  set the level of the build and switch to the loadout meant for it. The overlay shows the current
  zone. The log is found in any Steam library, or chosen by hand, and is only read.
- Export to the in-game Build Planner: writes the selected loadout, or all of them, as `.build`
  files into the game's folder, or saves one as a file. Existing files are only replaced after
  asking, and anything the planner cannot show is listed. Files are named "Build · Loadout", and
  attribute passives carry the game's names (Strength, Dexterity, Intelligence) in every app
  language, so that importing the files again gives back the build with all of its loadouts.
- Import links from poe.ninja and poe2.ninja (PoB links), pob.codes, poe2db.tw and rentry, next
  to pobb.in and Pastebin. Maxroll links are refused with a hint to paste the code instead.
- Five real PoB2 exports as test fixtures, and `jsdom` as a dev dependency for the importer tests.
- PoE2 data pipeline, reading Path of Building 2 at the pinned commit `3d6df1a`
  (`scripts/lib/pob2.mjs`). `npm run data:poe2` runs all three steps and writes to
  `src/data/poe2/`; the PoE1 `data:*` scripts and files are untouched.
  - `data:gems2` (`fetch-pob2-gems.mjs`): 314 active skill gems and 628 support gems
    with attribute, skill types, support requirements/exclusions, Spirit reservation,
    lineage and meta flags, and the names for the 1243 gem ids used in `.build` files.
  - `data:bases2` (`fetch-pob2-bases.mjs`): 1594 base items keyed by game metadata path,
    including the PoE2-only types (crossbow, spear, flail, focus, talisman, trap tool,
    quiver, charm).
  - `data:tree2` (`convert-pob2-tree.mjs`): the 1_0 passive tree (5422 nodes) and
    `classes-poe2.json` (10 classes, 27 ascendancies, start nodes). Format documented in
    the script header.
- `src/domain/poe2-classes.ts`: class and ascendancy tables derived from that data, same
  exports as the PoE1 module.
- Tests for the Lua evaluator and for spot checks on the generated data.
- `luaparse` as a dev dependency (MIT, scripts only; nothing is executed from the Lua files).

### Notes

- poe.ninja serves PoE2 icon URLs only for tradable stackables (currency, uncut gems,
  lineage supports, runes, soul cores, essences). Cut skill and support gems, uniques
  and base types return nothing, so no icon script was added yet.
- The game data mixes letter case in item metadata paths (`Metadata/items/...`); any
  comparison with GGG ids has to ignore case.

### Baseline (before any PoE2 change)

- `npm run typecheck`: passes.
- `npm test`: 15 test files, 343 tests, all passing.

## [1.3.0] - 2026-12-09

### Fixed

- Challenges could ask for items that no longer drop, such as Mechalarm Belt
  (gone since 3.24, replaced by Mechanical Belt). 39 bases that left the drop pool
  (the old quivers, Breach Ring, Ruby Amulet, Hedron Bow and the other Heist bases
  that were taken out) and the unique Bisco's Collar (gone since 3.25) are no longer
  in the challenge pool. Saved challenges pick a current base the next time the app
  opens.
- Challenge items showed only the base name. Each one now has its own recommended
  stats: the skill's damage stats on the weapon and jewellery, life, resistances and
  the defence type on armour, movement speed on boots, and attack speed on gloves
  for attack builds.

### Changed

- Electron 43 → 45. The app was checked on Windows after the upgrade: the main
  window opens normally and the overlay stays hidden until you show it.

### Security

- The installer build tools pulled in vulnerable `tar` (< 8.0.2), `cross-spawn`
  (< 7.1.1, including a critical command injection on Windows) and `minimatch`
  (7 – 11.0.7). npm overrides now force the fixed releases: tar 8.1.6,
  cross-spawn 7.1.2, minimatch 11.0.12. These packages only run while the
  installer is built; none of them ship inside the app.

## [1.2.1] - 2026-12-09

### Fixed

- On Windows, opening the app left an invisible overlay window over part of the
  screen that blocked every click, including the "Show overlay" button under it,
  until Ctrl+Shift+O was pressed. The overlay was being raised above the game
  while it was still hidden; it now stays hidden until you show it, and is hidden
  again if anything brings it up unasked.

## [1.2.0] - 2026-12-09

### Added

- Challenges now suggest ascendancy points too. The suggested tree had always
  left the ascendancy empty; it now spends the Labyrinth points the target level
  has earned (two per lab, up to eight), picked around the main skill and
  weapon like the rest of the tree. The Reliquarian's "Grants 1 Passive Skill
  Point" nodes add their points to the main-tree plan. Saved challenges
  regenerate from their seed, so they pick this up on the next launch.
- Easy and medium challenges fill free sockets with optional gem ideas — standalone
  gems such as Blood Rage, Sniper's Mark or Steelskin that suit the skill and need
  no link.
- Hard and extreme challenges lock the gem layout: a new rule says to use only the
  planned gems.

### Changed

- The project moved to [github.com/IrugaDesu/Exile-Build-PoE](https://github.com/IrugaDesu/Exile-Build-PoE).
  The auto-updater now looks for releases there; older installs keep reaching it
  through GitHub's redirect.
- Movement skills are now rolled per tier instead of banned from medium up: easy
  always ships one, medium allows one half the time, hard one time in ten, and
  extreme never. A challenge that may move always carries the movement gem. Saved
  medium and hard challenges regenerate from their seed, so some of them now allow
  a movement skill.
- Passive tree data updated to GGG's 3.30.0 export (72 new nodes, 118 nodes
  with changed stats).

### Security

- Updated `undici` (7.30.2) and `follow-redirects` (1.16.3), plus patch and minor
  updates of the dev toolchain (vite 8.4.1, vitest 5.1.2, @vitejs/plugin-react,
  concurrently, @types/node, @types/react).

### Fixed

- Opening the app again while it sat in the tray started a second copy, with its
  own overlay window that the Ctrl+Shift+O hotkey did not control. Only one copy
  runs now; launching it again brings the running window back.

## [1.1.1] - 2026-11-17

### Fixed

- The suggested passive tree of a challenge ignored the mandated weapon. A bow
  challenge could be handed axe, sword, mace, two-handed, shield and dual-wield
  notables, because passives were scored only by matching the skill's tags
  against their text. A notable is now taken only when every line that names
  equipment is met by the build: "with Axes" needs an axe, "holding a Shield" a
  shield beside a one-handed weapon, "Melee" a melee skill, and dual-wield
  notables are never taken. Saved challenges regenerate from their seed, so their
  suggested tree changes with this release.
- A challenge could mandate a shield unique beside a bow or a two-handed weapon,
  in about 3% of those rolls. Every challenge that was already coherent keeps
  its unique.
- A minimized overlay still caught clicks and drags meant for the game around
  its minibar: the window kept its full size and only its content was hidden.
  The window now shrinks to the minibar and reopens full size where the minibar
  was dragged to.

### Changed

These ship inside the installer:

- Electron 43.2.0 → 43.8.1.
- React 19.2.8 → 19.3.1.
- `electron-updater` 6.8.9 → 6.8.11.
- `js-yaml` 4.3.1 → 4.3.2, via `electron-updater`.

## [1.1.0] - 2026-08-10

### Added

- **Challenge mode.** Roll a random challenge in Easy, Medium, Hard or Extreme and
  build it yourself. The generator picks a class, ascendancy and main skill and,
  as the difficulty climbs, adds a mandated weapon, a mandated unique, a mandated
  keystone, banned support gems and — on Extreme — two extra rules such as
  Solo Self-Found or a one-Divine gear budget. Every rule becomes a checklist
  objective, so challenges work in the overlay with the existing hotkeys.
- Challenges are identified by a seed (`hard:8F3K22`) and regenerate from it, so
  the same seed always produces the same challenge and can be shared with anyone
  else running the app. Paste a seed to play someone else's challenge.
- Every skill, unique and keystone the generator can roll is validated in CI
  against the bundled Path of Exile data, so a game update that renames or removes
  one fails the build instead of producing an impossible challenge.
- Challenges come with a **suggested passive tree**: a real, connected allocation
  from the class start node, inside the point budget the target level grants,
  chosen by scoring each passive against the mandated skill. The mandated keystone
  is always included; no other keystone is ever taken by accident.
- Challenges also come with **suggested gear**: real base types per slot, filtered
  by the level requirement the character will have met, the class's attributes and
  its defence type. Item modifiers are never invented — gear carries a base and a
  list of stat priorities.
- Challenges come with a **suggested gem setup**: the mandated skill plus five
  support gems that can legally link to it, taken from Path of Building's own
  `requireSkillTypes` / `excludeSkillTypes` data, so a support that would do
  nothing is never suggested. Supports that cancel each other out — Brutality
  with Elemental Focus, two flat-damage supports in the same links — are filtered
  out, and a support the challenge banned is never then suggested. A movement gem
  and an aura are added only when the challenge's own rules leave room for them.
- The suggested gems are laid out across the equipment: main links in an item that
  can hold six, then an aura group, a guard skill, a movement skill and a curse
  matched to the skill's damage type — each cut to the sockets that item really
  has, and each skipped when a challenge rule forbids it.
- `npm run data:tree`, `npm run data:bases`, `npm run data:gems` and
  `npm run data:icons` refresh the bundled game data.

### Changed

- **Updated the passive tree to 3.29 Curse of the Allflame.** 2935 → 2987 nodes,
  including the new Luminary ascendancy and the Bitter Frost, Roiling Tempest and
  Voracious Flame keystones.
- Class and ascendancy tables, and gem colour resolution, moved out of the
  importer into shared modules now used by both the importer and challenge mode.

### Fixed

- The ascendancy lookup used for imports without an explicit `ascendClassName`
  was wrong: Witch's three ascendancies were in the wrong order (an Occultist was
  labelled Necromancer, an Elementalist Occultist, a Necromancer Elementalist) and
  Ranger's first ascendancy was still called Raider instead of Warden. Scion was
  missing Reliquarian and Luminary entirely. The table is now verified against
  GGG's own tree export.
- The passive tree canvas filtered out every Luminary node, so a Luminary
  character's ascendancy rendered empty.
- Imports from the current league showed no league badge, because the tree version
  to league table stopped at 3.28.
- The gem tab counted skill groups twice, rendering "2 2 groups".

## [1.0.11] - 2026-08-05

### Fixed

- Path of Exile asset mining never ran in packaged builds. The Python miner was
  spawned with `app.getAppPath()` as its working directory, which resolves to
  `app.asar` — a file, not a directory — once packaged, so the spawn failed with
  ENOENT. The feature worked only when run from source.
- Eight of the ten languages never reached the desktop layer. Selecting Spanish,
  French, German, Russian, Korean, Chinese, Japanese or Thai left the tray menu,
  the exit dialog and every import error in the previous language, even though
  complete translations already existed for all of them.
- Hotkey rebinds the operating system refused — because another application
  already owns that shortcut — were reported as successful. Conflicts are now
  flagged in the settings panel.
- Reimporting a build silently swallowed its error, leaving the button looking
  inert. It now reports the failure like a first import does.
- The overlay could snap back while being dragged.
- Window position was written to disk synchronously on every move and resize
  tick, stalling the main process during a drag.

### Security

Both of these ship inside the installer, because `electron-updater` is a runtime
dependency:

- `builder-util-runtime` 9.5.1 → 9.7.0. It was pinned to an exact version by
  `electron-updater` 6.8.3, so no dependency update could lift it on its own.
- `js-yaml` 4.1.1 → 4.3.1.

All open Dependabot alerts cleared: 23 → 0.

### Changed

- TypeScript 7.0.2, Vite 8.2, Vitest 4.1.10, electron-builder 26.15.3,
  concurrently 10, `@types/node` 26, React 19.2.8, `actions/checkout` v7 and
  `actions/setup-node` v7.
- Pull request validation now reports the status check that branch protection
  requires, so pull requests are no longer blocked on a check that could never
  run.
- Dependabot groups routine updates into a single pull request instead of one
  per package.

## [1.0.10] - 2026-03-25

### Fixed

- CodeQL: replaced insecure `/tmp` path with local cache in `convert-ggg-tree.mjs`
- CodeQL: added network data validation before writing to disk in dev scripts

## [1.0.9] - 2026-03-25

### Fixed

- Custom PoE cursor not showing in settings dropdown (portal rendering issue)

## [1.0.7] - 2026-03-25

### Fixed

- Auto-update URL typo: `appPackageUrl` pointed to wrong GitHub user (`Elyelx` → `ElyelxD`)
- Repository URL changed from SSH to HTTPS for public contributors
- Python asset miner error messages translated from Portuguese to English

### Changed

- `.gitignore` expanded: added `*.exe`, `*.msi`, `out/`, `.mcp.json`

## [1.0.6] - 2026-03-25

### Added

- PoE-style golden cursors (arrow and hand) throughout the app
- Current app version displayed in the update panel (all 10 locales)
- Popular build sources listed in README (Mobalytics, PoE Ninja, Maxroll)

### Fixed

- Gems and gear now correctly switch when changing tree specs via PoB `{N}` spec-index matching

## [1.0.5] - 2026-03-25

### Added

- Test suite with 81 tests covering tree decoder, cluster expansion, selectors
- CODE_OF_CONDUCT.md, SECURITY.md, CHANGELOG.md governance documents
- GitHub issue templates (bug report, feature request) and PR template
- Dependabot configuration for npm and GitHub Actions
- CodeQL security analysis workflow
- PR validation workflow (typecheck + tests + Windows build)

### Fixed

- Unhandled promise rejections in hotkey IPC calls

### Changed

- Improved package.json metadata (license, homepage, keywords, engines)

## [1.0.4] - 2026-03-25

### Fixed

- Overlay minibar click-through so the game remains interactive behind the minimized bar
- Missing desktop API types for updater events (onUpToDate, onUpdateError)
- Auto-updater now fires real electron-updater events instead of timeout fallback

## [1.0.3] - 2026-03-23

### Added

- Overlay minimize mode: collapse to a compact bar showing build name and active tree spec
- Dedicated "Check for Updates" button in main window header with dropdown lifecycle
- Overlay opacity moved to its own separate header button with slider dropdown
- i18n keys for minimize, expand, and update across all 10 locales

### Removed

- Settings UI (hotkeys, language, opacity) from overlay panel -- kept only in main window
- Cluster node text labels below nodes (tooltips already show names on hover)

## [1.0.2] - 2026-03-23

### Added

- Cluster jewel allocation tracking with PoB-compatible virtual node IDs
- Cluster notables database (308 passives with stat descriptions)

### Fixed

- Mastery effect selection display in passive tree tooltips
- Tree hit detection accuracy for small and notable nodes
- Dropdown z-index layering in overlay mode
- Bloodline ascendancy sprite sheet rendering

## [1.0.1] - 2026-03-23

### Fixed

- Tree hit detection for nodes near edges
- Dropdown z-index conflicts in overlay mode
- Bloodline sprite rendering for certain ascendancies

## [1.0.0] - 2026-03-14

### Added

- Initial stable release
- Path of Building import (URL, code, and file)
- In-game overlay with transparent always-on-top window
- Passive tree visualization with sprite rendering and zoom/pan
- Build progression tracking with stage-based checklist
- Gem setup display with socket color matching
- Item/gear requirements panel
- 10 language support (English, Portuguese BR, Spanish, French, German, Russian, Korean, Chinese, Japanese, Thai)
- Auto-update via GitHub Releases
- System tray with quick actions
- Customizable global hotkeys
- Overlay opacity control

[1.0.4]: https://github.com/IrugaDesu/Exile-Build-PoE/compare/v1.0.3...v1.0.4
[1.0.3]: https://github.com/IrugaDesu/Exile-Build-PoE/compare/v1.0.2...v1.0.3
[1.0.2]: https://github.com/IrugaDesu/Exile-Build-PoE/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/IrugaDesu/Exile-Build-PoE/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/IrugaDesu/Exile-Build-PoE/releases/tag/v1.0.0
